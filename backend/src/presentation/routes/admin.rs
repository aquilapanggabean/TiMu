use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::{DateTime, Datelike, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::first_quest::get_tier_from_exp;
use crate::domain::money::{
    calculate_escrow_breakdown, compute_pph22_pmk37, compute_ppn_on_fee_pmk131,
};
use crate::domain::validators::generate_verification_code;
use crate::error::AppError;
use crate::infrastructure::db::{
    audit_repo::{append_audit_log, AuditLogInput},
    begin_financial_tx,
};
use crate::infrastructure::payment::payout::dispatch_queued_payout;
use crate::presentation::dto::VerifiableCertificate;
use crate::presentation::middleware::auth::AdminContext;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminDailyVolumePoint {
    pub date: String,
    pub settled_minor: i64,
    pub escrow_locked_minor: i64,
    pub tx_count: i64,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminOverviewResponse {
    pub total_users: i64,
    pub open_opportunities: i64,
    pub funded_contracts_count: i64,
    pub locked_escrow_minor: i64,
    pub open_disputes_count: i64,
    pub pending_withdrawals_count: i64,
    pub pending_withdrawals_minor: i64,
    pub failed_webhooks_count: i64,
    pub daily_volume_7d: Vec<AdminDailyVolumePoint>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminDisputeItem {
    pub id: String,
    pub contract_id: String,
    pub opportunity_id: String,
    pub contract_title: String,
    pub gross_amount_minor: i64,
    pub currency: String,
    pub escrow_status: String,
    pub employer_id: String,
    pub business_name: String,
    pub talent_id: String,
    pub talent_name: String,
    pub reported_by_user_id: String,
    pub reported_by_role: String,
    pub reason: String,
    pub chronology: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evidence_file_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evidence_s3_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evidence_url: Option<String>,
    pub chat_transcript_attached: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conversation_id: Option<String>,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolution_outcome: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolution_note: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_payout_minor: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub employer_refund_minor: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resolved_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminDisputesListResponse {
    pub disputes: Vec<AdminDisputeItem>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ResolveDisputeRequest {
    pub outcome: String,
    pub note: String,
    pub talent_payout_minor: Option<i64>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ResolveDisputeResponse {
    pub ok: bool,
    pub dispute: AdminDisputeItem,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminWithdrawalItem {
    pub id: String,
    pub talent_id: String,
    pub talent_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contract_id: Option<String>,
    pub description: String,
    pub amount_minor: i64,
    pub currency: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payout_destination: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminWithdrawalsListResponse {
    pub withdrawals: Vec<AdminWithdrawalItem>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProcessWithdrawalRequest {
    pub action: String,
    pub note: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProcessWithdrawalResponse {
    pub ok: bool,
    pub withdrawal: AdminWithdrawalItem,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminUserItem {
    pub id: String,
    pub email: String,
    pub full_name: String,
    pub platform_role: String,
    pub active_mode: String,
    pub has_talent_profile: bool,
    pub has_employer_profile: bool,
    pub city: String,
    pub token_balance: i32,
    pub created_at: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminUsersListResponse {
    pub users: Vec<AdminUserItem>,
}

#[derive(Debug, Deserialize)]
pub struct AuditLogsQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminAuditLogItem {
    pub seq_id: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub actor_user_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub actor_role: Option<String>,
    pub entity_type: String,
    pub entity_id: String,
    pub action: String,
    pub prev_hash: String,
    pub entry_hash: String,
    pub occurred_at_wib: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chain_key: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminAuditLogsListResponse {
    pub logs: Vec<AdminAuditLogItem>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdminCertificatesListResponse {
    pub certificates: Vec<VerifiableCertificate>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RevokeCertificateRequest {
    pub reason: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RevokeCertificateResponse {
    pub ok: bool,
    pub certificate: VerifiableCertificate,
}

pub fn validate_dispute_outcome(outcome: &str) -> Result<(), AppError> {
    if matches!(
        outcome,
        "release_to_talent" | "refund_to_employer" | "split_settlement"
    ) {
        Ok(())
    } else {
        Err(AppError::bad_request(
            "Pilihan resolusi sengketa harus release_to_talent, refund_to_employer, atau split_settlement.",
        ))
    }
}

pub fn compute_split_settlement_amounts(
    gross_amount_minor: i64,
    talent_payout_minor: Option<i64>,
) -> Result<(i64, i64), AppError> {
    let talent = talent_payout_minor.ok_or_else(|| {
        AppError::bad_request("Nominal hak talenta wajib diisi untuk penyelesaian split.")
    })?;
    if gross_amount_minor <= 1 || talent <= 0 || talent >= gross_amount_minor {
        return Err(AppError::bad_request(
            "Nominal split talenta harus lebih dari 0 dan kurang dari total dana escrow kontrak.",
        ));
    }
    Ok((talent, gross_amount_minor - talent))
}

#[derive(FromRow)]
struct DisputeRow {
    id: String,
    contract_id: String,
    opportunity_id: String,
    contract_title: String,
    gross_amount_minor: i64,
    currency: String,
    escrow_status: String,
    employer_id: String,
    business_name: String,
    talent_id: String,
    talent_name: String,
    reported_by_user_id: String,
    reported_by_role: String,
    reason: String,
    chronology: String,
    evidence_file_name: Option<String>,
    evidence_s3_key: Option<String>,
    evidence_url: Option<String>,
    chat_transcript_attached: bool,
    conversation_id: Option<String>,
    status: String,
    resolution_outcome: Option<String>,
    resolution_note: Option<String>,
    talent_payout_minor: Option<i64>,
    employer_refund_minor: Option<i64>,
    resolved_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
}

impl From<DisputeRow> for AdminDisputeItem {
    fn from(r: DisputeRow) -> Self {
        Self {
            id: r.id,
            contract_id: r.contract_id,
            opportunity_id: r.opportunity_id,
            contract_title: r.contract_title,
            gross_amount_minor: r.gross_amount_minor,
            currency: r.currency,
            escrow_status: r.escrow_status,
            employer_id: r.employer_id,
            business_name: r.business_name,
            talent_id: r.talent_id,
            talent_name: r.talent_name,
            reported_by_user_id: r.reported_by_user_id,
            reported_by_role: r.reported_by_role,
            reason: r.reason,
            chronology: r.chronology,
            evidence_file_name: r.evidence_file_name,
            evidence_s3_key: r.evidence_s3_key,
            evidence_url: r.evidence_url,
            chat_transcript_attached: r.chat_transcript_attached,
            conversation_id: r.conversation_id,
            status: r.status,
            resolution_outcome: r.resolution_outcome,
            resolution_note: r.resolution_note,
            talent_payout_minor: r.talent_payout_minor,
            employer_refund_minor: r.employer_refund_minor,
            resolved_at: r.resolved_at.map(|d| d.to_rfc3339()),
            created_at: r.created_at.to_rfc3339(),
        }
    }
}

async fn fetch_disputes_internal(
    pool: &sqlx::PgPool,
    only_id: Option<&str>,
) -> Result<Vec<AdminDisputeItem>, AppError> {
    let rows: Vec<DisputeRow> = sqlx::query_as(
        r#"
        SELECT dr.id, dr.contract_id, dr.opportunity_id,
               ec.title AS contract_title, ec.gross_amount_minor, ec.currency, ec.escrow_status,
               ec.employer_id,
               COALESCE(ep.business_name, 'UMKM TiMu') AS business_name,
               ec.talent_id,
               COALESCE(tu.full_name, 'Talenta TiMu') AS talent_name,
               dr.reported_by_user_id, dr.reported_by_role, dr.reason, dr.chronology,
               dr.evidence_file_name, dr.evidence_s3_key, dr.evidence_url,
               dr.chat_transcript_attached, dr.conversation_id, dr.status,
               dr.resolution_outcome, dr.resolution_note,
               dr.talent_payout_minor, dr.employer_refund_minor,
               dr.resolved_at, dr.created_at
        FROM dispute_reports dr
        JOIN escrow_contracts ec ON ec.id = dr.contract_id
        LEFT JOIN employer_profiles ep ON ep.user_id = ec.employer_id
        LEFT JOIN users tu ON tu.id = ec.talent_id
        WHERE ($1::text IS NULL OR dr.id = $1)
        ORDER BY (dr.status = 'under_review') DESC, dr.created_at DESC
        LIMIT 100
        "#,
    )
    .bind(only_id)
    .fetch_all(pool)
    .await?;

    Ok(rows.into_iter().map(AdminDisputeItem::from).collect())
}

#[utoipa::path(
    get,
    path = "/api/admin/overview",
    responses((status = 200, body = AdminOverviewResponse), (status = 401), (status = 403)),
    tag = "Admin"
)]
pub async fn get_admin_overview(
    _admin: AdminContext,
    State(state): State<AppState>,
) -> Result<Json<AdminOverviewResponse>, AppError> {
    #[derive(FromRow)]
    struct KpiRow {
        total_users: i64,
        open_opportunities: i64,
        funded_contracts_count: i64,
        locked_escrow_minor: i64,
        open_disputes_count: i64,
        pending_withdrawals_count: i64,
        pending_withdrawals_minor: i64,
        failed_webhooks_count: i64,
    }

    let kpi: KpiRow = sqlx::query_as(
        r#"
        SELECT
            (SELECT COUNT(*) FROM users WHERE erased_at IS NULL) AS total_users,
            (SELECT COUNT(*) FROM opportunities WHERE status = 'open') AS open_opportunities,
            (SELECT COUNT(*) FROM escrow_contracts WHERE escrow_status IN ('funded', 'deliverable_submitted', 'revision_requested', 'disputed')) AS funded_contracts_count,
            COALESCE((SELECT SUM(gross_amount_minor)::BIGINT FROM escrow_contracts WHERE escrow_status IN ('funded', 'deliverable_submitted', 'revision_requested', 'disputed')), 0) AS locked_escrow_minor,
            (SELECT COUNT(*) FROM dispute_reports WHERE status = 'under_review') AS open_disputes_count,
            (SELECT COUNT(*) FROM wallet_transactions WHERE tx_type = 'withdrawal' AND status = 'pending') AS pending_withdrawals_count,
            COALESCE((SELECT SUM(amount_minor)::BIGINT FROM wallet_transactions WHERE tx_type = 'withdrawal' AND status = 'pending'), 0) AS pending_withdrawals_minor,
            (SELECT COUNT(*) FROM payment_intents WHERE status IN ('failed', 'expired')) AS failed_webhooks_count
        "#,
    )
    .fetch_one(&state.db)
    .await?;

    #[derive(FromRow)]
    struct DailyRow {
        day: String,
        settled_minor: i64,
        escrow_locked_minor: i64,
        tx_count: i64,
    }

    let daily: Vec<DailyRow> = sqlx::query_as(
        r#"
        WITH days AS (
            SELECT generate_series(
                (NOW() AT TIME ZONE 'Asia/Jakarta')::date - INTERVAL '6 days',
                (NOW() AT TIME ZONE 'Asia/Jakarta')::date,
                INTERVAL '1 day'
            )::date AS d
        )
        SELECT
            TO_CHAR(days.d, 'YYYY-MM-DD') AS day,
            COALESCE((
                SELECT SUM(pi.amount_minor)::BIGINT
                FROM payment_intents pi
                WHERE pi.status IN ('settled', 'captured')
                  AND (pi.created_at AT TIME ZONE 'Asia/Jakarta')::date = days.d
            ), 0) AS settled_minor,
            COALESCE((
                SELECT SUM(ec.gross_amount_minor)::BIGINT
                FROM escrow_contracts ec
                WHERE (ec.created_at AT TIME ZONE 'Asia/Jakarta')::date = days.d
            ), 0) AS escrow_locked_minor,
            COALESCE((
                SELECT COUNT(*)::BIGINT
                FROM payment_intents pi
                WHERE (pi.created_at AT TIME ZONE 'Asia/Jakarta')::date = days.d
            ), 0) AS tx_count
        FROM days
        ORDER BY days.d ASC
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(AdminOverviewResponse {
        total_users: kpi.total_users,
        open_opportunities: kpi.open_opportunities,
        funded_contracts_count: kpi.funded_contracts_count,
        locked_escrow_minor: kpi.locked_escrow_minor,
        open_disputes_count: kpi.open_disputes_count,
        pending_withdrawals_count: kpi.pending_withdrawals_count,
        pending_withdrawals_minor: kpi.pending_withdrawals_minor,
        failed_webhooks_count: kpi.failed_webhooks_count,
        daily_volume_7d: daily
            .into_iter()
            .map(|r| AdminDailyVolumePoint {
                date: r.day,
                settled_minor: r.settled_minor,
                escrow_locked_minor: r.escrow_locked_minor,
                tx_count: r.tx_count,
            })
            .collect(),
    }))
}

#[utoipa::path(
    get,
    path = "/api/admin/disputes",
    responses((status = 200, body = AdminDisputesListResponse), (status = 401), (status = 403)),
    tag = "Admin"
)]
pub async fn list_admin_disputes(
    _admin: AdminContext,
    State(state): State<AppState>,
) -> Result<Json<AdminDisputesListResponse>, AppError> {
    let disputes = fetch_disputes_internal(&state.db, None).await?;
    Ok(Json(AdminDisputesListResponse { disputes }))
}

#[utoipa::path(
    post,
    path = "/api/admin/disputes/{id}/resolve",
    params(("id" = String, Path, description = "Dispute ID")),
    request_body = ResolveDisputeRequest,
    responses((status = 200, body = ResolveDisputeResponse), (status = 400), (status = 401), (status = 403), (status = 404), (status = 409)),
    tag = "Admin"
)]
pub async fn resolve_dispute(
    admin: AdminContext,
    Path(dispute_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<ResolveDisputeRequest>,
) -> Result<Json<ResolveDisputeResponse>, AppError> {
    let outcome = req.outcome.trim();
    validate_dispute_outcome(outcome)?;

    let note = req.note.trim();
    if note.len() < 5 {
        return Err(AppError::bad_request(
            "Catatan keputusan mediasi wajib diisi minimal 5 karakter.",
        ));
    }

    let mut tx = begin_financial_tx(&state.db).await?;

    #[derive(FromRow)]
    struct LockedDispute {
        id: String,
        contract_id: String,
        opportunity_id: String,
        status: String,
        conversation_id: Option<String>,
    }

    let dispute: LockedDispute = sqlx::query_as(
        "SELECT id, contract_id, opportunity_id, status, conversation_id FROM dispute_reports WHERE id = $1 FOR UPDATE",
    )
    .bind(&dispute_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Laporan sengketa tidak ditemukan."))?;

    if dispute.status != "under_review" {
        return Err(AppError::conflict(
            "Sengketa ini sudah diselesaikan sebelumnya.",
        ));
    }

    #[derive(FromRow)]
    struct LockedContract {
        id: String,
        opportunity_id: String,
        employer_id: String,
        talent_id: String,
        title: String,
        gross_amount_minor: i64,
        platform_fee_minor: i64,
        net_talent_minor: i64,
        currency: String,
        escrow_status: String,
    }

    let contract: LockedContract = sqlx::query_as(
        "SELECT id, opportunity_id, employer_id, talent_id, title, gross_amount_minor, platform_fee_minor, net_talent_minor, currency, escrow_status FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(&dispute.contract_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak escrow terkait tidak ditemukan."))?;

    if contract.escrow_status != "disputed" {
        return Err(AppError::conflict(
            "Kontrak tidak berada dalam status sengketa aktif.",
        ));
    }

    let now = Utc::now();
    let business_name: String =
        sqlx::query_scalar("SELECT business_name FROM employer_profiles WHERE user_id = $1")
            .bind(&contract.employer_id)
            .fetch_optional(&mut *tx)
            .await?
            .unwrap_or_else(|| "UMKM TiMu".to_string());

    let talent_name: String = sqlx::query_scalar("SELECT full_name FROM users WHERE id = $1")
        .bind(&contract.talent_id)
        .fetch_optional(&mut *tx)
        .await?
        .unwrap_or_else(|| "Talenta TiMu".to_string());

    let (talent_payout_minor, employer_refund_minor, next_contract_status, next_opp_status, conv_note) =
        match outcome {
            "release_to_talent" => {
                let split = calculate_escrow_breakdown(contract.gross_amount_minor)
                    .map_err(AppError::bad_request)?;
                let net_minor = if contract.net_talent_minor > 0 {
                    contract.net_talent_minor
                } else {
                    split.net_talent_minor
                };
                let fee_minor = if contract.platform_fee_minor >= 0 {
                    contract.platform_fee_minor
                } else {
                    split.platform_fee_minor
                };

                let wtx_rel_id = format!("wtx_{}", &Uuid::new_v4().simple().to_string()[..8]);
                let wtx_fee_id = format!("wtx_{}", &Uuid::new_v4().simple().to_string()[..8]);
                sqlx::query(
                    r#"
                    INSERT INTO wallet_transactions (id, talent_id, contract_id, tx_type, description, amount_minor, currency, status, created_at)
                    VALUES
                    ($1, $2, $3, 'escrow_release', $4, $5, $6, 'available', $7),
                    ($8, $2, $3, 'platform_fee', $9, $10, $6, 'completed', $7)
                    "#,
                )
                .bind(&wtx_rel_id)
                .bind(&contract.talent_id)
                .bind(&contract.id)
                .bind(format!("Keputusan Mediasi: Cair ke Talenta (90%) - {}", contract.title))
                .bind(net_minor)
                .bind(&contract.currency)
                .bind(now)
                .bind(&wtx_fee_id)
                .bind(format!("Biaya Admin Platform (10%) - {}", business_name))
                .bind(fee_minor)
                .execute(&mut *tx)
                .await?;

                #[derive(FromRow)]
                struct TalentExpRow {
                    exp_points: i32,
                    career_field: String,
                    top_skills: Value,
                }
                if let Some(t_row) = sqlx::query_as::<_, TalentExpRow>(
                    "SELECT exp_points, career_field, top_skills FROM talent_profiles WHERE user_id = $1 FOR UPDATE",
                )
                .bind(&contract.talent_id)
                .fetch_optional(&mut *tx)
                .await?
                {
                    let new_exp = t_row.exp_points + 75;
                    let new_tier = get_tier_from_exp(new_exp).level;
                    sqlx::query(
                        "UPDATE talent_profiles SET exp_points = $1, tier_level = $2, completed_gigs_count = completed_gigs_count + 1 WHERE user_id = $3",
                    )
                    .bind(new_exp)
                    .bind(new_tier)
                    .bind(&contract.talent_id)
                    .execute(&mut *tx)
                    .await?;

                    let skills_vec: Vec<String> =
                        serde_json::from_value(t_row.top_skills).unwrap_or_default();
                    let primary_skill = skills_vec
                        .first()
                        .cloned()
                        .unwrap_or_else(|| t_row.career_field.clone());
                    let badge_id = format!("badge_{}", &Uuid::new_v4().simple().to_string()[..8]);
                    let cert_id = format!("cert_{}", &Uuid::new_v4().simple().to_string()[..8]);
                    let cert_seed = Uuid::new_v4().simple().to_string();
                    let verification_code = generate_verification_code(now.year(), &cert_seed);

                    sqlx::query(
                        "INSERT INTO skill_badges (id, talent_id, badge_name, career_field, earned_from_contract_id, awarded_at) VALUES ($1, $2, $3, $4, $5, $6)",
                    )
                    .bind(&badge_id)
                    .bind(&contract.talent_id)
                    .bind(format!("Verified {primary_skill}"))
                    .bind(&t_row.career_field)
                    .bind(&contract.id)
                    .bind(now)
                    .execute(&mut *tx)
                    .await?;

                    sqlx::query(
                        r#"
                        INSERT INTO verifiable_certificates (
                            id, verification_code, contract_id, talent_id, talent_name,
                            employer_id, business_name, project_title, skills_validated, audit_hash, issued_at
                        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                        ON CONFLICT (contract_id) DO NOTHING
                        "#,
                    )
                    .bind(&cert_id)
                    .bind(&verification_code)
                    .bind(&contract.id)
                    .bind(&contract.talent_id)
                    .bind(&talent_name)
                    .bind(&contract.employer_id)
                    .bind(&business_name)
                    .bind(&contract.title)
                    .bind(json!(skills_vec))
                    .bind(format!("dispute_resolved:{}", dispute.id))
                    .bind(now)
                    .execute(&mut *tx)
                    .await?;
                }

                (
                    net_minor,
                    0_i64,
                    "released",
                    "completed",
                    format!("[MEDIASl SELESAI] Mediator mencairkan dana escrow ke talenta ({net_minor} {}). Catatan: {note}", contract.currency),
                )
            }
            "refund_to_employer" => (
                0_i64,
                contract.gross_amount_minor,
                "refunded",
                "closed",
                format!(
                    "[MEDIASI SELESAI] Mediator menyetujui pengembalian dana penuh ke UMKM ({} {}). Catatan: {note}",
                    contract.gross_amount_minor, contract.currency
                ),
            ),
            "split_settlement" => {
                let (talent_amt, employer_amt) = compute_split_settlement_amounts(
                    contract.gross_amount_minor,
                    req.talent_payout_minor,
                )?;
                let wtx_rel_id = format!("wtx_{}", &Uuid::new_v4().simple().to_string()[..8]);
                sqlx::query(
                    r#"
                    INSERT INTO wallet_transactions (id, talent_id, contract_id, tx_type, description, amount_minor, currency, status, created_at)
                    VALUES ($1, $2, $3, 'escrow_release', $4, $5, $6, 'available', $7)
                    "#,
                )
                .bind(&wtx_rel_id)
                .bind(&contract.talent_id)
                .bind(&contract.id)
                .bind(format!("Penyelesaian Mediasi Split - {}", contract.title))
                .bind(talent_amt)
                .bind(&contract.currency)
                .bind(now)
                .execute(&mut *tx)
                .await?;

                (
                    talent_amt,
                    employer_amt,
                    "released",
                    "completed",
                    format!(
                        "[MEDIASI SELESAI] Mediator menetapkan split settlement: Talenta {talent_amt} {}, UMKM refund {employer_amt} {}. Catatan: {note}",
                        contract.currency, contract.currency
                    ),
                )
            }
            _ => unreachable!("outcome already validated"),
        };

    sqlx::query("UPDATE escrow_contracts SET escrow_status = $1, updated_at = $2 WHERE id = $3")
        .bind(next_contract_status)
        .bind(now)
        .bind(&contract.id)
        .execute(&mut *tx)
        .await?;

    let mut dispute_queued_ledger: Option<String> = None;
    if talent_payout_minor > 0 {
        let pph22_minor =
            compute_pph22_pmk37(talent_payout_minor, state.config.enable_pmk37_pph22, false);
        let fee_minor =
            (contract.gross_amount_minor - talent_payout_minor - employer_refund_minor).max(0);
        let ppn_on_fee = compute_ppn_on_fee_pmk131(fee_minor, state.config.is_pkp_ppn_enabled);
        let net_after_tax = talent_payout_minor.saturating_sub(pph22_minor);
        let payout_status = if state.payments.payout.is_sandbox() {
            "disbursed"
        } else {
            "queued"
        };
        let payout_ledger_id = format!("pay_{}", &Uuid::new_v4().simple().to_string()[..10]);
        let disbursed_at_opt = if payout_status == "disbursed" {
            Some(now)
        } else {
            None
        };
        sqlx::query(
            r#"
            INSERT INTO payout_ledgers (
                id, contract_id, talent_id, employer_id, provider,
                gross_amount_minor, platform_fee_minor, pph22_withheld_minor, ppn_on_fee_minor,
                net_talent_minor, currency, status, created_at, disbursed_at
            ) VALUES (
                $1, $2, $3, $4, $5,
                $6, $7, $8, $9,
                $10, $11, $12, $13, $14
            )
            "#,
        )
        .bind(&payout_ledger_id)
        .bind(&contract.id)
        .bind(&contract.talent_id)
        .bind(&contract.employer_id)
        .bind(state.payments.payout.provider_name())
        .bind(contract.gross_amount_minor)
        .bind(fee_minor)
        .bind(pph22_minor)
        .bind(ppn_on_fee)
        .bind(net_after_tax)
        .bind(&contract.currency)
        .bind(payout_status)
        .bind(now)
        .bind(disbursed_at_opt)
        .execute(&mut *tx)
        .await?;

        if payout_status == "queued" {
            dispute_queued_ledger = Some(payout_ledger_id);
        }
    }

    if !contract.opportunity_id.is_empty() && contract.opportunity_id != "direct_hire" {
        sqlx::query("UPDATE opportunities SET status = $1, updated_at = $2 WHERE id = $3")
            .bind(next_opp_status)
            .bind(now)
            .bind(&contract.opportunity_id)
            .execute(&mut *tx)
            .await?;
    } else if !dispute.opportunity_id.is_empty() && dispute.opportunity_id != "direct_hire" {
        sqlx::query("UPDATE opportunities SET status = $1, updated_at = $2 WHERE id = $3")
            .bind(next_opp_status)
            .bind(now)
            .bind(&dispute.opportunity_id)
            .execute(&mut *tx)
            .await?;
    }

    sqlx::query(
        r#"
        UPDATE dispute_reports
        SET status = 'resolved',
            resolved_by_user_id = $1,
            resolution_outcome = $2,
            resolution_note = $3,
            talent_payout_minor = $4,
            employer_refund_minor = $5,
            resolved_at = $6
        WHERE id = $7
        "#,
    )
    .bind(&admin.user_id)
    .bind(outcome)
    .bind(note)
    .bind(talent_payout_minor)
    .bind(employer_refund_minor)
    .bind(now)
    .bind(&dispute.id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "UPDATE scheduled_jobs SET status = 'cancelled', updated_at = $1 WHERE target_id = $2 AND job_type IN ('dispute_sla_reminder', 'auto_release_escrow') AND status = 'pending'",
    )
    .bind(now)
    .bind(&contract.id)
    .execute(&mut *tx)
    .await?;

    if let Some(ref cid) = dispute.conversation_id {
        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, 'system', 'TIMU', $3, $4)",
        )
        .bind(&msg_id)
        .bind(cid)
        .bind(&conv_note)
        .bind(now)
        .execute(&mut *tx)
        .await?;

        let preview: String = conv_note.chars().take(120).collect();
        sqlx::query(
            "UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3",
        )
        .bind(&preview)
        .bind(now)
        .bind(cid)
        .execute(&mut *tx)
        .await?;
    }

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&admin.user_id),
            actor_role: Some(&admin.platform_role),
            entity_type: "dispute",
            entity_id: &dispute.id,
            action: "ADMIN_DISPUTE_RESOLVED",
            before_state: Some(json!({ "status": "under_review", "escrowStatus": "disputed" })),
            after_state: json!({
                "status": "resolved",
                "outcome": outcome,
                "contractId": contract.id,
                "nextEscrowStatus": next_contract_status,
                "talentPayoutMinor": talent_payout_minor,
                "employerRefundMinor": employer_refund_minor,
                "note": note,
            }),
        },
    )
    .await?;

    tx.commit().await?;

    if let Some(ref ledger_id) = dispute_queued_ledger {
        let _ = dispatch_queued_payout(
            &state.db,
            &state.pii_cipher,
            &state.payments.payout,
            ledger_id,
        )
        .await;
    }

    let updated = fetch_disputes_internal(&state.db, Some(&dispute.id))
        .await?
        .into_iter()
        .next()
        .ok_or_else(|| AppError::internal("Sengketa hilang setelah resolusi"))?;

    Ok(Json(ResolveDisputeResponse {
        ok: true,
        dispute: updated,
    }))
}

#[utoipa::path(
    get,
    path = "/api/admin/withdrawals",
    responses((status = 200, body = AdminWithdrawalsListResponse), (status = 401), (status = 403)),
    tag = "Admin"
)]
pub async fn list_admin_withdrawals(
    _admin: AdminContext,
    State(state): State<AppState>,
) -> Result<Json<AdminWithdrawalsListResponse>, AppError> {
    #[derive(FromRow)]
    struct Row {
        id: String,
        talent_id: String,
        talent_name: String,
        contract_id: Option<String>,
        description: String,
        amount_minor: i64,
        currency: String,
        status: String,
        payout_destination: Option<String>,
        created_at: DateTime<Utc>,
    }

    let rows: Vec<Row> = sqlx::query_as(
        r#"
        SELECT wt.id, wt.talent_id, COALESCE(u.full_name, 'Talenta TiMu') AS talent_name,
               wt.contract_id, wt.description, wt.amount_minor, wt.currency, wt.status,
               wt.payout_destination, wt.created_at
        FROM wallet_transactions wt
        LEFT JOIN users u ON u.id = wt.talent_id
        WHERE wt.tx_type = 'withdrawal'
        ORDER BY (wt.status = 'pending') DESC, wt.created_at DESC
        LIMIT 100
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(AdminWithdrawalsListResponse {
        withdrawals: rows
            .into_iter()
            .map(|r| AdminWithdrawalItem {
                id: r.id,
                talent_id: r.talent_id,
                talent_name: r.talent_name,
                contract_id: r.contract_id,
                description: r.description,
                amount_minor: r.amount_minor,
                currency: r.currency,
                status: r.status,
                payout_destination: r.payout_destination,
                created_at: r.created_at.to_rfc3339(),
            })
            .collect(),
    }))
}

#[utoipa::path(
    post,
    path = "/api/admin/withdrawals/{id}/process",
    params(("id" = String, Path, description = "Withdrawal transaction ID")),
    request_body = ProcessWithdrawalRequest,
    responses((status = 200, body = ProcessWithdrawalResponse), (status = 400), (status = 401), (status = 403), (status = 404), (status = 409)),
    tag = "Admin"
)]
pub async fn process_withdrawal(
    admin: AdminContext,
    Path(tx_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<ProcessWithdrawalRequest>,
) -> Result<Json<ProcessWithdrawalResponse>, AppError> {
    admin.require_full_admin()?;
    let next_status = match req.action.trim() {
        "approve" => {
            if state.config.app_env == "production"
                && state.config.direct_payout_mode
                && !state.config.allow_manual_admin_withdrawal
            {
                return Err(AppError::conflict(
                    "Pencairan manual oleh Admin dinonaktifkan di produksi demi kepatuhan PBI 10/2025. Gunakan jalur Direct Payout PJP berizin.",
                ));
            }
            "completed"
        }
        "reject" => "failed",
        _ => {
            return Err(AppError::bad_request(
                "Aksi penarikan harus 'approve' atau 'reject'.",
            ))
        }
    };

    let mut tx = begin_financial_tx(&state.db).await?;

    #[derive(FromRow)]
    struct LockedWtx {
        id: String,
        talent_id: String,
        contract_id: Option<String>,
        tx_type: String,
        description: String,
        amount_minor: i64,
        currency: String,
        status: String,
        payout_destination: Option<String>,
        created_at: DateTime<Utc>,
    }

    let locked: LockedWtx = sqlx::query_as(
        "SELECT id, talent_id, contract_id, tx_type, description, amount_minor, currency, status, payout_destination, created_at FROM wallet_transactions WHERE id = $1 FOR UPDATE",
    )
    .bind(&tx_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Transaksi penarikan tidak ditemukan."))?;

    if locked.tx_type != "withdrawal" {
        return Err(AppError::bad_request("Transaksi ini bukan penarikan dana."));
    }
    if locked.status != "pending" {
        return Err(AppError::conflict(
            "Penarikan ini sudah diproses sebelumnya.",
        ));
    }

    sqlx::query("UPDATE wallet_transactions SET status = $1 WHERE id = $2")
        .bind(next_status)
        .bind(&locked.id)
        .execute(&mut *tx)
        .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&admin.user_id),
            actor_role: Some(&admin.platform_role),
            entity_type: "wallet_transaction",
            entity_id: &locked.id,
            action: "ADMIN_WITHDRAWAL_PROCESSED",
            before_state: Some(json!({ "status": "pending" })),
            after_state: json!({
                "status": next_status,
                "amountMinor": locked.amount_minor,
                "note": req.note.as_deref().unwrap_or(""),
            }),
        },
    )
    .await?;

    let talent_name: String = sqlx::query_scalar("SELECT full_name FROM users WHERE id = $1")
        .bind(&locked.talent_id)
        .fetch_optional(&mut *tx)
        .await?
        .unwrap_or_else(|| "Talenta TiMu".to_string());

    tx.commit().await?;

    Ok(Json(ProcessWithdrawalResponse {
        ok: true,
        withdrawal: AdminWithdrawalItem {
            id: locked.id,
            talent_id: locked.talent_id,
            talent_name,
            contract_id: locked.contract_id,
            description: locked.description,
            amount_minor: locked.amount_minor,
            currency: locked.currency,
            status: next_status.to_string(),
            payout_destination: locked.payout_destination,
            created_at: locked.created_at.to_rfc3339(),
        },
    }))
}

#[utoipa::path(
    get,
    path = "/api/admin/users",
    responses((status = 200, body = AdminUsersListResponse), (status = 401), (status = 403)),
    tag = "Admin"
)]
pub async fn list_admin_users(
    _admin: AdminContext,
    State(state): State<AppState>,
) -> Result<Json<AdminUsersListResponse>, AppError> {
    #[derive(FromRow)]
    struct Row {
        id: String,
        email_enc: Vec<u8>,
        full_name: String,
        platform_role: String,
        active_mode: String,
        has_talent_profile: bool,
        has_employer_profile: bool,
        city: String,
        token_balance: i32,
        created_at: DateTime<Utc>,
    }

    let rows: Vec<Row> = sqlx::query_as(
        r#"
        SELECT u.id, u.email_enc, u.full_name, u.platform_role, u.active_mode,
               u.has_talent_profile, u.has_employer_profile, u.city,
               COALESCE(ep.token_balance, 0) AS token_balance,
               u.created_at
        FROM users u
        LEFT JOIN employer_profiles ep ON ep.user_id = u.id
        WHERE u.erased_at IS NULL
        ORDER BY u.created_at DESC
        LIMIT 200
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(AdminUsersListResponse {
        users: rows
            .into_iter()
            .map(|r| {
                let email = state
                    .pii_cipher
                    .decrypt(&r.id, &r.email_enc)
                    .unwrap_or_default();
                AdminUserItem {
                    id: r.id,
                    email,
                    full_name: r.full_name,
                    platform_role: r.platform_role,
                    active_mode: r.active_mode,
                    has_talent_profile: r.has_talent_profile,
                    has_employer_profile: r.has_employer_profile,
                    city: r.city,
                    token_balance: r.token_balance,
                    created_at: r.created_at.to_rfc3339(),
                }
            })
            .collect(),
    }))
}

