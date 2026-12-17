use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use std::sync::Arc;
use uuid::Uuid;

use crate::error::AppError;
use crate::infrastructure::crypto::pii_cipher::PiiCipher;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectPayoutRequest {
    pub idempotency_key: String,
    pub reference_id: String,
    pub channel_code: String,
    pub account_holder_name: String,
    pub account_number: String,
    pub amount_minor: i64,
    pub currency: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectPayoutResult {
    pub provider_payout_id: String,
    pub provider_split_id: Option<String>,
    pub status: String,
}

/// Direct Settlement / Auto-Disbursement abstraction compliant with BI PBI 10/2025.
#[async_trait]
pub trait DirectPayoutProvider: Send + Sync {
    fn provider_name(&self) -> &'static str;
    fn is_sandbox(&self) -> bool;
    async fn execute_direct_split_payout(
        &self,
        req: DirectPayoutRequest,
    ) -> Result<DirectPayoutResult, AppError>;
}

#[derive(Debug, Default)]
pub struct SandboxDirectPayoutAdapter;

impl SandboxDirectPayoutAdapter {
    pub fn new() -> Self {
        Self
    }
}

#[async_trait]
impl DirectPayoutProvider for SandboxDirectPayoutAdapter {
    fn provider_name(&self) -> &'static str {
        "sandbox_direct_payout"
    }

    fn is_sandbox(&self) -> bool {
        true
    }

    async fn execute_direct_split_payout(
        &self,
        _req: DirectPayoutRequest,
    ) -> Result<DirectPayoutResult, AppError> {
        let short = &Uuid::new_v4().simple().to_string()[..10];
        Ok(DirectPayoutResult {
            provider_payout_id: format!("sb_payout_{short}"),
            provider_split_id: Some(format!("sb_split_{short}")),
            status: "disbursed".to_string(),
        })
    }
}

/// Xendit XenPlatform / Disbursements v2 Adapter (`POST /v2/payouts`).
#[derive(Clone)]
pub struct XenditXenPlatformAdapter {
    secret_key: String,
    platform_account_id: Option<String>,
    http: reqwest::Client,
}

impl XenditXenPlatformAdapter {
    pub fn new(
        secret_key: String,
        platform_account_id: Option<String>,
        http: reqwest::Client,
    ) -> Self {
        Self {
            secret_key,
            platform_account_id,
            http,
        }
    }
}

#[async_trait]
impl DirectPayoutProvider for XenditXenPlatformAdapter {
    fn provider_name(&self) -> &'static str {
        "xendit_xenplatform"
    }

    fn is_sandbox(&self) -> bool {
        self.secret_key.starts_with("xnd_development_")
    }

    async fn execute_direct_split_payout(
        &self,
        req: DirectPayoutRequest,
    ) -> Result<DirectPayoutResult, AppError> {
        let payload = serde_json::json!({
            "reference_id": req.reference_id,
            "channel_code": req.channel_code,
            "channel_properties": {
                "account_holder_name": req.account_holder_name,
                "account_number": req.account_number,
            },
            "amount": req.amount_minor,
            "currency": req.currency,
            "description": req.description,
        });

        let mut builder = self
            .http
            .post("https://api.xendit.co/v2/payouts")
            .basic_auth(&self.secret_key, Option::<&str>::None)
            .header("Idempotency-key", &req.idempotency_key)
            .json(&payload);

        if let Some(ref acct) = self.platform_account_id {
            if !acct.trim().is_empty() {
                builder = builder.header("for-user-id", acct.trim());
            }
        }

        let resp = builder.send().await.map_err(|e| {
            AppError::service_unavailable(format!("Xendit payout network error: {e}"))
        })?;

        let status = resp.status();
        let body_text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(AppError::service_unavailable(format!(
                "Xendit payout rejected ({status}): {body_text}"
            )));
        }

        let parsed: serde_json::Value = serde_json::from_str(&body_text)
            .map_err(|e| AppError::internal(format!("Invalid Xendit payout JSON: {e}")))?;
        let payout_id = parsed
            .get("id")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| AppError::internal("Missing Xendit payout id in response"))?
            .to_string();
        let remote_status = parsed
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("ACCEPTED")
            .to_ascii_lowercase();

        Ok(DirectPayoutResult {
            provider_payout_id: payout_id,
            provider_split_id: None,
            status: if matches!(
                remote_status.as_str(),
                "succeeded" | "completed" | "disbursed"
            ) {
                "disbursed".to_string()
            } else {
                "queued".to_string()
            },
        })
    }
}

