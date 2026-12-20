use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{Duration, Utc};
use serde::Serialize;
use serde_json::json;
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::blind_card::{build_blind_talent_card, CandidateRecord};
use crate::domain::first_quest::{
    get_opportunity_post_tier_label, get_opportunity_post_token_cost, UNLOCK_TALENT_TOKEN_COST,
};
use crate::domain::money::CurrencyCode;
use crate::domain::ranking::{calculate_distance_km, calculate_timezone_overlap_hours};
use crate::domain::state_machine::{
    can_cancel_opportunity_with_refund, can_cancel_shortlist, total_escrow_required_minor,
    ApplicationStatus, OpportunityStatus,
};
use crate::error::AppError;
use crate::infrastructure::db::{
    audit_repo::{append_audit_log, AuditLogInput},
    begin_financial_tx,
    repositories::{
        cancel_pending_jobs_tx, deduct_tokens_tx, employer_row_to_dto, fetch_opportunity_by_id,
        fetch_user_checkout_identity, schedule_job_tx, settle_payment_intent_tx,
        EmployerProfileRow, TokenLedgerEntryRowCompat, UserRow,
    },
};
use crate::infrastructure::payment::CheckoutRequest;
use crate::presentation::dto::{
    Application, BlindTalentCardData, ChatMessage, Conversation, CreateOpportunityRequest,
    EmployerProfile, Opportunity, TalentPublicProfile, TokenLedgerEntry, UnlockTalentRequest,
    UpdateApplicationStatusRequest, UpdateEmployerProfileRequest, UpdateOpportunityPriorityRequest,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::state::AppState;

/// Clears the "closed without agreement" flag after the employer re-engages
/// (new unlock, applicant chat, or accepted application).
async fn reopen_conversation(
    conn: &mut sqlx::PgConnection,
    conversation_id: &str,
) -> Result<(), AppError> {
    sqlx::query(
        "UPDATE conversations SET closed_at = NULL WHERE id = $1 AND closed_at IS NOT NULL",
    )
    .bind(conversation_id)
    .execute(conn)
    .await?;
    Ok(())
}

/// `(id, contract_id, last_message_preview, last_message_at, closed_at)` of an existing conversation.
type ExistingConversationRow = (
    String,
    Option<String>,
    String,
    chrono::DateTime<Utc>,
    Option<chrono::DateTime<Utc>>,
);

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EmployerProfileResponse {
    pub employer_profile: EmployerProfile,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UnlockTalentResponse {
    pub card: BlindTalentCardData,
    pub employer_profile: EmployerProfile,
    pub token_ledger: Vec<TokenLedgerEntry>,
    pub conversation: Conversation,
    pub messages: Vec<ChatMessage>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RefundUnlockNoDealResponse {
    pub employer_profile: EmployerProfile,
    pub token_ledger: Vec<TokenLedgerEntry>,
    pub conversation: Conversation,
    pub message: ChatMessage,
    pub talent_id: String,
    pub refunded_tokens: i32,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CreateOpportunityResponse {
    pub opportunity: Opportunity,
    pub employer_profile: EmployerProfile,
    pub token_ledger: Vec<TokenLedgerEntry>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ConfirmEscrowResponse {
    pub opportunity: Opportunity,
    pub employer_profile: EmployerProfile,
    pub token_ledger: Vec<TokenLedgerEntry>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snap_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub redirect_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub order_id: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CancelRefundResponse {
    pub opportunity: Opportunity,
    pub applications: Vec<Application>,
    pub refunded_minor: i64,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePriorityResponse {
    pub opportunity: Opportunity,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DeleteOpportunityResponse {
    pub deleted_id: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct OpenChatResponse {
    pub conversation: Conversation,
    pub messages: Vec<ChatMessage>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ApplicationStatusResponse {
    pub application: Application,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conversation: Option<Conversation>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub messages: Option<Vec<ChatMessage>>,
}

#[utoipa::path(
    post,
    path = "/api/employer/profile",
    request_body = UpdateEmployerProfileRequest,
    responses((status = 200, body = EmployerProfileResponse), (status = 400)),
    tag = "Employer"
)]
pub async fn update_employer_profile(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<UpdateEmployerProfileRequest>,
) -> Result<Json<EmployerProfileResponse>, AppError> {
    if req.business_name.trim().chars().count() < 2 || req.industry.trim().chars().count() < 2 {
        return Err(AppError::bad_request("Invalid business profile fields."));
    }
    let row: EmployerProfileRow = sqlx::query_as(
        r#"
        UPDATE employer_profiles
        SET business_name = $1, industry = $2, city = $3, timezone = $4
        WHERE user_id = $5
        RETURNING user_id, business_name, industry, city, country_code, timezone,
                  token_balance, is_verified, is_premium, premium_expires_at
        "#,
    )
    .bind(req.business_name.trim())
    .bind(req.industry.trim())
    .bind(req.city.trim())
    .bind(req.timezone.trim())
    .bind(&auth.user_id)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(EmployerProfileResponse {
        employer_profile: employer_row_to_dto(&row),
    }))
}

#[utoipa::path(
    post,
    path = "/api/employer/unlock-talent",
    request_body = UnlockTalentRequest,
    responses((status = 200, body = UnlockTalentResponse), (status = 402), (status = 404)),
    tag = "Employer"
)]
pub async fn unlock_talent(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<UnlockTalentRequest>,
) -> Result<Json<UnlockTalentResponse>, AppError> {
    #[derive(FromRow)]
    struct CandJoined {
        user_id: String,
        full_name: String,
        avatar_url: String,
        city: String,
        country_code: String,
        lat: f64,
        lng: f64,
        timezone: String,
        candidate_code: String,
        category: String,
        education_detail: String,
        experience_summary: String,
        has_no_formal_experience: bool,
        career_field: String,
        interests: serde_json::Value,
        top_skills: serde_json::Value,
        work_modes: serde_json::Value,
        bootcamp_history: String,
        portfolio_url: String,
        linkedin_url: String,
        headline: String,
        exp_points: i32,
        tier_level: i32,
        first_quest_completed: bool,
        profile_completion_exp_awarded: bool,
        is_verified: bool,
        is_premium: bool,
        open_to_work: bool,
        completed_gigs_count: i32,
        avatar_palette: String,
        last_active_at: chrono::DateTime<Utc>,
    }

    let cand: CandJoined = sqlx::query_as(
        r#"
        SELECT u.id AS user_id, u.full_name, u.avatar_url, u.city, u.country_code,
               u.lat, u.lng, u.timezone,
               tp.candidate_code, tp.category, tp.education_detail, tp.experience_summary,
               tp.has_no_formal_experience, tp.career_field, tp.interests, tp.top_skills,
               tp.work_modes, tp.bootcamp_history, tp.portfolio_url, tp.linkedin_url,
               tp.headline, tp.exp_points, tp.tier_level, tp.first_quest_completed,
               tp.profile_completion_exp_awarded, tp.is_verified, tp.is_premium,
               tp.open_to_work, tp.completed_gigs_count, tp.avatar_palette, tp.last_active_at
        FROM talent_profiles tp
        JOIN users u ON u.id = tp.user_id
        WHERE tp.user_id = $1
          AND tp.first_quest_completed = TRUE
          AND u.has_talent_profile = TRUE
          AND u.erased_at IS NULL
          AND tp.user_id <> $2
        "#,
    )
    .bind(req.talent_id.trim())
    .bind(&auth.user_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::not_found("Candidate not found."))?;

    let mut tx = state.db.begin().await?;
    let emp_user: UserRow = sqlx::query_as(
        r#"
        SELECT id, email_enc, password_hash, auth_provider, full_name, avatar_url,
               active_mode, has_talent_profile, has_employer_profile, easy_mode,
               country_code, city, lat, lng, timezone, preferred_currency,
               preferred_locale, theme_preference, created_at
        FROM users WHERE id = $1
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let unlock_id = format!("{}_{}", auth.user_id, cand.user_id);
    let existing_unlock: Option<String> = sqlx::query_scalar(
        "SELECT id FROM talent_unlocks WHERE employer_id = $1 AND talent_id = $2 AND refunded_at IS NULL",
    )
    .bind(&auth.user_id)
    .bind(&cand.user_id)
    .fetch_optional(&mut *tx)
    .await?;

    let has_free_access: bool = existing_unlock.is_some()
        || sqlx::query_scalar::<_, bool>(
            r#"
            SELECT EXISTS(
                SELECT 1 FROM conversations
                WHERE employer_id = $1 AND talent_id = $2 AND closed_at IS NULL
            ) OR EXISTS(
                SELECT 1 FROM applications
                WHERE employer_id = $1 AND talent_id = $2 AND status IN ('shortlisted', 'hired')
            ) OR EXISTS(
                SELECT 1 FROM escrow_contracts
                WHERE employer_id = $1 AND talent_id = $2
            )
            "#,
        )
        .bind(&auth.user_id)
        .bind(&cand.user_id)
        .fetch_one(&mut *tx)
        .await?;

    if !cand.open_to_work && !has_free_access {
        return Err(AppError::conflict(
            "Talenta ini sedang menonaktifkan status Open to Work dan tidak menerima undangan baru.",
        ));
    }

    let now = Utc::now();
    if !has_free_access {
        deduct_tokens_tx(
            &mut tx,
            &auth.user_id,
            UNLOCK_TALENT_TOKEN_COST,
            &format!("Unlock Talent {}", cand.candidate_code),
            &cand.user_id,
            "Insufficient Tokens. Purchase a Token Pack to continue.".to_string(),
        )
        .await?;

        sqlx::query(
            r#"
            INSERT INTO talent_unlocks (id, employer_id, talent_id, tokens_spent, talent_replied, created_at)
            VALUES ($1, $2, $3, $4, false, $5)
            ON CONFLICT (employer_id, talent_id) DO UPDATE SET refunded_at = NULL, created_at = $5
            "#,
        )
        .bind(&unlock_id)
        .bind(&auth.user_id)
        .bind(&cand.user_id)
        .bind(UNLOCK_TALENT_TOKEN_COST)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        schedule_job_tx(
            &mut tx,
            "auto_refund_unlock_token",
            &unlock_id,
            now + Duration::hours(48),
        )
        .await?;
    }

    let emp_row: EmployerProfileRow = sqlx::query_as(
        r#"
        SELECT user_id, business_name, industry, city, country_code, timezone,
               token_balance, is_verified, is_premium, premium_expires_at
        FROM employer_profiles WHERE user_id = $1
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let conv_id = format!("conv_{}_{}", auth.user_id, cand.user_id);
    let existing_conv: Option<ExistingConversationRow> = sqlx::query_as(
        "SELECT id, contract_id, last_message_preview, last_message_at, closed_at FROM conversations WHERE employer_id = $1 AND talent_id = $2 LIMIT 1",
    )
    .bind(&auth.user_id)
    .bind(&cand.user_id)
    .fetch_optional(&mut *tx)
    .await?;

    let conversation = if let Some((cid, contract_id, preview, last_at, closed_at)) = existing_conv
    {
        if closed_at.is_some() {
            reopen_conversation(&mut tx, &cid).await?;
        }
        Conversation {
            id: cid,
            employer_id: auth.user_id.clone(),
            business_name: emp_row.business_name.clone(),
            talent_id: cand.user_id.clone(),
            talent_name: cand.full_name.clone(),
            talent_avatar_url: cand.avatar_url.clone(),
            talent_candidate_code: cand.candidate_code.clone(),
            contract_id,
            last_message_preview: preview,
            last_message_at: last_at.to_rfc3339(),
            closed_at: None,
        }
    } else {
        let preview =
            "Identitas terbuka. Mulai diskusi ruang lingkup atau undang ke proyek Escrow.";
        sqlx::query(
            "INSERT INTO conversations (id, employer_id, talent_id, last_message_preview, last_message_at, created_at) VALUES ($1, $2, $3, $4, $5, $5)",
        )
        .bind(&conv_id)
        .bind(&auth.user_id)
        .bind(&cand.user_id)
        .bind(preview)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        let welcome = format!(
            "Halo {}! Profil kandidat telah terbuka. Silakan kirim detail proyek, jadwal, atau undangan proyek Anda di sini. Jika kandidat tidak merespons dalam 2×24 jam atau tidak terjadi kesepakatan kerja sebelum Escrow dibuat, 1 Token dapat dikembalikan otomatis (Auto-Refund).",
            emp_row.business_name
        );
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(&msg_id)
        .bind(&conv_id)
        .bind("system")
        .bind("Sistem TiMu")
        .bind(&welcome)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        Conversation {
            id: conv_id.clone(),
            employer_id: auth.user_id.clone(),
            business_name: emp_row.business_name.clone(),
            talent_id: cand.user_id.clone(),
            talent_name: cand.full_name.clone(),
            talent_avatar_url: cand.avatar_url.clone(),
            talent_candidate_code: cand.candidate_code.clone(),
            contract_id: None,
            last_message_preview: preview.to_string(),
            last_message_at: now.to_rfc3339(),
            closed_at: None,
        }
    };

    #[derive(FromRow)]
    struct MsgRow {
        id: String,
        conversation_id: String,
        sender_id: String,
        sender_name: String,
        body: String,
        attachment_url: Option<String>,
        read_at: Option<chrono::DateTime<Utc>>,
        created_at: chrono::DateTime<Utc>,
    }

    let msgs: Vec<ChatMessage> = sqlx::query_as::<_, MsgRow>(
        "SELECT id, conversation_id, sender_id, sender_name, body, attachment_url, read_at, created_at FROM chat_messages WHERE conversation_id = $1 ORDER BY created_at ASC",
    )
    .bind(&conversation.id)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(|m| ChatMessage {
        id: m.id,
        conversation_id: m.conversation_id,
        sender_id: m.sender_id,
        sender_name: m.sender_name,
        body: m.body,
        attachment_url: m.attachment_url,
        shared_contact_payload: None,
        read_at: m.read_at.map(|t| t.to_rfc3339()),
        created_at: m.created_at.to_rfc3339(),
    })
    .collect();

    let token_ledger: Vec<TokenLedgerEntry> = sqlx::query_as::<_, TokenLedgerEntryRowCompat>(
        "SELECT id, employer_id, delta, reason, reference_id, created_at FROM token_ledger WHERE employer_id = $1 ORDER BY created_at DESC",
    )
    .bind(&auth.user_id)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(Into::into)
    .collect();

    tx.commit().await?;

    let dist = calculate_distance_km(emp_user.lat, emp_user.lng, cand.lat, cand.lng);
    let tz_overlap = calculate_timezone_overlap_hours(&emp_row.timezone, &cand.timezone);
    let rec = CandidateRecord {
        public_profile: TalentPublicProfile {
            user_id: cand.user_id.clone(),
            candidate_code: cand.candidate_code,
            category: cand.category,
            education_detail: cand.education_detail,
            experience_summary: cand.experience_summary,
            has_no_formal_experience: cand.has_no_formal_experience,
            career_field: cand.career_field,
            interests: serde_json::from_value(cand.interests).unwrap_or_default(),
            top_skills: serde_json::from_value(cand.top_skills).unwrap_or_default(),
            work_modes: serde_json::from_value(cand.work_modes).unwrap_or_default(),
            bootcamp_history: cand.bootcamp_history,
            portfolio_url: cand.portfolio_url,
            linkedin_url: cand.linkedin_url,
            city: cand.city,
            country_code: cand.country_code,
            lat: cand.lat,
            lng: cand.lng,
            timezone: cand.timezone,
            exp_points: cand.exp_points,
            tier_level: cand.tier_level,
            first_quest_completed: cand.first_quest_completed,
            profile_completion_exp_awarded: Some(cand.profile_completion_exp_awarded),
            is_verified: cand.is_verified,
            is_premium: cand.is_premium,
            open_to_work: cand.open_to_work,
            completed_gigs_count: cand.completed_gigs_count,
            avatar_palette: cand.avatar_palette,
            last_active_at: Some(cand.last_active_at.to_rfc3339()),
        },
        full_name: cand.full_name,
        avatar_url: cand.avatar_url,
        headline: cand.headline,
    };

    let card = build_blind_talent_card(
        &rec,
        true,
        Some(dist),
        Some(tz_overlap),
        Some(conversation.id.clone()),
    );

    Ok(Json(UnlockTalentResponse {
        card,
        employer_profile: employer_row_to_dto(&emp_row),
        token_ledger,
        conversation,
        messages: msgs,
    }))
}

#[utoipa::path(
    post,
    path = "/api/conversations/{id}/refund-unlock-no-deal",
    params(("id" = String, Path, description = "Conversation ID")),
    responses((status = 200, body = RefundUnlockNoDealResponse), (status = 403), (status = 404), (status = 409)),
    tag = "Employer"
)]
pub async fn refund_unlock_no_deal(
    auth: AuthContext,
    Path(conv_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<RefundUnlockNoDealResponse>, AppError> {
    #[derive(FromRow)]
    struct ConvJoined {
        id: String,
        employer_id: String,
        business_name: String,
        talent_id: String,
        talent_name: String,
        talent_avatar_url: String,
        talent_candidate_code: String,
        contract_id: Option<String>,
    }

    #[derive(FromRow)]
    struct UnlockRow {
        id: String,
        tokens_spent: i32,
        refunded_at: Option<chrono::DateTime<Utc>>,
        created_at: chrono::DateTime<Utc>,
    }

    let mut tx = begin_financial_tx(&state.db).await?;
    let conv: ConvJoined = sqlx::query_as(
        r#"
        SELECT c.id, c.employer_id, ep.business_name, c.talent_id,
               tu.full_name AS talent_name, tu.avatar_url AS talent_avatar_url,
               tp.candidate_code AS talent_candidate_code, c.contract_id
        FROM conversations c
        JOIN employer_profiles ep ON ep.user_id = c.employer_id
        JOIN users tu ON tu.id = c.talent_id
        JOIN talent_profiles tp ON tp.user_id = c.talent_id
        WHERE c.id = $1 FOR UPDATE OF c
        "#,
    )
    .bind(&conv_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Percakapan tidak ditemukan."))?;

    if conv.employer_id != auth.user_id {
        return Err(AppError::forbidden(
            "Hanya UMKM pemilik sesi buka kontak yang dapat mengajukan Auto-Refund Token.",
        ));
    }

    if conv.contract_id.is_some() {
        return Err(AppError::conflict(
            "Kontrak Escrow sudah berjalan pada percakapan ini sehingga Token buka kontak tidak dapat dikembalikan.",
        ));
    }

    let unlock: Option<UnlockRow> = sqlx::query_as(
        r#"
        SELECT id, tokens_spent, refunded_at, created_at
        FROM talent_unlocks
        WHERE employer_id = $1 AND talent_id = $2
        FOR UPDATE
        "#,
    )
    .bind(&conv.employer_id)
    .bind(&conv.talent_id)
    .fetch_optional(&mut *tx)
    .await?;

    // Free chat opened by "ACC Pelamar" has no token unlock to refund. "Tidak
    // Sepakat" there simply closes the shortlisted application(s) with no token
    // movement.
    let Some(unlock) = unlock else {
        let active_contracts: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM escrow_contracts WHERE employer_id = $1 AND talent_id = $2 AND escrow_status NOT IN ('refunded','cancelled')",
        )
        .bind(&conv.employer_id)
        .bind(&conv.talent_id)
        .fetch_one(&mut *tx)
        .await?;
        if active_contracts > 0 {
            return Err(AppError::conflict(
                "Kesepakatan kontrak Escrow sudah terbentuk dengan kandidat ini sehingga tidak dapat ditandai tidak sepakat.",
            ));
        }

        let mutual_shared: Option<String> = sqlx::query_scalar(
            "SELECT status FROM conversation_contact_consents WHERE conversation_id = $1 AND status = 'mutual_active'",
        )
        .bind(&conv.id)
        .fetch_optional(&mut *tx)
        .await?;
        if mutual_shared.is_some() {
            return Err(AppError::conflict(
                "Kontak WhatsApp/telepon sudah saling dibagikan bersama kandidat ini sehingga tidak dapat ditandai tidak sepakat.",
            ));
        }

        let closed = sqlx::query(
            "UPDATE applications SET status = 'closed' WHERE employer_id = $1 AND talent_id = $2 AND status = 'shortlisted'",
        )
        .bind(&conv.employer_id)
        .bind(&conv.talent_id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
        if closed == 0 {
            return Err(AppError::not_found(
                "Tidak ada lamaran shortlist atau transaksi Token aktif untuk kandidat ini.",
            ));
        }

        let now = Utc::now();
        let sys_msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        let sys_body =
            "Diskusi ditutup tanpa kesepakatan kerja. Lamaran ditandai selesai. Tidak ada Token yang terpotong atau dikembalikan karena chat ini gratis."
                .to_string();
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'Sistem TiMu', $3, $4)",
        )
        .bind(&sys_msg_id)
        .bind(&conv.id)
        .bind(&sys_body)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let preview = "Diskusi ditutup tanpa kesepakatan kerja.";
        sqlx::query(
            "UPDATE conversations SET last_message_preview = $1, last_message_at = $2, closed_at = $2 WHERE id = $3",
        )
        .bind(preview)
        .bind(now)
        .bind(&conv.id)
        .execute(&mut *tx)
        .await?;

        append_audit_log(
            &mut tx,
            AuditLogInput {
                actor_user_id: Some(&auth.user_id),
                actor_role: Some("employer"),
                entity_type: "conversation",
                entity_id: &conv.id,
                action: "NO_DEAL_FREE_CHAT",
                before_state: Some(json!({ "applicationStatus": "shortlisted" })),
                after_state: json!({
                    "applicationStatus": "closed",
                    "closedApplications": closed,
                    "employerId": conv.employer_id,
                    "talentId": conv.talent_id
                }),
            },
        )
        .await?;

        let emp_row: EmployerProfileRow = sqlx::query_as(
            "SELECT user_id, business_name, industry, city, country_code, timezone, token_balance, is_verified, is_premium, premium_expires_at FROM employer_profiles WHERE user_id = $1",
        )
        .bind(&conv.employer_id)
        .fetch_one(&mut *tx)
        .await?;

        let token_ledger: Vec<TokenLedgerEntry> = sqlx::query_as::<_, TokenLedgerEntryRowCompat>(
            "SELECT id, employer_id, delta, reason, reference_id, created_at FROM token_ledger WHERE employer_id = $1 ORDER BY created_at DESC",
        )
        .bind(&conv.employer_id)
        .fetch_all(&mut *tx)
        .await?
        .into_iter()
        .map(Into::into)
        .collect();

        tx.commit().await?;

        let message = ChatMessage {
            id: sys_msg_id,
            conversation_id: conv.id.clone(),
            sender_id: "system".to_string(),
            sender_name: "Sistem TiMu".to_string(),
            body: sys_body,
            attachment_url: None,
            shared_contact_payload: None,
            read_at: None,
            created_at: now.to_rfc3339(),
        };

        let conversation = Conversation {
            id: conv.id.clone(),
            employer_id: conv.employer_id,
            business_name: conv.business_name,
            talent_id: conv.talent_id.clone(),
            talent_name: conv.talent_name,
            talent_avatar_url: conv.talent_avatar_url,
            talent_candidate_code: conv.talent_candidate_code,
            contract_id: None,
            last_message_preview: preview.to_string(),
            last_message_at: now.to_rfc3339(),
            closed_at: Some(now.to_rfc3339()),
        };

        state
            .ws_broker
            .broadcast_room(
                &conversation.id,
                json!({
                    "type": "message:created",
                    "message": &message,
                })
                .to_string(),
            )
            .await;

        return Ok(Json(RefundUnlockNoDealResponse {
            employer_profile: employer_row_to_dto(&emp_row),
            token_ledger,
            conversation,
            message,
            talent_id: conv.talent_id,
            refunded_tokens: 0,
        }));
    };

    if unlock.refunded_at.is_some() {
        return Err(AppError::conflict(
            "Token buka kontak untuk kandidat ini sudah pernah dikembalikan (Auto-Refund).",
        ));
    }

    let now = Utc::now();
    if unlock.created_at < now - Duration::days(7) {
        return Err(AppError::conflict(
            "Batas waktu pengajuan Auto-Refund tanpa kesepakatan (7 hari sejak buka kontak) telah berakhir.",
        ));
    }

    let active_contracts: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM escrow_contracts WHERE employer_id = $1 AND talent_id = $2 AND created_at >= $3",
    )
    .bind(&conv.employer_id)
    .bind(&conv.talent_id)
    .bind(unlock.created_at)
    .fetch_one(&mut *tx)
    .await?;

    if active_contracts > 0 {
        return Err(AppError::conflict(
            "Kesepakatan kontrak Escrow sudah terbentuk dengan kandidat ini sehingga Auto-Refund tidak berlaku.",
        ));
    }

    let mutual_contact_shared: Option<String> = sqlx::query_scalar(
        "SELECT status FROM conversation_contact_consents WHERE conversation_id = $1 AND status = 'mutual_active'",
    )
    .bind(&conv.id)
    .fetch_optional(&mut *tx)
    .await?;

    if mutual_contact_shared.is_some() {
        return Err(AppError::conflict(
            "Kontak WhatsApp/telepon sudah saling dibagikan bersama kandidat ini sehingga Auto-Refund tidak berlaku.",
        ));
    }

    sqlx::query("UPDATE talent_unlocks SET refunded_at = $1 WHERE id = $2")
        .bind(now)
        .bind(&unlock.id)
        .execute(&mut *tx)
        .await?;

    cancel_pending_jobs_tx(&mut tx, "auto_refund_unlock_token", &unlock.id).await?;

    let emp_row: EmployerProfileRow = sqlx::query_as(
        r#"
        UPDATE employer_profiles
        SET token_balance = token_balance + $1
        WHERE user_id = $2
        RETURNING user_id, business_name, industry, city, country_code, timezone,
                  token_balance, is_verified, is_premium, premium_expires_at
        "#,
    )
    .bind(unlock.tokens_spent)
    .bind(&conv.employer_id)
    .fetch_one(&mut *tx)
    .await?;

    let ledger_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let reason = format!(
        "Auto-Refund {} Token · Tidak terjadi kesepakatan ({})",
        unlock.tokens_spent, conv.talent_candidate_code
    );
    sqlx::query(
        "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(&ledger_id)
    .bind(&conv.employer_id)
    .bind(unlock.tokens_spent)
    .bind(&reason)
    .bind(&conv.talent_id)
    .execute(&mut *tx)
    .await?;

    let sys_msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let sys_body = format!(
        "Diskusi ditutup tanpa kesepakatan kerja. Sistem mengembalikan {} Token secara otomatis ke saldo UMKM (Auto-Refund Token).",
        unlock.tokens_spent
    );
    sqlx::query(
        "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'Sistem TiMu', $3, $4)",
    )
    .bind(&sys_msg_id)
    .bind(&conv.id)
    .bind(&sys_body)
    .bind(now)
    .execute(&mut *tx)
    .await?;

    let preview = "Auto-Refund 1 Token (tidak terjadi kesepakatan kerja).";
    sqlx::query(
        "UPDATE conversations SET last_message_preview = $1, last_message_at = $2, closed_at = $2 WHERE id = $3",
    )
    .bind(preview)
    .bind(now)
    .bind(&conv.id)
    .execute(&mut *tx)
    .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("employer"),
            entity_type: "talent_unlock",
            entity_id: &unlock.id,
            action: "AUTO_REFUND_UNLOCK_NO_DEAL",
            before_state: Some(json!({ "conversationId": conv.id, "refunded": false })),
            after_state: json!({
                "refundedTokens": unlock.tokens_spent,
                "employerId": conv.employer_id,
                "talentId": conv.talent_id
            }),
        },
    )
    .await?;

    let token_ledger: Vec<TokenLedgerEntry> = sqlx::query_as::<_, TokenLedgerEntryRowCompat>(
        "SELECT id, employer_id, delta, reason, reference_id, created_at FROM token_ledger WHERE employer_id = $1 ORDER BY created_at DESC",
    )
    .bind(&conv.employer_id)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(Into::into)
    .collect();

    tx.commit().await?;

    let message = ChatMessage {
        id: sys_msg_id,
        conversation_id: conv.id.clone(),
        sender_id: "system".to_string(),
        sender_name: "Sistem TiMu".to_string(),
        body: sys_body,
        attachment_url: None,
        shared_contact_payload: None,
        read_at: None,
        created_at: now.to_rfc3339(),
    };

    let conversation = Conversation {
        id: conv.id.clone(),
        employer_id: conv.employer_id,
        business_name: conv.business_name,
        talent_id: conv.talent_id.clone(),
        talent_name: conv.talent_name,
        talent_avatar_url: conv.talent_avatar_url,
        talent_candidate_code: conv.talent_candidate_code,
        contract_id: None,
        last_message_preview: preview.to_string(),
        last_message_at: now.to_rfc3339(),
        closed_at: Some(now.to_rfc3339()),
    };

    state
        .ws_broker
        .broadcast_room(
            &conversation.id,
            json!({
                "type": "message:created",
                "message": &message,
            })
            .to_string(),
        )
        .await;

    Ok(Json(RefundUnlockNoDealResponse {
        employer_profile: employer_row_to_dto(&emp_row),
        token_ledger,
        conversation,
        message,
        talent_id: conv.talent_id,
        refunded_tokens: unlock.tokens_spent,
    }))
}

#[utoipa::path(
    post,
    path = "/api/employer/opportunities",
    request_body = CreateOpportunityRequest,
    responses((status = 201, body = CreateOpportunityResponse), (status = 400)),
    tag = "Employer"
)]
pub async fn create_opportunity(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<CreateOpportunityRequest>,
) -> Result<(StatusCode, Json<CreateOpportunityResponse>), AppError> {
    if !["escrow_gig", "part_time", "full_time"].contains(&req.opportunity_type.as_str()) {
        return Err(AppError::bad_request("Tipe peluang tidak valid."));
    }
    if !["remote", "onsite", "hybrid"].contains(&req.work_mode.as_str()) {
        return Err(AppError::bad_request("Mode kerja tidak valid."));
    }
    if req.title.trim().chars().count() < 4
        || req.description.trim().chars().count() < 10
        || req.deliverable_scope.trim().chars().count() < 5
    {
        return Err(AppError::bad_request("Detail proyek belum lengkap."));
    }
    let currency = CurrencyCode::from_str_code(&req.currency)
        .ok_or_else(|| AppError::bad_request("Mata uang tidak valid."))?;
    if req.budget_minor <= 0 {
        return Err(AppError::bad_request("Anggaran harus lebih besar dari 0."));
    }
    let is_passive_job_board = matches!(req.opportunity_type.as_str(), "part_time" | "full_time");
    let quota_total = if is_passive_job_board {
        1
    } else {
        req.quota_total.unwrap_or(1).clamp(1, 20)
    };
    let token_cost = get_opportunity_post_token_cost(&req.opportunity_type, quota_total);

    let user_row: UserRow = sqlx::query_as(
        r#"
        SELECT id, email_enc, password_hash, auth_provider, full_name, avatar_url,
               active_mode, has_talent_profile, has_employer_profile, easy_mode,
               country_code, city, lat, lng, timezone, preferred_currency,
               preferred_locale, theme_preference, created_at
        FROM users WHERE id = $1
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&state.db)
    .await?;

    let emp_row: EmployerProfileRow = sqlx::query_as(
        r#"
        SELECT user_id, business_name, industry, city, country_code, timezone,
               token_balance, is_verified, is_premium, premium_expires_at
        FROM employer_profiles WHERE user_id = $1
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&state.db)
    .await?;

    let opp_id = format!("opp_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let now = Utc::now();

    let mut emp_out = emp_row;
    let is_priority = req.is_priority.unwrap_or(false) || emp_out.is_premium;
    if is_passive_job_board {
        let mut tx = begin_financial_tx(&state.db).await?;
        let tier_label = get_opportunity_post_tier_label(&req.opportunity_type, quota_total);
        deduct_tokens_tx(
            &mut tx,
            &auth.user_id,
            token_cost,
            &format!("Papan Lowongan Pasif ({tier_label}): {}", req.title.trim()),
            &opp_id,
            format!(
                "Saldo Token tidak mencukupi. Dibutuhkan {token_cost} Token untuk menayangkan lowongan pasif."
            ),
        )
        .await?;

        sqlx::query(
            r#"
            INSERT INTO opportunities (
                id, employer_id, opportunity_type, title, description, deliverable_scope,
                career_field, work_mode, city, lat, lng, timezone, budget_minor, currency,
                deadline, quota_total, quota_filled, is_priority, status, publish_token_cost,
                created_at, updated_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6,
                $7, $8, $9, $10, $11, $12, $13, $14,
                $15, $16, 0, $17, 'open', $18,
                $19, $19
            )
            "#,
        )
        .bind(&opp_id)
        .bind(&auth.user_id)
        .bind(&req.opportunity_type)
        .bind(req.title.trim())
        .bind(req.description.trim())
        .bind(req.deliverable_scope.trim())
        .bind(req.career_field.trim())
        .bind(&req.work_mode)
        .bind(req.city.trim())
        .bind(user_row.lat)
        .bind(user_row.lng)
        .bind(req.timezone.trim())
        .bind(req.budget_minor)
        .bind(currency.as_str())
        .bind(req.deadline.trim())
        .bind(quota_total)
        .bind(is_priority)
        .bind(token_cost)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        append_audit_log(
            &mut tx,
            AuditLogInput {
                actor_user_id: Some(&auth.user_id),
                actor_role: Some("employer"),
                entity_type: "opportunity",
                entity_id: &opp_id,
                action: "PUBLISH_PASSIVE_JOB_BOARD",
                before_state: None,
                after_state: json!({
                    "opportunityType": req.opportunity_type,
                    "status": "open",
                    "escrowEnabled": false,
                    "tokenCost": token_cost
                }),
            },
        )
        .await?;

        emp_out = sqlx::query_as(
            r#"
            SELECT user_id, business_name, industry, city, country_code, timezone,
                   token_balance, is_verified, is_premium, premium_expires_at
            FROM employer_profiles WHERE user_id = $1
            "#,
        )
        .bind(&auth.user_id)
        .fetch_one(&mut *tx)
        .await?;

        tx.commit().await?;
    } else {
        sqlx::query(
            r#"
            INSERT INTO opportunities (
                id, employer_id, opportunity_type, title, description, deliverable_scope,
                career_field, work_mode, city, lat, lng, timezone, budget_minor, currency,
                deadline, quota_total, quota_filled, is_priority, status, publish_token_cost,
                created_at, updated_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6,
                $7, $8, $9, $10, $11, $12, $13, $14,
                $15, $16, 0, $17, 'pending_payment', $18,
                $19, $19
            )
            "#,
        )
        .bind(&opp_id)
        .bind(&auth.user_id)
        .bind(&req.opportunity_type)
        .bind(req.title.trim())
        .bind(req.description.trim())
        .bind(req.deliverable_scope.trim())
        .bind(req.career_field.trim())
        .bind(&req.work_mode)
        .bind(req.city.trim())
        .bind(user_row.lat)
        .bind(user_row.lng)
        .bind(req.timezone.trim())
        .bind(req.budget_minor)
        .bind(currency.as_str())
        .bind(req.deadline.trim())
        .bind(quota_total)
        .bind(is_priority)
        .bind(token_cost)
        .bind(now)
        .execute(&state.db)
        .await?;
    }

    let opportunity = fetch_opportunity_by_id(&state.db, &opp_id).await?;
    let token_ledger: Vec<TokenLedgerEntry> = sqlx::query_as::<_, TokenLedgerEntryRowCompat>(
        "SELECT id, employer_id, delta, reason, reference_id, created_at FROM token_ledger WHERE employer_id = $1 ORDER BY created_at DESC",
    )
    .bind(&auth.user_id)
    .fetch_all(&state.db)
    .await?
    .into_iter()
    .map(Into::into)
    .collect();

    Ok((
        StatusCode::CREATED,
        Json(CreateOpportunityResponse {
            opportunity,
            employer_profile: employer_row_to_dto(&emp_out),
            token_ledger,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/employer/opportunities/{id}/confirm-escrow",
    params(("id" = String, Path, description = "Opportunity ID")),
    responses((status = 200, body = ConfirmEscrowResponse), (status = 402), (status = 404), (status = 409)),
    tag = "Employer"
)]
pub async fn confirm_opportunity_escrow(
    auth: AuthContext,
    Path(opp_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<ConfirmEscrowResponse>, AppError> {
    let mut tx = state.db.begin().await?;

    #[derive(FromRow)]
    struct OppLock {
        id: String,
        employer_id: String,
        opportunity_type: String,
        quota_total: i32,
        budget_minor: i64,
        currency: String,
        title: String,
        status: String,
    }

    let opp: OppLock = sqlx::query_as(
        "SELECT id, employer_id, opportunity_type, quota_total, budget_minor, currency, title, status FROM opportunities WHERE id = $1 FOR UPDATE",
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
            "Lowongan part-time dan full-time ditayangkan sebagai papan lowongan pasif tanpa sistem Escrow (Permenaker 39/2016).",
        ));
    }
    if opp.status != "pending_payment" {
        return Err(AppError::conflict("Escrow untuk proyek ini sudah dibayar."));
    }

    let required_tokens = get_opportunity_post_token_cost(&opp.opportunity_type, opp.quota_total);
    let tier_label = get_opportunity_post_tier_label(&opp.opportunity_type, opp.quota_total);

    let emp_before: EmployerProfileRow = sqlx::query_as(
        "SELECT user_id, business_name, industry, city, country_code, timezone, token_balance, is_verified, is_premium, premium_expires_at FROM employer_profiles WHERE user_id = $1 FOR UPDATE",
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    if emp_before.token_balance < required_tokens {
        return Err(AppError::insufficient_tokens(
            format!(
                "Saldo Token tidak mencukupi. Dibutuhkan {required_tokens} Token untuk menayangkan {tier_label} (saldo saat ini: {} Token).",
                emp_before.token_balance
            ),
            Some(required_tokens),
        ));
    }

    let total_escrow_minor = total_escrow_required_minor(opp.budget_minor, opp.quota_total)
        .ok_or_else(|| {
            AppError::unprocessable(
                "TOTAL_ESCROW_OVERFLOW",
                "Nilai Escrow proyek terlalu besar.",
            )
        })?;

    // Reuse a checkout that is already waiting for payment. This is what makes a
    // second tab, retry, or distinct idempotency key harmless.
    #[derive(FromRow)]
    struct PendingIntent {
        id: String,
        amount_minor: i64,
        snap_token: Option<String>,
        redirect_url: Option<String>,
    }
    let existing: Option<PendingIntent> = sqlx::query_as(
        r#"
        SELECT id, amount_minor, snap_token, redirect_url
        FROM payment_intents
        WHERE purpose = 'escrow_opportunity' AND reference_id = $1 AND status = 'pending'
        ORDER BY created_at DESC
        LIMIT 1
        "#,
    )
    .bind(&opp.id)
    .fetch_optional(&mut *tx)
    .await?;

    // A pending checkout created before multi-quota billing may only cover the
    // single-unit budget. Expire it so the employer is charged the correct total.
    let existing = match existing {
        Some(intent) if intent.amount_minor == total_escrow_minor => Some(intent),
        Some(_) => {
            sqlx::query(
                "UPDATE payment_intents SET status = 'expired', updated_at = NOW() WHERE purpose = 'escrow_opportunity' AND reference_id = $1 AND status = 'pending'",
            )
            .bind(&opp.id)
            .execute(&mut *tx)
            .await?;
            None
        }
        None => None,
    };

    let (order_id, snap_token, redirect_url) = match existing {
        Some(intent) => (intent.id, intent.snap_token, intent.redirect_url),
        None => {
            let order_id = format!(
                "TIMU-ESC-{}-{}",
                opp.id,
                &Uuid::new_v4().simple().to_string()[..8]
            );
            let (full_name, customer_email) =
                fetch_user_checkout_identity(&state.db, &state.pii_cipher, &auth.user_id).await?;
            let customer_name = if emp_before.business_name.trim().is_empty() {
                full_name
            } else {
                emp_before.business_name.clone()
            };
            let currency = CurrencyCode::from_str_code(&opp.currency).unwrap_or(CurrencyCode::IDR);
            let provider = state.payments.resolve(currency)?;
            let checkout = provider
                .create_checkout(CheckoutRequest {
                    order_id: order_id.clone(),
                    amount_minor: total_escrow_minor,
                    currency,
                    description: format!("Escrow Proyek: {}", opp.title),
                    customer_name,
                    customer_email,
                })
                .await?;

            sqlx::query(
                r#"
                INSERT INTO payment_intents (
                    id, user_id, purpose, reference_id, provider, amount_minor, currency,
                    status, snap_token, redirect_url, payment_type
                ) VALUES ($1, $2, 'escrow_opportunity', $3, $4, $5, $6, 'pending', $7, $8, $9)
                "#,
            )
            .bind(&order_id)
            .bind(&auth.user_id)
            .bind(&opp.id)
            .bind(&checkout.provider_name)
            .bind(total_escrow_minor)
            .bind(currency.as_str())
            .bind(&checkout.snap_token)
            .bind(&checkout.redirect_url)
            .bind(&checkout.payment_type)
            .execute(&mut *tx)
            .await?;

            // Auto-settle only for synchronous sandbox simulator; AsyncSnap (both Midtrans Sandbox & Production) settles via webhook/status poll.
            if checkout.status != "pending" {
                settle_payment_intent_tx(
                    &mut tx,
                    &order_id,
                    None,
                    Some("sandbox_auto_captured"),
                    None,
                )
                .await?;
            }

            (order_id, checkout.snap_token, checkout.redirect_url)
        }
    };

    let emp_after: EmployerProfileRow = sqlx::query_as(
        "SELECT user_id, business_name, industry, city, country_code, timezone, token_balance, is_verified, is_premium, premium_expires_at FROM employer_profiles WHERE user_id = $1",
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let token_ledger: Vec<TokenLedgerEntry> = sqlx::query_as::<_, TokenLedgerEntryRowCompat>(
        "SELECT id, employer_id, delta, reason, reference_id, created_at FROM token_ledger WHERE employer_id = $1 ORDER BY created_at DESC",
    )
    .bind(&auth.user_id)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(Into::into)
    .collect();

    tx.commit().await?;

    let updated_opp = fetch_opportunity_by_id(&state.db, &opp.id).await?;
    Ok(Json(ConfirmEscrowResponse {
        opportunity: updated_opp,
        employer_profile: employer_row_to_dto(&emp_after),
        token_ledger,
        snap_token,
        redirect_url,
        order_id: Some(order_id),
    }))
}

#[utoipa::path(
    post,
    path = "/api/employer/opportunities/{id}/cancel-refund",
    params(("id" = String, Path, description = "Opportunity ID")),
    responses((status = 200, body = CancelRefundResponse), (status = 404), (status = 409)),
    tag = "Employer"
)]
pub async fn cancel_opportunity_refund(
    auth: AuthContext,
    Path(opp_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<CancelRefundResponse>, AppError> {
    let mut tx = state.db.begin().await?;

    #[derive(FromRow)]
    struct OppLock {
        id: String,
        employer_id: String,
        status: String,
        quota_filled: i32,
        budget_minor: i64,
        escrow_funded_minor: Option<i64>,
    }

    let opp: OppLock = sqlx::query_as(
        "SELECT id, employer_id, status, quota_filled, budget_minor, escrow_funded_minor FROM opportunities WHERE id = $1 FOR UPDATE",
    )
    .bind(&opp_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Proyek tidak ditemukan."))?;

    if opp.employer_id != auth.user_id {
        return Err(AppError::forbidden("Tidak memiliki akses ke proyek ini."));
    }

    let opp_status = OpportunityStatus::from_str_status(&opp.status)
        .ok_or_else(|| AppError::internal("Invalid opportunity status"))?;
    if !can_cancel_opportunity_with_refund(opp_status, opp.quota_filled) {
        return Err(AppError::conflict(
            "Proyek yang sudah memiliki talenta aktif tidak dapat dibatalkan langsung.",
        ));
    }

    let was_paid = opp.status == "open" && opp.escrow_funded_minor.unwrap_or(0) > 0;
    let refunded_minor = if was_paid {
        opp.escrow_funded_minor.unwrap_or(opp.budget_minor)
    } else {
        0
    };

    sqlx::query("UPDATE opportunities SET status = 'closed', updated_at = NOW() WHERE id = $1")
        .bind(&opp.id)
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "UPDATE applications SET status = 'closed' WHERE opportunity_id = $1 AND status != 'hired'",
    )
    .bind(&opp.id)
    .execute(&mut *tx)
    .await?;

    cancel_pending_jobs_tx(&mut tx, "auto_refund_open_project", &opp.id).await?;

    sqlx::query(
        "UPDATE payment_intents SET status = 'expired', updated_at = NOW() WHERE purpose = 'escrow_opportunity' AND reference_id = $1 AND status = 'pending'",
    )
    .bind(&opp.id)
    .execute(&mut *tx)
    .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("employer"),
            entity_type: "opportunity",
            entity_id: &opp.id,
            action: "CANCEL_WITH_REFUND",
            before_state: Some(json!({ "status": opp.status })),
            after_state: json!({ "status": "closed", "refundedMinor": refunded_minor }),
        },
    )
    .await?;

    tx.commit().await?;

    let updated_opp = fetch_opportunity_by_id(&state.db, &opp_id).await?;
    let applications = fetch_user_applications(&state.db, &auth.user_id).await?;

    Ok(Json(CancelRefundResponse {
        opportunity: updated_opp,
        applications,
        refunded_minor,
    }))
}

#[utoipa::path(
    patch,
    path = "/api/employer/opportunities/{id}/priority",
    params(("id" = String, Path, description = "Opportunity ID")),
    request_body = UpdateOpportunityPriorityRequest,
    responses((status = 200, body = UpdatePriorityResponse), (status = 403), (status = 404)),
    tag = "Employer"
)]
pub async fn update_opportunity_priority(
    auth: AuthContext,
    Path(opp_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<UpdateOpportunityPriorityRequest>,
) -> Result<Json<UpdatePriorityResponse>, AppError> {
    let mut tx = begin_financial_tx(&state.db).await?;

    #[derive(FromRow)]
    struct OppPriorityLock {
        id: String,
        employer_id: String,
        is_priority: bool,
    }

    let opp: OppPriorityLock = sqlx::query_as(
        "SELECT id, employer_id, is_priority FROM opportunities WHERE id = $1 FOR UPDATE",
    )
    .bind(&opp_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Proyek tidak ditemukan."))?;

    if opp.employer_id != auth.user_id {
        return Err(AppError::forbidden("Tidak memiliki akses ke proyek ini."));
    }

    sqlx::query("UPDATE opportunities SET is_priority = $1, updated_at = NOW() WHERE id = $2")
        .bind(req.is_priority)
        .bind(&opp.id)
        .execute(&mut *tx)
        .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("employer"),
            entity_type: "opportunity",
            entity_id: &opp.id,
            action: "UPDATE_OPPORTUNITY_PRIORITY",
            before_state: Some(json!({ "isPriority": opp.is_priority })),
            after_state: json!({ "isPriority": req.is_priority }),
        },
    )
    .await?;

    tx.commit().await?;

    let updated_opp = fetch_opportunity_by_id(&state.db, &opp_id).await?;
    Ok(Json(UpdatePriorityResponse {
        opportunity: updated_opp,
    }))
}

#[utoipa::path(
    delete,
    path = "/api/employer/opportunities/{id}",
    params(("id" = String, Path, description = "Opportunity ID")),
    responses((status = 200, body = DeleteOpportunityResponse), (status = 403), (status = 404), (status = 409)),
    tag = "Employer"
)]
pub async fn delete_opportunity(
    auth: AuthContext,
    Path(opp_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<DeleteOpportunityResponse>, AppError> {
    let mut tx = begin_financial_tx(&state.db).await?;

    #[derive(FromRow)]
    struct OppDeleteLock {
        id: String,
        employer_id: String,
        status: String,
        quota_filled: i32,
        title: String,
    }

    let opp: OppDeleteLock = sqlx::query_as(
        "SELECT id, employer_id, status, quota_filled, title FROM opportunities WHERE id = $1 FOR UPDATE",
    )
    .bind(&opp_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Proyek tidak ditemukan."))?;

    if opp.employer_id != auth.user_id {
        return Err(AppError::forbidden("Tidak memiliki akses ke proyek ini."));
    }

    let has_active_contract: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM escrow_contracts
            WHERE opportunity_id = $1
              AND escrow_status IN ('funded', 'deliverable_submitted', 'revision_requested', 'disputed')
        )
        "#,
    )
    .bind(&opp.id)
    .fetch_one(&mut *tx)
    .await?;

    if has_active_contract || opp.quota_filled > 0 {
        return Err(AppError::conflict(
            "Proyek yang memiliki kontrak Escrow aktif atau talenta terpilih tidak dapat dihapus.",
        ));
    }

    cancel_pending_jobs_tx(&mut tx, "auto_refund_open_project", &opp.id).await?;

    sqlx::query(
        "UPDATE payment_intents SET status = 'expired', updated_at = NOW() WHERE purpose = 'escrow_opportunity' AND reference_id = $1 AND status = 'pending'",
    )
    .bind(&opp.id)
    .execute(&mut *tx)
    .await?;

    sqlx::query("DELETE FROM opportunities WHERE id = $1")
        .bind(&opp.id)
        .execute(&mut *tx)
        .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("employer"),
            entity_type: "opportunity",
            entity_id: &opp.id,
            action: "DELETE_OPPORTUNITY",
            before_state: Some(json!({ "status": opp.status, "title": opp.title })),
            after_state: json!({ "deleted": true }),
        },
    )
    .await?;

    tx.commit().await?;

    Ok(Json(DeleteOpportunityResponse { deleted_id: opp_id }))
}

#[utoipa::path(
    post,
    path = "/api/applications/{id}/open-chat",
    params(("id" = String, Path, description = "Application ID")),
    responses((status = 200, body = OpenChatResponse), (status = 403), (status = 404)),
    tag = "Employer"
)]
pub async fn open_applicant_chat(
    auth: AuthContext,
    Path(app_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<OpenChatResponse>, AppError> {
    #[derive(FromRow)]
    struct AppJoined {
        employer_id: String,
        talent_id: String,
        opportunity_title: String,
        business_name: String,
        talent_name: String,
        talent_avatar_url: String,
        candidate_code: String,
    }

    let app_rec: AppJoined = sqlx::query_as(
        r#"
        SELECT a.employer_id, a.talent_id, o.title AS opportunity_title, ep.business_name,
               u.full_name AS talent_name, u.avatar_url AS talent_avatar_url, tp.candidate_code
        FROM applications a
        JOIN opportunities o ON o.id = a.opportunity_id
        JOIN employer_profiles ep ON ep.user_id = a.employer_id
        JOIN users u ON u.id = a.talent_id
        JOIN talent_profiles tp ON tp.user_id = a.talent_id
        WHERE a.id = $1
        "#,
    )
    .bind(&app_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::not_found("Lamaran tidak ditemukan."))?;

    if app_rec.employer_id != auth.user_id {
        return Err(AppError::forbidden("Tidak memiliki akses ke lamaran ini."));
    }

    let mut tx = state.db.begin().await?;
    let existing: Option<ExistingConversationRow> = sqlx::query_as(
        "SELECT id, contract_id, last_message_preview, last_message_at, closed_at FROM conversations WHERE employer_id = $1 AND talent_id = $2 LIMIT 1",
    )
    .bind(&auth.user_id)
    .bind(&app_rec.talent_id)
    .fetch_optional(&mut *tx)
    .await?;

    let now = Utc::now();
    let conversation = if let Some((cid, contract_id, preview, last_at, closed_at)) = existing {
        if closed_at.is_some() {
            reopen_conversation(&mut tx, &cid).await?;
        }
        Conversation {
            id: cid,
            employer_id: auth.user_id.clone(),
            business_name: app_rec.business_name,
            talent_id: app_rec.talent_id,
            talent_name: app_rec.talent_name,
            talent_avatar_url: app_rec.talent_avatar_url,
            talent_candidate_code: app_rec.candidate_code,
            contract_id,
            last_message_preview: preview,
            last_message_at: last_at.to_rfc3339(),
            closed_at: None,
        }
    } else {
        let conv_id = format!("conv_{}_{}", auth.user_id, app_rec.talent_id);
        let preview = format!(
            "Diskusi pelamar untuk proyek \"{}\".",
            app_rec.opportunity_title
        );
        sqlx::query(
            "INSERT INTO conversations (id, employer_id, talent_id, last_message_preview, last_message_at, created_at) VALUES ($1, $2, $3, $4, $5, $5)",
        )
        .bind(&conv_id)
        .bind(&auth.user_id)
        .bind(&app_rec.talent_id)
        .bind(&preview)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        let sys_body = format!(
            "Ruang chat dengan {} dibuka otomatis untuk \"{}\" (termasuk dalam biaya tayang, tanpa potongan token tambahan).",
            app_rec.talent_name, app_rec.opportunity_title
        );
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'TIMU', $3, $4)",
        )
        .bind(&msg_id)
        .bind(&conv_id)
        .bind(&sys_body)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        Conversation {
            id: conv_id,
            employer_id: auth.user_id.clone(),
            business_name: app_rec.business_name,
            talent_id: app_rec.talent_id,
            talent_name: app_rec.talent_name,
            talent_avatar_url: app_rec.talent_avatar_url,
            talent_candidate_code: app_rec.candidate_code,
            contract_id: None,
            last_message_preview: preview,
            last_message_at: now.to_rfc3339(),
            closed_at: None,
        }
    };

    #[derive(FromRow)]
    struct MsgRow {
        id: String,
        conversation_id: String,
        sender_id: String,
        sender_name: String,
        body: String,
        attachment_url: Option<String>,
        read_at: Option<chrono::DateTime<Utc>>,
        created_at: chrono::DateTime<Utc>,
    }

    let messages: Vec<ChatMessage> = sqlx::query_as::<_, MsgRow>(
        "SELECT id, conversation_id, sender_id, sender_name, body, attachment_url, read_at, created_at FROM chat_messages WHERE conversation_id = $1 ORDER BY created_at ASC",
    )
    .bind(&conversation.id)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(|m| ChatMessage {
        id: m.id,
        conversation_id: m.conversation_id,
        sender_id: m.sender_id,
        sender_name: m.sender_name,
        body: m.body,
        attachment_url: m.attachment_url,
        shared_contact_payload: None,
        read_at: m.read_at.map(|t| t.to_rfc3339()),
        created_at: m.created_at.to_rfc3339(),
    })
    .collect();

    tx.commit().await?;

    Ok(Json(OpenChatResponse {
        conversation,
        messages,
    }))
}

