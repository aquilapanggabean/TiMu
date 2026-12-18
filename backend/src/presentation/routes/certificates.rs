use axum::{
    extract::{Path, State},
    Json,
};
use serde::Serialize;
use sqlx::FromRow;
use utoipa::ToSchema;

use crate::error::AppError;
use crate::presentation::dto::VerifiableCertificate;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct VerifyCertificateResponse {
    pub certificate: VerifiableCertificate,
}

#[utoipa::path(
    get,
    path = "/api/certificates/{code}",
    params(("code" = String, Path, description = "Certificate verification code (e.g. TIMU-2026-A84K2P)")),
    responses((status = 200, body = VerifyCertificateResponse), (status = 404)),
    tag = "Certificates"
)]
pub async fn verify_certificate(
    Path(code): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<VerifyCertificateResponse>, AppError> {
    let normalized = code.trim().to_uppercase();

    #[derive(FromRow)]
    struct CertRow {
        id: String,
        verification_code: String,
        contract_id: String,
        talent_id: String,
        talent_name: String,
        employer_id: String,
        business_name: String,
        project_title: String,
        skills_validated: serde_json::Value,
        audit_hash: String,
        issued_at: chrono::DateTime<chrono::Utc>,
        revoked_at: Option<chrono::DateTime<chrono::Utc>>,
        revocation_reason: Option<String>,
    }

    let row: CertRow = sqlx::query_as(
        r#"
        SELECT id, verification_code, contract_id, talent_id, talent_name,
               employer_id, business_name, project_title, skills_validated,
               audit_hash, issued_at, revoked_at, revocation_reason
        FROM verifiable_certificates
        WHERE verification_code = $1
        "#,
    )
    .bind(&normalized)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::not_found("Certificate verification code not found."))?;

    let certificate = VerifiableCertificate {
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
        revoked_at: row.revoked_at.map(|dt| dt.to_rfc3339()),
        revocation_reason: row.revocation_reason,
    };

    Ok(Json(VerifyCertificateResponse { certificate }))
}
