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

use crate::config::MidtransFlowMode;
use crate::domain::blind_card::{build_blind_talent_card, CandidateRecord};
use crate::domain::first_quest::{
    get_opportunity_post_tier_label, get_opportunity_post_token_cost, UNLOCK_TALENT_TOKEN_COST,
};
use crate::domain::money::CurrencyCode;
use crate::domain::ranking::{calculate_distance_km, calculate_timezone_overlap_hours};
use crate::domain::state_machine::{
    can_cancel_opportunity_with_refund, can_cancel_shortlist, ApplicationStatus, OpportunityStatus,
};
use crate::error::AppError;
use crate::infrastructure::db::audit_repo::{append_audit_log, AuditLogInput};
use crate::infrastructure::db::repositories::{
    cancel_pending_jobs_tx, deduct_tokens_tx, employer_row_to_dto, fetch_opportunity_by_id,
    fetch_user_checkout_identity, schedule_job_tx, settle_payment_intent_tx, EmployerProfileRow,
    TokenLedgerEntryRowCompat, UserRow,
};
use crate::infrastructure::payment::CheckoutRequest;
use crate::presentation::dto::{
    Application, BlindTalentCardData, ChatMessage, Conversation, CreateOpportunityRequest,
    EmployerProfile, Opportunity, TalentPublicProfile, TokenLedgerEntry, UnlockTalentRequest,
    UpdateApplicationStatusRequest, UpdateEmployerProfileRequest,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::state::AppState;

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
pub struct OpenChatResponse {
    pub conversation: Conversation,
    pub messages: Vec<ChatMessage>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ApplicationStatusResponse {
    pub application: Application,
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
               tp.completed_gigs_count, tp.avatar_palette, tp.last_active_at
        FROM talent_profiles tp
        JOIN users u ON u.id = tp.user_id
        WHERE tp.user_id = $1
        "#,
    )
    .bind(req.talent_id.trim())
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

    let now = Utc::now();
    if existing_unlock.is_none() {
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
    let existing_conv: Option<(String, Option<String>, String, chrono::DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, contract_id, last_message_preview, last_message_at FROM conversations WHERE employer_id = $1 AND talent_id = $2 LIMIT 1",
    )
    .bind(&auth.user_id)
    .bind(&cand.user_id)
    .fetch_optional(&mut *tx)
    .await?;

    let conversation = if let Some((cid, contract_id, preview, last_at)) = existing_conv {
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
        }
    } else {
        let preview = "Identity unlocked. Start discussing scope or fund an Escrow contract.";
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
            "Hi {}! Thanks for unlocking my profile. Let me know the deliverables and timeline you have in mind.",
            emp_row.business_name
        );
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(&msg_id)
        .bind(&conv_id)
        .bind(&cand.user_id)
        .bind(&cand.full_name)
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
    let quota_total = req.quota_total.unwrap_or(1).clamp(1, 20);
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
    .bind(emp_row.is_premium)
    .bind(token_cost)
    .bind(now)
    .execute(&state.db)
    .await?;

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
            employer_profile: employer_row_to_dto(&emp_row),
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
    let opp = fetch_opportunity_by_id(&state.db, &opp_id).await?;
    if opp.employer_id != auth.user_id {
        return Err(AppError::forbidden("Tidak memiliki akses ke proyek ini."));
    }
    if opp.status != "pending_payment" {
        return Err(AppError::conflict("Escrow untuk proyek ini sudah dibayar."));
    }

    let required_tokens = get_opportunity_post_token_cost(&opp.opportunity_type, opp.quota_total);
    let tier_label = get_opportunity_post_tier_label(&opp.opportunity_type, opp.quota_total);

    let emp_before: EmployerProfileRow = sqlx::query_as(
        "SELECT user_id, business_name, industry, city, country_code, timezone, token_balance, is_verified, is_premium, premium_expires_at FROM employer_profiles WHERE user_id = $1",
    )
    .bind(&auth.user_id)
    .fetch_one(&state.db)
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

    let currency = CurrencyCode::from_str_code(&opp.currency).unwrap_or(CurrencyCode::IDR);
    let order_id = format!("TIMU-ESC-{}-{}", opp.id, Utc::now().timestamp());
    let (full_name, customer_email) =
        fetch_user_checkout_identity(&state.db, &state.pii_cipher, &auth.user_id).await?;
    let customer_name = if emp_before.business_name.trim().is_empty() {
        full_name
    } else {
        emp_before.business_name.clone()
    };
    let provider = state.payments.resolve(currency);
    let checkout = provider
        .create_checkout(CheckoutRequest {
            order_id: order_id.clone(),
            amount_minor: opp.budget_minor,
            currency,
            description: format!("Escrow Proyek: {}", opp.title),
            customer_name,
            customer_email,
        })
        .await?;

    let mut tx = state.db.begin().await?;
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
    .bind(opp.budget_minor)
    .bind(currency.as_str())
    .bind(&checkout.snap_token)
    .bind(&checkout.redirect_url)
    .bind(&checkout.payment_type)
    .execute(&mut *tx)
    .await?;

    // In sync_compatible_sandbox (or non-IDR sandbox), capture & settle immediately so existing frontend works seamlessly
    if state.payments.flow_mode == MidtransFlowMode::SyncCompatibleSandbox
        || state.payments.midtrans.is_none()
        || provider.is_sandbox()
        || currency != CurrencyCode::IDR
    {
        settle_payment_intent_tx(
            &mut tx,
            &order_id,
            None,
            Some("sandbox_auto_captured"),
            None,
        )
        .await?;
    }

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
        snap_token: checkout.snap_token,
        redirect_url: checkout.redirect_url,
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
    let existing: Option<(String, Option<String>, String, chrono::DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, contract_id, last_message_preview, last_message_at FROM conversations WHERE employer_id = $1 AND talent_id = $2 LIMIT 1",
    )
    .bind(&auth.user_id)
    .bind(&app_rec.talent_id)
    .fetch_optional(&mut *tx)
    .await?;

    let now = Utc::now();
    let conversation = if let Some((cid, contract_id, preview, last_at)) = existing {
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

    if app_rec.status == "shortlisted" && next_status == ApplicationStatus::Applied {
        let active_contract: Option<String> = sqlx::query_scalar(
            "SELECT id FROM escrow_contracts WHERE opportunity_id = $1 AND talent_id = $2 AND escrow_status != 'refunded' LIMIT 1",
        )
        .bind(&app_rec.opportunity_id)
        .bind(&app_rec.talent_id)
        .fetch_optional(&mut *tx)
        .await?;

        if !can_cancel_shortlist(ApplicationStatus::Shortlisted, active_contract.is_some()) {
            return Err(AppError::conflict(
                "Shortlist tidak dapat dibatalkan karena kontrak Escrow sudah dimulai.",
            ));
        }
    }

    sqlx::query("UPDATE applications SET status = $1 WHERE id = $2")
        .bind(next_status.as_str())
        .bind(&app_rec.id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;

    let all_apps = fetch_user_applications(&state.db, &auth.user_id).await?;
    let application = all_apps
        .into_iter()
        .find(|a| a.id == app_id)
        .ok_or_else(|| AppError::not_found("Lamaran tidak ditemukan."))?;

    Ok(Json(ApplicationStatusResponse { application }))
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
