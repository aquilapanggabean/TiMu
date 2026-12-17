use axum::{
    extract::{Query, State},
    Json,
};
use serde::Serialize;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::error::AppError;
use crate::infrastructure::crypto::pii_cipher::hash_email;
use crate::infrastructure::db::repositories::{
    employer_row_to_dto, fetch_blind_talents_paginated, fetch_open_opportunities_paginated,
    fetch_user_profile, fetch_workspace_bootstrap, fetch_workspace_snapshot, talent_row_to_dto,
    EmployerProfileRow, TalentProfileRow, TokenLedgerEntryRowCompat, UserRow,
};
use crate::presentation::dto::{
    ActivateRoleRequest, BlindTalentCardData, EmployerProfile, Opportunity, TalentPublicProfile,
    TokenLedgerEntry, UpdatePreferencesRequest, UserProfile, WorkspaceBootstrapPayload,
    WorkspacePayload,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::pagination::CursorQuery;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BlindTalentsResponse {
    pub talents: Vec<BlindTalentCardData>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_cursor: Option<String>,
    pub has_more: bool,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct OpportunitiesPageResponse {
    pub opportunities: Vec<Opportunity>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_cursor: Option<String>,
    pub has_more: bool,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PreferencesResponse {
    pub profile: UserProfile,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ActivateRoleResponse {
    pub ok: bool,
    pub profile: UserProfile,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub employer_profile: Option<EmployerProfile>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_profile: Option<TalentPublicProfile>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token_ledger: Option<Vec<TokenLedgerEntry>>,
}

#[utoipa::path(
    get,
    path = "/api/workspace",
    responses((status = 200, body = WorkspacePayload)),
    tag = "Workspace"
)]
pub async fn get_workspace(
    auth: AuthContext,
    State(state): State<AppState>,
) -> Result<Json<WorkspacePayload>, AppError> {
    let payload = fetch_workspace_snapshot(
        &state.db,
        &state.pii_cipher,
        &auth.user_id,
        state.payments.summary(),
    )
    .await?;
    Ok(Json(payload))
}

#[utoipa::path(
    get,
    path = "/api/workspace/bootstrap",
    responses((status = 200, body = WorkspaceBootstrapPayload)),
    tag = "Workspace"
)]
pub async fn get_workspace_bootstrap(
    auth: AuthContext,
    State(state): State<AppState>,
) -> Result<Json<WorkspaceBootstrapPayload>, AppError> {
    let payload = fetch_workspace_bootstrap(
        &state.db,
        &state.pii_cipher,
        &auth.user_id,
        state.payments.summary(),
    )
    .await?;
    Ok(Json(payload))
}

#[utoipa::path(
    get,
    path = "/api/blind-talents",
    params(CursorQuery),
    responses((status = 200, body = BlindTalentsResponse)),
    tag = "Discovery"
)]
pub async fn get_blind_talents(
    auth: AuthContext,
    Query(q): Query<CursorQuery>,
    State(state): State<AppState>,
) -> Result<Json<BlindTalentsResponse>, AppError> {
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

    let emp_tz: String =
        sqlx::query_scalar("SELECT timezone FROM employer_profiles WHERE user_id = $1")
            .bind(&auth.user_id)
            .fetch_optional(&state.db)
            .await?
            .unwrap_or_else(|| "UTC+7".to_string());

    let limit = q.effective_limit(50, 50);
    let (talents, next_cursor, has_more) =
        fetch_blind_talents_paginated(&state.db, &user_row, &emp_tz, q.cursor.as_deref(), limit)
            .await?;
    Ok(Json(BlindTalentsResponse {
        talents,
        next_cursor,
        has_more,
    }))
}

#[utoipa::path(
    get,
    path = "/api/opportunities",
    params(CursorQuery),
    responses((status = 200, body = OpportunitiesPageResponse)),
    tag = "Discovery"
)]
pub async fn list_open_opportunities(
    _auth: AuthContext,
    Query(q): Query<CursorQuery>,
    State(state): State<AppState>,
) -> Result<Json<OpportunitiesPageResponse>, AppError> {
    let limit = q.effective_limit(20, 50);
    let (opportunities, next_cursor, has_more) =
        fetch_open_opportunities_paginated(&state.db, q.cursor.as_deref(), limit).await?;
    Ok(Json(OpportunitiesPageResponse {
        opportunities,
        next_cursor,
        has_more,
    }))
}