#[utoipa::path(
    get,
    path = "/api/admin/audit-logs",
    responses((status = 200, body = AdminAuditLogsListResponse), (status = 401), (status = 403)),
    tag = "Admin"
)]
pub async fn list_admin_audit_logs(
    _admin: AdminContext,
    Query(q): Query<AuditLogsQuery>,
    State(state): State<AppState>,
) -> Result<Json<AdminAuditLogsListResponse>, AppError> {
    let limit = q.limit.unwrap_or(100).clamp(1, 200);

    #[derive(FromRow)]
    struct Row {
        seq_id: i64,
        actor_user_id: Option<String>,
        actor_role: Option<String>,
        entity_type: String,
        entity_id: String,
        action: String,
        prev_hash: String,
        entry_hash: String,
        occurred_at_wib: String,
        chain_key: Option<String>,
    }

    let rows: Vec<Row> = sqlx::query_as(
        r#"
        SELECT seq_id, actor_user_id, actor_role, entity_type, entity_id, action,
               prev_hash, entry_hash, occurred_at_wib, chain_key
        FROM audit_logs
        ORDER BY seq_id DESC
        LIMIT $1
        "#,
    )
    .bind(limit)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(AdminAuditLogsListResponse {
        logs: rows
            .into_iter()
            .map(|r| AdminAuditLogItem {
                seq_id: r.seq_id,
                actor_user_id: r.actor_user_id,
                actor_role: r.actor_role,
                entity_type: r.entity_type,
                entity_id: r.entity_id,
                action: r.action,
                prev_hash: r.prev_hash,
                entry_hash: r.entry_hash,
                occurred_at_wib: r.occurred_at_wib,
                chain_key: r.chain_key,
            })
            .collect(),
    }))
}

