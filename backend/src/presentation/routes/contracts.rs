use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::FromRow;
use std::collections::HashMap;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::first_quest::REVIEW_WINDOW_HOURS;
use crate::domain::money::{calculate_escrow_breakdown, CurrencyCode};
use crate::domain::state_machine::{
    can_employer_request_revision, can_file_dispute, can_fund_from_application,
    can_talent_respond_to_offer, can_talent_submit_deliverable, funding_within_prepaid,
    should_escalate_revision_to_dispute, ApplicationStatus, EscrowStatus,
};
use crate::domain::validators::is_safe_external_url;
use crate::error::AppError;
use crate::infrastructure::crypto::pii_cipher::hash_sha256_hex;
use crate::infrastructure::db::{
    audit_repo::{append_audit_log, AuditLogInput},
    begin_financial_tx,
    repositories::{
        cancel_pending_jobs_tx, execute_escrow_release_tx, fetch_contract_by_id,
        fetch_talent_profile_dto, fetch_user_applications, fetch_user_checkout_identity,
        fetch_user_conversations_with_messages, fetch_user_opportunities,
        fetch_user_wallet_transactions, schedule_job_tx, settle_payment_intent_tx,
        ReleaseComplianceOptions,
    },
};
use crate::infrastructure::payment::{
    payout::dispatch_queued_payout, CheckoutRequest, CheckoutResponse,
};
use crate::infrastructure::storage::watermark::{
    generate_watermarked_preview, is_watermarkable_image_key,
};
use crate::presentation::dto::{
    Application, ChatMessage, Conversation, CreateReviewRequest, DisputeReport, EscrowContract,
    FileDisputeRequest, FundContractRequest, Opportunity, RequestRevisionRequest, ReviewRecord,
    RevisionRecord, SkillBadge, SubmitDeliverableRequest, TalentPublicProfile,
    VerifiableCertificate, WalletTransaction,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct FundContractResponse {
    pub contract: EscrowContract,
    pub payment: CheckoutResponse,
    pub opportunities: Vec<Opportunity>,
    pub applications: Vec<Application>,
    pub conversations: Vec<Conversation>,
    pub messages_by_conversation: HashMap<String, Vec<ChatMessage>>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ContractMutationResponse {
    pub contract: EscrowContract,
    pub opportunities: Vec<Opportunity>,
    pub conversations: Vec<Conversation>,
    pub messages_by_conversation: HashMap<String, Vec<ChatMessage>>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct FileDisputeResponse {
    pub contract: EscrowContract,
    pub dispute: DisputeReport,
    pub opportunities: Vec<Opportunity>,
    pub conversations: Vec<Conversation>,
    pub messages_by_conversation: HashMap<String, Vec<ChatMessage>>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseContractResponse {
    pub contract: EscrowContract,
    pub payment: CheckoutResponse,
    pub certificate: VerifiableCertificate,
    pub badge: SkillBadge,
    pub talent_profile: TalentPublicProfile,
    pub opportunities: Vec<Opportunity>,
    pub wallet_transactions: Vec<WalletTransaction>,
    pub conversations: Vec<Conversation>,
    pub messages_by_conversation: HashMap<String, Vec<ChatMessage>>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReviewResponse {
    pub review: ReviewRecord,
}

#[utoipa::path(
    post,
    path = "/api/contracts/fund",
    request_body = FundContractRequest,
    responses((status = 201, body = FundContractResponse), (status = 400), (status = 403), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn fund_contract(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<FundContractRequest>,
) -> Result<(StatusCode, Json<FundContractResponse>), AppError> {
    if req.title.trim().chars().count() < 3 || req.scope_summary.trim().chars().count() < 5 {
        return Err(AppError::bad_request("Detail kontrak tidak valid."));
    }
    if !req.clickwrap_accepted {
        return Err(AppError::bad_request(
            "Persetujuan ringkasan kontrak elektronik (clickwrap) wajib dicentang sesuai PP 71/2019.",
        ));
    }
    if req.gross_amount_minor < 5 {
        return Err(AppError::bad_request("Nominal kontrak minimal 5."));
    }
    let talent_id = req.talent_id.trim();
    if talent_id.is_empty() || talent_id == auth.user_id {
        return Err(AppError::bad_request(
            "Tidak dapat membuat kontrak dengan akun sendiri.",
        ));
    }
    let currency = CurrencyCode::from_str_code(&req.currency)
        .ok_or_else(|| AppError::bad_request("Mata uang tidak valid."))?;
    let breakdown =
        calculate_escrow_breakdown(req.gross_amount_minor).map_err(AppError::bad_request)?;

    let opp_id = req
        .opportunity_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("direct_hire")
        .to_string();

    let contract_id = format!("ctr_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let provider = state.payments.resolve(currency)?;

    let (payment, initial_escrow_status) = if opp_id == "direct_hire" {
        let has_relation: Option<String> = sqlx::query_scalar(
            r#"
            SELECT id FROM talent_unlocks WHERE employer_id = $1 AND talent_id = $2
            UNION ALL
            SELECT id FROM conversations WHERE employer_id = $1 AND talent_id = $2
            LIMIT 1
            "#,
        )
        .bind(&auth.user_id)
        .bind(talent_id)
        .fetch_optional(&state.db)
        .await?;
        if has_relation.is_none() {
            return Err(AppError::forbidden(
                "Direct hire memerlukan pembukaan profil talenta atau percakapan aktif terlebih dahulu.",
            ));
        }

        // Direct hire is an offer, not a funded contract: no money moves until the
        // talent accepts and the employer pays. This keeps consent explicit and
        // avoids needing a provider refund path that does not exist yet.
        let resp = CheckoutResponse {
            provider: provider.kind().as_str().to_string(),
            provider_name: provider.provider_name().to_string(),
            is_sandbox: provider.is_sandbox(),
            provider_intent_id: String::new(),
            status: "awaiting_acceptance".to_string(),
            provider_label: provider.label(),
            timestamp: Utc::now().to_rfc3339(),
            snap_token: None,
            redirect_url: None,
            payment_type: None,
        };
        (resp, "awaiting_acceptance")
    } else {
        // Must use the canonical EscrowProviderKind value: the escrow_contracts
        // CHECK constraint only accepts sandbox_simulator/stripe_connect_express/
        // regional_psp, so a raw "midtrans" label would violate it in production.
        let resp = CheckoutResponse {
            provider: provider.kind().as_str().to_string(),
            provider_name: provider.provider_name().to_string(),
            is_sandbox: provider.is_sandbox(),
            provider_intent_id: format!("opp_escrow_{opp_id}"),
            status: "funded".to_string(),
            provider_label: provider.label(),
            timestamp: Utc::now().to_rfc3339(),
            snap_token: None,
            redirect_url: None,
            payment_type: None,
        };
        (resp, "funded")
    };

    let mut funded_application_id: Option<String> = None;

    let mut tx = begin_financial_tx(&state.db).await?;
    let _talent_exists: String = sqlx::query_scalar(
        "SELECT id FROM users WHERE id = $1 AND has_talent_profile = TRUE AND erased_at IS NULL",
    )
    .bind(talent_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Talenta aktif tidak ditemukan."))?;

    if opp_id != "direct_hire" {
        #[derive(FromRow)]
        struct OppLock {
            employer_id: String,
            opportunity_type: String,
            status: String,
            quota_filled: i32,
            quota_total: i32,
            budget_minor: i64,
            currency: String,
            escrow_funded_minor: Option<i64>,
        }
        let opp: OppLock = sqlx::query_as(
            "SELECT employer_id, opportunity_type, status, quota_filled, quota_total, budget_minor, currency, escrow_funded_minor FROM opportunities WHERE id = $1 FOR UPDATE",
        )
        .bind(&opp_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| AppError::not_found("Proyek tidak ditemukan."))?;

        if opp.employer_id != auth.user_id {
            return Err(AppError::forbidden("Tidak memiliki akses ke proyek ini."));
        }
        if opp.opportunity_type != "escrow_gig" {
            return Err(AppError::bad_request(
                "Kontrak Escrow hanya untuk proyek pemborongan independen (escrow_gig) sesuai Pasal 1601b KUHPerdata.",
            ));
        }
        if opp.status != "open" && !(opp.status == "active" && opp.quota_filled < opp.quota_total) {
            return Err(AppError::conflict(
                "Proyek harus berstatus terbuka atau masih memiliki sisa kuota sebelum membuat kontrak.",
            ));
        }
        if opp.quota_filled >= opp.quota_total {
            return Err(AppError::conflict(
                "Kuota talenta untuk proyek ini sudah penuh.",
            ));
        }

        // Integrity guard: the escrow actually collected for a project is
        // escrow_funded_minor. Never allocate more contract value than that,
        // otherwise multiple hires on a multi-quota project would create
        // funded contracts backed by money that was never collected.
        let allocated_minor: i64 = sqlx::query_scalar(
            "SELECT COALESCE(SUM(gross_amount_minor), 0)::BIGINT FROM escrow_contracts WHERE opportunity_id = $1 AND escrow_status NOT IN ('refunded','cancelled')",
        )
        .bind(&opp_id)
        .fetch_one(&mut *tx)
        .await?;
        let prepaid_escrow_minor = opp.escrow_funded_minor.unwrap_or(opp.budget_minor);
        if !funding_within_prepaid(
            allocated_minor,
            breakdown.gross_amount_minor,
            prepaid_escrow_minor,
        ) {
            return Err(AppError::conflict(
                "Dana Escrow proyek yang sudah dibayar tidak mencukupi untuk kontrak tambahan.",
            ));
        }

        #[derive(FromRow)]
        struct ApplicationGuard {
            id: String,
            status: String,
        }
        let application: ApplicationGuard = sqlx::query_as(
            "SELECT id, status FROM applications WHERE opportunity_id = $1 AND employer_id = $2 AND talent_id = $3 FOR UPDATE",
        )
        .bind(&opp_id)
        .bind(&auth.user_id)
        .bind(talent_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| {
            AppError::forbidden(
                "Talenta bukan pelamar proyek ini. Rekrut melalui daftar pelamar sebelum mengunci dana Escrow.",
            )
        })?;

        let has_active_contract: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM escrow_contracts WHERE opportunity_id = $1 AND talent_id = $2 AND escrow_status NOT IN ('refunded','cancelled'))",
        )
        .bind(&opp_id)
        .bind(talent_id)
        .fetch_one(&mut *tx)
        .await?;

        let app_status = ApplicationStatus::from_str_status(&application.status)
            .ok_or_else(|| AppError::internal("Status lamaran proyek tidak dikenal."))?;

        if !can_fund_from_application(app_status, has_active_contract) {
            return Err(match app_status {
                ApplicationStatus::Closed => AppError::conflict(
                    "Lamaran talenta sudah ditutup sehingga kontrak Escrow tidak dapat dibuat.",
                ),
                ApplicationStatus::Hired => AppError::conflict(
                    "Kontrak Escrow aktif untuk talenta ini sudah ada pada proyek tersebut.",
                ),
                _ => AppError::forbidden(
                    "Lamaran talenta harus berstatus hired sebelum dana Escrow dikunci.",
                ),
            });
        }
        funded_application_id = Some(application.id);
        if !opp.currency.eq_ignore_ascii_case(currency.as_str()) {
            return Err(AppError::bad_request(
                "Mata uang kontrak harus sama dengan mata uang proyek.",
            ));
        }
        if breakdown.gross_amount_minor != opp.budget_minor {
            return Err(AppError::bad_request(
                "Nominal kontrak harus sesuai dengan anggaran proyek.",
            ));
        }
    }

    let business_name: String =
        sqlx::query_scalar("SELECT business_name FROM employer_profiles WHERE user_id = $1")
            .bind(&auth.user_id)
            .fetch_one(&mut *tx)
            .await?;

    let now = Utc::now();
    let summary_raw = format!(
        "{}|{}|{}|{}|{}|{}|{}",
        req.title.trim(),
        req.scope_summary.trim(),
        breakdown.gross_amount_minor,
        breakdown.platform_fee_minor,
        breakdown.net_talent_minor,
        auth.user_id,
        talent_id
    );
    let clickwrap_summary_hash = hash_sha256_hex(&summary_raw);

    sqlx::query(
        r#"
        INSERT INTO escrow_contracts (
            id, opportunity_id, employer_id, talent_id, title, scope_summary,
            gross_amount_minor, platform_fee_minor, net_talent_minor, currency,
            escrow_provider, escrow_status, provider_payment_intent_id,
            deliverable_url, deliverable_note, revision_count, revision_notes,
            contract_type, clickwrap_accepted_at, clickwrap_version, clickwrap_summary_hash,
            created_at, updated_at
        ) VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10,
            $11, $12, $13,
            '', '', 0, '[]'::jsonb,
            'independent_gig_1601b', $14, '2026-12-v1', $15,
            $14, $14
        )
        "#,
    )
    .bind(&contract_id)
    .bind(&opp_id)
    .bind(&auth.user_id)
    .bind(talent_id)
    .bind(req.title.trim())
    .bind(req.scope_summary.trim())
    .bind(breakdown.gross_amount_minor)
    .bind(breakdown.platform_fee_minor)
    .bind(breakdown.net_talent_minor)
    .bind(currency.as_str())
    .bind(&payment.provider)
    .bind(initial_escrow_status)
    .bind(&payment.provider_intent_id)
    .bind(now)
    .bind(&clickwrap_summary_hash)
    .execute(&mut *tx)
    .await?;

    if opp_id != "direct_hire" {
        sqlx::query(
            r#"
            UPDATE opportunities
            SET quota_filled = LEAST(quota_total, quota_filled + 1),
                status = 'active',
                escrow_funded_minor = COALESCE(escrow_funded_minor, $1),
                updated_at = $2
            WHERE id = $3
            "#,
        )
        .bind(breakdown.gross_amount_minor)
        .bind(now)
        .bind(&opp_id)
        .execute(&mut *tx)
        .await?;

        cancel_pending_jobs_tx(&mut tx, "auto_refund_open_project", &opp_id).await?;
    }

    let sys_body = match initial_escrow_status {
        "funded" => format!(
            "Dana Escrow untuk \"{}\" ditahan aman via {}. Proyek kini berstatus Aktif.",
            req.title.trim(),
            payment.provider_label
        ),
        "awaiting_acceptance" => format!(
            "Menunggu persetujuan talenta sebelum dana Escrow untuk \"{}\" dikunci.",
            req.title.trim()
        ),
        _ => format!(
            "Menunggu konfirmasi pembayaran Dana Escrow untuk \"{}\" via {}.",
            req.title.trim(),
            payment.provider_label
        ),
    };

    // Attach or create conversation
    let existing_conv_id: Option<String> = if let Some(ref cid) = req.conversation_id {
        let cid_trimmed = cid.trim();
        if cid_trimmed.is_empty() {
            None
        } else {
            let found: Option<String> = sqlx::query_scalar(
                "SELECT id FROM conversations WHERE id = $1 AND employer_id = $2 AND talent_id = $3",
            )
            .bind(cid_trimmed)
            .bind(&auth.user_id)
            .bind(talent_id)
            .fetch_optional(&mut *tx)
            .await?;
            if found.is_none() {
                return Err(AppError::forbidden(
                    "Percakapan tidak terkait dengan pihak kontrak ini.",
                ));
            }
            found
        }
    } else {
        sqlx::query_scalar(
            "SELECT id FROM conversations WHERE employer_id = $1 AND talent_id = $2 LIMIT 1",
        )
        .bind(&auth.user_id)
        .bind(talent_id)
        .fetch_optional(&mut *tx)
        .await?
    };

    let conv_id = match existing_conv_id {
        Some(cid) => {
            // Never clobber an active contract link: an old finished contract must
            // not keep (or steal) the conversation's escrow association.
            let existing_status: Option<Option<String>> = sqlx::query_scalar(
                "SELECT ec.escrow_status
                 FROM conversations c
                 LEFT JOIN escrow_contracts ec ON ec.id = c.contract_id
                 WHERE c.id = $1",
            )
            .bind(&cid)
            .fetch_optional(&mut *tx)
            .await?;
            let may_relink = match existing_status.flatten().as_deref() {
                None => true,
                Some(s) => matches!(s, "refunded" | "cancelled" | "released"),
            };
            if may_relink {
                sqlx::query("UPDATE conversations SET contract_id = $1 WHERE id = $2")
                    .bind(&contract_id)
                    .bind(&cid)
                    .execute(&mut *tx)
                    .await?;
            }
            cid
        }
        None => {
            let cid = format!("conv_{}_{}", auth.user_id, req.talent_id.trim());
            sqlx::query(
                "INSERT INTO conversations (id, employer_id, talent_id, contract_id, last_message_preview, last_message_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $6)",
            )
            .bind(&cid)
            .bind(&auth.user_id)
            .bind(req.talent_id.trim())
            .bind(&contract_id)
            .bind(&sys_body)
            .bind(now)
            .execute(&mut *tx)
            .await?;
            cid
        }
    };

    let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
    sqlx::query(
        "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(&msg_id)
    .bind(&conv_id)
    .bind(&auth.user_id)
    .bind(&business_name)
    .bind(&sys_body)
    .bind(now)
    .execute(&mut *tx)
    .await?;

    // A new offer or funded contract is explicit re-engagement, so a thread
    // closed via "Tidak Sepakat" becomes writable again.
    sqlx::query(
        "UPDATE conversations SET last_message_preview = $1, last_message_at = $2, closed_at = NULL WHERE id = $3",
    )
    .bind(&sys_body)
    .bind(now)
    .bind(&conv_id)
    .execute(&mut *tx)
    .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("employer"),
            entity_type: "escrow_contract",
            entity_id: &contract_id,
            action: if initial_escrow_status == "awaiting_acceptance" {
                "CONTRACT_OFFER_CREATED"
            } else {
                "CONTRACT_FUNDED"
            },
            before_state: None,
            after_state: json!({
                "escrowStatus": initial_escrow_status,
                "grossAmountMinor": breakdown.gross_amount_minor,
                "talentId": talent_id,
                "applicationId": funded_application_id
            }),
        },
    )
    .await?;

    if initial_escrow_status == "awaiting_acceptance" {
        schedule_job_tx(
            &mut tx,
            "expire_contract_offer",
            &contract_id,
            now + Duration::days(7),
        )
        .await?;
    }

    tx.commit().await?;

    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    let sys_msg = ChatMessage {
        id: msg_id,
        conversation_id: conv_id.clone(),
        sender_id: auth.user_id.clone(),
        sender_name: business_name,
        body: sys_body,
        attachment_url: None,
        shared_contact_payload: None,
        read_at: None,
        created_at: now.to_rfc3339(),
    };
    state
        .broadcast_message_created(&conv_id, sys_msg, Some(contract.clone()), None)
        .await;

    let (opportunities, applications, (conversations, messages_by_conversation)) = tokio::try_join!(
        fetch_user_opportunities(&state.db, &auth.user_id, 50),
        fetch_user_applications(&state.db, &auth.user_id, 50),
        fetch_user_conversations_with_messages(&state.db, &auth.user_id, 50, 30),
    )?;

    Ok((
        StatusCode::CREATED,
        Json(FundContractResponse {
            contract,
            payment,
            opportunities,
            applications,
            conversations,
            messages_by_conversation,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/contracts/{id}/deliverable",
    params(("id" = String, Path, description = "Contract ID")),
    request_body = SubmitDeliverableRequest,
    responses((status = 200, body = ContractMutationResponse), (status = 400), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn submit_deliverable(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<SubmitDeliverableRequest>,
) -> Result<Json<ContractMutationResponse>, AppError> {
    let raw_s3_key = req
        .deliverable_s3_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let raw_url = req.deliverable_url.trim();

    if raw_s3_key.is_none() && (raw_url.chars().count() < 5 || !is_safe_external_url(raw_url)) {
        return Err(AppError::bad_request(
            "Unggah berkas hasil kerja atau masukkan tautan http/https yang valid.",
        ));
    }
    if !raw_url.is_empty() && !is_safe_external_url(raw_url) {
        return Err(AppError::bad_request(
            "Deliverable URL must be http or https.",
        ));
    }
    if req.deliverable_note.trim().chars().count() < 5 {
        return Err(AppError::bad_request(
            "Masukkan catatan hasil kerja minimal 5 karakter.",
        ));
    }

    if let Some(key) = raw_s3_key {
        let expected_prefix = format!("deliverables/{contract_id}/");
        if !key.starts_with(&expected_prefix) || key.contains("..") {
            return Err(AppError::forbidden(
                "Key berkas hasil kerja tidak cocok dengan kontrak ini.",
            ));
        }
    }

    // Verify talent ownership & contract state BEFORE fetching S3 bytes or running CPU-heavy watermarking
    {
        #[derive(FromRow)]
        struct PreCheckRow {
            talent_id: String,
            escrow_status: String,
        }
        let pre: PreCheckRow =
            sqlx::query_as("SELECT talent_id, escrow_status FROM escrow_contracts WHERE id = $1")
                .bind(&contract_id)
                .fetch_optional(&state.db)
                .await?
                .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

        if pre.talent_id != auth.user_id {
            return Err(AppError::forbidden(
                "Hanya talenta pada kontrak ini yang dapat mengirim hasil kerja.",
            ));
        }
        let pre_status = EscrowStatus::from_str_status(&pre.escrow_status)
            .ok_or_else(|| AppError::internal("Invalid escrow status"))?;
        if !can_talent_submit_deliverable(pre_status) {
            let msg = if pre_status == EscrowStatus::PendingFunding {
                "Dana Escrow belum masuk. Tunggu UMKM mengunci dana sebelum mengirim hasil kerja."
            } else {
                "Hasil kerja tidak dapat dikirim pada status kontrak saat ini."
            };
            return Err(AppError::conflict(msg));
        }
    }

    // TiMu Design Vault: generate server-side watermarked low-res preview for uploaded images
    let mut preview_s3_key: Option<String> = None;
    if let Some(key) = raw_s3_key {
        if is_watermarkable_image_key(key) && state.s3.is_configured() {
            let master_bytes = state.s3.get_bytes(key).await?;
            let watermarked =
                tokio::task::spawn_blocking(move || generate_watermarked_preview(&master_bytes))
                    .await
                    .map_err(|e| AppError::internal(format!("Watermark task error: {e}")))??;

            let p_uid = &Uuid::new_v4().simple().to_string()[..8];
            let p_key = format!("deliverables/{contract_id}/preview_{p_uid}.jpg");
            state
                .s3
                .put_bytes(&p_key, "image/jpeg", watermarked)
                .await?;
            preview_s3_key = Some(p_key);
        }
    }

    let effective_url = if !raw_url.is_empty() {
        raw_url.to_string()
    } else {
        format!("/api/contracts/{contract_id}/deliverable/preview")
    };

    let mut tx = state.db.begin().await?;
    #[derive(FromRow)]
    struct LockRow {
        id: String,
        opportunity_id: String,
        talent_id: String,
        title: String,
        escrow_status: String,
    }
    let locked: LockRow = sqlx::query_as(
        "SELECT id, opportunity_id, talent_id, title, escrow_status FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(&contract_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    if locked.talent_id != auth.user_id {
        return Err(AppError::forbidden(
            "Hanya talenta pada kontrak ini yang dapat mengirim hasil kerja.",
        ));
    }

    let status = EscrowStatus::from_str_status(&locked.escrow_status)
        .ok_or_else(|| AppError::internal("Invalid escrow status"))?;
    if !can_talent_submit_deliverable(status) {
        let msg = if status == EscrowStatus::PendingFunding {
            "Dana Escrow belum masuk. Tunggu UMKM mengunci dana sebelum mengirim hasil kerja."
        } else {
            "Hasil kerja tidak dapat dikirim pada status kontrak saat ini."
        };
        return Err(AppError::conflict(msg));
    }

    let now = Utc::now();
    let deadline = now + Duration::hours(REVIEW_WINDOW_HOURS);
    sqlx::query(
        r#"
        UPDATE escrow_contracts
        SET deliverable_url = $1,
            deliverable_s3_key = $2,
            deliverable_preview_s3_key = $3,
            deliverable_note = $4,
            escrow_status = 'deliverable_submitted',
            deliverable_submitted_at = $5,
            review_deadline_at = $6,
            updated_at = $5
        WHERE id = $7
        "#,
    )
    .bind(&effective_url)
    .bind(raw_s3_key)
    .bind(preview_s3_key.as_deref())
    .bind(req.deliverable_note.trim())
    .bind(now)
    .bind(deadline)
    .bind(&locked.id)
    .execute(&mut *tx)
    .await?;

    if !locked.opportunity_id.is_empty() && locked.opportunity_id != "direct_hire" {
        sqlx::query(
            "UPDATE opportunities SET status = 'awaiting_approval', updated_at = $1 WHERE id = $2",
        )
        .bind(now)
        .bind(&locked.opportunity_id)
        .execute(&mut *tx)
        .await?;
    }

    cancel_pending_jobs_tx(&mut tx, "auto_release_escrow", &locked.id).await?;
    cancel_pending_jobs_tx(&mut tx, "auto_release_reminder_24h", &locked.id).await?;
    cancel_pending_jobs_tx(&mut tx, "auto_release_reminder_60h", &locked.id).await?;
    schedule_job_tx(&mut tx, "auto_release_escrow", &locked.id, deadline).await?;
    schedule_job_tx(
        &mut tx,
        "auto_release_reminder_24h",
        &locked.id,
        now + Duration::hours(24),
    )
    .await?;
    schedule_job_tx(
        &mut tx,
        "auto_release_reminder_60h",
        &locked.id,
        now + Duration::hours(60),
    )
    .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("talent"),
            entity_type: "escrow_contract",
            entity_id: &locked.id,
            action: "DELIVERABLE_SUBMITTED",
            before_state: Some(json!({ "escrowStatus": locked.escrow_status })),
            after_state: json!({
                "escrowStatus": "deliverable_submitted",
                "reviewDeadlineAt": deadline.to_rfc3339()
            }),
        },
    )
    .await?;

    let talent_name: String = sqlx::query_scalar("SELECT full_name FROM users WHERE id = $1")
        .bind(&locked.talent_id)
        .fetch_one(&mut *tx)
        .await?;

    let conv_opt: Option<String> =
        sqlx::query_scalar("SELECT id FROM conversations WHERE contract_id = $1 LIMIT 1")
            .bind(&locked.id)
            .fetch_optional(&mut *tx)
            .await?;

    let mut broadcast_msg: Option<(String, ChatMessage)> = None;
    if let Some(conv_id) = conv_opt {
        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        let body = format!(
            "Hasil kerja untuk \"{}\" telah diunggah. UMKM memiliki waktu 3x24 jam untuk memeriksa dan menyetujui.",
            locked.title
        );
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', $3, $4, $5)",
        )
        .bind(&msg_id)
        .bind(&conv_id)
        .bind(&talent_name)
        .bind(&body)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let preview: String = body.chars().take(120).collect();
        sqlx::query("UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3")
            .bind(&preview)
            .bind(now)
            .bind(&conv_id)
            .execute(&mut *tx)
            .await?;

        broadcast_msg = Some((
            conv_id.clone(),
            ChatMessage {
                id: msg_id,
                conversation_id: conv_id,
                sender_id: "system".to_string(),
                sender_name: talent_name,
                body,
                attachment_url: None,
                shared_contact_payload: None,
                read_at: None,
                created_at: now.to_rfc3339(),
            },
        ));
    }

    tx.commit().await?;

    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    if let Some((cid, msg)) = broadcast_msg {
        state
            .broadcast_message_created(&cid, msg, Some(contract.clone()), None)
            .await;
    }

    let (opportunities, (conversations, messages_by_conversation)) = tokio::try_join!(
        fetch_user_opportunities(&state.db, &auth.user_id, 50),
        fetch_user_conversations_with_messages(&state.db, &auth.user_id, 50, 30),
    )?;

    Ok(Json(ContractMutationResponse {
        contract,
        opportunities,
        conversations,
        messages_by_conversation,
    }))
}

#[utoipa::path(
    post,
    path = "/api/contracts/{id}/revision",
    params(("id" = String, Path, description = "Contract ID")),
    request_body = RequestRevisionRequest,
    responses((status = 200, body = ContractMutationResponse), (status = 400), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn request_revision(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<RequestRevisionRequest>,
) -> Result<Json<ContractMutationResponse>, AppError> {
    if req.note.trim().chars().count() < 5 {
        return Err(AppError::bad_request("Catatan revisi minimal 5 karakter."));
    }

    let mut tx = state.db.begin().await?;
    #[derive(FromRow)]
    struct LockRow {
        id: String,
        opportunity_id: String,
        employer_id: String,
        title: String,
        escrow_status: String,
        revision_count: i32,
        revision_notes: serde_json::Value,
    }
    let locked: LockRow = sqlx::query_as(
        "SELECT id, opportunity_id, employer_id, title, escrow_status, revision_count, revision_notes FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(&contract_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    if locked.employer_id != auth.user_id {
        return Err(AppError::forbidden(
            "Hanya UMKM pemilik kontrak yang dapat meminta revisi.",
        ));
    }

    let status = EscrowStatus::from_str_status(&locked.escrow_status)
        .ok_or_else(|| AppError::internal("Invalid escrow status"))?;
    if !can_employer_request_revision(status) {
        return Err(AppError::conflict(
            "Revisi hanya dapat diminta saat hasil kerja sedang menunggu persetujuan.",
        ));
    }

    let now = Utc::now();
    let mut notes: Vec<RevisionRecord> =
        serde_json::from_value(locked.revision_notes).unwrap_or_default();
    notes.push(RevisionRecord {
        note: req.note.trim().to_string(),
        requested_at: now.to_rfc3339(),
    });

    cancel_pending_jobs_tx(&mut tx, "auto_release_escrow", &locked.id).await?;
    cancel_pending_jobs_tx(&mut tx, "auto_release_reminder_24h", &locked.id).await?;
    cancel_pending_jobs_tx(&mut tx, "auto_release_reminder_60h", &locked.id).await?;

    let escalate = should_escalate_revision_to_dispute(locked.revision_count);
    let business_name: String =
        sqlx::query_scalar("SELECT business_name FROM employer_profiles WHERE user_id = $1")
            .bind(&locked.employer_id)
            .fetch_one(&mut *tx)
            .await?;

    let conv_opt: Option<String> =
        sqlx::query_scalar("SELECT id FROM conversations WHERE contract_id = $1 LIMIT 1")
            .bind(&locked.id)
            .fetch_optional(&mut *tx)
            .await?;

    let sys_body = if escalate {
        sqlx::query(
            "UPDATE escrow_contracts SET escrow_status = 'disputed', revision_notes = $1, updated_at = $2 WHERE id = $3",
        )
        .bind(json!(&notes))
        .bind(now)
        .bind(&locked.id)
        .execute(&mut *tx)
        .await?;

        if !locked.opportunity_id.is_empty() && locked.opportunity_id != "direct_hire" {
            sqlx::query(
                "UPDATE opportunities SET status = 'disputed', updated_at = $1 WHERE id = $2",
            )
            .bind(now)
            .bind(&locked.opportunity_id)
            .execute(&mut *tx)
            .await?;
        }

        let dsp_id = format!("dsp_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            r#"
            INSERT INTO dispute_reports (
                id, contract_id, opportunity_id, reported_by_user_id, reported_by_role,
                reason, chronology, chat_transcript_attached, conversation_id, status, created_at
            ) VALUES ($1, $2, $3, $4, 'employer', $5, $6, true, $7, 'under_review', $8)
            ON CONFLICT (contract_id) DO NOTHING
            "#,
        )
        .bind(&dsp_id)
        .bind(&locked.id)
        .bind(&locked.opportunity_id)
        .bind(&auth.user_id)
        .bind("Batas maksimal 2x revisi terlampaui")
        .bind(req.note.trim())
        .bind(&conv_opt)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        schedule_job_tx(
            &mut tx,
            "dispute_sla_reminder",
            &locked.id,
            now + Duration::hours(72),
        )
        .await?;

        append_audit_log(
            &mut tx,
            AuditLogInput {
                actor_user_id: Some(&auth.user_id),
                actor_role: Some("employer"),
                entity_type: "escrow_contract",
                entity_id: &locked.id,
                action: "REVISION_LIMIT_DISPUTE_FREEZE",
                before_state: Some(json!({ "revisionCount": locked.revision_count })),
                after_state: json!({ "escrowStatus": "disputed", "reason": "Max 2 revisions exceeded" }),
            },
        )
        .await?;

        format!(
            "[SENGKETA OTOMATIS] Penolakan revisi ke-3 untuk \"{}\" membekukan dana Escrow untuk mediasi CS (batas maks. 2x revisi): {}",
            locked.title,
            req.note.trim()
        )
    } else {
        sqlx::query(
            "UPDATE escrow_contracts SET escrow_status = 'revision_requested', revision_count = revision_count + 1, revision_notes = $1, updated_at = $2 WHERE id = $3",
        )
        .bind(json!(&notes))
        .bind(now)
        .bind(&locked.id)
        .execute(&mut *tx)
        .await?;

        if !locked.opportunity_id.is_empty() && locked.opportunity_id != "direct_hire" {
            sqlx::query(
                "UPDATE opportunities SET status = 'active', updated_at = $1 WHERE id = $2",
            )
            .bind(now)
            .bind(&locked.opportunity_id)
            .execute(&mut *tx)
            .await?;
        }

        append_audit_log(
            &mut tx,
            AuditLogInput {
                actor_user_id: Some(&auth.user_id),
                actor_role: Some("employer"),
                entity_type: "escrow_contract",
                entity_id: &locked.id,
                action: "REVISION_REQUESTED",
                before_state: Some(json!({ "revisionCount": locked.revision_count })),
                after_state: json!({
                    "escrowStatus": "revision_requested",
                    "revisionCount": locked.revision_count + 1
                }),
            },
        )
        .await?;

        format!(
            "UMKM meminta revisi untuk \"{}\": {}",
            locked.title,
            req.note.trim()
        )
    };

    let mut broadcast_msg: Option<(String, ChatMessage)> = None;
    if let Some(conv_id) = conv_opt {
        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', $3, $4, $5)",
        )
        .bind(&msg_id)
        .bind(&conv_id)
        .bind(&business_name)
        .bind(&sys_body)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let preview: String = sys_body.chars().take(120).collect();
        sqlx::query("UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3")
            .bind(&preview)
            .bind(now)
            .bind(&conv_id)
            .execute(&mut *tx)
            .await?;

        broadcast_msg = Some((
            conv_id.clone(),
            ChatMessage {
                id: msg_id,
                conversation_id: conv_id,
                sender_id: "system".to_string(),
                sender_name: business_name,
                body: sys_body,
                attachment_url: None,
                shared_contact_payload: None,
                read_at: None,
                created_at: now.to_rfc3339(),
            },
        ));
    }

    tx.commit().await?;

    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    if let Some((cid, msg)) = broadcast_msg {
        state
            .broadcast_message_created(&cid, msg, Some(contract.clone()), None)
            .await;
    }

    let (opportunities, (conversations, messages_by_conversation)) = tokio::try_join!(
        fetch_user_opportunities(&state.db, &auth.user_id, 50),
        fetch_user_conversations_with_messages(&state.db, &auth.user_id, 50, 30),
    )?;

    Ok(Json(ContractMutationResponse {
        contract,
        opportunities,
        conversations,
        messages_by_conversation,
    }))
}

#[utoipa::path(
    post,
    path = "/api/contracts/{id}/dispute",
    params(("id" = String, Path, description = "Contract ID")),
    request_body = FileDisputeRequest,
    responses((status = 201, body = FileDisputeResponse), (status = 400), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn file_dispute(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<FileDisputeRequest>,
) -> Result<(StatusCode, Json<FileDisputeResponse>), AppError> {
    if !["employer", "talent"].contains(&req.reported_by_role.as_str()) {
        return Err(AppError::bad_request("reportedByRole tidak valid."));
    }
    if req.reason.trim().chars().count() < 3 || req.chronology.trim().chars().count() < 10 {
        return Err(AppError::bad_request(
            "Lengkapi alasan dan kronologi laporan.",
        ));
    }
    if let Some(ref url) = req.evidence_url {
        if !is_safe_external_url(url) {
            return Err(AppError::bad_request(
                "URL bukti harus menggunakan http atau https.",
            ));
        }
    }

    let mut tx = state.db.begin().await?;
    #[derive(FromRow)]
    struct LockRow {
        id: String,
        opportunity_id: String,
        employer_id: String,
        talent_id: String,
        escrow_status: String,
    }
    let locked: LockRow = sqlx::query_as(
        "SELECT id, opportunity_id, employer_id, talent_id, escrow_status FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(&contract_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    if locked.employer_id != auth.user_id && locked.talent_id != auth.user_id {
        return Err(AppError::forbidden("Tidak memiliki akses ke kontrak ini."));
    }
    let actual_role = if locked.employer_id == auth.user_id {
        "employer"
    } else {
        "talent"
    };

    let status = EscrowStatus::from_str_status(&locked.escrow_status)
        .ok_or_else(|| AppError::internal("Invalid escrow status"))?;
    if !can_file_dispute(status) {
        return Err(AppError::conflict(
            "Laporan sengketa hanya bisa diajukan pada proyek aktif atau menunggu persetujuan.",
        ));
    }

    let now = Utc::now();
    let conv_id: Option<String> = if let Some(ref cid) = req.conversation_id {
        let cid_trimmed = cid.trim();
        if cid_trimmed.is_empty() {
            None
        } else {
            let found: Option<String> = sqlx::query_scalar(
                "SELECT id FROM conversations WHERE id = $1 AND employer_id = $2 AND talent_id = $3",
            )
            .bind(cid_trimmed)
            .bind(&locked.employer_id)
            .bind(&locked.talent_id)
            .fetch_optional(&mut *tx)
            .await?;
            if found.is_none() {
                return Err(AppError::forbidden(
                    "Percakapan tidak terkait dengan kontrak ini.",
                ));
            }
            found
        }
    } else {
        sqlx::query_scalar("SELECT id FROM conversations WHERE contract_id = $1 LIMIT 1")
            .bind(&locked.id)
            .fetch_optional(&mut *tx)
            .await?
    };

    let dsp_id = format!("dsp_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let evidence_file_name = req
        .evidence_file_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let evidence_url = req
        .evidence_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    sqlx::query(
        r#"
        INSERT INTO dispute_reports (
            id, contract_id, opportunity_id, reported_by_user_id, reported_by_role,
            reason, chronology, evidence_file_name, evidence_s3_key, evidence_url,
            chat_transcript_attached, conversation_id, status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'under_review', $13)
        "#,
    )
    .bind(&dsp_id)
    .bind(&locked.id)
    .bind(&locked.opportunity_id)
    .bind(&auth.user_id)
    .bind(actual_role)
    .bind(req.reason.trim())
    .bind(req.chronology.trim())
    .bind(&evidence_file_name)
    .bind(req.evidence_s3_key.as_deref())
    .bind(&evidence_url)
    .bind(req.chat_transcript_attached)
    .bind(&conv_id)
    .bind(now)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "UPDATE escrow_contracts SET escrow_status = 'disputed', updated_at = $1 WHERE id = $2",
    )
    .bind(now)
    .bind(&locked.id)
    .execute(&mut *tx)
    .await?;

    if !locked.opportunity_id.is_empty() && locked.opportunity_id != "direct_hire" {
        sqlx::query("UPDATE opportunities SET status = 'disputed', updated_at = $1 WHERE id = $2")
            .bind(now)
            .bind(&locked.opportunity_id)
            .execute(&mut *tx)
            .await?;
    }

    cancel_pending_jobs_tx(&mut tx, "auto_release_escrow", &locked.id).await?;
    cancel_pending_jobs_tx(&mut tx, "auto_release_reminder_24h", &locked.id).await?;
    cancel_pending_jobs_tx(&mut tx, "auto_release_reminder_60h", &locked.id).await?;
    schedule_job_tx(
        &mut tx,
        "dispute_sla_reminder",
        &locked.id,
        now + Duration::hours(72),
    )
    .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some(actual_role),
            entity_type: "dispute",
            entity_id: &dsp_id,
            action: "DISPUTE_FREEZE",
            before_state: Some(json!({ "escrowStatus": locked.escrow_status })),
            after_state: json!({
                "escrowStatus": "disputed",
                "contractId": locked.id,
                "reason": req.reason.trim()
            }),
        },
    )
    .await?;

    let mut broadcast_msg: Option<(String, ChatMessage)> = None;
    if let Some(cid) = &conv_id {
        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        let role_label = if actual_role == "employer" {
            "UMKM"
        } else {
            "Talenta"
        };
        let transcript_note = if req.chat_transcript_attached {
            " Riwayat Chat TiMu ditautkan sebagai bukti sah."
        } else {
            ""
        };
        let body = format!(
            "[SENGKETA / DALAM PENINJAUAN] {role_label} mengajukan laporan: \"{}\". Dana Escrow dibekukan sementara hingga peninjauan selesai.{transcript_note}",
            req.reason.trim()
        );
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'TIMU', $3, $4)",
        )
        .bind(&msg_id)
        .bind(cid)
        .bind(&body)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let preview: String = body.chars().take(120).collect();
        sqlx::query("UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3")
            .bind(&preview)
            .bind(now)
            .bind(cid)
            .execute(&mut *tx)
            .await?;

        broadcast_msg = Some((
            cid.clone(),
            ChatMessage {
                id: msg_id,
                conversation_id: cid.clone(),
                sender_id: "system".to_string(),
                sender_name: "TIMU".to_string(),
                body,
                attachment_url: None,
                shared_contact_payload: None,
                read_at: None,
                created_at: now.to_rfc3339(),
            },
        ));
    }

    tx.commit().await?;

    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    let dispute = contract
        .dispute
        .clone()
        .ok_or_else(|| AppError::internal("Dispute missing after insert"))?;

    if let Some((cid, msg)) = broadcast_msg {
        state
            .broadcast_message_created(&cid, msg, Some(contract.clone()), None)
            .await;
    }

    let (opportunities, (conversations, messages_by_conversation)) = tokio::try_join!(
        fetch_user_opportunities(&state.db, &auth.user_id, 50),
        fetch_user_conversations_with_messages(&state.db, &auth.user_id, 50, 30),
    )?;

    Ok((
        StatusCode::CREATED,
        Json(FileDisputeResponse {
            contract,
            dispute,
            opportunities,
            conversations,
            messages_by_conversation,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/contracts/{id}/accept",
    params(("id" = String, Path, description = "Contract ID")),
    responses((status = 200, body = ContractMutationResponse), (status = 403), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn accept_contract(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<ContractMutationResponse>, AppError> {
    respond_to_offer(&state, &auth, &contract_id, true).await
}

#[utoipa::path(
    post,
    path = "/api/contracts/{id}/decline",
    params(("id" = String, Path, description = "Contract ID")),
    responses((status = 200, body = ContractMutationResponse), (status = 403), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn decline_contract(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<ContractMutationResponse>, AppError> {
    respond_to_offer(&state, &auth, &contract_id, false).await
}

async fn respond_to_offer(
    state: &AppState,
    auth: &AuthContext,
    contract_id: &str,
    accept: bool,
) -> Result<Json<ContractMutationResponse>, AppError> {
    let mut tx = begin_financial_tx(&state.db).await?;
    #[derive(FromRow)]
    struct OfferRow {
        id: String,
        employer_id: String,
        talent_id: String,
        title: String,
        escrow_status: String,
    }
    let row: OfferRow = sqlx::query_as(
        "SELECT id, employer_id, talent_id, title, escrow_status FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(contract_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    if row.talent_id != auth.user_id {
        return Err(AppError::forbidden(
            "Hanya talenta penerima offer yang dapat menjawab offer ini.",
        ));
    }
    let status = EscrowStatus::from_str_status(&row.escrow_status)
        .ok_or_else(|| AppError::internal("Status escrow tidak dikenal."))?;
    if !can_talent_respond_to_offer(status) {
        return Err(AppError::conflict(
            "Offer ini sudah tidak menunggu jawaban talenta.",
        ));
    }

    let now = Utc::now();
    let (next_status, action, body) = if accept {
        (
            "pending_funding",
            "OFFER_ACCEPTED",
            format!(
                "Talenta menyetujui offer \"{}\". Menunggu pembayaran Dana Escrow dari UMKM.",
                row.title.trim()
            ),
        )
    } else {
        (
            "cancelled",
            "OFFER_DECLINED",
            format!(
                "Talenta menolak offer \"{}\". Kontrak dibatalkan dan tidak ada dana yang ditarik.",
                row.title.trim()
            ),
        )
    };

    sqlx::query("UPDATE escrow_contracts SET escrow_status = $1, updated_at = $2 WHERE id = $3")
        .bind(next_status)
        .bind(now)
        .bind(&row.id)
        .execute(&mut *tx)
        .await?;

    cancel_pending_jobs_tx(&mut tx, "expire_contract_offer", &row.id).await?;
    cancel_pending_jobs_tx(&mut tx, "expire_contract_payment", &row.id).await?;
    if accept {
        // Employer now has a payment window of the same length as the offer window.
        schedule_job_tx(
            &mut tx,
            "expire_contract_payment",
            &row.id,
            now + Duration::days(7),
        )
        .await?;
    }

    let conv_id: Option<String> =
        sqlx::query_scalar("SELECT id FROM conversations WHERE contract_id = $1 LIMIT 1")
            .bind(&row.id)
            .fetch_optional(&mut *tx)
            .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("talent"),
            entity_type: "escrow_contract",
            entity_id: &row.id,
            action,
            before_state: Some(json!({ "escrowStatus": row.escrow_status })),
            after_state: json!({
                "escrowStatus": next_status,
                "employerId": row.employer_id
            }),
        },
    )
    .await?;

    let mut broadcast_msg: Option<(String, ChatMessage)> = None;
    if let Some(cid) = conv_id {
        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'TIMU', $3, $4)",
        )
        .bind(&msg_id)
        .bind(&cid)
        .bind(&body)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let preview: String = body.chars().take(120).collect();
        sqlx::query("UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3")
            .bind(&preview)
            .bind(now)
            .bind(&cid)
            .execute(&mut *tx)
            .await?;

        broadcast_msg = Some((
            cid.clone(),
            ChatMessage {
                id: msg_id,
                conversation_id: cid,
                sender_id: "system".to_string(),
                sender_name: "TIMU".to_string(),
                body,
                attachment_url: None,
                shared_contact_payload: None,
                read_at: None,
                created_at: now.to_rfc3339(),
            },
        ));
    }

    tx.commit().await?;

    let contract = fetch_contract_by_id(&state.db, contract_id).await?;
    if let Some((cid, msg)) = broadcast_msg {
        state
            .broadcast_message_created(&cid, msg, Some(contract.clone()), None)
            .await;
    }

    let (opportunities, (conversations, messages_by_conversation)) = tokio::try_join!(
        fetch_user_opportunities(&state.db, &auth.user_id, 50),
        fetch_user_conversations_with_messages(&state.db, &auth.user_id, 50, 30),
    )?;

    Ok(Json(ContractMutationResponse {
        contract,
        opportunities,
        conversations,
        messages_by_conversation,
    }))
}

#[utoipa::path(
    post,
    path = "/api/contracts/{id}/pay",
    params(("id" = String, Path, description = "Contract ID")),
    responses((status = 200, body = FundContractResponse), (status = 403), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn pay_contract(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<FundContractResponse>, AppError> {
    let mut tx = begin_financial_tx(&state.db).await?;
    #[derive(FromRow)]
    struct PayRow {
        employer_id: String,
        title: String,
        gross_amount_minor: i64,
        currency: String,
        escrow_status: String,
    }
    let row: PayRow = sqlx::query_as(
        "SELECT employer_id, title, gross_amount_minor, currency, escrow_status FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(&contract_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    if row.employer_id != auth.user_id {
        return Err(AppError::forbidden(
            "Hanya UMKM pemilik kontrak yang dapat membayar Escrow.",
        ));
    }
    if row.escrow_status != "pending_funding" {
        return Err(AppError::conflict(
            "Pembayaran Escrow hanya dapat dilakukan setelah offer disetujui talenta.",
        ));
    }

    let currency = CurrencyCode::from_str_code(&row.currency)
        .ok_or_else(|| AppError::internal("Mata uang kontrak tidak dikenal."))?;
    let provider = state.payments.resolve(currency)?;
    let now = Utc::now();
    // A previous checkout may have expired or failed, so every new attempt needs
    // its own provider order id instead of reusing the dead one.
    let order_id = format!(
        "TIMU-CTR-{}-{}",
        contract_id,
        &Uuid::new_v4().simple().to_string()[..8]
    );

    // Reuse an existing pending intent so a double click or a second tab cannot
    // spawn two live checkouts for the same contract.
    #[derive(FromRow)]
    struct PendingIntent {
        id: String,
        provider: String,
        snap_token: Option<String>,
        redirect_url: Option<String>,
        payment_type: Option<String>,
    }
    let existing: Option<PendingIntent> = sqlx::query_as(
        r#"
        SELECT id, provider, snap_token, redirect_url, payment_type
        FROM payment_intents
        WHERE purpose = 'escrow_contract' AND reference_id = $1 AND status = 'pending'
        ORDER BY created_at DESC
        LIMIT 1
        "#,
    )
    .bind(&contract_id)
    .fetch_optional(&mut *tx)
    .await?;

    let (payment, settled_now, created_new) = match existing {
        Some(intent) => (
            CheckoutResponse {
                provider: provider.kind().as_str().to_string(),
                provider_name: intent.provider,
                is_sandbox: provider.is_sandbox(),
                provider_intent_id: intent.id,
                status: "pending".to_string(),
                provider_label: provider.label(),
                timestamp: now.to_rfc3339(),
                snap_token: intent.snap_token,
                redirect_url: intent.redirect_url,
                payment_type: intent.payment_type,
            },
            false,
            false,
        ),
        None => {
            let (customer_name, customer_email) =
                fetch_user_checkout_identity(&state.db, &state.pii_cipher, &auth.user_id).await?;
            let checkout = provider
                .create_checkout(CheckoutRequest {
                    order_id: order_id.clone(),
                    amount_minor: row.gross_amount_minor,
                    currency,
                    description: format!("Escrow Contract: {}", row.title.trim()),
                    customer_name,
                    customer_email,
                })
                .await?;

            sqlx::query(
                r#"
                INSERT INTO payment_intents (
                    id, user_id, purpose, reference_id, provider, amount_minor, currency,
                    status, snap_token, redirect_url, payment_type
                ) VALUES ($1, $2, 'escrow_contract', $3, $4, $5, $6, 'pending', $7, $8, $9)
                "#,
            )
            .bind(&order_id)
            .bind(&auth.user_id)
            .bind(&contract_id)
            .bind(&checkout.provider_name)
            .bind(row.gross_amount_minor)
            .bind(currency.as_str())
            .bind(&checkout.snap_token)
            .bind(&checkout.redirect_url)
            .bind(&checkout.payment_type)
            .execute(&mut *tx)
            .await?;

            let settled = checkout.status != "pending";
            if settled {
                settle_payment_intent_tx(
                    &mut tx,
                    &order_id,
                    None,
                    Some("sandbox_auto_captured"),
                    None,
                )
                .await?;
            }
            (checkout, settled, true)
        }
    };

    if settled_now {
        cancel_pending_jobs_tx(&mut tx, "expire_contract_payment", &contract_id).await?;
    } else if created_new {
        // Starting a checkout must not race the acceptance deadline: give the
        // employer a fresh payment window from the moment a live intent exists.
        cancel_pending_jobs_tx(&mut tx, "expire_contract_payment", &contract_id).await?;
        schedule_job_tx(
            &mut tx,
            "expire_contract_payment",
            &contract_id,
            now + Duration::days(2),
        )
        .await?;
    }

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("employer"),
            entity_type: "escrow_contract",
            entity_id: &contract_id,
            action: "CONTRACT_PAYMENT_INITIATED",
            before_state: Some(json!({ "escrowStatus": "pending_funding" })),
            after_state: json!({
                "providerIntentId": payment.provider_intent_id,
                "providerStatus": payment.status,
                "amountMinor": row.gross_amount_minor
            }),
        },
    )
    .await?;

    tx.commit().await?;

    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    let (opportunities, applications, (conversations, messages_by_conversation)) = tokio::try_join!(
        fetch_user_opportunities(&state.db, &auth.user_id, 50),
        fetch_user_applications(&state.db, &auth.user_id, 50),
        fetch_user_conversations_with_messages(&state.db, &auth.user_id, 50, 30),
    )?;

    Ok(Json(FundContractResponse {
        contract,
        payment,
        opportunities,
        applications,
        conversations,
        messages_by_conversation,
    }))
}

#[utoipa::path(
    post,
    path = "/api/contracts/{id}/release",
    params(("id" = String, Path, description = "Contract ID")),
    responses((status = 200, body = ReleaseContractResponse), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn release_contract(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<ReleaseContractResponse>, AppError> {
    state
        .verify_active_token_version(&auth.user_id, auth.token_version)
        .await?;

    let pre = fetch_contract_by_id(&state.db, &contract_id).await?;
    if pre.employer_id != auth.user_id {
        return Err(AppError::forbidden(
            "Hanya UMKM pemilik kontrak yang dapat mencairkan Escrow.",
        ));
    }

    let currency = CurrencyCode::from_str_code(&pre.currency).unwrap_or(CurrencyCode::IDR);
    let payment = CheckoutResponse {
        provider: pre.escrow_provider.clone(),
        provider_name: pre.escrow_provider.clone(),
        is_sandbox: state.payments.summary().is_sandbox,
        provider_intent_id: pre.provider_payment_intent_id.clone(),
        status: "released".to_string(),
        provider_label: state.payments.resolve(currency)?.label(),
        timestamp: Utc::now().to_rfc3339(),
        snap_token: None,
        redirect_url: None,
        payment_type: None,
    };

    let compliance = ReleaseComplianceOptions {
        enable_pmk37_pph22: state.config.enable_pmk37_pph22,
        is_pkp_ppn_enabled: state.config.is_pkp_ppn_enabled,
        direct_payout_mode: state.config.direct_payout_mode,
        payout_provider_name: state.payments.payout.provider_name(),
        payout_is_sandbox: state.payments.payout.is_sandbox(),
    };

    let mut tx = begin_financial_tx(&state.db).await?;
    let (certificate, badge, msg_opt, conv_id, queued_ledger_opt) = execute_escrow_release_tx(
        &mut tx,
        &contract_id,
        Some(&auth.user_id),
        "employer",
        compliance,
    )
    .await?;
    tx.commit().await?;

    if let Some(ref ledger_id) = queued_ledger_opt {
        dispatch_queued_payout(
            &state.db,
            &state.pii_cipher,
            &state.payments.payout,
            ledger_id,
        )
        .await?;
    }

    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    if let Some(msg) = msg_opt {
        state
            .broadcast_message_created(
                &conv_id,
                msg,
                Some(contract.clone()),
                Some(certificate.clone()),
            )
            .await;
    }

    let (
        talent_profile,
        opportunities,
        wallet_transactions,
        (conversations, messages_by_conversation),
    ) = tokio::try_join!(
        fetch_talent_profile_dto(&state.db, &auth.user_id),
        fetch_user_opportunities(&state.db, &auth.user_id, 50),
        fetch_user_wallet_transactions(&state.db, &auth.user_id, 50),
        fetch_user_conversations_with_messages(&state.db, &auth.user_id, 50, 30),
    )?;

    Ok(Json(ReleaseContractResponse {
        contract,
        payment,
        certificate,
        badge,
        talent_profile,
        opportunities,
        wallet_transactions,
        conversations,
        messages_by_conversation,
    }))
}

#[utoipa::path(
    post,
    path = "/api/contracts/{id}/review",
    params(("id" = String, Path, description = "Contract ID")),
    request_body = CreateReviewRequest,
    responses((status = 201, body = ReviewResponse), (status = 400), (status = 404), (status = 409)),
    tag = "Escrow"
)]
pub async fn create_review(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<CreateReviewRequest>,
) -> Result<(StatusCode, Json<ReviewResponse>), AppError> {
    if !(1..=5).contains(&req.rating) {
        return Err(AppError::bad_request(
            "Rating harus antara 1 sampai 5 bintang.",
        ));
    }

    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    if contract.escrow_status != "released" {
        return Err(AppError::conflict(
            "Ulasan hanya dapat diberikan setelah proyek selesai dan Escrow dicairkan.",
        ));
    }

    let reviewee_id = if auth.user_id == contract.employer_id {
        contract.talent_id.clone()
    } else if auth.user_id == contract.talent_id {
        contract.employer_id.clone()
    } else {
        return Err(AppError::forbidden("Anda bukan pihak dalam kontrak ini."));
    };

    let rev_id = format!("rev_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now();
    sqlx::query(
        "INSERT INTO reviews (id, contract_id, reviewer_id, reviewee_id, rating, comment, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(&rev_id)
    .bind(&contract.id)
    .bind(&auth.user_id)
    .bind(&reviewee_id)
    .bind(req.rating)
    .bind(req.comment.trim())
    .bind(now)
    .execute(&state.db)
    .await
    .map_err(|e| {
        if e.to_string().contains("unique") || e.to_string().contains("duplicate") {
            AppError::conflict("Anda sudah memberikan ulasan untuk kontrak ini.")
        } else {
            AppError::from(e)
        }
    })?;

    Ok((
        StatusCode::CREATED,
        Json(ReviewResponse {
            review: ReviewRecord {
                id: rev_id,
                contract_id: contract.id,
                reviewer_id: auth.user_id,
                reviewee_id,
                rating: req.rating,
                comment: req.comment.trim().to_string(),
                created_at: now.to_rfc3339(),
            },
        }),
    ))
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ContractBoardResponse {
    pub contract_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub board: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SaveContractBoardRequest {
    pub board: Value,
}

#[derive(FromRow)]
struct ContractBoardRow {
    board_json: Value,
    updated_by: Option<String>,
    updated_at: DateTime<Utc>,
}

fn ensure_board_participant(
    auth: &AuthContext,
    employer_id: &str,
    talent_id: &str,
) -> Result<(), AppError> {
    if auth.user_id == employer_id || auth.user_id == talent_id {
        return Ok(());
    }
    Err(AppError::forbidden(
        "Anda bukan peserta dalam ruang kerja proyek ini.",
    ))
}

#[utoipa::path(
    get,
    path = "/api/contracts/{id}/board",
    params(("id" = String, Path, description = "Contract ID")),
    responses((status = 200, body = ContractBoardResponse), (status = 403), (status = 404)),
    tag = "Workspace"
)]
pub async fn get_contract_board(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<ContractBoardResponse>, AppError> {
    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    ensure_board_participant(&auth, &contract.employer_id, &contract.talent_id)?;

    let row: Option<ContractBoardRow> = sqlx::query_as(
        "SELECT board_json, updated_by, updated_at FROM workspace_task_boards WHERE contract_id = $1",
    )
    .bind(&contract.id)
    .fetch_optional(&state.db)
    .await?;

    Ok(Json(match row {
        Some(r) => ContractBoardResponse {
            contract_id: contract.id,
            board: Some(r.board_json),
            updated_by: r.updated_by,
            updated_at: Some(r.updated_at.to_rfc3339()),
        },
        None => ContractBoardResponse {
            contract_id: contract.id,
            board: None,
            updated_by: None,
            updated_at: None,
        },
    }))
}

#[utoipa::path(
    put,
    path = "/api/contracts/{id}/board",
    params(("id" = String, Path, description = "Contract ID")),
    request_body = SaveContractBoardRequest,
    responses((status = 200, body = ContractBoardResponse), (status = 400), (status = 403), (status = 404)),
    tag = "Workspace"
)]
pub async fn save_contract_board(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<SaveContractBoardRequest>,
) -> Result<Json<ContractBoardResponse>, AppError> {
    let contract = fetch_contract_by_id(&state.db, &contract_id).await?;
    ensure_board_participant(&auth, &contract.employer_id, &contract.talent_id)?;

    let obj = req
        .board
        .as_object()
        .ok_or_else(|| AppError::bad_request("Format papan tugas tidak valid."))?;

    let tasks_len = obj
        .get("tasks")
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .ok_or_else(|| AppError::bad_request("Daftar tugas (tasks) wajib berupa array."))?;
    if tasks_len > 120 {
        return Err(AppError::bad_request(
            "Maksimal 120 tugas kecil per ruang kerja proyek.",
        ));
    }

    let now = Utc::now();
    sqlx::query(
        r#"
        INSERT INTO workspace_task_boards (contract_id, board_json, updated_by, updated_at)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (contract_id)
        DO UPDATE SET
            board_json = EXCLUDED.board_json,
            updated_by = EXCLUDED.updated_by,
            updated_at = EXCLUDED.updated_at
        "#,
    )
    .bind(&contract.id)
    .bind(&req.board)
    .bind(&auth.user_id)
    .bind(now)
    .execute(&state.db)
    .await?;

    Ok(Json(ContractBoardResponse {
        contract_id: contract.id,
        board: Some(req.board),
        updated_by: Some(auth.user_id),
        updated_at: Some(now.to_rfc3339()),
    }))
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DeliverableVaultPreviewResponse {
    pub preview_url: Option<String>,
    pub has_master_file: bool,
    pub master_unlocked: bool,
    pub is_watermarked: bool,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DeliverableVaultDownloadResponse {
    pub download_url: String,
    pub s3_key: String,
    pub expires_in_secs: u64,
}

async fn authorize_contract_vault_participant(
    state: &AppState,
    user_id: &str,
    contract_id: &str,
) -> Result<(String, String, String, Option<String>, Option<String>, bool), AppError> {
    #[derive(FromRow)]
    struct VaultRow {
        employer_id: String,
        talent_id: String,
        escrow_status: String,
        deliverable_s3_key: Option<String>,
        deliverable_preview_s3_key: Option<String>,
    }

    let row: VaultRow = sqlx::query_as(
        r#"
        SELECT employer_id, talent_id, escrow_status, deliverable_s3_key, deliverable_preview_s3_key
        FROM escrow_contracts
        WHERE id = $1
        "#,
    )
    .bind(contract_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    let is_party = row.employer_id == user_id || row.talent_id == user_id;
    let is_privileged = if is_party {
        false
    } else {
        let role: Option<String> = sqlx::query_scalar(
            "SELECT platform_role FROM users WHERE id = $1 AND erased_at IS NULL",
        )
        .bind(user_id)
        .fetch_optional(&state.db)
        .await?;
        matches!(role.as_deref(), Some("admin" | "mediator"))
    };

    if !is_party && !is_privileged {
        return Err(AppError::forbidden(
            "Anda tidak memiliki akses ke Design Vault kontrak ini.",
        ));
    }

    Ok((
        row.employer_id,
        row.talent_id,
        row.escrow_status,
        row.deliverable_s3_key,
        row.deliverable_preview_s3_key,
        is_privileged,
    ))
}

#[utoipa::path(
    get,
    path = "/api/contracts/{id}/deliverable/preview",
    params(("id" = String, Path, description = "Contract ID")),
    responses((status = 200, body = DeliverableVaultPreviewResponse), (status = 403), (status = 404)),
    tag = "Escrow"
)]
pub async fn get_deliverable_preview(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<DeliverableVaultPreviewResponse>, AppError> {
    let (_employer_id, talent_id, escrow_status, master_key, preview_key, is_privileged) =
        authorize_contract_vault_participant(&state, &auth.user_id, &contract_id).await?;

    let has_master = master_key
        .as_deref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let master_unlocked = escrow_status == "released" || talent_id == auth.user_id || is_privileged;

    let preview_url = match preview_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(pk) => Some(state.s3.presign_get(pk, 300).await?),
        None => None,
    };

    Ok(Json(DeliverableVaultPreviewResponse {
        preview_url: preview_url.clone(),
        has_master_file: has_master,
        master_unlocked,
        is_watermarked: preview_url.is_some(),
    }))
}

#[utoipa::path(
    get,
    path = "/api/contracts/{id}/deliverable/download",
    params(("id" = String, Path, description = "Contract ID")),
    responses((status = 200, body = DeliverableVaultDownloadResponse), (status = 403), (status = 404)),
    tag = "Escrow"
)]
pub async fn get_deliverable_download(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<DeliverableVaultDownloadResponse>, AppError> {
    let (employer_id, talent_id, escrow_status, master_key, _preview_key, is_privileged) =
        authorize_contract_vault_participant(&state, &auth.user_id, &contract_id).await?;

    if employer_id == auth.user_id
        && talent_id != auth.user_id
        && !is_privileged
        && escrow_status != "released"
    {
        return Err(AppError::forbidden(
            "File master HD terkunci hingga dana Escrow dicairkan (Setujui & Cairkan). Gunakan pratinjau ber-watermark untuk meninjau hasil kerja.",
        ));
    }

    let key = master_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            AppError::not_found("Belum ada berkas master yang diunggah ke Design Vault.")
        })?;

    let expires_in_secs = 600_u64;
    let download_url = state.s3.presign_get(key, expires_in_secs).await?;

    Ok(Json(DeliverableVaultDownloadResponse {
        download_url,
        s3_key: key.to_string(),
        expires_in_secs,
    }))
}