#[utoipa::path(
    post,
    path = "/api/workspace/preferences",
    request_body = UpdatePreferencesRequest,
    responses((status = 200, body = PreferencesResponse), (status = 400)),
    tag = "Workspace"
)]
pub async fn update_preferences(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<UpdatePreferencesRequest>,
) -> Result<Json<PreferencesResponse>, AppError> {
    if let Some(ref m) = req.active_mode {
        if m != "talent" && m != "employer" {
            return Err(AppError::bad_request(
                "activeMode harus 'talent' atau 'employer'.",
            ));
        }
    }
    if let Some(ref loc) = req.preferred_locale {
        if loc != "en" && loc != "id" {
            return Err(AppError::bad_request("preferredLocale tidak valid."));
        }
    }
    if let Some(ref cur) = req.preferred_currency {
        if !["USD", "IDR", "EUR", "GBP", "SGD"].contains(&cur.as_str()) {
            return Err(AppError::bad_request("preferredCurrency tidak valid."));
        }
    }
    if let Some(ref th) = req.theme_preference {
        if th != "light" && th != "dark" {
            return Err(AppError::bad_request("themePreference tidak valid."));
        }
    }

    let mut tx = state.db.begin().await?;
    let current: UserRow = sqlx::query_as(
        r#"
        SELECT id, email_enc, password_hash, auth_provider, full_name, avatar_url,
               active_mode, has_talent_profile, has_employer_profile, easy_mode,
               country_code, city, lat, lng, timezone, preferred_currency,
               preferred_locale, theme_preference, created_at
        FROM users WHERE id = $1 FOR UPDATE
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let next_full_name = req
        .full_name
        .as_deref()
        .map(str::trim)
        .filter(|s| s.chars().count() >= 2)
        .unwrap_or(&current.full_name);

    let (next_email_enc, next_email_hash) = if let Some(ref new_email) = req.email {
        if current.auth_provider != "demo" {
            return Err(AppError::forbidden(
                "Perubahan email akun terverifikasi tidak dapat dilakukan lewat preferensi.",
            ));
        }
        let trimmed = new_email.trim().to_lowercase();
        if !trimmed.contains('@') {
            return Err(AppError::bad_request("Format email tidak valid."));
        }
        let enc = state.pii_cipher.encrypt(&auth.user_id, &trimmed)?;
        let hash = format!("demo:{}:{}", auth.user_id, hash_email(&trimmed));
        (Some(enc), Some(hash))
    } else {
        (None, None)
    };

    sqlx::query(
        r#"
        UPDATE users SET
            active_mode = COALESCE($1, active_mode),
            has_talent_profile = COALESCE($2, has_talent_profile),
            has_employer_profile = COALESCE($3, has_employer_profile),
            full_name = $4,
            email_enc = COALESCE($5, email_enc),
            email_hash = COALESCE($6, email_hash),
            preferred_locale = COALESCE($7, preferred_locale),
            preferred_currency = COALESCE($8, preferred_currency),
            theme_preference = COALESCE($9, theme_preference),
            easy_mode = COALESCE($10, easy_mode),
            updated_at = NOW()
        WHERE id = $11
        "#,
    )
    .bind(req.active_mode)
    .bind(req.has_talent_profile)
    .bind(req.has_employer_profile)
    .bind(next_full_name)
    .bind(next_email_enc)
    .bind(next_email_hash)
    .bind(req.preferred_locale)
    .bind(req.preferred_currency)
    .bind(req.theme_preference)
    .bind(req.easy_mode)
    .bind(&auth.user_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    let profile = fetch_user_profile(&state.db, &state.pii_cipher, &auth.user_id).await?;
    Ok(Json(PreferencesResponse { profile }))
}

#[utoipa::path(
    post,
    path = "/api/workspace/activate-role",
    request_body = ActivateRoleRequest,
    responses((status = 200, body = ActivateRoleResponse), (status = 400)),
    tag = "Workspace"
)]
pub async fn activate_role(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<ActivateRoleRequest>,
) -> Result<Json<ActivateRoleResponse>, AppError> {
    if req.role != "talent" && req.role != "employer" {
        return Err(AppError::bad_request(
            "Role harus 'talent' atau 'employer'.",
        ));
    }

    let mut tx = state.db.begin().await?;
    let starter = state.config.starter_employer_tokens;

    if req.role == "employer" {
        let biz_name = req
            .business_name
            .as_deref()
            .map(str::trim)
            .filter(|s| s.chars().count() >= 2)
            .ok_or_else(|| {
                AppError::bad_request(
                    "Nama usaha dan bidang usaha wajib diisi untuk mengaktifkan mode UMKM.",
                )
            })?;
        let industry = req
            .industry
            .as_deref()
            .map(str::trim)
            .filter(|s| s.chars().count() >= 2)
            .ok_or_else(|| {
                AppError::bad_request(
                    "Nama usaha dan bidang usaha wajib diisi untuk mengaktifkan mode UMKM.",
                )
            })?;

        let was_employer: bool =
            sqlx::query_scalar("SELECT has_employer_profile FROM users WHERE id = $1 FOR UPDATE")
                .bind(&auth.user_id)
                .fetch_one(&mut *tx)
                .await?;

        let has_starter: Option<String> = sqlx::query_scalar(
            "SELECT id FROM token_ledger WHERE employer_id = $1 AND reference_id = 'starter_grant' LIMIT 1",
        )
        .bind(&auth.user_id)
        .fetch_optional(&mut *tx)
        .await?;

        let grant_starter = if !was_employer && has_starter.is_none() {
            starter
        } else {
            0
        };

        let user_row: UserRow = sqlx::query_as(
            r#"
            UPDATE users
            SET has_employer_profile = true,
                active_mode = 'employer',
                updated_at = NOW()
            WHERE id = $1
            RETURNING id, email_enc, password_hash, auth_provider, full_name, avatar_url,
                      active_mode, has_talent_profile, has_employer_profile, easy_mode,
                      country_code, city, lat, lng, timezone, preferred_currency,
                      preferred_locale, theme_preference, created_at
            "#,
        )
        .bind(&auth.user_id)
        .fetch_one(&mut *tx)
        .await?;

        let emp_row: EmployerProfileRow = sqlx::query_as(
            r#"
            UPDATE employer_profiles
            SET business_name = $1,
                industry = $2,
                city = COALESCE($3, city),
                timezone = COALESCE($4, timezone),
                token_balance = CASE
                    WHEN $5 > 0 THEN GREATEST(token_balance, $5)
                    ELSE token_balance
                END
            WHERE user_id = $6
            RETURNING user_id, business_name, industry, city, country_code, timezone,
                      token_balance, is_verified, is_premium, premium_expires_at
            "#,
        )
        .bind(biz_name)
        .bind(industry)
        .bind(req.city.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .bind(
            req.timezone
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty()),
        )
        .bind(grant_starter)
        .bind(&auth.user_id)
        .fetch_one(&mut *tx)
        .await?;

        if grant_starter > 0 {
            let tl_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
            sqlx::query(
                "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, 'Bonus Token UMKM Baru', 'starter_grant')",
            )
            .bind(&tl_id)
            .bind(&auth.user_id)
            .bind(grant_starter)
            .execute(&mut *tx)
            .await?;
        }

        let ledger_rows: Vec<TokenLedgerEntry> = sqlx::query_as::<_, TokenLedgerEntryRowCompat>(
            "SELECT id, employer_id, delta, reason, reference_id, created_at FROM token_ledger WHERE employer_id = $1 ORDER BY created_at DESC",
        )
        .bind(&auth.user_id)
        .fetch_all(&mut *tx)
        .await?
        .into_iter()
        .map(Into::into)
        .collect();

        tx.commit().await?;

        return Ok(Json(ActivateRoleResponse {
            ok: true,
            profile: crate::infrastructure::db::repositories::user_row_to_dto(
                &user_row,
                &state.pii_cipher,
            )?,
            employer_profile: Some(employer_row_to_dto(&emp_row)),
            talent_profile: None,
            token_ledger: Some(ledger_rows),
        }));
    }

    // Activate Talent mode
    let user_row: UserRow = sqlx::query_as(
        r#"
        UPDATE users
        SET has_talent_profile = true,
            active_mode = 'talent',
            full_name = COALESCE($1, full_name),
            city = COALESCE($2, city),
            updated_at = NOW()
        WHERE id = $3
        RETURNING id, email_enc, password_hash, auth_provider, full_name, avatar_url,
                  active_mode, has_talent_profile, has_employer_profile, easy_mode,
                  country_code, city, lat, lng, timezone, preferred_currency,
                  preferred_locale, theme_preference, created_at
        "#,
    )
    .bind(
        req.full_name
            .as_deref()
            .map(str::trim)
            .filter(|s| s.chars().count() >= 2),
    )
    .bind(
        req.city
            .as_deref()
            .map(str::trim)
            .filter(|s| s.chars().count() >= 2),
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let talent_row: TalentProfileRow = sqlx::query_as(
        r#"
        UPDATE talent_profiles
        SET category = COALESCE($1, category),
            career_field = COALESCE($2, career_field)
        WHERE user_id = $3
        RETURNING user_id, candidate_code, category, education_detail, experience_summary,
                  has_no_formal_experience, career_field, interests, top_skills, work_modes,
                  bootcamp_history, portfolio_url, linkedin_url, headline, exp_points,
                  tier_level, first_quest_completed, profile_completion_exp_awarded,
                  is_verified, is_premium, completed_gigs_count, avatar_palette, last_active_at
        "#,
    )
    .bind(
        req.category
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty()),
    )
    .bind(
        req.career_field
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty()),
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    let profile =
        crate::infrastructure::db::repositories::user_row_to_dto(&user_row, &state.pii_cipher)?;
    let talent_profile = talent_row_to_dto(&user_row, &talent_row);

    Ok(Json(ActivateRoleResponse {
        ok: true,
        profile,
        employer_profile: None,
        talent_profile: Some(talent_profile),
        token_ledger: None,
    }))
}
