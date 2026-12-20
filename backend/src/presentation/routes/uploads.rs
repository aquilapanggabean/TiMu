use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    Json,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::error::AppError;
use crate::infrastructure::db::repositories::fetch_user_profile;
use crate::presentation::dto::{
    PresignGetQuery, PresignGetResponse, PresignPutRequest, PresignPutResponse, UserProfile,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::state::AppState;

fn sanitize_filename(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .take(80)
        .collect();
    if cleaned.is_empty() {
        "file.bin".to_string()
    } else {
        cleaned
    }
}

async fn authorize_folder_access(
    state: &AppState,
    user_id: &str,
    folder: &str,
    ref_id: &str,
    allow_privileged_read: bool,
) -> Result<(), AppError> {
    match folder {
        "kyc" | "avatars" => {
            if ref_id != user_id {
                return Err(AppError::forbidden(
                    "Tidak memiliki akses ke berkas pribadi pengguna lain.",
                ));
            }
        }
        "disputes" | "deliverables" => {
            if allow_privileged_read {
                let role: Option<String> = sqlx::query_scalar(
                    "SELECT platform_role FROM users WHERE id = $1 AND erased_at IS NULL",
                )
                .bind(user_id)
                .fetch_optional(&state.db)
                .await?;
                if matches!(role.as_deref(), Some("admin" | "mediator")) {
                    let exists: Option<String> =
                        sqlx::query_scalar("SELECT id FROM escrow_contracts WHERE id = $1")
                            .bind(ref_id)
                            .fetch_optional(&state.db)
                            .await?;
                    if exists.is_some() {
                        return Ok(());
                    }
                }
            }
            let allowed: Option<String> = sqlx::query_scalar(
                "SELECT id FROM escrow_contracts WHERE id = $1 AND (employer_id = $2 OR talent_id = $2)",
            )
            .bind(ref_id)
            .bind(user_id)
            .fetch_optional(&state.db)
            .await?;
            if allowed.is_none() {
                return Err(AppError::forbidden(
                    "Tidak memiliki akses ke berkas kontrak ini.",
                ));
            }
        }
        "chat" => {
            let allowed: Option<(String, Option<chrono::DateTime<chrono::Utc>>)> =
                sqlx::query_as(
                    "SELECT id, closed_at FROM conversations WHERE id = $1 AND (employer_id = $2 OR talent_id = $2)",
                )
                .bind(ref_id)
                .bind(user_id)
                .fetch_optional(&state.db)
                .await?;
            match allowed {
                None => {
                    return Err(AppError::forbidden(
                        "Tidak memiliki akses ke lampiran chat ini.",
                    ));
                }
                // Downloads (allow_privileged_read) keep history readable; only new
                // uploads into a closed discussion are refused.
                Some((_, Some(_))) if !allow_privileged_read => {
                    return Err(AppError::conflict(
                        "Diskusi ini sudah ditutup tanpa kesepakatan. Lampiran baru tidak dapat diunggah.",
                    ));
                }
                Some(_) => {}
            }
        }
        _ => {
            return Err(AppError::bad_request("Folder upload tidak valid."));
        }
    }
    Ok(())
}

#[utoipa::path(
    post,
    path = "/api/uploads/presign",
    request_body = PresignPutRequest,
    responses((status = 200, body = PresignPutResponse), (status = 400), (status = 403)),
    tag = "Uploads"
)]
pub async fn presign_upload(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<PresignPutRequest>,
) -> Result<Json<PresignPutResponse>, AppError> {
    if !["avatars", "kyc", "deliverables", "disputes", "chat"].contains(&req.folder.as_str()) {
        return Err(AppError::bad_request("Folder upload tidak valid."));
    }
    state
        .s3
        .validate_upload_request(&req.content_type, req.content_length_bytes)?;

    if req.folder == "avatars" {
        let ct = req.content_type.trim().to_ascii_lowercase();
        if !matches!(ct.as_str(), "image/jpeg" | "image/png" | "image/webp") {
            return Err(AppError::bad_request(
                "Foto profil hanya mendukung format JPG, PNG, atau WEBP.",
            ));
        }
        if req.content_length_bytes > 5 * 1024 * 1024 {
            return Err(AppError::bad_request("Ukuran foto profil maksimal 5 MB."));
        }
    }

    // Enforce BOLA (OWASP API1) on PUT presign as well
    let ref_part = match req.folder.as_str() {
        "kyc" | "avatars" => auth.user_id.clone(),
        "disputes" | "deliverables" | "chat" => {
            let raw_ref = req
                .reference_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    AppError::bad_request("referenceId wajib diisi untuk folder kontrak atau chat.")
                })?;
            authorize_folder_access(&state, &auth.user_id, &req.folder, raw_ref, false).await?;
            sanitize_filename(raw_ref)
        }
        _ => return Err(AppError::bad_request("Folder upload tidak valid.")),
    };

    let safe_name = sanitize_filename(&req.file_name);
    let uid = &Uuid::new_v4().simple().to_string()[..8];
    let s3_key = format!("{}/{}/{}_{}", req.folder, ref_part, uid, safe_name);
    let expires_in_secs = 600_u64;

    let upload_url = state
        .s3
        .presign_put(
            &s3_key,
            req.content_type.trim(),
            req.content_length_bytes,
            expires_in_secs,
        )
        .await?;

    Ok(Json(PresignPutResponse {
        upload_url,
        s3_key,
        expires_in_secs,
        method: "PUT".to_string(),
    }))
}

