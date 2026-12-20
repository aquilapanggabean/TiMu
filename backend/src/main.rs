use std::net::SocketAddr;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::Duration;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

use timu_backend::{
    config::AppConfig,
    infrastructure::{
        auth::{
            email_otp::EmailOtpService, human_check::HumanVerificationService,
            jwks_cache::GoogleJwksCache,
        },
        crypto::{password_hasher::PasswordService, pii_cipher::PiiCipher},
        db::{
            create_pool, run_migrations,
            seed::{seed_demo_accounts, seed_marketplace_catalog},
        },
        payment::PaymentRegistry,
        scheduler::worker::spawn_scheduler,
        storage::s3_storage::S3Storage,
        ws::{
            broker::{LocalWsBroker, WsEventBroker},
            hub::LocalWsHub,
        },
    },
    presentation::{middleware::metrics::RedMetrics, routes::build_router, state::AppState},
};

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    let env_filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("timu_backend=info,tower_http=info"));
    tracing_subscriber::registry()
        .with(env_filter)
        .with(tracing_subscriber::fmt::layer().json())
        .init();

    let config = Arc::new(AppConfig::from_env().expect("Invalid backend configuration"));
    tracing::info!(
        port = config.port,
        env = %config.app_env,
        strict_idempotency = config.strict_idempotency,
        pii_key_version = config.pii_active_key_version,
        "Starting TiMu Release 1.0 Rust backend"
    );

    run_migrations(&config.database_url_unpooled)
        .await
        .expect("Failed to run PostgreSQL migrations");
    tracing::info!("PostgreSQL migrations applied successfully");

    let db = create_pool(&config.database_url)
        .await
        .expect("Failed to create PostgreSQL pool");

    let pii_cipher =
        PiiCipher::from_keyring(config.pii_active_key_version, config.pii_keyring.clone())
            .expect("Failed to initialize PiiCipher keyring");
    let password_service = PasswordService::new(
        config.argon2_m_cost_kib,
        config.argon2_t_cost,
        config.argon2_p_cost,
        config.argon2_max_concurrent,
    )
    .expect("Failed to initialize Argon2id PasswordService");

    if config.seed_catalog_data || config.seed_demo_data {
        seed_marketplace_catalog(&db, &pii_cipher)
            .await
            .expect("Failed to seed marketplace showcase catalog");
        tracing::info!("Marketplace catalog seed completed");
    }

    if config.seed_demo_data {
        seed_demo_accounts(&db, &pii_cipher, config.starter_employer_tokens)
            .await
            .expect("Failed to seed demo accounts");
        tracing::info!("Demo accounts seed completed");
    } else {
        tracing::info!("SEED_DEMO_DATA=false; skipping demo accounts seed");
    }

    let http_client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(3))
        .timeout(Duration::from_secs(15))
        .tcp_nodelay(true)
        .pool_idle_timeout(Duration::from_secs(90))
        .pool_max_idle_per_host(8)
        .build()
        .expect("Failed to build shared reqwest::Client");

    let human_check = HumanVerificationService::new(
        &config.jwt_secret,
        config.turnstile_secret_key.clone(),
        config.turnstile_site_key.clone(),
        http_client.clone(),
    );
    let email_otp = EmailOtpService::new(
        config.resend_api_key.clone(),
        config.brevo_api_key.clone(),
        config.email_from.clone(),
        config.require_email_otp,
        config.app_env == "production",
        http_client.clone(),
    );
    tracing::info!(
        turnstile_enabled = human_check.is_turnstile_enabled(),
        email_otp_required = email_otp.is_required(),
        email_provider_configured = email_otp.has_provider(),
        "Auth anti-bot and Email OTP protections initialized"
    );
    let google_jwks = GoogleJwksCache::new(http_client.clone());
    let s3 = S3Storage::from_config_async(&config).await;
    let payments = PaymentRegistry::from_config(&config, http_client.clone());
    let ws_hub = LocalWsHub::new();
    let ws_broker: Arc<dyn WsEventBroker> = Arc::new(LocalWsBroker::new(ws_hub.clone()));
    let metrics = RedMetrics::new();
    let shutting_down = Arc::new(AtomicBool::new(false));

    if config.scheduler_enabled {
        spawn_scheduler(
            db.clone(),
            ws_broker.clone(),
            payments.clone(),
            s3.clone(),
            pii_cipher.clone(),
            config.clone(),
            shutting_down.clone(),
        );
    } else {
        tracing::info!(
            "Background scheduler disabled (SCHEDULER_ENABLED=false); database will only wake on user requests"
        );
    }

    let state = AppState {
        config: config.clone(),
        db: db.clone(),
        http_client,
        pii_cipher,
        password_service,
        human_check,
        email_otp,
        google_jwks,
        s3,
        payments,
        ws_hub,
        ws_broker,
        metrics,
        shutting_down: shutting_down.clone(),
    };

    let app = build_router(state);
    let addr = SocketAddr::from(([0, 0, 0, 0], config.port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind TCP listener");
    tracing::info!(%addr, "TiMu Rust API listening");

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal(shutting_down))
    .await
    .expect("Axum server exited with error");

    db.close().await;
    tracing::info!("TiMu Rust API shut down cleanly");
}

async fn shutdown_signal(shutting_down: Arc<AtomicBool>) {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        let mut sigterm = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler");
        sigterm.recv().await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }

    tracing::info!("Shutdown signal received; marking /readyz as 503 and draining connections");
    shutting_down.store(true, Ordering::Release);
}