#[utoipa::path(
    patch,
    path = "/api/applications/{id}/status",
    params(("id" = String, Path, description = "Application ID")),
    request_body = UpdateApplicationStatusRequest,
    responses((status = 200, body = ApplicationStatusResponse), (status = 400), (status = 404), (status = 409)),
    tag = "Employer"
)]
pub async fn update_application_status(
    auth: AuthContext,
    Path(app_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<UpdateApplicationStatusRequest>,
) -> Result<Json<ApplicationStatusResponse>, AppError> {
    let next_status = match req.status.as_str() {
        "applied" => ApplicationStatus::Applied,
        "shortlisted" => ApplicationStatus::Shortlisted,
        "hired" => ApplicationStatus::Hired,
        "closed" => ApplicationStatus::Closed,
        _ => return Err(AppError::bad_request("Status lamaran tidak valid.")),
    };

    #[derive(FromRow)]
    struct AppLock {
        id: String,
        opportunity_id: String,
        employer_id: String,
        talent_id: String,
        status: String,
    }

    let mut tx = state.db.begin().await?;
    let app_rec: AppLock = sqlx::query_as(
        "SELECT id, opportunity_id, employer_id, talent_id, status FROM applications WHERE id = $1 FOR UPDATE",
    )
    .bind(&app_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Lamaran tidak ditemukan."))?;

    if app_rec.employer_id != auth.user_id {
        return Err(AppError::forbidden("Tidak memiliki akses ke lamaran ini."));
    }

    if app_rec.status == "closed" && next_status == ApplicationStatus::Hired {
        return Err(AppError::conflict(
            "Lamaran yang sudah ditutup tidak dapat langsung dipekerjakan.",
        ));
    }

    let leaving_committed = (app_rec.status == "shortlisted"
        && matches!(
            next_status,
            ApplicationStatus::Applied | ApplicationStatus::Closed
        ))
        || (app_rec.status == "hired" && next_status != ApplicationStatus::Hired);

    if leaving_committed {
        let active_contract: Option<String> = sqlx::query_scalar(
            "SELECT id FROM escrow_contracts WHERE opportunity_id = $1 AND talent_id = $2 AND escrow_status NOT IN ('refunded','cancelled') LIMIT 1",
        )
        .bind(&app_rec.opportunity_id)
        .bind(&app_rec.talent_id)
        .fetch_optional(&mut *tx)
        .await?;

        if active_contract.is_some()
            || (app_rec.status == "shortlisted"
                && next_status == ApplicationStatus::Applied
                && !can_cancel_shortlist(ApplicationStatus::Shortlisted, false))
        {
            return Err(AppError::conflict(
                "Status lamaran tidak dapat diubah karena kontrak Escrow sudah dimulai.",
            ));
        }
    }

    sqlx::query("UPDATE applications SET status = $1 WHERE id = $2")
        .bind(next_status.as_str())
        .bind(&app_rec.id)
        .execute(&mut *tx)
        .await?;

    // Auto-open free chat conversation (0 Token) whenever UMKM ACCs (shortlists/hires) an applicant
    let mut unlocked_conversation: Option<Conversation> = None;
    let mut unlocked_messages: Option<Vec<ChatMessage>> = None;

    if matches!(
        next_status,
        ApplicationStatus::Shortlisted | ApplicationStatus::Hired
    ) {
        #[derive(FromRow)]
        struct AccMeta {
            opportunity_title: String,
            business_name: String,
            talent_name: String,
            talent_avatar_url: String,
            candidate_code: String,
        }
        let meta: Option<AccMeta> = sqlx::query_as(
            r#"
            SELECT o.title AS opportunity_title, ep.business_name,
                   u.full_name AS talent_name, u.avatar_url AS talent_avatar_url, tp.candidate_code
            FROM opportunities o
            JOIN employer_profiles ep ON ep.user_id = o.employer_id
            JOIN users u ON u.id = $2
            JOIN talent_profiles tp ON tp.user_id = $2
            WHERE o.id = $1
            "#,
        )
        .bind(&app_rec.opportunity_id)
        .bind(&app_rec.talent_id)
        .fetch_optional(&mut *tx)
        .await?;

        if let Some(m) = meta {
            let now = Utc::now();
            let existing_conv: Option<ExistingConversationRow> = sqlx::query_as(
                "SELECT id, contract_id, last_message_preview, last_message_at, closed_at FROM conversations WHERE employer_id = $1 AND talent_id = $2 LIMIT 1",
            )
            .bind(&auth.user_id)
            .bind(&app_rec.talent_id)
            .fetch_optional(&mut *tx)
            .await?;

            let conv = if let Some((cid, contract_id, preview, last_at, closed_at)) = existing_conv
            {
                if closed_at.is_some() {
                    reopen_conversation(&mut tx, &cid).await?;
                }
                Conversation {
                    id: cid,
                    employer_id: auth.user_id.clone(),
                    business_name: m.business_name,
                    talent_id: app_rec.talent_id.clone(),
                    talent_name: m.talent_name,
                    talent_avatar_url: m.talent_avatar_url,
                    talent_candidate_code: m.candidate_code,
                    contract_id,
                    last_message_preview: preview,
                    last_message_at: last_at.to_rfc3339(),
                    closed_at: None,
                }
            } else {
                let conv_id = format!("conv_{}_{}", auth.user_id, app_rec.talent_id);
                let preview = format!(
                    "Pelamar disetujui untuk \"{}\". Ruang chat terbuka gratis tanpa Token.",
                    m.opportunity_title
                );
                sqlx::query(
                    "INSERT INTO conversations (id, employer_id, talent_id, last_message_preview, last_message_at, created_at) VALUES ($1, $2, $3, $4, $5, $5)",
                )
                .bind(&conv_id)
                .bind(&auth.user_id)
                .bind(&app_rec.talent_id)
                .bind(&preview)
                .bind(now)
                .execute(&mut *tx)
                .await?;

                let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
                let sys_body = format!(
                    "UMKM telah menyetujui lamaran {} untuk \"{}\". Ruang chat langsung terbuka GRATIS (0 Token tambahan).",
                    m.talent_name, m.opportunity_title
                );
                sqlx::query(
                    "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'Sistem TiMu', $3, $4)",
                )
                .bind(&msg_id)
                .bind(&conv_id)
                .bind(&sys_body)
                .bind(now)
                .execute(&mut *tx)
                .await?;

                Conversation {
                    id: conv_id,
                    employer_id: auth.user_id.clone(),
                    business_name: m.business_name,
                    talent_id: app_rec.talent_id.clone(),
                    talent_name: m.talent_name,
                    talent_avatar_url: m.talent_avatar_url,
                    talent_candidate_code: m.candidate_code,
                    contract_id: None,
                    last_message_preview: preview,
                    last_message_at: now.to_rfc3339(),
                    closed_at: None,
                }
            };

            #[derive(FromRow)]
            struct AccMsgRow {
                id: String,
                conversation_id: String,
                sender_id: String,
                sender_name: String,
                body: String,
                attachment_url: Option<String>,
                read_at: Option<chrono::DateTime<Utc>>,
                created_at: chrono::DateTime<Utc>,
            }
            let msgs: Vec<ChatMessage> = sqlx::query_as::<_, AccMsgRow>(
                "SELECT id, conversation_id, sender_id, sender_name, body, attachment_url, read_at, created_at FROM chat_messages WHERE conversation_id = $1 ORDER BY created_at ASC",
            )
            .bind(&conv.id)
            .fetch_all(&mut *tx)
            .await?
            .into_iter()
            .map(|r| ChatMessage {
                id: r.id,
                conversation_id: r.conversation_id,
                sender_id: r.sender_id,
                sender_name: r.sender_name,
                body: r.body,
                attachment_url: r.attachment_url,
                shared_contact_payload: None,
                read_at: r.read_at.map(|t| t.to_rfc3339()),
                created_at: r.created_at.to_rfc3339(),
            })
            .collect();

            unlocked_conversation = Some(conv);
            unlocked_messages = Some(msgs);
        }
    }

    tx.commit().await?;

    let all_apps = fetch_user_applications(&state.db, &auth.user_id).await?;
    let application = all_apps
        .into_iter()
        .find(|a| a.id == app_id)
        .ok_or_else(|| AppError::not_found("Lamaran tidak ditemukan."))?;

    Ok(Json(ApplicationStatusResponse {
        application,
        conversation: unlocked_conversation,
        messages: unlocked_messages,
    }))
}

async fn fetch_user_applications(
    pool: &sqlx::PgPool,
    user_id: &str,
) -> Result<Vec<Application>, AppError> {
    #[derive(FromRow)]
    struct AppJoinedRow {
        id: String,
        opportunity_id: String,
        opportunity_title: String,
        employer_id: String,
        business_name: String,
        talent_id: String,
        candidate_code: String,
        talent_name: String,
        talent_headline: String,
        talent_education: String,
        talent_city: String,
        talent_career_field: String,
        talent_completed_gigs_count: i32,
        talent_avatar_url: String,
        talent_skills: serde_json::Value,
        talent_tier_level: i32,
        talent_verified: bool,
        pitch: String,
        portfolio_link: String,
        status: String,
        created_at: chrono::DateTime<Utc>,
    }

    let rows: Vec<AppJoinedRow> = sqlx::query_as(
        r#"
        SELECT a.id, a.opportunity_id, o.title AS opportunity_title, a.employer_id,
               ep.business_name, a.talent_id, tp.candidate_code,
               u.full_name AS talent_name,
               COALESCE(NULLIF(tp.headline, ''), tp.category || ' · ' || tp.career_field) AS talent_headline,
               tp.education_detail AS talent_education,
               u.city AS talent_city,
               tp.career_field AS talent_career_field,
               tp.completed_gigs_count AS talent_completed_gigs_count,
               u.avatar_url AS talent_avatar_url,
               tp.top_skills AS talent_skills,
               tp.tier_level AS talent_tier_level,
               tp.is_verified AS talent_verified,
               a.pitch, a.portfolio_link, a.status, a.created_at
        FROM applications a
        JOIN opportunities o ON o.id = a.opportunity_id
        JOIN employer_profiles ep ON ep.user_id = a.employer_id
        JOIN users u ON u.id = a.talent_id
        JOIN talent_profiles tp ON tp.user_id = a.talent_id
        WHERE a.employer_id = $1 OR a.talent_id = $1
        ORDER BY a.created_at DESC
        "#,
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(|a| Application {
            id: a.id,
            opportunity_id: a.opportunity_id,
            opportunity_title: a.opportunity_title,
            employer_id: a.employer_id,
            business_name: a.business_name,
            talent_id: a.talent_id,
            candidate_code: a.candidate_code,
            talent_name: Some(a.talent_name),
            talent_headline: Some(a.talent_headline),
            talent_education: Some(a.talent_education),
            talent_city: Some(a.talent_city),
            talent_career_field: Some(a.talent_career_field),
            talent_completed_gigs_count: Some(a.talent_completed_gigs_count),
            talent_avatar_url: if a.talent_avatar_url.is_empty() {
                None
            } else {
                Some(a.talent_avatar_url)
            },
            talent_skills: serde_json::from_value(a.talent_skills).unwrap_or_default(),
            talent_tier_level: a.talent_tier_level,
            talent_verified: a.talent_verified,
            pitch: a.pitch,
            portfolio_link: a.portfolio_link,
            status: a.status,
            created_at: a.created_at.to_rfc3339(),
        })
        .collect())
}
