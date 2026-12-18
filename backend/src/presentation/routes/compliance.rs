use axum::{
    extract::{Path, State},
    Json,
};
use chrono::{DateTime, Datelike, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::money::{compute_pph22_pmk37, compute_ppn_on_fee_pmk131};
use crate::error::AppError;
use crate::infrastructure::crypto::pii_cipher::{mask_destination, PiiCipher};
use crate::infrastructure::db::{
    audit_repo::{append_audit_log, AuditLogInput},
    begin_financial_tx,
    repositories::fetch_user_profile,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ComplianceFlagsDto {
    pub direct_payout_mode: bool,
    pub enable_pmk37_pph22: bool,
    pub is_pkp_ppn_enabled: bool,
    pub pjp_provider: String,
    pub pjp_is_sandbox: bool,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ComplianceProfileResponse {
    pub legal_entity_type: String,
    pub nik_npwp_masked: Option<String>,
    pub has_tax_address: bool,
    pub payout_bank_code: Option<String>,
    pub payout_account_masked: Option<String>,
    pub payout_account_holder_name: Option<String>,
    pub pmk37_under_500m_declared: bool,
    pub pmk37_declaration_s3_key: Option<String>,
    pub pmk37_skb_s3_key: Option<String>,
    pub annual_gross_minor: i64,
    pub flags: ComplianceFlagsDto,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateComplianceProfileRequest {
    pub legal_entity_type: String,
    pub nik_npwp_16: Option<String>,
    pub tax_address: Option<String>,
    pub payout_bank_code: Option<String>,
    pub payout_account_number: Option<String>,
    pub payout_account_holder_name: Option<String>,
    pub pmk37_under_500m_declared: Option<bool>,
    pub pmk37_declaration_s3_key: Option<String>,
    pub pmk37_skb_s3_key: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PayoutLedgerItem {
    pub id: String,
    pub contract_id: String,
    pub provider: String,
    pub provider_payout_id: Option<String>,
    pub gross_amount_minor: i64,
    pub platform_fee_minor: i64,
    pub pph22_withheld_minor: i64,
    pub ppn_on_fee_minor: i64,
    pub net_talent_minor: i64,
    pub currency: String,
    pub destination_masked: Option<String>,
    pub status: String,
    pub failure_reason: Option<String>,
    pub created_at: String,
    pub disbursed_at: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TalentServiceInvoiceDoc {
    pub document_number: String,
    pub issuer_name: String,
    pub issuer_entity_type: String,
    pub issuer_tax_id_masked: Option<String>,
    pub recipient_name: String,
    pub recipient_entity_type: String,
    pub recipient_tax_id_masked: Option<String>,
    pub gross_service_minor: i64,
    pub pph22_withheld_minor: i64,
    pub net_after_tax_minor: i64,
    pub tax_guidance_note: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PlatformFeeReceiptDoc {
    pub document_number: String,
    pub issuer_name: String,
    pub recipient_name: String,
    pub fee_base_minor: i64,
    pub dpp_nilai_lain_minor: i64,
    pub ppn_minor: i64,
    pub total_with_ppn_minor: i64,
    pub is_pkp_active: bool,
    pub vat_note: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ContractTaxDocumentsResponse {
    pub contract_id: String,
    pub contract_title: String,
    pub contract_type: String,
    pub escrow_status: String,
    pub currency: String,
    pub issued_at: String,
    pub clickwrap_version: Option<String>,
    pub clickwrap_summary_hash: Option<String>,
    pub talent_service_invoice: TalentServiceInvoiceDoc,
    pub platform_fee_receipt: PlatformFeeReceiptDoc,
    pub psak115_note: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DataSubjectExportResponse {
    pub dsar_id: String,
    pub exported_at: String,
    pub sla_note: String,
    pub retention_note: String,
    pub profile: crate::presentation::dto::UserProfile,
    pub compliance: ComplianceProfileResponse,
    pub payout_ledgers: Vec<PayoutLedgerItem>,
    pub summary: Value,
}

fn mask_nik_npwp(raw: &str) -> String {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() <= 4 {
        return "••••".to_string();
    }
    let tail: String = digits.chars().skip(digits.len() - 4).collect();
    format!("••••••••••••{tail}")
}

fn build_flags(state: &AppState) -> ComplianceFlagsDto {
    ComplianceFlagsDto {
        direct_payout_mode: state.config.direct_payout_mode,
        enable_pmk37_pph22: state.config.enable_pmk37_pph22,
        is_pkp_ppn_enabled: state.config.is_pkp_ppn_enabled,
        pjp_provider: state.payments.payout.provider_name().to_string(),
        pjp_is_sandbox: state.payments.payout.is_sandbox(),
    }
}

async fn load_compliance_profile(
    state: &AppState,
    user_id: &str,
) -> Result<ComplianceProfileResponse, AppError> {
    #[derive(FromRow)]
    struct VaultRow {
        legal_entity_type: String,
        nik_npwp_masked: Option<String>,
        tax_address_enc: Option<Vec<u8>>,
        payout_bank_code: Option<String>,
        payout_account_masked: Option<String>,
        payout_account_holder_name: Option<String>,
        pmk37_under_500m_declared: bool,
        pmk37_declaration_s3_key: Option<String>,
        pmk37_skb_s3_key: Option<String>,
    }

    let vault: Option<VaultRow> = sqlx::query_as(
        r#"
        SELECT legal_entity_type, nik_npwp_masked, tax_address_enc,
               payout_bank_code, payout_account_masked, payout_account_holder_name,
               pmk37_under_500m_declared, pmk37_declaration_s3_key, pmk37_skb_s3_key
        FROM user_pii_vault
        WHERE user_id = $1
        "#,
    )
    .bind(user_id)
    .fetch_optional(&state.db)
    .await?;

    let year_start = chrono::NaiveDate::from_ymd_opt(Utc::now().year(), 1, 1)
        .and_then(|d| d.and_hms_opt(0, 0, 0))
        .map(|dt| DateTime::<Utc>::from_naive_utc_and_offset(dt, Utc))
        .unwrap_or_else(Utc::now);

    let annual_gross_minor: i64 = sqlx::query_scalar(
        r#"
        SELECT COALESCE(SUM(gross_amount_minor), 0)::BIGINT
        FROM escrow_contracts
        WHERE talent_id = $1
          AND escrow_status = 'released'
          AND updated_at >= $2
        "#,
    )
    .bind(user_id)
    .bind(year_start)
    .fetch_one(&state.db)
    .await?;

    let v = vault.unwrap_or(VaultRow {
        legal_entity_type: "individual".to_string(),
        nik_npwp_masked: None,
        tax_address_enc: None,
        payout_bank_code: None,
        payout_account_masked: None,
        payout_account_holder_name: None,
        pmk37_under_500m_declared: false,
        pmk37_declaration_s3_key: None,
        pmk37_skb_s3_key: None,
    });

    Ok(ComplianceProfileResponse {
        legal_entity_type: v.legal_entity_type,
        nik_npwp_masked: v.nik_npwp_masked,
        has_tax_address: v.tax_address_enc.is_some(),
        payout_bank_code: v.payout_bank_code,
        payout_account_masked: v.payout_account_masked,
        payout_account_holder_name: v.payout_account_holder_name,
        pmk37_under_500m_declared: v.pmk37_under_500m_declared,
        pmk37_declaration_s3_key: v.pmk37_declaration_s3_key,
        pmk37_skb_s3_key: v.pmk37_skb_s3_key,
        annual_gross_minor,
        flags: build_flags(state),
    })
}

#[utoipa::path(
    get,
    path = "/api/compliance/profile",
    responses((status = 200, body = ComplianceProfileResponse)),
    tag = "Compliance"
)]
pub async fn get_compliance_profile(
    auth: AuthContext,
    State(state): State<AppState>,
) -> Result<Json<ComplianceProfileResponse>, AppError> {
    Ok(Json(load_compliance_profile(&state, &auth.user_id).await?))
}

#[utoipa::path(
    post,
    path = "/api/compliance/profile",
    request_body = UpdateComplianceProfileRequest,
    responses((status = 200, body = ComplianceProfileResponse), (status = 400)),
    tag = "Compliance"
)]
pub async fn update_compliance_profile(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<UpdateComplianceProfileRequest>,
) -> Result<Json<ComplianceProfileResponse>, AppError> {
    let entity_type = req.legal_entity_type.trim();
    if !matches!(entity_type, "individual" | "company_pt" | "company_cv") {
        return Err(AppError::bad_request(
            "Subjek hukum harus 'individual', 'company_pt', atau 'company_cv'.",
        ));
    }

    let clean_nik = req
        .nik_npwp_16
        .as_deref()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    if let Some(ref nik) = clean_nik {
        if nik.len() != 16 || !nik.chars().all(|c| c.is_ascii_digit()) {
            return Err(AppError::bad_request(
                "NIK / NPWP 16 digit harus terdiri dari tepat 16 angka.",
            ));
        }
    }

    let clean_acct = req
        .payout_account_number
        .as_deref()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    if let Some(ref acct) = clean_acct {
        if !(6..=24).contains(&acct.len()) || !acct.chars().all(|c| c.is_ascii_digit()) {
            return Err(AppError::bad_request(
                "Nomor rekening / e-wallet Direct Payout harus 6–24 digit angka.",
            ));
        }
    }

    let clean_bank = req
        .payout_bank_code
        .as_deref()
        .map(|s| s.trim().to_ascii_uppercase())
        .filter(|s| !s.is_empty());
    let clean_holder = req
        .payout_account_holder_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let clean_addr = req
        .tax_address
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let decl_s3 = req
        .pmk37_declaration_s3_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let skb_s3 = req
        .pmk37_skb_s3_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let mut tx = begin_financial_tx(&state.db).await?;
    let existing_wrapped: Option<Vec<u8>> = sqlx::query_scalar(
        "SELECT user_dek_wrapped FROM user_pii_vault WHERE user_id = $1 FOR UPDATE",
    )
    .bind(&auth.user_id)
    .fetch_optional(&mut *tx)
    .await?
    .flatten();

    let (dek, wrapped_dek) = if let Some(wrapped) = existing_wrapped {
        let dek = state.pii_cipher.unwrap_user_dek(&auth.user_id, &wrapped)?;
        (dek, wrapped)
    } else {
        state.pii_cipher.generate_and_wrap_user_dek(&auth.user_id)?
    };

    let (nik_enc, nik_masked) = if let Some(ref nik) = clean_nik {
        (
            Some(PiiCipher::encrypt_with_dek(
                &dek,
                &format!("{}:nik", auth.user_id),
                nik,
            )?),
            Some(mask_nik_npwp(nik)),
        )
    } else {
        (None, None)
    };

    let addr_enc = if let Some(ref addr) = clean_addr {
        Some(PiiCipher::encrypt_with_dek(
            &dek,
            &format!("{}:tax_addr", auth.user_id),
            addr,
        )?)
    } else {
        None
    };

    let (acct_enc, acct_masked) = if let Some(ref acct) = clean_acct {
        (
            Some(PiiCipher::encrypt_with_dek(
                &dek,
                &format!("{}:payout_acct", auth.user_id),
                acct,
            )?),
            Some(mask_destination(acct)),
        )
    } else {
        (None, None)
    };

    let key_ver = state.pii_cipher.active_version() as i32;
    let pmk_declared = req.pmk37_under_500m_declared.unwrap_or(false);

    sqlx::query(
        r#"
        INSERT INTO user_pii_vault (
            user_id, user_dek_wrapped, key_version, legal_entity_type,
            nik_npwp_16_enc, nik_npwp_masked, tax_address_enc,
            payout_bank_code, payout_account_number_enc, payout_account_masked,
            payout_account_holder_name, pmk37_under_500m_declared,
            pmk37_declaration_s3_key, pmk37_skb_s3_key,
            pmk37_declared_at, updated_at
        ) VALUES (
            $1, $2, $3, $4,
            $5, $6, $7,
            $8, $9, $10,
            $11, $12,
            $13, $14,
            CASE WHEN $12 THEN NOW() ELSE NULL END, NOW()
        )
        ON CONFLICT (user_id) DO UPDATE SET
            user_dek_wrapped = COALESCE(user_pii_vault.user_dek_wrapped, EXCLUDED.user_dek_wrapped),
            legal_entity_type = EXCLUDED.legal_entity_type,
            nik_npwp_16_enc = COALESCE(EXCLUDED.nik_npwp_16_enc, user_pii_vault.nik_npwp_16_enc),
            nik_npwp_masked = COALESCE(EXCLUDED.nik_npwp_masked, user_pii_vault.nik_npwp_masked),
            tax_address_enc = COALESCE(EXCLUDED.tax_address_enc, user_pii_vault.tax_address_enc),
            payout_bank_code = COALESCE(EXCLUDED.payout_bank_code, user_pii_vault.payout_bank_code),
            payout_account_number_enc = COALESCE(EXCLUDED.payout_account_number_enc, user_pii_vault.payout_account_number_enc),
            payout_account_masked = COALESCE(EXCLUDED.payout_account_masked, user_pii_vault.payout_account_masked),
            payout_account_holder_name = COALESCE(EXCLUDED.payout_account_holder_name, user_pii_vault.payout_account_holder_name),
            pmk37_under_500m_declared = COALESCE($15, user_pii_vault.pmk37_under_500m_declared),
            pmk37_declaration_s3_key = COALESCE(EXCLUDED.pmk37_declaration_s3_key, user_pii_vault.pmk37_declaration_s3_key),
            pmk37_skb_s3_key = COALESCE(EXCLUDED.pmk37_skb_s3_key, user_pii_vault.pmk37_skb_s3_key),
            pmk37_declared_at = CASE
                WHEN COALESCE($15, FALSE) THEN COALESCE(user_pii_vault.pmk37_declared_at, NOW())
                ELSE user_pii_vault.pmk37_declared_at
            END,
            updated_at = NOW()
        "#,
    )
    .bind(&auth.user_id)
    .bind(&wrapped_dek)
    .bind(key_ver)
    .bind(entity_type)
    .bind(&nik_enc)
    .bind(&nik_masked)
    .bind(&addr_enc)
    .bind(&clean_bank)
    .bind(&acct_enc)
    .bind(&acct_masked)
    .bind(&clean_holder)
    .bind(pmk_declared)
    .bind(&decl_s3)
    .bind(&skb_s3)
    .bind(req.pmk37_under_500m_declared)
    .execute(&mut *tx)
    .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("user"),
            entity_type: "compliance_vault",
            entity_id: &auth.user_id,
            action: "COMPLIANCE_PROFILE_UPDATED",
            before_state: None,
            after_state: json!({
                "legalEntityType": entity_type,
                "hasNikNpwp": nik_enc.is_some(),
                "hasPayoutBank": clean_bank.is_some(),
                "pmk37Declared": req.pmk37_under_500m_declared
            }),
        },
    )
    .await?;

    tx.commit().await?;
    Ok(Json(load_compliance_profile(&state, &auth.user_id).await?))
}

async fn load_user_payout_ledgers(
    db: &sqlx::PgPool,
    talent_id: &str,
) -> Result<Vec<PayoutLedgerItem>, AppError> {
    #[derive(FromRow)]
    struct LedgerRow {
        id: String,
        contract_id: String,
        provider: String,
        provider_payout_id: Option<String>,
        gross_amount_minor: i64,
        platform_fee_minor: i64,
        pph22_withheld_minor: i64,
        ppn_on_fee_minor: i64,
        net_talent_minor: i64,
        currency: String,
        destination_masked: Option<String>,
        status: String,
        failure_reason: Option<String>,
        created_at: DateTime<Utc>,
        disbursed_at: Option<DateTime<Utc>>,
    }

    let rows: Vec<LedgerRow> = sqlx::query_as(
        r#"
        SELECT id, contract_id, provider, provider_payout_id, gross_amount_minor,
               platform_fee_minor, pph22_withheld_minor, ppn_on_fee_minor, net_talent_minor,
               currency, destination_masked, status, failure_reason, created_at, disbursed_at
        FROM payout_ledgers
        WHERE talent_id = $1
        ORDER BY created_at DESC
        LIMIT 50
        "#,
    )
    .bind(talent_id)
    .fetch_all(db)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| PayoutLedgerItem {
            id: r.id,
            contract_id: r.contract_id,
            provider: r.provider,
            provider_payout_id: r.provider_payout_id,
            gross_amount_minor: r.gross_amount_minor,
            platform_fee_minor: r.platform_fee_minor,
            pph22_withheld_minor: r.pph22_withheld_minor,
            ppn_on_fee_minor: r.ppn_on_fee_minor,
            net_talent_minor: r.net_talent_minor,
            currency: r.currency,
            destination_masked: r.destination_masked,
            status: r.status,
            failure_reason: r.failure_reason,
            created_at: r.created_at.to_rfc3339(),
            disbursed_at: r.disbursed_at.map(|d| d.to_rfc3339()),
        })
        .collect())
}

#[utoipa::path(
    get,
    path = "/api/payout-ledgers",
    responses((status = 200, body = [PayoutLedgerItem])),
    tag = "Compliance"
)]
pub async fn list_payout_ledgers(
    auth: AuthContext,
    State(state): State<AppState>,
) -> Result<Json<Vec<PayoutLedgerItem>>, AppError> {
    Ok(Json(
        load_user_payout_ledgers(&state.db, &auth.user_id).await?,
    ))
}

