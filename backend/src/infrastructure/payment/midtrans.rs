use async_trait::async_trait;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use chrono::Utc;
use reqwest::StatusCode as ReqStatus;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha512};
use subtle::ConstantTimeEq;

use super::resilience::RetryableError;
use super::types::{
    CheckoutRequest, CheckoutResponse, EscrowProviderKind, PaymentProvider, ProviderTxStatus,
    RefundResult, VerifiedWebhookEvent,
};
use crate::config::MidtransFlowMode;
use crate::error::AppError;

pub struct MidtransAdapter {
    server_key: String,
    signature_secret_key: String,
    is_production: bool,
    flow_mode: MidtransFlowMode,
    http: reqwest::Client,
}

#[derive(Debug, Serialize)]
struct MidtransSnapPayload<'a> {
    transaction_details: MidtransTxDetails<'a>,
    #[serde(skip_serializing_if = "Option::is_none")]
    enabled_payments: Option<&'a [&'a str]>,
    customer_details: MidtransCustomerDetails<'a>,
    expiry: MidtransExpiry<'a>,
}

#[derive(Debug, Serialize)]
struct MidtransTxDetails<'a> {
    order_id: &'a str,
    gross_amount: i64,
}

#[derive(Debug, Serialize)]
struct MidtransCustomerDetails<'a> {
    first_name: &'a str,
    email: &'a str,
}

#[derive(Debug, Serialize)]
struct MidtransExpiry<'a> {
    unit: &'a str,
    duration: i32,
}

#[derive(Debug, Deserialize)]
struct MidtransSnapResponse {
    token: Option<String>,
    redirect_url: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct MidtransWebhookPayload {
    pub order_id: String,
    pub status_code: String,
    pub gross_amount: String,
    pub signature_key: String,
    pub transaction_status: String,
    pub fraud_status: Option<String>,
    pub payment_type: Option<String>,
    pub transaction_id: Option<String>,
    pub va_numbers: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
struct MidtransStatusResponse {
    order_id: String,
    transaction_status: String,
    fraud_status: Option<String>,
    payment_type: Option<String>,
    transaction_id: Option<String>,
    gross_amount: Option<String>,
}

impl MidtransAdapter {
    pub fn new(
        server_key: String,
        signature_secret_key: Option<String>,
        is_production: bool,
        flow_mode: MidtransFlowMode,
        http: reqwest::Client,
    ) -> Self {
        let signature_secret_key = signature_secret_key
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| server_key.clone());
        Self {
            server_key,
            signature_secret_key,
            is_production,
            flow_mode,
            http,
        }
    }

    pub fn uses_dedicated_signature_key(&self) -> bool {
        self.signature_secret_key != self.server_key
    }

    fn snap_base_url(&self) -> &'static str {
        if self.is_production {
            "https://app.midtrans.com"
        } else {
            "https://app.sandbox.midtrans.com"
        }
    }

