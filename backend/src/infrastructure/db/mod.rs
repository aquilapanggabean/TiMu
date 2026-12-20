pub mod audit_repo;
pub mod iam_auth;
pub mod repositories;
pub mod seed;

use iam_auth::{
    generate_rds_iam_token, parse_rds_iam_target, should_use_rds_iam_auth, RdsIamTarget,
};
use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions, PgSslMode},
    Executor, PgPool, Postgres, Transaction,
};

fn enforce_iam_min_ssl(url: &str, opts: PgConnectOptions) -> PgConnectOptions {
    let lower = url.to_ascii_lowercase();
    if lower.contains("sslmode=verify-full")
        || lower.contains("sslmode=verify-ca")
        || lower.contains("sslmode=require")
    {
        opts
    } else {
        opts.ssl_mode(PgSslMode::Require)
    }
}
use std::{str::FromStr, time::Duration};

const IAM_TOKEN_REFRESH_SECS: u64 = 600;
const IAM_TOKEN_RETRY_SECS: u64 = 30;

fn resolve_aws_region() -> String {
    std::env::var("AWS_REGION")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "ap-southeast-1".to_string())
}

async fn build_connect_options(
    database_url: &str,
    aws_region: &str,
) -> Result<(PgConnectOptions, Option<RdsIamTarget>), sqlx::Error> {
    let mut opts = PgConnectOptions::from_str(database_url)?;
    let is_pooled = database_url.contains("-pooler");
    // PgBouncer transaction pooling (Neon `-pooler` endpoints) must disable prepared statement caching
    if is_pooled {
        opts = opts.statement_cache_capacity(0);
    }

    if should_use_rds_iam_auth(database_url) {
        opts = enforce_iam_min_ssl(database_url, opts);
        let target = parse_rds_iam_target(database_url, aws_region)
            .map_err(|e| sqlx::Error::Configuration(e.into()))?;
        let token = generate_rds_iam_token(&target)
            .await
            .map_err(|e| sqlx::Error::Configuration(e.into()))?;
        opts = opts.password(&token);
        return Ok((opts, Some(target)));
    }

    Ok((opts, None))
}

pub async fn create_pool(database_url: &str) -> Result<PgPool, sqlx::Error> {
    let aws_region = resolve_aws_region();
    let (opts, iam_target) = build_connect_options(database_url, &aws_region).await?;
    let is_pooled = database_url.contains("-pooler");
    let use_iam = iam_target.is_some();

    let mut builder = PgPoolOptions::new()
        .max_connections(16)
        // Allow Aurora Serverless v2 auto-pause to 0 ACUs when idle
        .min_connections(if use_iam { 0 } else { 2 })
        .acquire_timeout(Duration::from_secs(if use_iam { 25 } else { 10 }))
        // Close idle IAM/Aurora connections promptly so Serverless v2 can hit 0 ACU auto-pause
        .idle_timeout(Duration::from_secs(if use_iam { 60 } else { 300 }))
        .max_lifetime(Duration::from_secs(1800));

    // Session-level SET in `after_connect` is unsafe on PgBouncer transaction mode (silent drop / leakage).
    // Only apply on direct connections; pooled connections rely on DB role defaults + `SET LOCAL`.
    if !is_pooled {
        builder = builder.after_connect(|conn, _meta| {
            Box::pin(async move {
                conn.execute(
                    "SELECT set_config('statement_timeout', '10s', false), set_config('lock_timeout', '5s', false), set_config('idle_in_transaction_session_timeout', '15s', false);",
                )
                .await?;
                Ok(())
            })
        });
    }

    let pool = builder.connect_with(opts).await?;

    if let Some(target) = iam_target {
        let pool_ref = pool.clone();
        tracing::info!(
            db_host = %target.host,
            db_user = %target.username,
            region = %target.region,
            refresh_secs = IAM_TOKEN_REFRESH_SECS,
            "Initialized PostgreSQL pool with AWS RDS IAM authentication"
        );
        tokio::spawn(async move {
            let mut wait_secs = IAM_TOKEN_REFRESH_SECS;
            loop {
                tokio::time::sleep(Duration::from_secs(wait_secs)).await;
                match PgConnectOptions::from_str(&target.base_url) {
                    Ok(mut fresh_opts) => {
                        if target.base_url.contains("-pooler") {
                            fresh_opts = fresh_opts.statement_cache_capacity(0);
                        }
                        fresh_opts = enforce_iam_min_ssl(&target.base_url, fresh_opts);
                        match generate_rds_iam_token(&target).await {
                            Ok(token) => {
                                fresh_opts = fresh_opts.password(&token);
                                pool_ref.set_connect_options(fresh_opts);
                                wait_secs = IAM_TOKEN_REFRESH_SECS;
                                tracing::info!(
                                    db_host = %target.host,
                                    db_user = %target.username,
                                    "Refreshed RDS IAM database auth token"
                                );
                            }
                            Err(err) => {
                                wait_secs = IAM_TOKEN_RETRY_SECS;
                                tracing::warn!(
                                    error = %err,
                                    retry_secs = wait_secs,
                                    "Failed to refresh RDS IAM database auth token"
                                );
                            }
                        }
                    }
                    Err(err) => {
                        wait_secs = IAM_TOKEN_RETRY_SECS;
                        tracing::error!(
                            error = %err,
                            "Failed to parse base DB URL during IAM token refresh"
                        );
                    }
                }
            }
        });
    }

    Ok(pool)
}

/// Starts a transaction with transaction-scoped `set_config(..., true)` timeouts (safe under PgBouncer transaction mode).
pub async fn begin_financial_tx(pool: &PgPool) -> Result<Transaction<'_, Postgres>, sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query(
        "SELECT set_config('statement_timeout', '8s', true), set_config('lock_timeout', '3s', true), set_config('idle_in_transaction_session_timeout', '12s', true)",
    )
    .execute(&mut *tx)
    .await?;
    Ok(tx)
}

pub async fn run_migrations(database_url_unpooled: &str) -> Result<(), String> {
    let aws_region = resolve_aws_region();
    let (opts, _) = build_connect_options(database_url_unpooled, &aws_region)
        .await
        .map_err(|e| format!("Failed to prepare DB connect options for migration: {e}"))?;

    let pool = PgPoolOptions::new()
        .max_connections(2)
        .acquire_timeout(Duration::from_secs(30))
        .connect_with(opts)
        .await
        .map_err(|e| format!("Failed to connect to unpooled DB for migration: {e}"))?;

    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .map_err(|e| format!("SQLx migration failed: {e}"))?;

    pool.close().await;
    Ok(())
}