#[utoipa::path(
    get,
    path = "/api/compliance/data-export",
    responses((status = 200, body = DataSubjectExportResponse), (status = 403)),
    tag = "Privacy"
)]
pub async fn export_personal_data(
    auth: AuthContext,
    State(state): State<AppState>,
) -> Result<Json<DataSubjectExportResponse>, AppError> {
    if auth.is_demo_session {
        return Err(AppError::forbidden(
            "Ekspor salinan data pribadi UU PDP hanya berlaku untuk akun terdaftar.",
        ));
    }

    let dsar_id = format!("dsar_{}", Uuid::new_v4().simple());
    sqlx::query(
        r#"
        INSERT INTO data_subject_requests (id, user_id, request_type, status, sla_deadline_at, completed_at, legal_basis_note)
        VALUES ($1, $2, 'access_export', 'completed', NOW() + INTERVAL '72 hours', NOW(), 'Pasal 76-78 PP 33/2026: akses salinan data terstruktur otomatis.')
        "#,
    )
    .bind(&dsar_id)
    .bind(&auth.user_id)
    .execute(&state.db)
    .await?;

    let profile = fetch_user_profile(&state.db, &state.pii_cipher, &auth.user_id).await?;
    let compliance = load_compliance_profile(&state, &auth.user_id).await?;
    let payout_ledgers = load_user_payout_ledgers(&state.db, &auth.user_id).await?;

    let (contracts_count, opps_count, certs_count): (i64, i64, i64) = sqlx::query_as(
        r#"
        SELECT
            (SELECT COUNT(*)::BIGINT FROM escrow_contracts WHERE employer_id = $1 OR talent_id = $1),
            (SELECT COUNT(*)::BIGINT FROM opportunities WHERE employer_id = $1),
            (SELECT COUNT(*)::BIGINT FROM verifiable_certificates WHERE employer_id = $1 OR talent_id = $1)
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(DataSubjectExportResponse {
        dsar_id,
        exported_at: Utc::now().to_rfc3339(),
        sla_note: "Dipenuhi otomatis dalam SLA <= 3x24 jam (Pasal 76-78 PP No. 33 Tahun 2026)."
            .to_string(),
        retention_note:
            "Data transaksi keuangan & faktur pajak tunduk pada retensi wajib 10 tahun (Pasal 44 UU PDP & Pasal 75 PP 33/2026)."
                .to_string(),
        profile,
        compliance,
        payout_ledgers,
        summary: json!({
            "contractsCount": contracts_count,
            "opportunitiesCount": opps_count,
            "certificatesCount": certs_count,
        }),
    }))
}