/// Dispatches a queued `payout_ledgers` record outside active DB transactions by decrypting
/// the talent's bank destination using their per-user DEK and calling the configured PJP adapter.
pub async fn dispatch_queued_payout(
    db: &PgPool,
    cipher: &PiiCipher,
    payout_provider: &Arc<dyn DirectPayoutProvider>,
    ledger_id: &str,
) -> Result<(), AppError> {
    #[derive(FromRow)]
    struct QueuedRow {
        id: String,
        contract_id: String,
        talent_id: String,
        net_talent_minor: i64,
        currency: String,
        status: String,
    }

    let row: Option<QueuedRow> = sqlx::query_as(
        "SELECT id, contract_id, talent_id, net_talent_minor, currency, status FROM payout_ledgers WHERE id = $1",
    )
    .bind(ledger_id)
    .fetch_optional(db)
    .await?;

    let Some(ledger) = row else {
        return Ok(());
    };
    if ledger.status != "queued" {
        return Ok(());
    }

    #[derive(FromRow)]
    struct VaultPayoutRow {
        user_dek_wrapped: Option<Vec<u8>>,
        payout_bank_code: Option<String>,
        payout_account_number_enc: Option<Vec<u8>>,
        payout_account_holder_name: Option<String>,
    }

    let vault: Option<VaultPayoutRow> = sqlx::query_as(
        r#"
        SELECT user_dek_wrapped, payout_bank_code, payout_account_number_enc, payout_account_holder_name
        FROM user_pii_vault
        WHERE user_id = $1
        "#,
    )
    .bind(&ledger.talent_id)
    .fetch_optional(db)
    .await?;

    let Some(v) = vault else {
        sqlx::query("UPDATE payout_ledgers SET status = 'requires_bank_details', failure_reason = 'Data rekening bank belum dilengkapi.' WHERE id = $1")
            .bind(&ledger.id)
            .execute(db)
            .await?;
        return Ok(());
    };

    let (Some(bank_code), Some(acct_enc), Some(holder)) = (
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
        sqlx::query("UPDATE payout_ledgers SET status = 'requires_bank_details', failure_reason = 'Data rekening bank belum dilengkapi.' WHERE id = $1")
            .bind(&ledger.id)
            .execute(db)
            .await?;
        return Ok(());
    };

    let account_number = if let Some(wrapped) = v.user_dek_wrapped.as_deref() {
        let dek = cipher.unwrap_user_dek(&ledger.talent_id, wrapped)?;
        PiiCipher::decrypt_with_dek(&dek, &format!("{}:payout_acct", ledger.talent_id), acct_enc)?
    } else {
        cipher.decrypt(&ledger.talent_id, acct_enc)?
    };

    let req = DirectPayoutRequest {
        idempotency_key: format!("timu-payout-{}", ledger.id),
        reference_id: format!("TIMU-PAY-{}", ledger.id),
        channel_code: bank_code.to_string(),
        account_holder_name: holder.to_string(),
        account_number,
        amount_minor: ledger.net_talent_minor,
        currency: ledger.currency.clone(),
        description: format!("TiMu Direct Settlement Kontrak {}", ledger.contract_id),
    };

    match payout_provider.execute_direct_split_payout(req).await {
        Ok(res) => {
            sqlx::query(
                r#"
                UPDATE payout_ledgers
                SET provider_payout_id = $1,
                    provider_split_id = $2,
                    status = $3,
                    disbursed_at = CASE WHEN $3 = 'disbursed' THEN NOW() ELSE disbursed_at END,
                    failure_reason = NULL
                WHERE id = $4
                "#,
            )
            .bind(&res.provider_payout_id)
            .bind(&res.provider_split_id)
            .bind(&res.status)
            .bind(&ledger.id)
            .execute(db)
            .await?;
        }
        Err(err) => {
            sqlx::query(
                "UPDATE payout_ledgers SET status = 'failed', failure_reason = $1 WHERE id = $2",
            )
            .bind(err.to_string())
            .bind(&ledger.id)
            .execute(db)
            .await?;
        }
    }

    Ok(())
}
