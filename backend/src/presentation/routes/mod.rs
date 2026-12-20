pub mod admin;
pub mod auth;
pub mod billing;
pub mod certificates;
pub mod chat;
pub mod compliance;
pub mod contracts;
pub mod employer;
pub mod health;
pub mod talent;
pub mod uploads;
pub mod webhooks;
pub mod workspace;
pub mod ws;

use axum::{
    extract::DefaultBodyLimit,
    http::{HeaderName, HeaderValue, Method},
    middleware,
    routing::{delete, get, patch, post, put},
    Json, Router,
};
use std::sync::Arc;
use std::time::Duration;
use tower_http::{
    compression::{CompressionLayer, CompressionLevel},
    cors::CorsLayer,
    limit::RequestBodyLimitLayer,
    timeout::TimeoutLayer,
    trace::TraceLayer,
};
use utoipa::OpenApi;

use crate::infrastructure::rate_limit::store::PgRateLimitStore;
use crate::presentation::{
    middleware::{
        auth::AdminContext,
        idempotency::idempotency_middleware,
        metrics::{metrics_handler, red_metrics_middleware},
        rate_limit::{rate_limit_middleware, IpRateLimiter},
        request_id::request_correlation_middleware,
        security_headers::security_headers_middleware,
    },
    state::AppState,
};

const LIMIT_COMPACT_JSON: usize = 16 * 1024;
const LIMIT_RICH_JSON: usize = 64 * 1024;
const LIMIT_WEBHOOK_JSON: usize = 256 * 1024;

#[derive(OpenApi)]
#[openapi(
    info(
        title = "TiMu Release 1.0 API",
        version = "1.0.0",
        description = "Escrow-Backed P2P Talent & SME Marketplace Backend (Rust + Axum + PostgreSQL + S3 + Midtrans)"
    ),
    paths(
        health::health_check,
        health::livez,
        health::readyz,
        auth::get_auth_challenge,
        auth::register,
        auth::login,
        auth::verify_email_otp,
        auth::resend_email_otp,
        auth::forgot_password,
        auth::reset_password,
        auth::google_auth,
        auth::refresh_token,
        auth::logout,
        auth::logout_all,
        auth::erase_account_uu_pdp,
        workspace::get_public_showcase,
        workspace::get_workspace,
        workspace::get_workspace_bootstrap,
        workspace::get_blind_talents,
        workspace::list_open_opportunities,
        workspace::update_preferences,
        workspace::activate_role,
        talent::complete_first_quest,
        talent::update_talent_profile,
        talent::update_open_to_work,
        talent::apply_to_opportunity,
        talent::list_wallet_transactions,
        talent::withdraw_wallet,
        talent::sandbox_topup_wallet,
        employer::update_employer_profile,
        employer::unlock_talent,
        employer::refund_unlock_no_deal,
        employer::create_opportunity,
        employer::confirm_opportunity_escrow,
        employer::cancel_opportunity_refund,
        employer::update_opportunity_priority,
        employer::delete_opportunity,
        employer::open_applicant_chat,
        employer::update_application_status,
        contracts::fund_contract,
        contracts::accept_contract,
        contracts::decline_contract,
        contracts::pay_contract,
        contracts::submit_deliverable,
        contracts::get_deliverable_preview,
        contracts::get_deliverable_download,
        contracts::request_revision,
        contracts::file_dispute,
        contracts::release_contract,
        contracts::create_review,
        contracts::get_contract_board,
        contracts::save_contract_board,
        chat::list_messages,
        chat::send_message,
        chat::grant_contact_consent,
        chat::get_shared_contacts,
        chat::revoke_contact_consent,
        billing::buy_tokens,
        billing::activate_subscription,
        billing::get_payment_status,
        webhooks::midtrans_webhook,
        uploads::presign_upload,
        uploads::presign_download,
        uploads::update_account_avatar,
        certificates::verify_certificate,
        admin::get_admin_overview,
        admin::list_admin_disputes,
        admin::resolve_dispute,
        admin::list_admin_withdrawals,
        admin::process_withdrawal,
        admin::list_admin_users,
        admin::list_admin_audit_logs,
        admin::list_admin_certificates,
        admin::revoke_certificate,
        compliance::get_compliance_profile,
        compliance::update_compliance_profile,
        compliance::list_payout_ledgers,
        compliance::export_personal_data,
        compliance::get_contract_tax_documents
    )
)]
pub struct ApiDoc;

async fn openapi_json() -> Json<utoipa::openapi::OpenApi> {
    Json(ApiDoc::openapi())
}

async fn openapi_json_admin(_admin: AdminContext) -> Json<utoipa::openapi::OpenApi> {
    Json(ApiDoc::openapi())
}