#[utoipa::path(
    get,
    path = "/api/admin/certificates",
    responses((status = 200, body = AdminCertificatesListResponse), (status = 401), (status = 403)),
    tag = "Admin"
)]
pub async fn list_admin_certificates(
    _admin: AdminContext,
    State(state): State<AppState>,
) -> Result<Json<AdminCertificatesListResponse>, AppError> {
    #[derive(FromRow)]
    struct Row {
        id: String,
        verification_code: String,
        contract_id: String,
        talent_id: String,
        talent_name: String,
        employer_id: String,
        business_name: String,
        project_title: String,
        skills_validated: Value,
        audit_hash: String,
        issued_at: DateTime<Utc>,
        revoked_at: Option<DateTime<Utc>>,
        revocation_reason: Option<String>,
    }

    let rows: Vec<Row> = sqlx::query_as(
        r#"
        SELECT id, verification_code, contract_id, talent_id, talent_name,
               employer_id, business_name, project_title, skills_validated,
               audit_hash, issued_at, revoked_at, revocation_reason
        FROM verifiable_certificates
        ORDER BY issued_at DESC
        LIMIT 200
        "#,
    )
    .fetch_all(&state.db)
    .await?;

    Ok(Json(AdminCertificatesListResponse {
        certificates: rows
            .into_iter()
            .map(|r| VerifiableCertificate {
                id: r.id,
                verification_code: r.verification_code,
                contract_id: r.contract_id,
                talent_id: r.talent_id,
                talent_name: r.talent_name,
                employer_id: r.employer_id,
                business_name: r.business_name,
                project_title: r.project_title,
                skills_validated: serde_json::from_value(r.skills_validated).unwrap_or_default(),
                audit_hash: r.audit_hash,
                issued_at: r.issued_at.to_rfc3339(),
                revoked_at: r.revoked_at.map(|d| d.to_rfc3339()),
                revocation_reason: r.revocation_reason,
            })
            .collect(),
    }))
}

