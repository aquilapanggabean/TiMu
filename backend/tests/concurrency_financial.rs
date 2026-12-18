use sqlx::PgPool;
use std::sync::Arc;
use timu_backend::infrastructure::db::{begin_financial_tx, create_pool};
use tokio::sync::Barrier;
use uuid::Uuid;

async fn setup_test_pool() -> PgPool {
    dotenvy::dotenv().ok();
    let url = std::env::var("DATABASE_URL")
        .expect("DATABASE_URL must be set for ignored concurrency tests");
    create_pool(&url).await.expect("connect pool")
}

async fn seed_talent_with_available_balance(
    pool: &PgPool,
    amount_minor: i64,
    currency: &str,
) -> String {
    let uid = format!("test_wdr_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let wtx_id = format!("wtx_{}", &Uuid::new_v4().simple().to_string()[..8]);

    sqlx::query(
        r#"
        INSERT INTO users (id, email_hash, email_enc, full_name, active_mode)
        VALUES ($1, $2, '\x00', 'Concurrency Test Talent', 'talent')
        "#,
    )
    .bind(&uid)
    .bind(format!("test:{uid}"))
    .execute(pool)
    .await
    .unwrap();

    sqlx::query(
        r#"
        INSERT INTO wallet_transactions (id, talent_id, tx_type, description, amount_minor, currency, status)
        VALUES ($1, $2, 'escrow_release', 'Test Escrow Credit', $3, $4, 'available')
        "#,
    )
    .bind(&wtx_id)
    .bind(&uid)
    .bind(amount_minor)
    .bind(currency)
    .execute(pool)
    .await
    .unwrap();

    uid
}

async fn attempt_withdraw_reservation_tx(
    pool: &PgPool,
    talent_id: &str,
    amount_minor: i64,
    currency: &str,
    dest: &str,
) -> Result<String, String> {
    let mut tx = begin_financial_tx(pool).await.map_err(|e| e.to_string())?;
    sqlx::query("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(talent_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

    let avail: i64 = sqlx::query_scalar(
        r#"
        SELECT COALESCE(SUM(
            CASE
                WHEN tx_type = 'escrow_release' THEN amount_minor
                WHEN tx_type = 'withdrawal' AND status <> 'failed' THEN -amount_minor
                ELSE 0
            END
        ), 0)::BIGINT
        FROM wallet_transactions WHERE talent_id = $1 AND currency = $2
        "#,
    )
    .bind(talent_id)
    .bind(currency)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    if amount_minor > avail {
        return Err("Insufficient available balance".to_string());
    }

    let wtx_id = format!("wtx_{}", &Uuid::new_v4().simple().to_string()[..8]);
    sqlx::query(
        r#"
        INSERT INTO wallet_transactions (id, talent_id, tx_type, description, amount_minor, currency, status, payout_destination)
        VALUES ($1, $2, 'withdrawal', 'Parallel test payout', $3, $4, 'pending', $5)
        "#,
    )
    .bind(&wtx_id)
    .bind(talent_id)
    .bind(amount_minor)
    .bind(currency)
    .bind(dest)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(wtx_id)
}

async fn query_available_balance(pool: &PgPool, talent_id: &str, currency: &str) -> i64 {
    sqlx::query_scalar(
        r#"
        SELECT COALESCE(SUM(
            CASE
                WHEN tx_type = 'escrow_release' THEN amount_minor
                WHEN tx_type = 'withdrawal' AND status <> 'failed' THEN -amount_minor
                ELSE 0
            END
        ), 0)::BIGINT
        FROM wallet_transactions WHERE talent_id = $1 AND currency = $2
        "#,
    )
    .bind(talent_id)
    .bind(currency)
    .fetch_one(pool)
    .await
    .unwrap()
}

/// Executes 50 parallel withdrawal reservations against a single Rp100.000 balance.
/// Required invariant: exactly 1 succeeds, 49 fail, ending balance == 0.
#[tokio::test]
#[ignore = "Run against staging DB: cargo test --test concurrency_financial -- --ignored"]
async fn test_50_parallel_wallet_withdrawals_no_double_spend() {
    let pool = setup_test_pool().await;
    let talent_id = seed_talent_with_available_balance(&pool, 100_000, "IDR").await;
    let n: usize = 50;
    let barrier = Arc::new(Barrier::new(n));

    let mut handles = Vec::with_capacity(n);
    for i in 0..n {
        let (pool_c, tid, b) = (pool.clone(), talent_id.clone(), barrier.clone());
        handles.push(tokio::spawn(async move {
            b.wait().await;
            attempt_withdraw_reservation_tx(
                &pool_c,
                &tid,
                100_000,
                "IDR",
                &format!("BCA 123456{i}"),
            )
            .await
        }));
    }

    let (mut ok_count, mut err_count) = (0usize, 0usize);
    for h in handles {
        match h.await.unwrap() {
            Ok(_) => ok_count += 1,
            Err(_) => err_count += 1,
        }
    }

    assert_eq!(ok_count, 1, "Exactly 1 withdrawal must succeed");
    assert_eq!(
        err_count,
        n - 1,
        "All other 49 concurrent withdrawals must fail"
    );
    assert_eq!(query_available_balance(&pool, &talent_id, "IDR").await, 0);
}