#[utoipa::path(
    get,
    path = "/api/contracts/{id}/tax-documents",
    params(("id" = String, Path, description = "Contract ID")),
    responses((status = 200, body = ContractTaxDocumentsResponse), (status = 403), (status = 404)),
    tag = "Compliance"
)]
pub async fn get_contract_tax_documents(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<ContractTaxDocumentsResponse>, AppError> {
    #[derive(FromRow)]
    struct ContractDocRow {
        id: String,
        employer_id: String,
        talent_id: String,
        title: String,
        contract_type: String,
        gross_amount_minor: i64,
        platform_fee_minor: i64,
        net_talent_minor: i64,
        currency: String,
        escrow_status: String,
        clickwrap_version: Option<String>,
        clickwrap_summary_hash: Option<String>,
        invoice_number: Option<String>,
        service_fee_receipt_number: Option<String>,
        created_at: DateTime<Utc>,
    }

    let c: ContractDocRow = sqlx::query_as(
        r#"
        SELECT id, employer_id, talent_id, title, contract_type,
               gross_amount_minor, platform_fee_minor, net_talent_minor,
               currency, escrow_status, clickwrap_version, clickwrap_summary_hash,
               invoice_number, service_fee_receipt_number, created_at
        FROM escrow_contracts
        WHERE id = $1
        "#,
    )
    .bind(&contract_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    let is_party = c.employer_id == auth.user_id || c.talent_id == auth.user_id;
    if !is_party {
        let role: Option<String> =
            sqlx::query_scalar("SELECT platform_role FROM users WHERE id = $1")
                .bind(&auth.user_id)
                .fetch_optional(&state.db)
                .await?;
        let is_priv = matches!(role.as_deref(), Some("admin" | "mediator"));
        if !is_priv {
            return Err(AppError::forbidden(
                "Tidak memiliki akses ke dokumen pajak kontrak ini.",
            ));
        }
    }

    #[derive(FromRow)]
    struct PartyTaxRow {
        display_name: String,
        legal_entity_type: Option<String>,
        nik_npwp_masked: Option<String>,
        pmk37_under_500m_declared: Option<bool>,
        pmk37_skb_s3_key: Option<String>,
    }

    let emp: PartyTaxRow = sqlx::query_as(
        r#"
        SELECT COALESCE(NULLIF(ep.business_name, ''), u.full_name) AS display_name,
               v.legal_entity_type, v.nik_npwp_masked,
               v.pmk37_under_500m_declared, v.pmk37_skb_s3_key
        FROM users u
        LEFT JOIN employer_profiles ep ON ep.user_id = u.id
        LEFT JOIN user_pii_vault v ON v.user_id = u.id
        WHERE u.id = $1
        "#,
    )
    .bind(&c.employer_id)
    .fetch_one(&state.db)
    .await?;

    let tal: PartyTaxRow = sqlx::query_as(
        r#"
        SELECT u.full_name AS display_name,
               v.legal_entity_type, v.nik_npwp_masked,
               v.pmk37_under_500m_declared, v.pmk37_skb_s3_key
        FROM users u
        LEFT JOIN user_pii_vault v ON v.user_id = u.id
        WHERE u.id = $1
        "#,
    )
    .bind(&c.talent_id)
    .fetch_one(&state.db)
    .await?;

    let ledger_tax: Option<(i64, i64)> = sqlx::query_as(
        "SELECT pph22_withheld_minor, ppn_on_fee_minor FROM payout_ledgers WHERE contract_id = $1 ORDER BY created_at DESC LIMIT 1",
    )
    .bind(&c.id)
    .fetch_optional(&state.db)
    .await?;

    let tal_entity = tal
        .legal_entity_type
        .unwrap_or_else(|| "individual".to_string());
    let emp_entity = emp
        .legal_entity_type
        .unwrap_or_else(|| "individual".to_string());
    let tal_exempt = (tal_entity == "individual" && tal.pmk37_under_500m_declared.unwrap_or(false))
        || tal.pmk37_skb_s3_key.is_some();

    let (pph22_minor, ppn_minor) = ledger_tax.unwrap_or_else(|| {
        (
            compute_pph22_pmk37(
                c.gross_amount_minor,
                state.config.enable_pmk37_pph22,
                tal_exempt,
            ),
            compute_ppn_on_fee_pmk131(c.platform_fee_minor, state.config.is_pkp_ppn_enabled),
        )
    });

    let inv_no = c.invoice_number.unwrap_or_else(|| {
        format!(
            "INV-TIMU-{}-{}",
            c.created_at.format("%Y%m"),
            c.id.to_ascii_uppercase()
        )
    });
    let rcp_no = c.service_fee_receipt_number.unwrap_or_else(|| {
        format!(
            "RCP-TIMU-{}-{}",
            c.created_at.format("%Y%m"),
            c.id.to_ascii_uppercase()
        )
    });

    let dpp_nilai_lain = if state.config.is_pkp_ppn_enabled || ppn_minor > 0 {
        (((c.platform_fee_minor as i128) * 11 + 6) / 12) as i64
    } else {
        0
    };

    let tax_guidance = if state.config.enable_pmk37_pph22 {
        if tal_exempt {
            "PPh Pasal 22 (PMK 37/2025) tidak dipungut (Surat Pernyataan WP OP omzet <= Rp500 juta / SKB aktif)."
                .to_string()
        } else {
            format!(
                "PPh Pasal 22 sebesar 0,5% ({pph22_minor} {}) dipungut oleh platform sesuai PMK 37/2025.",
                c.currency
            )
        }
    } else if emp_entity != "individual" {
        if tal_entity == "individual" {
            "Pra-penunjukan PMK 37/2025: UMKM berbadan usaha memotong PPh Pasal 21 Bukan Pegawai (PMK 168/2023: Tarif Ps. 17 x 50% Bruto) melalui e-Bupot BP21 Coretax."
                .to_string()
        } else {
            "Pra-penunjukan PMK 37/2025: UMKM berbadan usaha memotong PPh Pasal 23 sebesar 2% dari bruto melalui e-Bupot BPPU Coretax."
                .to_string()
        }
    } else {
        "Pra-penunjukan PMK 37/2025 & UMKM Non-Pemotong: Tidak ada pemotongan di sumber; Talenta melaporkan penghasilan mandiri di SPT Tahunan (atau PPh Final PP 55/2022 bila memenuhi syarat)."
            .to_string()
    };

    let vat_note = if state.config.is_pkp_ppn_enabled || ppn_minor > 0 {
        "PKP Aktif — PMK No. 131 Tahun 2024: Tarif PPN 12% x DPP Nilai Lain (11/12 dari Fee Platform) = tarif efektif 11%."
            .to_string()
    } else {
        "Non-PKP (omzet murni < Rp4,8 miliar/tahun) — Belum memungut PPN atas biaya layanan platform."
            .to_string()
    };

    Ok(Json(ContractTaxDocumentsResponse {
        contract_id: c.id,
        contract_title: c.title,
        contract_type: c.contract_type,
        escrow_status: c.escrow_status,
        currency: c.currency,
        issued_at: c.created_at.to_rfc3339(),
        clickwrap_version: c.clickwrap_version,
        clickwrap_summary_hash: c.clickwrap_summary_hash,
        talent_service_invoice: TalentServiceInvoiceDoc {
            document_number: inv_no,
            issuer_name: tal.display_name,
            issuer_entity_type: tal_entity,
            issuer_tax_id_masked: tal.nik_npwp_masked,
            recipient_name: emp.display_name.clone(),
            recipient_entity_type: emp_entity,
            recipient_tax_id_masked: emp.nik_npwp_masked,
            gross_service_minor: c.gross_amount_minor,
            pph22_withheld_minor: pph22_minor,
            net_after_tax_minor: c.net_talent_minor.saturating_sub(pph22_minor),
            tax_guidance_note: tax_guidance,
        },
        platform_fee_receipt: PlatformFeeReceiptDoc {
            document_number: rcp_no,
            issuer_name: "PT TiMu Teknologi Nusantara".to_string(),
            recipient_name: emp.display_name,
            fee_base_minor: c.platform_fee_minor,
            dpp_nilai_lain_minor: dpp_nilai_lain,
            ppn_minor,
            total_with_ppn_minor: c.platform_fee_minor + ppn_minor,
            is_pkp_active: state.config.is_pkp_ppn_enabled || ppn_minor > 0,
            vat_note,
        },
        psak115_note:
            "PSAK 115 (Agen vs Prinsipal): TiMu bertindak sebagai Agen sehingga hanya mengakui 10% biaya platform sebagai pendapatan; 90% nilai jasa adalah hak Talenta via Direct Settlement."
                .to_string(),
    }))
}