#[utoipa::path(
    post,
    path = "/api/admin/certificates/{id}/revoke",
    params(("id" = String, Path, description = "Certificate ID")),
    request_body = RevokeCertificateRequest,
    responses((status = 200, body = RevokeCertificateResponse), (status = 400), (status = 401), (status = 403), (status = 404), (status = 409)),
    tag = "Admin"
)]
pub async fn revoke_certificate(
    admin: AdminContext,
    Path(cert_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<RevokeCertificateRequest>,
) -> Result<Json<RevokeCertificateResponse>, AppError> {
    admin.require_full_admin()?;
    let reason = req.reason.trim();
    if reason.len() < 5 {
        return Err(AppError::bad_request(
            "Alasan pencabutan sertifikat wajib diisi minimal 5 karakter.",
        ));
    }

    let mut tx = begin_financial_tx(&state.db).await?;

    #[derive(FromRow)]
    struct Row {
        id: String,
        verification_code: String,
        contract_id: String,
        talent_id: String,
        talent_name: String,
        employer_id: String,
        business_name: String,
        project_title: String,
        skills_validated: Value,
        audit_hash: String,
        issued_at: DateTime<Utc>,
        revoked_at: Option<DateTime<Utc>>,
    }

    let row: Row = sqlx::query_as(
        r#"
        SELECT id, verification_code, contract_id, talent_id, talent_name,
               employer_id, business_name, project_title, skills_validated,
               audit_hash, issued_at, revoked_at
        FROM verifiable_certificates
        WHERE id = $1
        FOR UPDATE
        "#,
    )
    .bind(&cert_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Sertifikat tidak ditemukan."))?;

    if row.revoked_at.is_some() {
        return Err(AppError::conflict("Sertifikat ini sudah dicabut."));
    }

    let now = Utc::now();
    sqlx::query(
        "UPDATE verifiable_certificates SET revoked_at = $1, revocation_reason = $2 WHERE id = $3",
    )
    .bind(now)
    .bind(reason)
    .bind(&row.id)
    .execute(&mut *tx)
    .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&admin.user_id),
            actor_role: Some(&admin.platform_role),
            entity_type: "certificate",
            entity_id: &row.id,
            action: "ADMIN_CERTIFICATE_REVOKED",
            before_state: Some(
                json!({ "verificationCode": row.verification_code, "revoked": false }),
            ),
            after_state: json!({
                "verificationCode": row.verification_code,
                "revoked": true,
                "reason": reason,
            }),
        },
    )
    .await?;

    tx.commit().await?;

    Ok(Json(RevokeCertificateResponse {
        ok: true,
        certificate: VerifiableCertificate {
            id: row.id,
            verification_code: row.verification_code,
            contract_id: row.contract_id,
            talent_id: row.talent_id,
            talent_name: row.talent_name,
            employer_id: row.employer_id,
            business_name: row.business_name,
            project_title: row.project_title,
            skills_validated: serde_json::from_value(row.skills_validated).unwrap_or_default(),
            audit_hash: row.audit_hash,
            issued_at: row.issued_at.to_rfc3339(),
            revoked_at: Some(now.to_rfc3339()),
            revocation_reason: Some(reason.to_string()),
        },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::presentation::middleware::auth::is_privileged_platform_role;

    #[test]
    fn test_admin_rbac_privileged_roles() {
        assert!(is_privileged_platform_role("admin"));
        assert!(is_privileged_platform_role("mediator"));
        assert!(!is_privileged_platform_role("user"));
        assert!(!is_privileged_platform_role(""));
    }

    #[test]
    fn test_validate_dispute_outcome() {
        assert!(validate_dispute_outcome("release_to_talent").is_ok());
        assert!(validate_dispute_outcome("refund_to_employer").is_ok());
        assert!(validate_dispute_outcome("split_settlement").is_ok());
        assert!(validate_dispute_outcome("invalid_choice").is_err());
    }

    #[test]
    fn test_compute_split_settlement_bounds() {
        assert_eq!(
            compute_split_settlement_amounts(300_000, Some(180_000)).unwrap(),
            (180_000, 120_000)
        );
        assert!(compute_split_settlement_amounts(300_000, None).is_err());
        assert!(compute_split_settlement_amounts(300_000, Some(0)).is_err());
        assert!(compute_split_settlement_amounts(300_000, Some(300_000)).is_err());
        assert!(compute_split_settlement_amounts(300_000, Some(-100)).is_err());
    }
}
