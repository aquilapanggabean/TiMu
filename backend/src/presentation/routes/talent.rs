use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::first_quest::{
    calculate_first_quest_exp, can_apply_to_budget_for_tier, compute_profile_completeness,
    evaluate_first_quest_steps, get_tier_from_exp, max_active_applications_for_tier,
    validate_top_skills, FirstQuestInput, TierInfo, PROFILE_COMPLETION_EXP_REWARD,
};
use crate::domain::money::{CurrencyCode, MIN_WITHDRAW_IDR_MINOR};
use crate::domain::validators::is_safe_external_url;
use crate::error::AppError;
use crate::infrastructure::crypto::pii_cipher::{hash_email, hash_sha256_hex, mask_destination};
use crate::infrastructure::db::{
    audit_repo::{append_audit_log, AuditLogInput},
    begin_financial_tx,
    repositories::{
        employer_row_to_dto, fetch_user_checkout_identity, fetch_user_token_ledger,
        fetch_user_wallet_transactions, fetch_wallet_transactions_paginated, talent_row_to_dto,
        user_row_to_dto, EmployerProfileRow, TalentProfileRow, UserRow,
    },
};
use crate::infrastructure::payment::{CheckoutRequest, CheckoutResponse, PaymentProvider};
use crate::presentation::dto::{
    Application, ApplyOpportunityRequest, EmployerProfile, FirstQuestRequest, TalentPublicProfile,
    TokenLedgerEntry, UpdateTalentProfileRequest, UserProfile, WalletTransaction, WithdrawRequest,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::pagination::CursorQuery;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct FirstQuestResponse {
    pub profile: UserProfile,
    pub talent_profile: TalentPublicProfile,
    pub tier: TierInfo,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTalentProfileResponse {
    pub profile: UserProfile,
    pub talent_profile: TalentPublicProfile,
    pub exp_awarded: i32,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ApplyResponse {
    pub application: Application,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WithdrawResponse {
    pub transaction: WalletTransaction,
    pub payout: crate::infrastructure::payment::CheckoutResponse,
    pub wallet_transactions: Vec<WalletTransaction>,
}

const TESTING_TOPUP_EMAIL: &str = "alwansuryadi25@gmail.com";

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SandboxTopUpRequest {
    #[serde(default)]
    pub amount_minor: Option<i64>,
    #[serde(default)]
    pub add_tokens: Option<i32>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SandboxTopUpResponse {
    pub credited_minor: i64,
    pub credited_tokens: i32,
    pub wallet_transactions: Vec<WalletTransaction>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub employer_profile: Option<EmployerProfile>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token_ledger: Option<Vec<TokenLedgerEntry>>,
}

#[utoipa::path(
    post,
    path = "/api/talent/first-quest",
    request_body = FirstQuestRequest,
    responses((status = 200, body = FirstQuestResponse), (status = 400)),
    tag = "Talent"
)]
pub async fn complete_first_quest(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<FirstQuestRequest>,
) -> Result<Json<FirstQuestResponse>, AppError> {
    if !is_safe_external_url(&req.portfolio_url) {
        return Err(AppError::bad_request(
            "URL portofolio harus menggunakan http atau https.",
        ));
    }
    let unique_skills = validate_top_skills(&req.top_skills).map_err(AppError::bad_request)?;
    if req.interests.is_empty() {
        return Err(AppError::bad_request("Pilih minimal 1 minat kolaborasi."));
    }
    if req.work_modes.is_empty() {
        return Err(AppError::bad_request("Pilih minimal 1 mode kerja."));
    }

    let steps = evaluate_first_quest_steps(&FirstQuestInput {
        full_name: &req.full_name,
        phone_private: &req.phone_private,
        city: &req.city,
        timezone: &req.timezone,
        work_modes: &req.work_modes,
        category: &req.category,
        education_detail: &req.education_detail,
        has_no_formal_experience: req.has_no_formal_experience,
        experience_summary: &req.experience_summary,
        career_field: &req.career_field,
        top_skills: &unique_skills,
        interests: &req.interests,
    });
    let quest_exp = calculate_first_quest_exp(steps);

    let mut tx = state.db.begin().await?;
    let current_exp: i32 =
        sqlx::query_scalar("SELECT exp_points FROM talent_profiles WHERE user_id = $1 FOR UPDATE")
            .bind(&auth.user_id)
            .fetch_one(&mut *tx)
            .await?;

    let next_exp = current_exp.max(quest_exp);
    let tier = get_tier_from_exp(next_exp);

    let phone_enc = state
        .pii_cipher
        .encrypt(&auth.user_id, req.phone_private.trim())?;
    sqlx::query(
        r#"
        INSERT INTO user_pii_vault (user_id, phone_private_enc, updated_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (user_id) DO UPDATE SET phone_private_enc = EXCLUDED.phone_private_enc, updated_at = NOW()
        "#,
    )
    .bind(&auth.user_id)
    .bind(&phone_enc)
    .execute(&mut *tx)
    .await?;

    let user_row: UserRow = sqlx::query_as(
        r#"
        UPDATE users
        SET full_name = $1, city = $2, country_code = $3, timezone = $4, updated_at = NOW()
        WHERE id = $5
        RETURNING id, email_enc, password_hash, auth_provider, full_name, avatar_url,
                  active_mode, has_talent_profile, has_employer_profile, easy_mode,
                  country_code, city, lat, lng, timezone, preferred_currency,
                  preferred_locale, theme_preference, created_at
        "#,
    )
    .bind(req.full_name.trim())
    .bind(req.city.trim())
    .bind(req.country_code.trim())
    .bind(req.timezone.trim())
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let exp_summary = if req.has_no_formal_experience {
        "No formal work experience yet. Ready for mentored First Quest and SME Escrow projects."
            .to_string()
    } else {
        req.experience_summary.trim().to_string()
    };

    let talent_row: TalentProfileRow = sqlx::query_as(
        r#"
        UPDATE talent_profiles
        SET category = $1,
            education_detail = $2,
            has_no_formal_experience = $3,
            experience_summary = $4,
            bootcamp_history = $5,
            interests = $6,
            career_field = $7,
            top_skills = $8,
            work_modes = $9,
            portfolio_url = $10,
            exp_points = $11,
            tier_level = $12,
            first_quest_completed = true,
            last_active_at = NOW()
        WHERE user_id = $13
        RETURNING user_id, candidate_code, category, education_detail, experience_summary,
                  has_no_formal_experience, career_field, interests, top_skills, work_modes,
                  bootcamp_history, portfolio_url, linkedin_url, headline, exp_points,
                  tier_level, first_quest_completed, profile_completion_exp_awarded,
                  is_verified, is_premium, open_to_work, completed_gigs_count, avatar_palette, last_active_at
        "#,
    )
    .bind(req.category.trim())
    .bind(req.education_detail.trim())
    .bind(req.has_no_formal_experience)
    .bind(&exp_summary)
    .bind(req.bootcamp_history.trim())
    .bind(json!(&req.interests))
    .bind(req.career_field.trim())
    .bind(json!(&unique_skills))
    .bind(json!(&req.work_modes))
    .bind(req.portfolio_url.trim())
    .bind(next_exp)
    .bind(tier.level)
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(FirstQuestResponse {
        profile: user_row_to_dto(&user_row, &state.pii_cipher)?,
        talent_profile: talent_row_to_dto(&user_row, &talent_row),
        tier,
    }))
}

#[utoipa::path(
    post,
    path = "/api/talent/profile",
    request_body = UpdateTalentProfileRequest,
    responses((status = 200, body = UpdateTalentProfileResponse), (status = 400)),
    tag = "Talent"
)]
pub async fn update_talent_profile(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<UpdateTalentProfileRequest>,
) -> Result<Json<UpdateTalentProfileResponse>, AppError> {
    if req.full_name.trim().chars().count() < 2 {
        return Err(AppError::bad_request("Nama lengkap minimal 2 karakter."));
    }
    if !is_safe_external_url(&req.portfolio_url) || !is_safe_external_url(&req.linkedin_url) {
        return Err(AppError::bad_request(
            "URL harus menggunakan protokol http atau https.",
        ));
    }

    let mut tx = state.db.begin().await?;
    let user_row: UserRow = sqlx::query_as(
        r#"
        UPDATE users
        SET full_name = $1, city = $2, timezone = $3, updated_at = NOW()
        WHERE id = $4
        RETURNING id, email_enc, password_hash, auth_provider, full_name, avatar_url,
                  active_mode, has_talent_profile, has_employer_profile, easy_mode,
                  country_code, city, lat, lng, timezone, preferred_currency,
                  preferred_locale, theme_preference, created_at
        "#,
    )
    .bind(req.full_name.trim())
    .bind(req.city.trim())
    .bind(req.timezone.trim())
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let existing_t: TalentProfileRow = sqlx::query_as(
        r#"
        SELECT user_id, candidate_code, category, education_detail, experience_summary,
               has_no_formal_experience, career_field, interests, top_skills, work_modes,
               bootcamp_history, portfolio_url, linkedin_url, headline, exp_points,
               tier_level, first_quest_completed, profile_completion_exp_awarded,
               is_verified, is_premium, open_to_work, completed_gigs_count, avatar_palette, last_active_at
        FROM talent_profiles WHERE user_id = $1 FOR UPDATE
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let next_career = req
        .career_field
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&existing_t.career_field)
        .to_string();

    let next_skills: Vec<String> = req.top_skills.unwrap_or_else(|| {
        serde_json::from_value(existing_t.top_skills.clone()).unwrap_or_default()
    });
    let next_interests: Vec<String> = req.interests.unwrap_or_else(|| {
        serde_json::from_value(existing_t.interests.clone()).unwrap_or_default()
    });

    let mut exp_awarded = 0;
    let mut next_exp = existing_t.exp_points;
    let mut next_tier = existing_t.tier_level;
    let mut next_awarded_flag = existing_t.profile_completion_exp_awarded;

    if !existing_t.profile_completion_exp_awarded
        && compute_profile_completeness(
            &user_row.full_name,
            req.education_detail.trim(),
            req.experience_summary.trim(),
            &next_skills,
            &next_interests,
            &next_career,
        )
    {
        exp_awarded = PROFILE_COMPLETION_EXP_REWARD;
        next_exp += exp_awarded;
        next_tier = get_tier_from_exp(next_exp).level;
        next_awarded_flag = true;
    }

    let updated_t: TalentProfileRow = sqlx::query_as(
        r#"
        UPDATE talent_profiles
        SET education_detail = $1,
            experience_summary = $2,
            bootcamp_history = $3,
            portfolio_url = $4,
            linkedin_url = $5,
            career_field = $6,
            top_skills = $7,
            interests = $8,
            exp_points = $9,
            tier_level = $10,
            profile_completion_exp_awarded = $11,
            last_active_at = NOW()
        WHERE user_id = $12
        RETURNING user_id, candidate_code, category, education_detail, experience_summary,
                  has_no_formal_experience, career_field, interests, top_skills, work_modes,
                  bootcamp_history, portfolio_url, linkedin_url, headline, exp_points,
                  tier_level, first_quest_completed, profile_completion_exp_awarded,
                  is_verified, is_premium, open_to_work, completed_gigs_count, avatar_palette, last_active_at
        "#,
    )
    .bind(req.education_detail.trim())
    .bind(req.experience_summary.trim())
    .bind(req.bootcamp_history.trim())
    .bind(req.portfolio_url.trim())
    .bind(req.linkedin_url.trim())
    .bind(&next_career)
    .bind(json!(&next_skills))
    .bind(json!(&next_interests))
    .bind(next_exp)
    .bind(next_tier)
    .bind(next_awarded_flag)
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok(Json(UpdateTalentProfileResponse {
        profile: user_row_to_dto(&user_row, &state.pii_cipher)?,
        talent_profile: talent_row_to_dto(&user_row, &updated_t),
        exp_awarded,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateOpenToWorkRequest {
    pub open_to_work: bool,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateOpenToWorkResponse {
    pub open_to_work: bool,
    pub talent_profile: TalentPublicProfile,
}

#[utoipa::path(
    patch,
    path = "/api/talent/open-to-work",
    request_body = UpdateOpenToWorkRequest,
    responses((status = 200, body = UpdateOpenToWorkResponse), (status = 404)),
    tag = "Talent"
)]
pub async fn update_open_to_work(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<UpdateOpenToWorkRequest>,
) -> Result<Json<UpdateOpenToWorkResponse>, AppError> {
    let user_row: UserRow = sqlx::query_as(
        r#"
        SELECT id, email_enc, password_hash, auth_provider, full_name, avatar_url,
               active_mode, has_talent_profile, has_employer_profile, easy_mode,
               country_code, city, lat, lng, timezone, preferred_currency,
               preferred_locale, theme_preference, created_at
        FROM users WHERE id = $1 AND erased_at IS NULL
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&state.db)
    .await?;

    let updated_t: TalentProfileRow = sqlx::query_as(
        r#"
        UPDATE talent_profiles
        SET open_to_work = $1, last_active_at = NOW()
        WHERE user_id = $2
        RETURNING user_id, candidate_code, category, education_detail, experience_summary,
                  has_no_formal_experience, career_field, interests, top_skills, work_modes,
                  bootcamp_history, portfolio_url, linkedin_url, headline, exp_points,
                  tier_level, first_quest_completed, profile_completion_exp_awarded,
                  is_verified, is_premium, open_to_work, completed_gigs_count, avatar_palette, last_active_at
        "#,
    )
    .bind(req.open_to_work)
    .bind(&auth.user_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::not_found("Profil talenta tidak ditemukan."))?;

    Ok(Json(UpdateOpenToWorkResponse {
        open_to_work: updated_t.open_to_work,
        talent_profile: talent_row_to_dto(&user_row, &updated_t),
    }))
}

#[utoipa::path(
    post,
    path = "/api/opportunities/{id}/apply",
    params(("id" = String, Path, description = "Opportunity ID")),
    request_body = ApplyOpportunityRequest,
    responses((status = 201, body = ApplyResponse), (status = 400), (status = 404), (status = 409)),
    tag = "Talent"
)]
pub async fn apply_to_opportunity(
    auth: AuthContext,
    Path(opp_id): Path<String>,
    State(state): State<AppState>,
    Json(req): Json<ApplyOpportunityRequest>,
) -> Result<(StatusCode, Json<ApplyResponse>), AppError> {
    if req.pitch.trim().chars().count() < 10 {
        return Err(AppError::bad_request("Masukkan pitch minimal 10 karakter."));
    }
    if !is_safe_external_url(&req.portfolio_link) {
        return Err(AppError::bad_request(
            "Portfolio link must be http or https.",
        ));
    }

    #[derive(FromRow)]
    struct OppTarget {
        id: String,
        employer_id: String,
        title: String,
        status: String,
        budget_minor: i64,
        currency: String,
        business_name: String,
    }

    let opp: OppTarget = sqlx::query_as(
        r#"
        SELECT o.id, o.employer_id, o.title, o.status, o.budget_minor, o.currency, ep.business_name
        FROM opportunities o
        JOIN employer_profiles ep ON ep.user_id = o.employer_id
        WHERE o.id = $1
        "#,
    )
    .bind(&opp_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::not_found("Proyek tidak ditemukan."))?;

    if opp.status != "open" {
        return Err(AppError::conflict(
            "Proyek belum tayang atau sudah tidak menerima pelamar.",
        ));
    }

    let app_id = format!("{}_{}", opp.id, auth.user_id);
    let dup: Option<String> = sqlx::query_scalar("SELECT id FROM applications WHERE id = $1")
        .bind(&app_id)
        .fetch_optional(&state.db)
        .await?;
    if dup.is_some() {
        return Err(AppError::conflict("Anda sudah melamar proyek ini."));
    }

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

    let t_row: TalentProfileRow = sqlx::query_as(
        r#"
        SELECT user_id, candidate_code, category, education_detail, experience_summary,
               has_no_formal_experience, career_field, interests, top_skills, work_modes,
               bootcamp_history, portfolio_url, linkedin_url, headline, exp_points,
               tier_level, first_quest_completed, profile_completion_exp_awarded,
               is_verified, is_premium, open_to_work, completed_gigs_count, avatar_palette, last_active_at
        FROM talent_profiles WHERE user_id = $1
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&state.db)
    .await?;

    let portfolio_link = if req.portfolio_link.trim().is_empty() {
        t_row.portfolio_url.clone()
    } else {
        req.portfolio_link.trim().to_string()
    };

    let now = chrono::Utc::now();
    let mut tx = begin_financial_tx(&state.db).await?;
    sqlx::query("SELECT user_id FROM talent_profiles WHERE user_id = $1 FOR UPDATE")
        .bind(&auth.user_id)
        .execute(&mut *tx)
        .await?;

    if state.config.strict_tier_quotas {
        if !can_apply_to_budget_for_tier(t_row.tier_level, &opp.currency, opp.budget_minor) {
            return Err(AppError::forbidden(
                "Proyek bernilai di atas Rp500.000 membutuhkan minimal Tier Rising Lv 2.",
            ));
        }
        if let Some(limit) = max_active_applications_for_tier(t_row.tier_level) {
            let active_count: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM applications WHERE talent_id = $1 AND status IN ('applied', 'shortlisted')",
            )
            .bind(&auth.user_id)
            .fetch_one(&mut *tx)
            .await?;
            if (active_count as usize) >= limit {
                return Err(AppError::conflict(format!(
                    "Kuota maksimal {limit} lamaran aktif untuk Tier Lv {} telah tercapai.",
                    t_row.tier_level
                )));
            }
        }
    }

    sqlx::query(
        r#"
        INSERT INTO applications (id, opportunity_id, employer_id, talent_id, pitch, portfolio_link, status, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, 'applied', $7)
        "#,
    )
    .bind(&app_id)
    .bind(&opp.id)
    .bind(&opp.employer_id)
    .bind(&auth.user_id)
    .bind(req.pitch.trim())
    .bind(&portfolio_link)
    .bind(now)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    let skills: Vec<String> = serde_json::from_value(t_row.top_skills).unwrap_or_default();
    let application = Application {
        id: app_id,
        opportunity_id: opp.id,
        opportunity_title: opp.title,
        employer_id: opp.employer_id,
        business_name: opp.business_name,
        talent_id: auth.user_id,
        candidate_code: t_row.candidate_code,
        talent_name: Some(user_row.full_name),
        talent_headline: Some(format!("{} · {}", t_row.category, t_row.career_field)),
        talent_education: Some(t_row.education_detail),
        talent_city: Some(user_row.city),
        talent_career_field: Some(t_row.career_field),
        talent_completed_gigs_count: Some(t_row.completed_gigs_count),
        talent_avatar_url: if user_row.avatar_url.is_empty() {
            None
        } else {
            Some(user_row.avatar_url)
        },
        talent_skills: skills,
        talent_tier_level: t_row.tier_level,
        talent_verified: t_row.is_verified,
        pitch: req.pitch.trim().to_string(),
        portfolio_link,
        status: "applied".to_string(),
        created_at: now.to_rfc3339(),
    };

    Ok((StatusCode::CREATED, Json(ApplyResponse { application })))
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WalletTransactionsPageResponse {
    pub wallet_transactions: Vec<WalletTransaction>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_cursor: Option<String>,
    pub has_more: bool,
}

#[utoipa::path(
    get,
    path = "/api/wallet/transactions",
    params(CursorQuery),
    responses((status = 200, body = WalletTransactionsPageResponse)),
    tag = "Talent"
)]
pub async fn list_wallet_transactions(
    auth: AuthContext,
    Query(q): Query<CursorQuery>,
    State(state): State<AppState>,
) -> Result<Json<WalletTransactionsPageResponse>, AppError> {
    let limit = q.effective_limit(25, 50);
    let (wallet_transactions, next_cursor, has_more) =
        fetch_wallet_transactions_paginated(&state.db, &auth.user_id, q.cursor.as_deref(), limit)
            .await?;
    Ok(Json(WalletTransactionsPageResponse {
        wallet_transactions,
        next_cursor,
        has_more,
    }))
}