#[utoipa::path(
    get,
    path = "/api/uploads/presign",
    params(("s3Key" = String, Query, description = "S3 object key")),
    responses((status = 200, body = PresignGetResponse), (status = 400), (status = 403)),
    tag = "Uploads"
)]
pub async fn presign_download(
    auth: AuthContext,
    Query(query): Query<PresignGetQuery>,
    State(state): State<AppState>,
) -> Result<Json<PresignGetResponse>, AppError> {
    let key = query.s3_key.trim();
    if key.is_empty() || key.contains("..") {
        return Err(AppError::bad_request("s3Key tidak valid."));
    }

    let mut parts = key.split('/');
    let folder = parts.next().unwrap_or("");
    let ref_id = parts.next().unwrap_or("");

    match folder {
        "avatars" => {
            // Avatar images are scoped per user prefix; allow authenticated access or own prefix
            if ref_id.is_empty() {
                return Err(AppError::bad_request("s3Key avatar tidak valid."));
            }
        }
        "kyc" | "disputes" | "deliverables" | "chat" => {
            authorize_folder_access(&state, &auth.user_id, folder, ref_id, true).await?;
            // TiMu Design Vault: block employer from presigning master deliverables until Escrow is released
            if folder == "deliverables" && !key.contains("/preview_") {
                let row: Option<(String, String)> = sqlx::query_as(
                    "SELECT employer_id, escrow_status FROM escrow_contracts WHERE id = $1",
                )
                .bind(ref_id)
                .fetch_optional(&state.db)
                .await?;
                if let Some((emp_id, escrow_status)) = row {
                    if emp_id == auth.user_id && escrow_status != "released" {
                        return Err(AppError::forbidden(
                            "File master terkunci hingga dana Escrow dicairkan. Gunakan pratinjau ber-watermark untuk meninjau hasil kerja.",
                        ));
                    }
                }
            }
        }
        _ => {
            return Err(AppError::forbidden("Prefix objek tidak diizinkan."));
        }
    }

    let expires_in_secs = 600_u64;
    let download_url = state.s3.presign_get(key, expires_in_secs).await?;

    Ok(Json(PresignGetResponse {
        download_url,
        s3_key: key.to_string(),
        expires_in_secs,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAvatarRequest {
    pub s3_key: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAvatarResponse {
    pub avatar_url: String,
    pub profile: UserProfile,
}

#[utoipa::path(
    patch,
    path = "/api/account/avatar",
    request_body = UpdateAvatarRequest,
    responses((status = 200, body = UpdateAvatarResponse), (status = 400), (status = 403)),
    tag = "Uploads"
)]
pub async fn update_account_avatar(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<UpdateAvatarRequest>,
) -> Result<Json<UpdateAvatarResponse>, AppError> {
    let avatar_url = match req
        .s3_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        None => String::new(),
        Some(key) => {
            if key.contains("..") || key.starts_with('/') {
                return Err(AppError::bad_request("s3Key avatar tidak valid."));
            }
            let expected_prefix = format!("avatars/{}/", auth.user_id);
            if !key.starts_with(&expected_prefix) {
                return Err(AppError::forbidden(
                    "Tidak diizinkan menggunakan berkas avatar milik pengguna lain.",
                ));
            }
            format!("/api/avatars/{key}")
        }
    };

    sqlx::query("UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2")
        .bind(&avatar_url)
        .bind(&auth.user_id)
        .execute(&state.db)
        .await?;

    let profile = fetch_user_profile(&state.db, &state.pii_cipher, &auth.user_id).await?;
    Ok(Json(UpdateAvatarResponse {
        avatar_url,
        profile,
    }))
}

/// Streams/redirects a stored avatar key (`avatars/{user_id}/{file}`) via a short-lived S3 presigned GET URL
/// so the underlying S3 bucket stays 100% private.
pub async fn serve_avatar_redirect(
    Path(raw_key): Path<String>,
    State(state): State<AppState>,
) -> Result<(StatusCode, HeaderMap), AppError> {
    let key = raw_key.trim_start_matches('/').trim();
    let lower = key.to_ascii_lowercase();
    let is_image_ext = lower.ends_with(".jpg")
        || lower.ends_with(".jpeg")
        || lower.ends_with(".png")
        || lower.ends_with(".webp");
    if !key.starts_with("avatars/") || key.contains("..") || key.len() > 240 || !is_image_ext {
        return Err(AppError::bad_request("Key avatar tidak valid."));
    }
    let signed_url = state.s3.presign_get(key, 300).await?;
    let mut headers = HeaderMap::new();
    headers.insert(
        header::LOCATION,
        HeaderValue::from_str(&signed_url)
            .map_err(|_| AppError::internal("Invalid presigned avatar URL"))?,
    );
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, max-age=240"),
    );
    Ok((StatusCode::TEMPORARY_REDIRECT, headers))
}
