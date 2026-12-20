use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::validators::is_safe_external_url;
use crate::error::AppError;
use crate::infrastructure::db::{
    audit_repo::{append_audit_log, AuditLogInput},
    begin_financial_tx,
    repositories::{cancel_pending_jobs_tx, fetch_conversation_messages_paginated},
};
use crate::presentation::dto::{ChatMessage, Conversation, SendMessageRequest};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::pagination::CursorQuery;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SendMessageResponse {
    pub message: ChatMessage,
    pub conversation: Conversation,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MessagesPageResponse {
    pub messages: Vec<ChatMessage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_cursor: Option<String>,
    pub has_more: bool,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GrantConsentRequest {
    pub channel: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ContactConsentStatusResponse {
    pub conversation_id: String,
    pub status: String,
    pub channel: String,
    pub employer_consented: bool,
    pub talent_consented: bool,
    pub mutual_unlocked: bool,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SharedContactsResponse {
    pub conversation_id: String,
    pub channel: String,
    pub employer_phone: String,
    pub talent_phone: String,
    pub whatsapp_deep_link: String,
}

#[utoipa::path(
    get,
    path = "/api/conversations/{id}/messages",
    params(("id" = String, Path, description = "Conversation ID"), CursorQuery),
    responses((status = 200, body = MessagesPageResponse), (status = 403), (status = 404)),
    tag = "Chat"
)]
pub async fn list_messages(
    auth: AuthContext,
    Path(conv_id): Path<String>,
    Query(q): Query<CursorQuery>,
    State(state): State<AppState>,
) -> Result<Json<MessagesPageResponse>, AppError> {
    let row: Option<(String, String)> =
        sqlx::query_as("SELECT employer_id, talent_id FROM conversations WHERE id = $1")
            .bind(&conv_id)
            .fetch_optional(&state.db)
            .await?;

    let Some((employer_id, talent_id)) = row else {
        return Err(AppError::not_found("Conversation not found."));
    };
    if auth.user_id != employer_id && auth.user_id != talent_id {
        return Err(AppError::forbidden("Anda bukan peserta percakapan ini."));
    }

    let limit = q.effective_limit(30, 100);
    let (messages, next_cursor, has_more) =
        fetch_conversation_messages_paginated(&state.db, &conv_id, q.cursor.as_deref(), limit)
            .await?;

    Ok(Json(MessagesPageResponse {
        messages,
        next_cursor,
        has_more,
    }))
}

#[utoipa::path(
    post,
    path = "/api/conversations/{id}/messages",
    params(("id" = String, Path, description = "Conversation ID")),
    request_body = SendMessageRequest,
    responses((status = 201, body = SendMessageResponse), (status = 400), (status = 403), (status = 404)),
    tag = "Chat"
)]
pub async fn send_message(
    auth: AuthContext,
    Path(conv_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<SendMessageRequest>,
) -> Result<(StatusCode, Json<SendMessageResponse>), AppError> {
    if req.body.trim().is_empty() {
        return Err(AppError::bad_request("Message cannot be empty."));
    }
    if let Some(ref url) = req.attachment_url {
        if !is_safe_external_url(url) {
            return Err(AppError::bad_request("Invalid attachment URL."));
        }
    }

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
        closed_at: Option<DateTime<Utc>>,
    }

    let mut tx = state.db.begin().await?;
    let conv: ConvJoined = sqlx::query_as(
        r#"
        SELECT c.id, c.employer_id, ep.business_name, c.talent_id,
               tu.full_name AS talent_name, tu.avatar_url AS talent_avatar_url,
               tp.candidate_code AS talent_candidate_code, c.contract_id, c.closed_at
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
    .ok_or_else(|| AppError::not_found("Conversation not found."))?;

    if conv.employer_id != auth.user_id && conv.talent_id != auth.user_id {
        return Err(AppError::forbidden("Anda bukan peserta percakapan ini."));
    }

    if conv.closed_at.is_some() {
        return Err(AppError::conflict(
            "Diskusi ini sudah ditutup tanpa kesepakatan. Pesan baru tidak dapat dikirim.",
        ));
    }

    let (active_mode, full_name): (String, String) =
        sqlx::query_as("SELECT active_mode, full_name FROM users WHERE id = $1")
            .bind(&auth.user_id)
            .fetch_one(&mut *tx)
            .await?;

    let sender_name = if active_mode == "employer" && conv.employer_id == auth.user_id {
        conv.business_name.clone()
    } else {
        full_name
    };

    let now = Utc::now();
    // Unilateral plaintext contact sharing via chat_messages is deprecated & disabled.
    // Contact sharing now requires Mutual Opt-In via /api/conversations/:id/contact-consent.
    let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let attachment_url = req
        .attachment_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    sqlx::query(
        r#"
        INSERT INTO chat_messages (
            id, conversation_id, sender_id, sender_name, body,
            attachment_url, attachment_s3_key, shared_contact_payload, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)
        "#,
    )
    .bind(&msg_id)
    .bind(&conv.id)
    .bind(&auth.user_id)
    .bind(&sender_name)
    .bind(req.body.trim())
    .bind(&attachment_url)
    .bind(req.attachment_s3_key.as_deref())
    .bind(now)
    .execute(&mut *tx)
    .await?;

    let preview: String = req.body.trim().chars().take(120).collect();
    sqlx::query(
        "UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3",
    )
    .bind(&preview)
    .bind(now)
    .bind(&conv.id)
    .execute(&mut *tx)
    .await?;

    // If talent replies in an unlocked conversation, mark talent_replied = true and cancel 48h auto-refund
    if auth.user_id == conv.talent_id {
        let unlock_id: Option<String> = sqlx::query_scalar(
            "UPDATE talent_unlocks SET talent_replied = true WHERE employer_id = $1 AND talent_id = $2 RETURNING id",
        )
        .bind(&conv.employer_id)
        .bind(&conv.talent_id)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(uid) = unlock_id {
            cancel_pending_jobs_tx(&mut tx, "auto_refund_unlock_token", &uid).await?;
        }
    }

    tx.commit().await?;

    let message = ChatMessage {
        id: msg_id,
        conversation_id: conv.id.clone(),
        sender_id: auth.user_id,
        sender_name,
        body: req.body.trim().to_string(),
        attachment_url,
        shared_contact_payload: None,
        read_at: None,
        created_at: now.to_rfc3339(),
    };

    let conversation = Conversation {
        id: conv.id.clone(),
        employer_id: conv.employer_id,
        business_name: conv.business_name,
        talent_id: conv.talent_id,
        talent_name: conv.talent_name,
        talent_avatar_url: conv.talent_avatar_url,
        talent_candidate_code: conv.talent_candidate_code,
        contract_id: conv.contract_id,
        last_message_preview: preview,
        last_message_at: now.to_rfc3339(),
        closed_at: None,
    };

    state
        .broadcast_message_created(&conv.id, message.clone(), None, None)
        .await;

    Ok((
        StatusCode::CREATED,
        Json(SendMessageResponse {
            message,
            conversation,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/conversations/{id}/contact-consent",
    params(("id" = String, Path, description = "Conversation ID")),
    request_body = GrantConsentRequest,
    responses((status = 200, body = ContactConsentStatusResponse), (status = 403), (status = 404), (status = 422)),
    tag = "Chat"
)]
pub async fn grant_contact_consent(
    auth: AuthContext,
    Path(conv_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<GrantConsentRequest>,
) -> Result<Json<ContactConsentStatusResponse>, AppError> {
    let channel = match req.channel.as_deref() {
        Some("phone") => "phone",
        _ => "whatsapp",
    };

    let mut tx = begin_financial_tx(&state.db).await?;
    let (employer_id, talent_id, contract_id, closed_at): (
        String,
        String,
        Option<String>,
        Option<DateTime<Utc>>,
    ) = sqlx::query_as(
        "SELECT employer_id, talent_id, contract_id, closed_at FROM conversations WHERE id = $1 FOR UPDATE",
    )
    .bind(&conv_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Percakapan tidak ditemukan."))?;

    let (is_employer, role_str) = if auth.user_id == employer_id {
        (true, "employer")
    } else if auth.user_id == talent_id {
        (false, "talent")
    } else {
        return Err(AppError::forbidden("Anda bukan peserta percakapan ini."));
    };

    if closed_at.is_some() {
        return Err(AppError::conflict(
            "Diskusi ini sudah ditutup tanpa kesepakatan. Tukar kontak tidak dapat dilakukan.",
        ));
    }

    let has_active_contract: bool = match contract_id.as_deref() {
        Some(cid) => sqlx::query_scalar(
            "SELECT EXISTS(
                SELECT 1 FROM escrow_contracts
                WHERE id = $1
                  AND escrow_status IN ('funded','deliverable_submitted','revision_requested','disputed')
            )",
        )
        .bind(cid)
        .fetch_one(&mut *tx)
        .await?,
        None => false,
    };

    if !has_active_contract {
        let active_unlock: bool = sqlx::query_scalar(
            r#"
            SELECT EXISTS(
                SELECT 1 FROM talent_unlocks
                WHERE employer_id = $1 AND talent_id = $2 AND refunded_at IS NULL
            ) OR EXISTS(
                SELECT 1 FROM applications
                WHERE employer_id = $1 AND talent_id = $2 AND status IN ('shortlisted', 'hired')
            )
            "#,
        )
        .bind(&employer_id)
        .bind(&talent_id)
        .fetch_one(&mut *tx)
        .await?;
        if !active_unlock {
            return Err(AppError::forbidden(
                "Buka akses kontak memerlukan kontrak aktif, pelamar yang telah disetujui, atau status buka kontak 1 Token.",
            ));
        }
    }

    let has_phone: bool = sqlx::query_scalar(
        "SELECT phone_private_enc IS NOT NULL FROM user_pii_vault WHERE user_id = $1",
    )
    .bind(&auth.user_id)
    .fetch_optional(&mut *tx)
    .await?
    .unwrap_or(false);
    if !has_phone {
        return Err(AppError::unprocessable(
            "PHONE_NOT_REGISTERED",
            "Lengkapi nomor WhatsApp pada profil Anda terlebih dahulu sebelum mengaktifkan akses kontak.",
        ));
    }

    let now = Utc::now();
    let (emp_ts, tal_ts, status): (Option<DateTime<Utc>>, Option<DateTime<Utc>>, String) =
        sqlx::query_as(
            r#"
            INSERT INTO conversation_contact_consents (
                conversation_id, channel, employer_consented_at, talent_consented_at, status, updated_at
            ) VALUES (
                $1, $2,
                CASE WHEN $3 THEN $4 ELSE NULL END,
                CASE WHEN NOT $3 THEN $4 ELSE NULL END,
                'pending_counterparty', $4
            )
            ON CONFLICT (conversation_id) DO UPDATE SET
                channel = EXCLUDED.channel,
                employer_consented_at = CASE WHEN $3 THEN $4 ELSE conversation_contact_consents.employer_consented_at END,
                talent_consented_at   = CASE WHEN NOT $3 THEN $4 ELSE conversation_contact_consents.talent_consented_at END,
                revoked_by_user_id    = NULL,
                revoked_at            = NULL,
                status = CASE
                    WHEN (CASE WHEN $3 THEN $4 ELSE conversation_contact_consents.employer_consented_at END) IS NOT NULL
                     AND (CASE WHEN NOT $3 THEN $4 ELSE conversation_contact_consents.talent_consented_at END) IS NOT NULL
                    THEN 'mutual_active'
                    ELSE 'pending_counterparty'
                END,
                updated_at = $4
            RETURNING employer_consented_at, talent_consented_at, status
            "#,
        )
        .bind(&conv_id)
        .bind(channel)
        .bind(is_employer)
        .bind(now)
        .fetch_one(&mut *tx)
        .await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some(role_str),
            entity_type: "contact_consent",
            entity_id: &conv_id,
            action: if status == "mutual_active" {
                "CONTACT_CONSENT_MUTUAL_GRANTED"
            } else {
                "CONTACT_CONSENT_REQUESTED"
            },
            before_state: None,
            after_state: json!({
                "status": status,
                "channel": channel,
                "employerConsented": emp_ts.is_some(),
                "talentConsented": tal_ts.is_some()
            }),
        },
    )
    .await?;

    tx.commit().await?;

    Ok(Json(ContactConsentStatusResponse {
        conversation_id: conv_id,
        mutual_unlocked: status == "mutual_active",
        status,
        channel: channel.to_string(),
        employer_consented: emp_ts.is_some(),
        talent_consented: tal_ts.is_some(),
    }))
}

#[utoipa::path(
    get,
    path = "/api/conversations/{id}/shared-contacts",
    params(("id" = String, Path, description = "Conversation ID")),
    responses((status = 200, body = SharedContactsResponse), (status = 403), (status = 404)),
    tag = "Chat"
)]
pub async fn get_shared_contacts(
    auth: AuthContext,
    Path(conv_id): Path<String>,
    State(state): State<AppState>,
) -> Result<(HeaderMap, Json<SharedContactsResponse>), AppError> {
    #[derive(FromRow)]
    struct MutualRow {
        employer_id: String,
        talent_id: String,
        channel: String,
        status: String,
        emp_phone_enc: Option<Vec<u8>>,
        tal_phone_enc: Option<Vec<u8>>,
    }

    let row: MutualRow = sqlx::query_as(
        r#"
        SELECT c.employer_id, c.talent_id, cc.channel, cc.status,
               ep.phone_private_enc AS emp_phone_enc,
               tp.phone_private_enc AS tal_phone_enc
        FROM conversations c
        JOIN conversation_contact_consents cc ON cc.conversation_id = c.id
        LEFT JOIN user_pii_vault ep ON ep.user_id = c.employer_id
        LEFT JOIN user_pii_vault tp ON tp.user_id = c.talent_id
        WHERE c.id = $1
        "#,
    )
    .bind(&conv_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::forbidden("Persetujuan buka kontak belum dibuat."))?;

    if auth.user_id != row.employer_id && auth.user_id != row.talent_id {
        return Err(AppError::forbidden("Anda bukan peserta percakapan ini."));
    }
    if row.status != "mutual_active" {
        return Err(AppError::forbidden(
            "Nomor WhatsApp hanya dapat diakses setelah kedua belah pihak menyetujui secara eksplisit.",
        ));
    }

    let emp_blob = row
        .emp_phone_enc
        .ok_or_else(|| AppError::not_found("Nomor UMKM tidak tersedia."))?;
    let tal_blob = row
        .tal_phone_enc
        .ok_or_else(|| AppError::not_found("Nomor Talenta tidak tersedia."))?;

    let employer_phone = state.pii_cipher.decrypt(&row.employer_id, &emp_blob)?;
    let talent_phone = state.pii_cipher.decrypt(&row.talent_id, &tal_blob)?;

    let counterparty_digits: String = (if auth.user_id == row.employer_id {
        &talent_phone
    } else {
        &employer_phone
    })
    .chars()
    .filter(|c| c.is_ascii_digit())
    .collect();

    let mut headers = HeaderMap::new();
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store, private"),
    );

    Ok((
        headers,
        Json(SharedContactsResponse {
            conversation_id: conv_id,
            channel: row.channel,
            employer_phone,
            talent_phone,
            whatsapp_deep_link: format!("https://wa.me/{counterparty_digits}"),
        }),
    ))
}