#[utoipa::path(
    post,
    path = "/api/wallet/withdraw",
    request_body = WithdrawRequest,
    responses((status = 201, body = WithdrawResponse), (status = 400)),
    tag = "Talent"
)]
pub async fn withdraw_wallet(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<WithdrawRequest>,
) -> Result<(StatusCode, Json<WithdrawResponse>), AppError> {
    state
        .verify_active_token_version(&auth.user_id, auth.token_version)
        .await?;

    if req.amount_minor <= 0 || req.payout_destination.trim().chars().count() < 4 {
        return Err(AppError::bad_request(
            "Provide a valid withdrawal amount and payout destination.",
        ));
    }
    let currency = CurrencyCode::from_str_code(&req.currency)
        .ok_or_else(|| AppError::bad_request("Mata uang tidak didukung."))?;

    if state.config.strict_withdraw_min
        && currency == CurrencyCode::IDR
        && req.amount_minor < MIN_WITHDRAW_IDR_MINOR
    {
        return Err(AppError::bad_request(
            "Minimal penarikan saldo adalah Rp50.000.",
        ));
    }

    let trimmed_dest = req.payout_destination.trim().to_string();
    let masked_dest = mask_destination(&trimmed_dest);
    let dest_hash = hash_sha256_hex(&trimmed_dest);
    let wtx_id = format!("wtx_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let desc = format!("Payout to {trimmed_dest}");
    let now = chrono::Utc::now();

    // Phase 1 (Short ACID TX): lock user, verify balance, reserve pending withdrawal, then release DB lock BEFORE external call
    let mut tx = begin_financial_tx(&state.db).await?;
    sqlx::query("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(&auth.user_id)
        .execute(&mut *tx)
        .await?;

    let is_sandbox_payout = state.payments.payout.is_sandbox();

    let available_minor: i64 = sqlx::query_scalar(
        r#"
        SELECT COALESCE(SUM(
            CASE
                WHEN tx_type = 'escrow_release' AND (status = 'available' OR ($3 AND status = 'completed')) THEN amount_minor
                WHEN tx_type = 'withdrawal' AND status <> 'failed' THEN -amount_minor
                ELSE 0
            END
        ), 0)::BIGINT
        FROM wallet_transactions
        WHERE talent_id = $1 AND currency = $2
        "#,
    )
    .bind(&auth.user_id)
    .bind(currency.as_str())
    .bind(is_sandbox_payout)
    .fetch_one(&mut *tx)
    .await?;

    if state.config.direct_payout_mode
        && !is_sandbox_payout
        && state.config.app_env == "production"
        && !state.config.allow_manual_admin_withdrawal
        && available_minor <= 0
    {
        return Err(AppError::bad_request(
            "Pembayaran hasil kontrak kini disalurkan otomatis via Direct Payout PJP berizin (PBI 10/2025) langsung ke rekening Anda saat proyek dirilis.",
        ));
    }

    if req.amount_minor > available_minor {
        return Err(AppError::bad_request(
            "Withdrawal exceeds available balance in this currency.",
        ));
    }

    sqlx::query(
        r#"
        INSERT INTO wallet_transactions (id, talent_id, tx_type, description, amount_minor, currency, status, payout_destination, created_at)
        VALUES ($1, $2, 'withdrawal', $3, $4, $5, 'pending', $6, $7)
        "#,
    )
    .bind(&wtx_id)
    .bind(&auth.user_id)
    .bind(&desc)
    .bind(req.amount_minor)
    .bind(currency.as_str())
    .bind(&trimmed_dest)
    .bind(now)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    // Phase 2 & 3: Route via licensed DirectPayoutProvider when direct_payout_mode is active
    let payout = if state.config.direct_payout_mode {
        let mut acct_holder = String::new();
        let mut channel_code = "BANK_TRANSFER".to_string();
        let mut acct_num = trimmed_dest.clone();

        if !state.payments.payout.is_sandbox() {
            #[derive(FromRow)]
            struct VaultBank {
                user_dek_wrapped: Option<Vec<u8>>,
                payout_bank_code: Option<String>,
                payout_account_number_enc: Option<Vec<u8>>,
                payout_account_holder_name: Option<String>,
            }
            let vb: Option<VaultBank> = sqlx::query_as(
                "SELECT user_dek_wrapped, payout_bank_code, payout_account_number_enc, payout_account_holder_name FROM user_pii_vault WHERE user_id = $1",
            )
            .bind(&auth.user_id)
            .fetch_optional(&state.db)
            .await?;
            let Some(v) = vb else {
                let mut fail_tx = begin_financial_tx(&state.db).await?;
                sqlx::query("UPDATE wallet_transactions SET status = 'failed' WHERE id = $1")
                    .bind(&wtx_id)
                    .execute(&mut *fail_tx)
                    .await?;
                fail_tx.commit().await?;
                return Err(AppError::bad_request(
                    "Lengkapi profil rekening Direct Payout terlebih dahulu sebelum menarik saldo.",
                ));
            };
            let (Some(code), Some(enc), Some(holder)) = (
                v.payout_bank_code
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty()),
                v.payout_account_number_enc.as_deref(),
                v.payout_account_holder_name
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty()),
            ) else {
                let mut fail_tx = begin_financial_tx(&state.db).await?;
                sqlx::query("UPDATE wallet_transactions SET status = 'failed' WHERE id = $1")
                    .bind(&wtx_id)
                    .execute(&mut *fail_tx)
                    .await?;
                fail_tx.commit().await?;
                return Err(AppError::bad_request(
                    "Lengkapi kode bank, nomor rekening, dan nama pemilik rekening Direct Payout terlebih dahulu.",
                ));
            };
            channel_code = code.to_string();
            acct_holder = holder.to_string();
            acct_num = if let Some(wrapped) = v.user_dek_wrapped.as_deref() {
                let dek = state.pii_cipher.unwrap_user_dek(&auth.user_id, wrapped)?;
                crate::infrastructure::crypto::pii_cipher::PiiCipher::decrypt_with_dek(
                    &dek,
                    &format!("{}:payout_acct", auth.user_id),
                    enc,
                )?
            } else {
                state.pii_cipher.decrypt(&auth.user_id, enc)?
            };
        }

        let dp_res = state
            .payments
            .payout
            .execute_direct_split_payout(
                crate::infrastructure::payment::payout::DirectPayoutRequest {
                    idempotency_key: format!("timu-wdr-{wtx_id}"),
                    reference_id: format!("TIMU-WDR-{wtx_id}"),
                    channel_code,
                    account_holder_name: acct_holder,
                    account_number: acct_num,
                    amount_minor: req.amount_minor,
                    currency: currency.as_str().to_string(),
                    description: desc.clone(),
                },
            )
            .await;

        match dp_res {
            Ok(res) => {
                let mut fin_tx = begin_financial_tx(&state.db).await?;
                sqlx::query("UPDATE wallet_transactions SET status = 'completed' WHERE id = $1")
                    .bind(&wtx_id)
                    .execute(&mut *fin_tx)
                    .await?;
                append_audit_log(
                    &mut fin_tx,
                    AuditLogInput {
                        actor_user_id: Some(&auth.user_id),
                        actor_role: Some("talent"),
                        entity_type: "wallet",
                        entity_id: &wtx_id,
                        action: "WALLET_DIRECT_PAYOUT",
                        before_state: Some(json!({ "availableMinor": available_minor })),
                        after_state: json!({
                            "amountMinor": req.amount_minor,
                            "currency": currency.as_str(),
                            "provider": state.payments.payout.provider_name(),
                            "payoutId": res.provider_payout_id,
                            "destinationMasked": masked_dest,
                            "destinationHash": dest_hash
                        }),
                    },
                )
                .await?;
                fin_tx.commit().await?;

                CheckoutResponse {
                    provider: state.payments.payout.provider_name().to_string(),
                    provider_name: state.payments.payout.provider_name().to_string(),
                    is_sandbox: state.payments.payout.is_sandbox(),
                    provider_intent_id: res.provider_payout_id,
                    status: res.status,
                    provider_label: if state.payments.payout.is_sandbox() {
                        "Direct Payout Sandbox (PBI 10/2025)".to_string()
                    } else {
                        "Direct Payout PJP Berizin BI".to_string()
                    },
                    timestamp: now.to_rfc3339(),
                    snap_token: None,
                    redirect_url: None,
                    payment_type: Some("direct_payout".to_string()),
                }
            }
            Err(err) => {
                let mut fail_tx = begin_financial_tx(&state.db).await?;
                sqlx::query("UPDATE wallet_transactions SET status = 'failed' WHERE id = $1")
                    .bind(&wtx_id)
                    .execute(&mut *fail_tx)
                    .await?;
                fail_tx.commit().await?;
                return Err(err);
            }
        }
    } else if state.config.app_env == "production" && state.config.midtrans_is_production {
        let mut fin_tx = begin_financial_tx(&state.db).await?;
        append_audit_log(
            &mut fin_tx,
            AuditLogInput {
                actor_user_id: Some(&auth.user_id),
                actor_role: Some("talent"),
                entity_type: "wallet",
                entity_id: &wtx_id,
                action: "WALLET_WITHDRAWAL_REQUESTED",
                before_state: Some(json!({ "availableMinor": available_minor })),
                after_state: json!({
                    "amountMinor": req.amount_minor,
                    "currency": currency.as_str(),
                    "status": "pending",
                    "destinationMasked": masked_dest,
                    "destinationHash": dest_hash
                }),
            },
        )
        .await?;
        fin_tx.commit().await?;

        CheckoutResponse {
            provider: "manual_admin_disbursement".to_string(),
            provider_name: "manual_admin_disbursement".to_string(),
            is_sandbox: false,
            provider_intent_id: wtx_id.clone(),
            status: "pending".to_string(),
            provider_label: "Verifikasi Pencairan Admin TiMu".to_string(),
            timestamp: now.to_rfc3339(),
            snap_token: None,
            redirect_url: None,
            payment_type: Some("bank_transfer_manual".to_string()),
        }
    } else {
        // Phase 2 (External I/O OUTSIDE DB lock/transaction)
        let (customer_name, customer_email) =
            fetch_user_checkout_identity(&state.db, &state.pii_cipher, &auth.user_id).await?;
        let payout_res = state
            .payments
            .sandbox
            .create_checkout(CheckoutRequest {
                order_id: format!("TIMU-WDR-{wtx_id}"),
                amount_minor: req.amount_minor,
                currency,
                description: desc.clone(),
                customer_name,
                customer_email,
            })
            .await;

        // Phase 3 (Short ACID TX): finalize reservation as 'completed' or compensate as 'failed'
        match payout_res {
            Ok(p) => {
                let mut fin_tx = begin_financial_tx(&state.db).await?;
                sqlx::query("UPDATE wallet_transactions SET status = 'completed' WHERE id = $1")
                    .bind(&wtx_id)
                    .execute(&mut *fin_tx)
                    .await?;

                append_audit_log(
                    &mut fin_tx,
                    AuditLogInput {
                        actor_user_id: Some(&auth.user_id),
                        actor_role: Some("talent"),
                        entity_type: "wallet",
                        entity_id: &wtx_id,
                        action: "WALLET_WITHDRAWAL",
                        before_state: Some(json!({ "availableMinor": available_minor })),
                        after_state: json!({
                            "amountMinor": req.amount_minor,
                            "currency": currency.as_str(),
                            "destinationMasked": masked_dest,
                            "destinationHash": dest_hash
                        }),
                    },
                )
                .await?;
                fin_tx.commit().await?;
                p
            }
            Err(err) => {
                let mut fail_tx = begin_financial_tx(&state.db).await?;
                sqlx::query("UPDATE wallet_transactions SET status = 'failed' WHERE id = $1")
                    .bind(&wtx_id)
                    .execute(&mut *fail_tx)
                    .await?;
                append_audit_log(
                    &mut fail_tx,
                    AuditLogInput {
                        actor_user_id: Some(&auth.user_id),
                        actor_role: Some("talent"),
                        entity_type: "wallet",
                        entity_id: &wtx_id,
                        action: "WALLET_WITHDRAWAL_FAILED",
                        before_state: Some(json!({ "availableMinor": available_minor })),
                        after_state: json!({
                            "amountMinor": req.amount_minor,
                            "currency": currency.as_str(),
                            "destinationMasked": masked_dest,
                            "destinationHash": dest_hash
                        }),
                    },
                )
                .await?;
                fail_tx.commit().await?;
                return Err(err);
            }
        }
    };

    let all_wtx = fetch_user_wallet_transactions(&state.db, &auth.user_id, 50).await?;

    let transaction = WalletTransaction {
        id: wtx_id,
        talent_id: auth.user_id,
        contract_id: None,
        tx_type: "withdrawal".to_string(),
        description: desc,
        amount_minor: req.amount_minor,
        currency: currency.as_str().to_string(),
        status: "completed".to_string(),
        payout_destination: Some(trimmed_dest),
        created_at: now.to_rfc3339(),
    };

    Ok((
        StatusCode::CREATED,
        Json(WithdrawResponse {
            transaction,
            payout,
            wallet_transactions: all_wtx,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/wallet/sandbox-topup",
    request_body = SandboxTopUpRequest,
    responses((status = 201, body = SandboxTopUpResponse), (status = 403)),
    tag = "Talent"
)]
pub async fn sandbox_topup_wallet(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<SandboxTopUpRequest>,
) -> Result<(StatusCode, Json<SandboxTopUpResponse>), AppError> {
    state
        .verify_active_token_version(&auth.user_id, auth.token_version)
        .await?;

    if !state.payments.payout.is_sandbox() {
        return Err(AppError::forbidden(
            "Fitur top-up testing hanya tersedia pada mode sandbox.",
        ));
    }

    let user_email_hash: Option<String> =
        sqlx::query_scalar("SELECT email_hash FROM users WHERE id = $1")
            .bind(&auth.user_id)
            .fetch_optional(&state.db)
            .await?;

    if user_email_hash.as_deref() != Some(hash_email(TESTING_TOPUP_EMAIL).as_str()) {
        return Err(AppError::forbidden(
            "Fitur top-up testing hanya diizinkan untuk akun testing yang terdaftar.",
        ));
    }

    let mut credited_minor = req.amount_minor.unwrap_or(0).clamp(0, 10_000_000);
    let credited_tokens = req.add_tokens.unwrap_or(0).clamp(0, 500);
    if credited_minor == 0 && credited_tokens == 0 {
        credited_minor = 1_000_000;
    }

    let now = chrono::Utc::now();
    let mut tx = begin_financial_tx(&state.db).await?;

    if credited_minor > 0 {
        let wtx_id = format!("wtx_test_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            r#"
            INSERT INTO wallet_transactions (id, talent_id, contract_id, tx_type, description, amount_minor, currency, status, created_at)
            VALUES ($1, $2, NULL, 'escrow_release', 'Top-Up Saldo Testing', $3, 'IDR', 'available', $4)
            "#,
        )
        .bind(&wtx_id)
        .bind(&auth.user_id)
        .bind(credited_minor)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }

    if credited_tokens > 0 {
        sqlx::query(
            "UPDATE employer_profiles SET token_balance = token_balance + $1 WHERE user_id = $2",
        )
        .bind(credited_tokens)
        .bind(&auth.user_id)
        .execute(&mut *tx)
        .await?;

        let tok_id = format!("tok_test_{}", &Uuid::new_v4().simple().to_string()[..8]);
        sqlx::query(
            r#"
            INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id, created_at)
            VALUES ($1, $2, $3, 'Top-Up Token Testing', 'sandbox_topup', $4)
            "#,
        )
        .bind(&tok_id)
        .bind(&auth.user_id)
        .bind(credited_tokens)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("talent"),
            entity_type: "wallet",
            entity_id: &auth.user_id,
            action: "SANDBOX_TESTING_TOPUP",
            before_state: None,
            after_state: json!({
                "creditedMinor": credited_minor,
                "creditedTokens": credited_tokens
            }),
        },
    )
    .await?;

    tx.commit().await?;

    let wallet_transactions = fetch_user_wallet_transactions(&state.db, &auth.user_id, 50).await?;
    let (employer_profile, token_ledger) = if credited_tokens > 0 {
        let emp_row: Option<EmployerProfileRow> = sqlx::query_as(
            r#"
            SELECT user_id, business_name, industry, city, country_code, timezone,
                   token_balance, is_verified, is_premium, premium_expires_at
            FROM employer_profiles WHERE user_id = $1
            "#,
        )
        .bind(&auth.user_id)
        .fetch_optional(&state.db)
        .await?;
        let ledger = fetch_user_token_ledger(&state.db, &auth.user_id, 50).await?;
        (emp_row.as_ref().map(employer_row_to_dto), Some(ledger))
    } else {
        (None, None)
    };

    Ok((
        StatusCode::CREATED,
        Json(SandboxTopUpResponse {
            credited_minor,
            credited_tokens,
            wallet_transactions,
            employer_profile,
            token_ledger,
        }),
    ))
}
