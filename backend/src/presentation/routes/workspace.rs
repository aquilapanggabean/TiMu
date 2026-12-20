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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EmployerStarterDecision {
    RequireEmailVerification,
    Grant(i32),
}

fn resolve_employer_activation_starter(
    is_demo_session: bool,
    otp_required: bool,
    email_verified: bool,
    auth_provider: &str,
    was_employer: bool,
    has_starter_ledger: bool,
    configured_starter: i32,
) -> EmployerStarterDecision {
    if !is_demo_session && otp_required && !email_verified && auth_provider == "local" {
        return EmployerStarterDecision::RequireEmailVerification;
    }

    if !was_employer && !has_starter_ledger {
        EmployerStarterDecision::Grant(configured_starter.max(0))
    } else {
        EmployerStarterDecision::Grant(0)
    }
}

#[utoipa::path(
    post,
    path = "/api/workspace/activate-role",
    request_body = ActivateRoleRequest,
    responses((status = 200, body = ActivateRoleResponse), (status = 400), (status = 403)),
    tag = "Workspace"
)]
pub async fn activate_role(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<ActivateRoleRequest>,
) -> Result<Json<ActivateRoleResponse>, AppError> {
    state
        .verify_active_token_version(&auth.user_id, auth.token_version)
        .await?;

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

        let (was_employer, email_verified, auth_provider): (bool, bool, String) = sqlx::query_as(
            "SELECT has_employer_profile, email_verified, auth_provider FROM users WHERE id = $1 FOR UPDATE",
        )
        .bind(&auth.user_id)
        .fetch_one(&mut *tx)
        .await?;

        let has_starter: Option<String> = sqlx::query_scalar(
            "SELECT id FROM token_ledger WHERE employer_id = $1 AND reference_id = 'starter_grant' LIMIT 1",
        )
        .bind(&auth.user_id)
        .fetch_optional(&mut *tx)
        .await?;

        let grant_starter = match resolve_employer_activation_starter(
            auth.is_demo_session,
            state.email_otp.is_required(),
            email_verified,
            &auth_provider,
            was_employer,
            has_starter.is_some(),
            starter,
        ) {
            EmployerStarterDecision::RequireEmailVerification => {
                return Err(AppError::forbidden(
                    "Verifikasi email Anda terlebih dahulu sebelum mengaktifkan ruang kerja UMKM.",
                ));
            }
            EmployerStarterDecision::Grant(amount) => amount,
        };

        let old_balance: i32 = sqlx::query_scalar(
            "SELECT token_balance FROM employer_profiles WHERE user_id = $1 FOR UPDATE",
        )
        .bind(&auth.user_id)
        .fetch_one(&mut *tx)
        .await?;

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

        let added_tokens = emp_row.token_balance - old_balance;
        if added_tokens > 0 {
            let tl_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
            sqlx::query(
                "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, 'Bonus Token UMKM Baru', 'starter_grant')",
            )
            .bind(&tl_id)
            .bind(&auth.user_id)
            .bind(added_tokens)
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
                  is_verified, is_premium, open_to_work, completed_gigs_count, avatar_palette, last_active_at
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

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PublicOpportunityPreview {
    pub id: String,
    pub title: String,
    pub business_name: String,
    pub career_field: String,
    pub opportunity_type: String,
    pub work_mode: String,
    pub city: String,
    pub budget_minor: i64,
    pub currency: String,
    pub is_priority: bool,
    pub quota_total: i32,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PublicTalentPreview {
    pub candidate_code: String,
    pub career_field: String,
    pub category: String,
    pub city: String,
    pub top_skills: Vec<String>,
    pub tier_level: i32,
    pub is_verified: bool,
    pub completed_gigs_count: i32,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PublicShowcaseResponse {
    pub open_projects_count: i64,
    pub active_talents_count: i64,
    pub completed_contracts_count: i64,
    pub opportunities: Vec<PublicOpportunityPreview>,
    pub talents: Vec<PublicTalentPreview>,
}

/// Public read-only anonymized catalog preview so first-time visitors can see
/// real active projects and anonymized TM-XXXX talent skills before registering.
#[utoipa::path(
    get,
    path = "/api/public/showcase",
    responses((status = 200, body = PublicShowcaseResponse)),
    tag = "Public"
)]
pub async fn get_public_showcase(
    State(state): State<AppState>,
) -> Result<Json<PublicShowcaseResponse>, AppError> {
    #[derive(sqlx::FromRow)]
    struct OppRow {
        id: String,
        title: String,
        business_name: String,
        career_field: String,
        opportunity_type: String,
        work_mode: String,
        city: String,
        budget_minor: i64,
        currency: String,
        is_priority: bool,
        quota_total: i32,
    }

    #[derive(sqlx::FromRow)]
    struct TalRow {
        candidate_code: String,
        career_field: String,
        category: String,
        city: String,
        top_skills: serde_json::Value,
        tier_level: i32,
        is_verified: bool,
        completed_gigs_count: i32,
    }

    let open_projects_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*)::BIGINT FROM opportunities WHERE status = 'open'")
            .fetch_one(&state.db)
            .await
            .unwrap_or(0);

    let active_talents_count: i64 = sqlx::query_scalar(
        r#"
        SELECT COUNT(*)::BIGINT
        FROM talent_profiles tp
        JOIN users u ON u.id = tp.user_id
        WHERE tp.first_quest_completed = TRUE
          AND tp.open_to_work = TRUE
          AND u.erased_at IS NULL
        "#,
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let completed_contracts_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*)::BIGINT FROM escrow_contracts WHERE escrow_status = 'released'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    let opp_rows: Vec<OppRow> = sqlx::query_as(
        r#"
        SELECT o.id, o.title, ep.business_name, o.career_field, o.opportunity_type,
               o.work_mode, o.city, o.budget_minor, o.currency, o.is_priority, o.quota_total
        FROM opportunities o
        JOIN employer_profiles ep ON ep.user_id = o.employer_id
        WHERE o.status = 'open'
        ORDER BY o.is_priority DESC, o.created_at DESC
        LIMIT 6
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let tal_rows: Vec<TalRow> = sqlx::query_as(
        r#"
        SELECT tp.candidate_code, tp.career_field, tp.category, u.city,
               tp.top_skills, tp.tier_level, tp.is_verified, tp.completed_gigs_count
        FROM talent_profiles tp
        JOIN users u ON u.id = tp.user_id
        WHERE tp.first_quest_completed = TRUE
          AND tp.open_to_work = TRUE
          AND u.erased_at IS NULL
          AND tp.user_id NOT LIKE 'sess_%'
          AND tp.user_id NOT LIKE 'qa_%'
        ORDER BY tp.is_verified DESC, tp.tier_level DESC, tp.last_active_at DESC
        LIMIT 6
        "#,
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    Ok(Json(PublicShowcaseResponse {
        open_projects_count,
        active_talents_count,
        completed_contracts_count,
        opportunities: opp_rows
            .into_iter()
            .map(|o| PublicOpportunityPreview {
                id: o.id,
                title: o.title,
                business_name: o.business_name,
                career_field: o.career_field,
                opportunity_type: o.opportunity_type,
                work_mode: o.work_mode,
                city: o.city,
                budget_minor: o.budget_minor,
                currency: o.currency,
                is_priority: o.is_priority,
                quota_total: o.quota_total,
            })
            .collect(),
        talents: tal_rows
            .into_iter()
            .map(|t| PublicTalentPreview {
                candidate_code: t.candidate_code,
                career_field: t.career_field,
                category: t.category,
                city: t.city,
                top_skills: serde_json::from_value(t.top_skills).unwrap_or_default(),
                tier_level: t.tier_level,
                is_verified: t.is_verified,
                completed_gigs_count: t.completed_gigs_count,
            })
            .collect(),
    }))
}

#[cfg(test)]
mod tests {
    use super::{resolve_employer_activation_starter, EmployerStarterDecision};

    #[test]
    fn blocks_unverified_local_user_when_otp_is_required() {
        let decision =
            resolve_employer_activation_starter(false, true, false, "local", false, false, 3);
        assert_eq!(decision, EmployerStarterDecision::RequireEmailVerification);
    }

    #[test]
    fn grants_starter_once_for_verified_talent_upgrading_to_employer() {
        assert_eq!(
            resolve_employer_activation_starter(false, true, true, "local", false, false, 3),
            EmployerStarterDecision::Grant(3)
        );
        assert_eq!(
            resolve_employer_activation_starter(false, true, true, "local", false, true, 3),
            EmployerStarterDecision::Grant(0)
        );
        assert_eq!(
            resolve_employer_activation_starter(false, true, true, "local", true, false, 3),
            EmployerStarterDecision::Grant(0)
        );
    }

    #[test]
    fn allows_demo_or_google_or_non_otp_activation() {
        assert_eq!(
            resolve_employer_activation_starter(false, true, false, "google", false, false, 3),
            EmployerStarterDecision::Grant(3)
        );
        assert_eq!(
            resolve_employer_activation_starter(false, false, false, "local", false, false, 3),
            EmployerStarterDecision::Grant(3)
        );
        assert_eq!(
            resolve_employer_activation_starter(true, true, false, "local", false, false, 3),
            EmployerStarterDecision::Grant(3)
        );
    }
}
