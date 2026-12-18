use async_trait::async_trait;
use chrono::Utc;
use uuid::Uuid;

use super::types::{
    CheckoutRequest, CheckoutResponse, EscrowProviderKind, PaymentProvider, ProviderTxStatus,
    RefundResult, VerifiedWebhookEvent,
};
use crate::error::AppError;

#[derive(Default)]
pub struct SandboxSimulatorAdapter;

impl SandboxSimulatorAdapter {
    pub fn new() -> Self {
        Self
    }
}

#[async_trait]
impl PaymentProvider for SandboxSimulatorAdapter {
    fn kind(&self) -> EscrowProviderKind {
        EscrowProviderKind::SandboxSimulator
    }

    fn provider_name(&self) -> &'static str {
        "sandbox_simulator"
    }

    fn is_sandbox(&self) -> bool {
        true
    }

    fn label(&self) -> String {
        "Sandbox Payment Simulator (Test Mode)".to_string()
    }

    async fn create_checkout(&self, req: CheckoutRequest) -> Result<CheckoutResponse, AppError> {
        let short_id = Uuid::new_v4().simple().to_string();
        let intent_id = if req.order_id.is_empty() {
            format!("sbx_{}", &short_id[..12])
        } else {
            req.order_id
        };
        Ok(CheckoutResponse {
            provider: self.kind().as_str().to_string(),
            provider_name: self.provider_name().to_string(),
            is_sandbox: true,
            provider_intent_id: intent_id,
            status: "captured".to_string(),
            provider_label: self.label(),
            timestamp: Utc::now().to_rfc3339(),
            snap_token: None,
            redirect_url: None,
            payment_type: Some("simulator".to_string()),
        })
    }

    async fn check_status(&self, order_id: &str) -> Result<ProviderTxStatus, AppError> {
        Ok(ProviderTxStatus {
            order_id: order_id.to_string(),
            transaction_status: "settlement".to_string(),
            fraud_status: Some("accept".to_string()),
            payment_type: Some("simulator".to_string()),
            provider_transaction_id: Some(format!("sbx_tx_{order_id}")),
            gross_amount_minor: None,
        })
    }

    async fn refund_transaction(
        &self,
        order_id: &str,
        amount_minor: i64,
        _reason: &str,
    ) -> Result<RefundResult, AppError> {
        Ok(RefundResult {
            order_id: order_id.to_string(),
            status: "refunded".to_string(),
            refund_amount_minor: amount_minor,
        })
    }

    async fn verify_webhook(&self, _raw_body: &[u8]) -> Result<VerifiedWebhookEvent, AppError> {
        Err(AppError::bad_request(
            "Sandbox simulator does not accept external webhooks.",
        ))
    }
}