    fn core_base_url(&self) -> &'static str {
        if self.is_production {
            "https://api.midtrans.com"
        } else {
            "https://api.sandbox.midtrans.com"
        }
    }

    fn basic_auth_header(&self) -> String {
        let encoded = STANDARD.encode(format!("{}:", self.server_key));
        format!("Basic {encoded}")
    }

    /// Computes lowercase SHA-512 hex of `order_id + status_code + gross_amount + server_key`.
    pub fn compute_signature(
        order_id: &str,
        status_code: &str,
        gross_amount: &str,
        server_key: &str,
    ) -> String {
        let mut hasher = Sha512::new();
        hasher.update(order_id.as_bytes());
        hasher.update(status_code.as_bytes());
        hasher.update(gross_amount.as_bytes());
        hasher.update(server_key.as_bytes());
        hex::encode(hasher.finalize())
    }

    /// Constant-time comparison of Midtrans SHA-512 webhook signature.
    pub fn verify_signature_const_time(
        order_id: &str,
        status_code: &str,
        gross_amount: &str,
        signature_key: &str,
        server_key: &str,
    ) -> bool {
        let expected = Self::compute_signature(order_id, status_code, gross_amount, server_key);
        let provided = signature_key.trim().to_ascii_lowercase();
        if expected.len() != provided.len() {
            return false;
        }
        expected.as_bytes().ct_eq(provided.as_bytes()).into()
    }

    /// Parses Midtrans `gross_amount` strings like `"250000.00"` or `"250000"` into `i64` without floats.
    pub fn parse_gross_amount_minor(raw: &str) -> Result<i64, AppError> {
        let trimmed = raw.trim();
        let (int_part, frac_part) = match trimmed.split_once('.') {
            Some((i, f)) => (i, Some(f)),
            None => (trimmed, None),
        };
        if let Some(frac) = frac_part {
            if !frac.chars().all(|c| c == '0') {
                return Err(AppError::bad_request(
                    "Invalid fractional gross_amount for IDR",
                ));
            }
        }
        int_part
            .parse::<i64>()
            .map_err(|_| AppError::bad_request("Invalid gross_amount integer format"))
    }

    /// Classified Midtrans status check separating 404 (abandoned Snap) from 429/5xx transient outages.
    pub async fn check_status_classified(
        &self,
        order_id: &str,
    ) -> Result<ProviderTxStatus, RetryableError> {
        let url = format!("{}/v2/{order_id}/status", self.core_base_url());
        let resp = self
            .http
            .get(&url)
            .header("Authorization", self.basic_auth_header())
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| {
                RetryableError::Transient(format!("Midtrans status network error: {e}"))
            })?;

        let status = resp.status();
        if status == ReqStatus::NOT_FOUND {
            return Err(RetryableError::NotFound404);
        }
        if status == ReqStatus::TOO_MANY_REQUESTS || status.is_server_error() {
            return Err(RetryableError::Transient(format!(
                "Midtrans status upstream returned {status}"
            )));
        }
        if !status.is_success() {
            return Err(RetryableError::Permanent(format!(
                "Midtrans status rejected with HTTP {status}"
            )));
        }

        let parsed: MidtransStatusResponse = resp
            .json()
            .await
            .map_err(|e| RetryableError::Permanent(format!("Invalid Midtrans status JSON: {e}")))?;

        let gross_amount_minor = parsed
            .gross_amount
            .as_deref()
            .and_then(|s| Self::parse_gross_amount_minor(s).ok());

        Ok(ProviderTxStatus {
            order_id: parsed.order_id,
            transaction_status: parsed.transaction_status,
            fraud_status: parsed.fraud_status,
            payment_type: parsed.payment_type,
            provider_transaction_id: parsed.transaction_id,
            gross_amount_minor,
        })
    }
}

#[async_trait]
impl PaymentProvider for MidtransAdapter {
    fn kind(&self) -> EscrowProviderKind {
        EscrowProviderKind::RegionalPsp
    }