pub fn build_router(state: AppState) -> Router {
    let origins: Vec<HeaderValue> = state
        .config
        .cors_allowed_origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();

    let cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            axum::http::header::CONTENT_TYPE,
            axum::http::header::AUTHORIZATION,
            HeaderName::from_static("x-timu-session"),
            HeaderName::from_static("idempotency-key"),
            HeaderName::from_static("traceparent"),
            HeaderName::from_static("x-request-id"),
            HeaderName::from_static("x-requested-with"),
        ])
        .expose_headers([
            HeaderName::from_static("x-request-id"),
            HeaderName::from_static("traceparent"),
            HeaderName::from_static("idempotent-replayed"),
        ]);

    let trust_cdn = state.config.trust_cdn_ip_headers;
    let pg_rl_store = Arc::new(PgRateLimitStore::new(state.db.clone()));
    // Persistent PostgreSQL rate limiters (survive restarts & multi-instance deploys at Rp0 cost)
    let register_limiter =
        IpRateLimiter::with_store(2, 900, pg_rl_store.clone()).with_trust_cdn_headers(trust_cdn);
    let login_limiter =
        IpRateLimiter::with_store(10, 300, pg_rl_store.clone()).with_trust_cdn_headers(trust_cdn);
    let otp_verify_limiter =
        IpRateLimiter::with_store(10, 600, pg_rl_store.clone()).with_trust_cdn_headers(trust_cdn);
    let otp_resend_limiter =
        IpRateLimiter::with_store(3, 900, pg_rl_store).with_trust_cdn_headers(trust_cdn);
    let challenge_limiter = IpRateLimiter::new(25, 60).with_trust_cdn_headers(trust_cdn);
    let auth_public_limiter = IpRateLimiter::new(30, 60).with_trust_cdn_headers(trust_cdn);
    let webhook_limiter = IpRateLimiter::new(120, 60).with_trust_cdn_headers(trust_cdn);
    let sensitive_action_limiter = IpRateLimiter::new(40, 60).with_trust_cdn_headers(trust_cdn);
    let general_api_limiter = IpRateLimiter::new(120, 60).with_trust_cdn_headers(trust_cdn);
    let admin_limiter = IpRateLimiter::new(60, 60).with_trust_cdn_headers(trust_cdn);

    let compression = CompressionLayer::new()
        .gzip(true)
        .br(true)
        .quality(CompressionLevel::Fastest);

    let register_route = Router::new()
        .route("/api/auth/register", post(auth::register))
        .route_layer(middleware::from_fn_with_state(
            register_limiter,
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON))
        .layer(TimeoutLayer::new(Duration::from_secs(15)));

    let login_route = Router::new()
        .route("/api/auth/login", post(auth::login))
        .route_layer(middleware::from_fn_with_state(
            login_limiter,
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON))
        .layer(TimeoutLayer::new(Duration::from_secs(15)));

    let otp_verify_route = Router::new()
        .route("/api/auth/verify-email", post(auth::verify_email_otp))
        .route_layer(middleware::from_fn_with_state(
            otp_verify_limiter.clone(),
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON))
        .layer(TimeoutLayer::new(Duration::from_secs(15)));

    let otp_resend_route = Router::new()
        .route("/api/auth/resend-otp", post(auth::resend_email_otp))
        .route_layer(middleware::from_fn_with_state(
            otp_resend_limiter.clone(),
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON))
        .layer(TimeoutLayer::new(Duration::from_secs(15)));

    let forgot_password_route = Router::new()
        .route("/api/auth/forgot-password", post(auth::forgot_password))
        .route_layer(middleware::from_fn_with_state(
            otp_resend_limiter,
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON))
        .layer(TimeoutLayer::new(Duration::from_secs(15)));

    let reset_password_route = Router::new()
        .route("/api/auth/reset-password", post(auth::reset_password))
        .route_layer(middleware::from_fn_with_state(
            otp_verify_limiter,
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON))
        .layer(TimeoutLayer::new(Duration::from_secs(15)));

    let challenge_route = Router::new()
        .route("/api/auth/challenge", get(auth::get_auth_challenge))
        .route_layer(middleware::from_fn_with_state(
            challenge_limiter,
            rate_limit_middleware,
        ))
        .layer(TimeoutLayer::new(Duration::from_secs(10)));

    // Excluded from compression (BREACH defense on token-issuing routes) + compact 16 KB body cap
    let compact_auth_routes = Router::new()
        .route("/api/auth/google", post(auth::google_auth))
        .route("/api/auth/refresh", post(auth::refresh_token))
        .route("/api/auth/logout", post(auth::logout))
        .route("/api/auth/logout-all", post(auth::logout_all))
        .route("/api/account/erasure", post(auth::erase_account_uu_pdp))
        .route_layer(middleware::from_fn_with_state(
            auth_public_limiter.clone(),
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON))
        .layer(TimeoutLayer::new(Duration::from_secs(15)));

    let public_cert_route = Router::new()
        .route(
            "/api/certificates/:code",
            get(certificates::verify_certificate),
        )
        .route("/api/public/showcase", get(workspace::get_public_showcase))
        .route("/api/avatars/*key", get(uploads::serve_avatar_redirect))
        .route_layer(middleware::from_fn_with_state(
            auth_public_limiter,
            rate_limit_middleware,
        ));

    let webhook_routes = Router::new()
        .route("/api/webhooks/midtrans", post(webhooks::midtrans_webhook))
        .route_layer(middleware::from_fn_with_state(
            webhook_limiter,
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_WEBHOOK_JSON))
        .layer(TimeoutLayer::new(Duration::from_secs(20)));

    let rate_limited_upload_routes = Router::new()
        .route(
            "/api/uploads/presign",
            post(uploads::presign_upload).get(uploads::presign_download),
        )
        .route("/api/account/avatar", patch(uploads::update_account_avatar))
        .route_layer(middleware::from_fn_with_state(
            sensitive_action_limiter.clone(),
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON));

    // RequestBodyLimitLayer MUST sit outside idempotency_middleware so oversized payloads fail 413 early
    let idempotent_financial_routes = Router::new()
        .route("/api/employer/unlock-talent", post(employer::unlock_talent))
        .route(
            "/api/conversations/:id/refund-unlock-no-deal",
            post(employer::refund_unlock_no_deal),
        )
        .route(
            "/api/employer/opportunities/:id/confirm-escrow",
            post(employer::confirm_opportunity_escrow),
        )
        .route(
            "/api/employer/opportunities/:id/cancel-refund",
            post(employer::cancel_opportunity_refund),
        )
        .route("/api/contracts/fund", post(contracts::fund_contract))
        .route(
            "/api/contracts/:id/accept",
            post(contracts::accept_contract),
        )
        .route(
            "/api/contracts/:id/decline",
            post(contracts::decline_contract),
        )
        .route("/api/contracts/:id/pay", post(contracts::pay_contract))
        .route(
            "/api/contracts/:id/release",
            post(contracts::release_contract),
        )
        .route("/api/wallet/withdraw", post(talent::withdraw_wallet))
        .route("/api/billing/tokens", post(billing::buy_tokens))
        .route(
            "/api/billing/subscription",
            post(billing::activate_subscription),
        )
        .layer(middleware::from_fn_with_state(
            state.clone(),
            idempotency_middleware,
        ))
        .route_layer(middleware::from_fn_with_state(
            sensitive_action_limiter,
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_RICH_JSON));

    let compact_mutation_routes = Router::new()
        .route(
            "/api/workspace/preferences",
            post(workspace::update_preferences),
        )
        .route(
            "/api/conversations/:id/contact-consent",
            post(chat::grant_contact_consent).delete(chat::revoke_contact_consent),
        )
        .route(
            "/api/compliance/profile",
            post(compliance::update_compliance_profile),
        )
        .route(
            "/api/wallet/sandbox-topup",
            post(talent::sandbox_topup_wallet),
        )
        .route_layer(middleware::from_fn_with_state(
            general_api_limiter.clone(),
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON));

    let rich_mutation_routes = Router::new()
        .route(
            "/api/workspace/activate-role",
            post(workspace::activate_role),
        )
        .route(
            "/api/talent/first-quest",
            post(talent::complete_first_quest),
        )
        .route("/api/talent/profile", post(talent::update_talent_profile))
        .route(
            "/api/talent/open-to-work",
            patch(talent::update_open_to_work),
        )
        .route(
            "/api/opportunities/:id/apply",
            post(talent::apply_to_opportunity),
        )
        .route(
            "/api/employer/profile",
            post(employer::update_employer_profile),
        )
        .route(
            "/api/employer/opportunities",
            post(employer::create_opportunity),
        )
        .route(
            "/api/employer/opportunities/:id/priority",
            patch(employer::update_opportunity_priority),
        )
        .route(
            "/api/employer/opportunities/:id",
            delete(employer::delete_opportunity),
        )
        .route(
            "/api/applications/:id/open-chat",
            post(employer::open_applicant_chat),
        )
        .route(
            "/api/applications/:id/status",
            patch(employer::update_application_status),
        )
        .route(
            "/api/contracts/:id/deliverable",
            post(contracts::submit_deliverable),
        )
        .route(
            "/api/contracts/:id/deliverable/preview",
            get(contracts::get_deliverable_preview),
        )
        .route(
            "/api/contracts/:id/deliverable/download",
            get(contracts::get_deliverable_download),
        )
        .route(
            "/api/contracts/:id/revision",
            post(contracts::request_revision),
        )
        .route("/api/contracts/:id/dispute", post(contracts::file_dispute))
        .route("/api/contracts/:id/review", post(contracts::create_review))
        .route(
            "/api/contracts/:id/board",
            put(contracts::save_contract_board),
        )
        .route("/api/conversations/:id/messages", post(chat::send_message))
        .route_layer(middleware::from_fn_with_state(
            general_api_limiter.clone(),
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_RICH_JSON));

    let mut read_routes = Router::new()
        .route("/api/health", get(health::health_check))
        .route("/api/workspace", get(workspace::get_workspace))
        .route(
            "/api/workspace/bootstrap",
            get(workspace::get_workspace_bootstrap),
        )
        .route("/api/blind-talents", get(workspace::get_blind_talents))
        .route(
            "/api/opportunities",
            get(workspace::list_open_opportunities),
        )
        .route(
            "/api/wallet/transactions",
            get(talent::list_wallet_transactions),
        )
        .route("/api/conversations/:id/messages", get(chat::list_messages))
        .route(
            "/api/conversations/:id/shared-contacts",
            get(chat::get_shared_contacts),
        )
        .route(
            "/api/payments/:orderId/status",
            get(billing::get_payment_status),
        )
        .route(
            "/api/compliance/profile",
            get(compliance::get_compliance_profile),
        )
        .route(
            "/api/compliance/data-export",
            get(compliance::export_personal_data),
        )
        .route("/api/payout-ledgers", get(compliance::list_payout_ledgers))
        .route(
            "/api/contracts/:id/tax-documents",
            get(compliance::get_contract_tax_documents),
        )
        .route(
            "/api/contracts/:id/board",
            get(contracts::get_contract_board),
        );

    if state.config.app_env != "production" {
        read_routes = read_routes.route("/api/openapi.json", get(openapi_json));
    }

    let read_routes = read_routes.route_layer(middleware::from_fn_with_state(
        general_api_limiter,
        rate_limit_middleware,
    ));

    let mut admin_routes = Router::new()
        .route("/api/admin/overview", get(admin::get_admin_overview))
        .route("/api/admin/disputes", get(admin::list_admin_disputes))
        .route(
            "/api/admin/disputes/:id/resolve",
            post(admin::resolve_dispute),
        )
        .route("/api/admin/withdrawals", get(admin::list_admin_withdrawals))
        .route(
            "/api/admin/withdrawals/:id/process",
            post(admin::process_withdrawal),
        )
        .route("/api/admin/users", get(admin::list_admin_users))
        .route("/api/admin/audit-logs", get(admin::list_admin_audit_logs))
        .route(
            "/api/admin/certificates",
            get(admin::list_admin_certificates),
        )
        .route(
            "/api/admin/certificates/:id/revoke",
            post(admin::revoke_certificate),
        );

    if state.config.app_env == "production" {
        admin_routes = admin_routes.route("/api/openapi.json", get(openapi_json_admin));
    }

    let admin_routes = admin_routes
        .route_layer(middleware::from_fn_with_state(
            admin_limiter,
            rate_limit_middleware,
        ))
        .layer(RequestBodyLimitLayer::new(LIMIT_COMPACT_JSON));

    let compressed_api = Router::new()
        .merge(public_cert_route)
        .merge(rate_limited_upload_routes)
        .merge(idempotent_financial_routes)
        .merge(compact_mutation_routes)
        .merge(rich_mutation_routes)
        .merge(read_routes)
        .merge(admin_routes)
        .layer(compression)
        .layer(TimeoutLayer::new(Duration::from_secs(25)));

    let metrics_route = if state.config.app_env == "production" {
        Router::new()
            .route("/metrics", get(metrics_handler))
            .route_layer(middleware::from_extractor_with_state::<
                AdminContext,
                AppState,
            >(state.clone()))
    } else {
        Router::new().route("/metrics", get(metrics_handler))
    };

    // `/ws`, `/livez`, `/readyz`, `/metrics` remain isolated from HTTP Compression & Timeout layers
    Router::new()
        .route("/livez", get(health::livez))
        .route("/readyz", get(health::readyz))
        .merge(metrics_route)
        .route("/ws", get(ws::ws_handler))
        .merge(register_route)
        .merge(login_route)
        .merge(otp_verify_route)
        .merge(otp_resend_route)
        .merge(forgot_password_route)
        .merge(reset_password_route)
        .merge(challenge_route)
        .merge(compact_auth_routes)
        .merge(webhook_routes)
        .merge(compressed_api)
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            red_metrics_middleware,
        ))
        .layer(DefaultBodyLimit::disable())
        .layer(middleware::from_fn(security_headers_middleware))
        .layer(middleware::from_fn(request_correlation_middleware))
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state)
}
