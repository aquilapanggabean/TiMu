use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::Utc;
use serde::Serialize;
use serde_json::json;
use sqlx::FromRow;
use utoipa::ToSchema;

use crate::config::MidtransFlowMode;
use crate::domain::money::{
    get_subscription_price_minor, get_token_pack, get_token_pack_price_minor, CurrencyCode,
    PlanType, TokenPackId,
};
use crate::error::AppError;
use crate::infrastructure::db::repositories::{
    employer_row_to_dto, fetch_user_checkout_identity, settle_payment_intent_tx, talent_row_to_dto,
    EmployerProfileRow, SubscriptionRowCompat, TalentProfileRow, TokenLedgerEntryRowCompat,
    UserRow,
};
use crate::infrastructure::payment::{CheckoutRequest, CheckoutResponse};
use crate::presentation::dto::{
    ActivateSubscriptionRequest, BuyTokensRequest, EmployerProfile, SubscriptionRecord,
    TalentPublicProfile, TokenLedgerEntry,
};
use crate::presentation::middleware::auth::AuthContext;
use crate::presentation::state::AppState;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BuyTokensResponse {
    pub employer_profile: EmployerProfile,
    pub token_ledger: Vec<TokenLedgerEntry>,
    pub checkout: CheckoutResponse,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ActivateSubscriptionResponse {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subscription: Option<SubscriptionRecord>,
    pub talent_profile: TalentPublicProfile,
    pub employer_profile: EmployerProfile,
    pub token_ledger: Vec<TokenLedgerEntry>,
    pub checkout: CheckoutResponse,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PaymentStatusResponse {
    pub order_id: String,
    pub purpose: String,
    pub reference_id: String,
    pub provider: String,
    pub amount_minor: i64,
    pub currency: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snap_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub redirect_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payment_type: Option<String>,
}

#[utoipa::path(
    post,
    path = "/api/billing/tokens",
    request_body = BuyTokensRequest,
    responses((status = 201, body = BuyTokensResponse), (status = 400)),
    tag = "Billing"
)]
pub async fn buy_tokens(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<BuyTokensRequest>,
) -> Result<(StatusCode, Json<BuyTokensResponse>), AppError> {
    let pack_id = match req.pack_id.as_str() {
        "pack_1" => TokenPackId::Pack1,
        "pack_5" => TokenPackId::Pack5,
        "pack_15" => TokenPackId::Pack15,
        _ => return Err(AppError::bad_request("Invalid token pack selection.")),
    };
    let currency = CurrencyCode::from_str_code(&req.currency)
        .ok_or_else(|| AppError::bad_request("Invalid currency."))?;

    let pack = get_token_pack(pack_id);
    let price_minor = get_token_pack_price_minor(pack, currency);
    let order_id = format!(
        "TIMU-TOK-{}-{}",
        auth.user_id,
        Utc::now().timestamp_millis()
    );
    let (customer_name, customer_email) =
        fetch_user_checkout_identity(&state.db, &state.pii_cipher, &auth.user_id).await?;
    let provider = state.payments.resolve(currency);
    let checkout = provider
        .create_checkout(CheckoutRequest {
            order_id: order_id.clone(),
            amount_minor: price_minor,
            currency,
            description: format!("TIMU Token Pack ({} Tokens)", pack.tokens),
            customer_name,
            customer_email,
        })
        .await?;

    let mut tx = state.db.begin().await?;
    sqlx::query(
        r#"
        INSERT INTO payment_intents (
            id, user_id, purpose, reference_id, provider, amount_minor, currency,
            status, snap_token, redirect_url, payment_type, raw_metadata
        ) VALUES ($1, $2, 'token_pack', $3, $4, $5, $6, 'pending', $7, $8, $9, $10)
        "#,
    )
    .bind(&order_id)
    .bind(&auth.user_id)
    .bind(pack.id.as_str())
    .bind(&checkout.provider_name)
    .bind(price_minor)
    .bind(currency.as_str())
    .bind(&checkout.snap_token)
    .bind(&checkout.redirect_url)
    .bind(&checkout.payment_type)
    .bind(json!({ "tokens": pack.tokens }))
    .execute(&mut *tx)
    .await?;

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

    let emp_row: EmployerProfileRow = sqlx::query_as(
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

    Ok((
        StatusCode::CREATED,
        Json(BuyTokensResponse {
            employer_profile: employer_row_to_dto(&emp_row),
            token_ledger,
            checkout,
        }),
    ))
}

#[utoipa::path(
    post,
    path = "/api/billing/subscription",
    request_body = ActivateSubscriptionRequest,
    responses((status = 201, body = ActivateSubscriptionResponse), (status = 400)),
    tag = "Billing"
)]
pub async fn activate_subscription(
    auth: AuthContext,
    State(state): State<AppState>,
    Json(req): Json<ActivateSubscriptionRequest>,
) -> Result<(StatusCode, Json<ActivateSubscriptionResponse>), AppError> {
    let plan = match req.plan_type.as_str() {
        "talent_premium" => PlanType::TalentPremium,
        "employer_premium" => PlanType::EmployerPremium,
        "verification_badge" => PlanType::VerificationBadge,
        _ => return Err(AppError::bad_request("Invalid subscription plan.")),
    };
    if req.target_role != "talent" && req.target_role != "employer" {
        return Err(AppError::bad_request("Invalid targetRole."));
    }
    let currency = CurrencyCode::from_str_code(&req.currency)
        .ok_or_else(|| AppError::bad_request("Invalid currency."))?;

    let amount_minor = get_subscription_price_minor(plan, currency);
    let order_id = format!(
        "TIMU-SUB-{}-{}",
        auth.user_id,
        Utc::now().timestamp_millis()
    );
    let (customer_name, customer_email) =
        fetch_user_checkout_identity(&state.db, &state.pii_cipher, &auth.user_id).await?;
    let provider = state.payments.resolve(currency);
    let checkout = provider
        .create_checkout(CheckoutRequest {
            order_id: order_id.clone(),
            amount_minor,
            currency,
            description: format!("TIMU Subscription: {}", plan.as_str()),
            customer_name,
            customer_email,
        })
        .await?;

    let mut tx = state.db.begin().await?;
    sqlx::query(
        r#"
        INSERT INTO payment_intents (
            id, user_id, purpose, reference_id, provider, amount_minor, currency,
            status, snap_token, redirect_url, payment_type, raw_metadata
        ) VALUES ($1, $2, 'subscription', $3, $4, $5, $6, 'pending', $7, $8, $9, $10)
        "#,
    )
    .bind(&order_id)
    .bind(&auth.user_id)
    .bind(plan.as_str())
    .bind(&checkout.provider_name)
    .bind(amount_minor)
    .bind(currency.as_str())
    .bind(&checkout.snap_token)
    .bind(&checkout.redirect_url)
    .bind(&checkout.payment_type)
    .bind(json!({ "targetRole": req.target_role }))
    .execute(&mut *tx)
    .await?;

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
    .fetch_one(&mut *tx)
    .await?;

    let talent_row: TalentProfileRow = sqlx::query_as(
        r#"
        SELECT user_id, candidate_code, category, education_detail, experience_summary,
               has_no_formal_experience, career_field, interests, top_skills, work_modes,
               bootcamp_history, portfolio_url, linkedin_url, headline, exp_points,
               tier_level, first_quest_completed, profile_completion_exp_awarded,
               is_verified, is_premium, completed_gigs_count, avatar_palette, last_active_at
        FROM talent_profiles WHERE user_id = $1
        "#,
    )
    .bind(&auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let emp_row: EmployerProfileRow = sqlx::query_as(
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

    let sub_opt: Option<SubscriptionRecord> = sqlx::query_as::<_, SubscriptionRowCompat>(
        "SELECT id, user_id, plan_type, status, amount_minor, currency, current_period_end, provider_subscription_id FROM subscriptions WHERE provider_subscription_id = $1 LIMIT 1",
    )
    .bind(&order_id)
    .fetch_optional(&mut *tx)
    .await?
    .map(Into::into);

    tx.commit().await?;

    Ok((
        StatusCode::CREATED,
        Json(ActivateSubscriptionResponse {
            subscription: sub_opt,
            talent_profile: talent_row_to_dto(&user_row, &talent_row),
            employer_profile: employer_row_to_dto(&emp_row),
            token_ledger,
            checkout,
        }),
    ))
}

#[utoipa::path(
    get,
    path = "/api/payments/{orderId}/status",
    params(("orderId" = String, Path, description = "Order / PaymentIntent ID")),
    responses((status = 200, body = PaymentStatusResponse), (status = 404)),
    tag = "Billing"
)]
pub async fn get_payment_status(
    auth: AuthContext,
    Path(order_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<PaymentStatusResponse>, AppError> {
    #[derive(FromRow)]
    struct IntentRow {
        id: String,
        user_id: String,
        purpose: String,
        reference_id: String,
        provider: String,
        amount_minor: i64,
        currency: String,
        status: String,
        snap_token: Option<String>,
        redirect_url: Option<String>,
        payment_type: Option<String>,
    }

    let mut intent: IntentRow = sqlx::query_as(
        "SELECT id, user_id, purpose, reference_id, provider, amount_minor, currency, status, snap_token, redirect_url, payment_type FROM payment_intents WHERE id = $1",
    )
    .bind(&order_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| AppError::not_found("Payment intent tidak ditemukan."))?;

    if intent.user_id != auth.user_id {
        return Err(AppError::forbidden(
            "Tidak memiliki akses ke transaksi ini.",
        ));
    }

    // Active reconciliation fallback with Midtrans if still pending
    if intent.status == "pending" && intent.provider.starts_with("midtrans") {
        if let Some(ref mt) = state.payments.midtrans {
            use crate::infrastructure::payment::PaymentProvider;
            if let Ok(remote) = mt.check_status(&intent.id).await {
                let is_settled = remote.transaction_status == "settlement"
                    || (remote.transaction_status == "capture"
                        && remote.fraud_status.as_deref().unwrap_or("accept") == "accept");
                if is_settled {
                    let mut tx = state.db.begin().await?;
                    settle_payment_intent_tx(
                        &mut tx,
                        &intent.id,
                        remote.provider_transaction_id.as_deref(),
                        remote.payment_type.as_deref(),
                        None,
                    )
                    .await?;
                    tx.commit().await?;
                    intent.status = "settled".to_string();
                }
            }
        }
    }

    Ok(Json(PaymentStatusResponse {
        order_id: intent.id,
        purpose: intent.purpose,
        reference_id: intent.reference_id,
        provider: intent.provider,
        amount_minor: intent.amount_minor,
        currency: intent.currency,
        status: intent.status,
        snap_token: intent.snap_token,
        redirect_url: intent.redirect_url,
        payment_type: intent.payment_type,
    }))
}
