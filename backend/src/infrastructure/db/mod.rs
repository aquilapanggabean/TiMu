pub mod audit_repo;
pub mod repositories;
pub mod seed;

use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions},
    Executor, PgPool, Postgres, Transaction,
};
use std::{str::FromStr, time::Duration};

pub async fn create_pool(database_url: &str) -> Result<PgPool, sqlx::Error> {
    let mut opts = PgConnectOptions::from_str(database_url)?;
    let is_pooled = database_url.contains("-pooler");
    // PgBouncer transaction pooling (Neon `-pooler` endpoints) must disable prepared statement caching
    if is_pooled {
        opts = opts.statement_cache_capacity(0);
    }

    let mut builder = PgPoolOptions::new()
        .max_connections(16)
        .min_connections(2)
        .acquire_timeout(Duration::from_secs(10))
        .idle_timeout(Duration::from_secs(300))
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

    builder.connect_with(opts).await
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
    let pool = PgPoolOptions::new()
        .max_connections(2)
        .acquire_timeout(Duration::from_secs(20))
        .connect(database_url_unpooled)
        .await
        .map_err(|e| format!("Failed to connect to unpooled DB for migration: {e}"))?;

    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .map_err(|e| format!("SQLx migration failed: {e}"))?;

    pool.close().await;
    Ok(())
}