    fn provider_name(&self) -> &'static str {
        if self.is_production {
            "midtrans_prod"
        } else {
            "midtrans_sandbox"
        }
    }

    fn is_sandbox(&self) -> bool {
        !self.is_production
    }

    fn label(&self) -> String {
        if self.is_production {
            "Midtrans Payment Gateway (QRIS & Virtual Account)".to_string()
        } else {
            "Midtrans Sandbox (QRIS & Virtual Account)".to_string()
        }
    }

    async fn create_checkout(&self, req: CheckoutRequest) -> Result<CheckoutResponse, AppError> {
        let url = format!("{}/snap/v1/transactions", self.snap_base_url());
        let payload = MidtransSnapPayload {
            transaction_details: MidtransTxDetails {
                order_id: &req.order_id,
                gross_amount: req.amount_minor,
            },
            enabled_payments: None,
            customer_details: MidtransCustomerDetails {
                first_name: &req.customer_name,
                email: &req.customer_email,
            },
            expiry: MidtransExpiry {
                unit: "hours",
                duration: 24,
            },
        };

        let mut snap_token = None;
        let mut redirect_url = None;

        match self
            .http
            .post(&url)
            .header("Authorization", self.basic_auth_header())
            .header("Accept", "application/json")
            .json(&payload)
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(parsed) = resp.json::<MidtransSnapResponse>().await {
                    snap_token = parsed.token;
                    redirect_url = parsed.redirect_url;
                }
            }
            Ok(resp) => {
                let status = resp.status();
                let body = resp.text().await.unwrap_or_default();
                tracing::warn!(status = %status, body = %body, "Midtrans Snap API returned non-2xx");
                if self.flow_mode == MidtransFlowMode::AsyncSnap {
                    return Err(AppError::service_unavailable(format!(
                        "Midtrans Snap checkout gagal dengan status {status}"
                    )));
                }
            }
            Err(err) => {
                tracing::warn!(error = %err, "Midtrans Snap request error");
                if self.flow_mode == MidtransFlowMode::AsyncSnap {
                    return Err(AppError::service_unavailable(format!(
                        "Koneksi Midtrans Snap gagal: {err}"
                    )));
                }
            }
        }

        let status = match self.flow_mode {
            MidtransFlowMode::AsyncSnap => "pending",
            MidtransFlowMode::SyncCompatibleSandbox => "captured",
        };

        Ok(CheckoutResponse {
            provider: self.kind().as_str().to_string(),
            provider_name: self.provider_name().to_string(),
            is_sandbox: !self.is_production,
            provider_intent_id: req.order_id,
            status: status.to_string(),
            provider_label: self.label(),
            timestamp: Utc::now().to_rfc3339(),
            snap_token,
            redirect_url,
            payment_type: Some("snap".to_string()),
        })
    }

    async fn check_status(&self, order_id: &str) -> Result<ProviderTxStatus, AppError> {
        self.check_status_classified(order_id)
            .await
            .map_err(|e| match e {
                RetryableError::NotFound404 => {
                    AppError::not_found(format!("Transaksi Midtrans {order_id} tidak ditemukan."))
                }
                RetryableError::Transient(msg) | RetryableError::Permanent(msg) => {
                    AppError::service_unavailable(msg)
                }
                RetryableError::CircuitOpen => {
                    AppError::service_unavailable("Layanan Midtrans sedang dalam pemulihan.")
                }
            })
    }

    async fn refund_transaction(
        &self,
        order_id: &str,
        amount_minor: i64,
        reason: &str,
    ) -> Result<RefundResult, AppError> {
        let url = format!("{}/v2/{order_id}/refund", self.core_base_url());
        let body = serde_json::json!({
            "refund_key": format!("ref_{order_id}_{}", Utc::now().timestamp()),
            "amount": amount_minor,
            "reason": reason,
        });
        let resp = self
            .http
            .post(&url)
            .header("Authorization", self.basic_auth_header())
            .header("Accept", "application/json")
            .json(&body)
            .send()
            .await;

        match resp {
            Ok(r) if r.status().is_success() => Ok(RefundResult {
                order_id: order_id.to_string(),
                status: "refunded".to_string(),
                refund_amount_minor: amount_minor,
            }),
            _ if !self.is_production => Ok(RefundResult {
                order_id: order_id.to_string(),
                status: "refunded".to_string(),
                refund_amount_minor: amount_minor,
            }),
            _ => Err(AppError::service_unavailable(
                "Midtrans refund request failed",
            )),
        }
    }

    async fn verify_webhook(&self, raw_body: &[u8]) -> Result<VerifiedWebhookEvent, AppError> {
        let raw_payload: serde_json::Value = serde_json::from_slice(raw_body)
            .map_err(|_| AppError::bad_request("Invalid Midtrans webhook JSON"))?;
        let payload: MidtransWebhookPayload =
            serde_json::from_value(raw_payload.clone()).map_err(|e| {
                AppError::bad_request(format!("Incomplete Midtrans webhook payload: {e}"))
            })?;

        let valid = Self::verify_signature_const_time(
            &payload.order_id,
            &payload.status_code,
            &payload.gross_amount,
            &payload.signature_key,
            &self.signature_secret_key,
        );
        if !valid {
            tracing::warn!(
                order_id = %payload.order_id,
                uses_dedicated_signature_key = self.uses_dedicated_signature_key(),
                "Midtrans webhook SHA-512 signature mismatch"
            );
            return Err(AppError::unauthorized(
                "Invalid Midtrans webhook signature.",
            ));
        }

        let gross_amount_minor = Self::parse_gross_amount_minor(&payload.gross_amount)?;

        Ok(VerifiedWebhookEvent {
            provider: self.provider_name().to_string(),
            order_id: payload.order_id,
            status_code: payload.status_code,
            transaction_status: payload.transaction_status,
            fraud_status: payload.fraud_status,
            payment_type: payload.payment_type,
            provider_transaction_id: payload.transaction_id,
            gross_amount_minor,
            va_numbers: payload.va_numbers,
            raw_payload,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_midtrans_sha512_signature_verification() {
        let server_key = "SB-Mid-server-TESTKEY123";
        let order_id = "TIMU-ESC-opp_1-1700000000";
        let status_code = "200";
        let gross_amount = "250000.00";

        let valid_sig =
            MidtransAdapter::compute_signature(order_id, status_code, gross_amount, server_key);
        assert_eq!(valid_sig.len(), 128);
        assert!(MidtransAdapter::verify_signature_const_time(
            order_id,
            status_code,
            gross_amount,
            &valid_sig,
            server_key
        ));

        assert!(!MidtransAdapter::verify_signature_const_time(
            order_id,
            status_code,
            "10000.00",
            &valid_sig,
            server_key
        ));

        assert!(!MidtransAdapter::verify_signature_const_time(
            order_id,
            status_code,
            gross_amount,
            "deadbeef",
            server_key
        ));
    }

    #[test]
    fn test_parse_gross_amount_minor() {
        assert_eq!(
            MidtransAdapter::parse_gross_amount_minor("250000.00").unwrap(),
            250_000
        );
        assert_eq!(
            MidtransAdapter::parse_gross_amount_minor("140000").unwrap(),
            140_000
        );
        assert!(MidtransAdapter::parse_gross_amount_minor("250000.50").is_err());
    }

    #[tokio::test]
    async fn test_verify_webhook_uses_dedicated_signature_secret_key() {
        let server_key = "SB-Mid-server-APIKEY".to_string();
        let sig_secret = "SB-sig-secret".to_string();
        let order_id = "payment_notif_test_M309309432_abc";
        let status_code = "200";
        let gross_amount = "10000.00";

        let sig_with_dedicated =
            MidtransAdapter::compute_signature(order_id, status_code, gross_amount, &sig_secret);
        let sig_with_server =
            MidtransAdapter::compute_signature(order_id, status_code, gross_amount, &server_key);

        let payload_dedicated = serde_json::json!({
            "order_id": order_id,
            "status_code": status_code,
            "gross_amount": gross_amount,
            "signature_key": sig_with_dedicated,
            "transaction_status": "settlement"
        })
        .to_string();
        let payload_server = serde_json::json!({
            "order_id": order_id,
            "status_code": status_code,
            "gross_amount": gross_amount,
            "signature_key": sig_with_server,
            "transaction_status": "settlement"
        })
        .to_string();

        let adapter_dedicated = MidtransAdapter::new(
            server_key.clone(),
            Some(sig_secret),
            false,
            MidtransFlowMode::AsyncSnap,
            reqwest::Client::new(),
        );
        assert!(adapter_dedicated.uses_dedicated_signature_key());
        assert!(adapter_dedicated
            .verify_webhook(payload_dedicated.as_bytes())
            .await
            .is_ok());
        assert!(adapter_dedicated
            .verify_webhook(payload_server.as_bytes())
            .await
            .is_err());

        let adapter_fallback = MidtransAdapter::new(
            server_key,
            None,
            false,
            MidtransFlowMode::AsyncSnap,
            reqwest::Client::new(),
        );
        assert!(!adapter_fallback.uses_dedicated_signature_key());
        assert!(adapter_fallback
            .verify_webhook(payload_server.as_bytes())
            .await
            .is_ok());
    }
}