#[utoipa::path(
    delete,
    path = "/api/conversations/{id}/contact-consent",
    params(("id" = String, Path, description = "Conversation ID")),
    responses((status = 200, body = ContactConsentStatusResponse), (status = 403), (status = 404)),
    tag = "Chat"
)]
pub async fn revoke_contact_consent(
    auth: AuthContext,
    Path(conv_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<ContactConsentStatusResponse>, AppError> {
    let mut tx = begin_financial_tx(&state.db).await?;
    let (employer_id, talent_id): (String, String) =
        sqlx::query_as("SELECT employer_id, talent_id FROM conversations WHERE id = $1 FOR UPDATE")
            .bind(&conv_id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| AppError::not_found("Percakapan tidak ditemukan."))?;

    let role_str = if auth.user_id == employer_id {
        "employer"
    } else if auth.user_id == talent_id {
        "talent"
    } else {
        return Err(AppError::forbidden("Anda bukan peserta percakapan ini."));
    };

    let channel: String = sqlx::query_scalar(
        r#"
        UPDATE conversation_contact_consents
        SET status = 'revoked',
            employer_consented_at = NULL,
            talent_consented_at = NULL,
            revoked_by_user_id = $1,
            revoked_at = NOW(),
            updated_at = NOW()
        WHERE conversation_id = $2
        RETURNING channel
        "#,
    )
    .bind(&auth.user_id)
    .bind(&conv_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Persetujuan kontak tidak ditemukan."))?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some(role_str),
            entity_type: "contact_consent",
            entity_id: &conv_id,
            action: "CONTACT_CONSENT_REVOKED",
            before_state: None,
            after_state: json!({ "status": "revoked" }),
        },
    )
    .await?;

    tx.commit().await?;
    Ok(Json(ContactConsentStatusResponse {
        conversation_id: conv_id,
        status: "revoked".to_string(),
        channel,
        employer_consented: false,
        talent_consented: false,
        mutual_unlocked: false,
    }))
}
