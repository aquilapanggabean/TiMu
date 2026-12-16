use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::domain::money::CurrencyCode;
use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EscrowProviderKind {
    SandboxSimulator,
    StripeConnectExpress,
    RegionalPsp,
}

impl EscrowProviderKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::SandboxSimulator => "sandbox_simulator",
            Self::StripeConnectExpress => "stripe_connect_express",
            Self::RegionalPsp => "regional_psp",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutRequest {
    pub order_id: String,
    pub amount_minor: i64,
    pub currency: CurrencyCode,
    pub description: String,
    pub customer_name: String,
    pub customer_email: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutResponse {
    pub provider: String,
    pub provider_name: String,
    pub is_sandbox: bool,
    pub provider_intent_id: String,
    pub status: String,
    pub provider_label: String,
    pub timestamp: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snap_token: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub redirect_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payment_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderTxStatus {
    pub order_id: String,
    pub transaction_status: String,
    pub fraud_status: Option<String>,
    pub payment_type: Option<String>,
    pub provider_transaction_id: Option<String>,
    pub gross_amount_minor: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RefundResult {
    pub order_id: String,
    pub status: String,
    pub refund_amount_minor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifiedWebhookEvent {
    pub provider: String,
    pub order_id: String,
    pub status_code: String,
    pub transaction_status: String,
    pub fraud_status: Option<String>,
    pub payment_type: Option<String>,
    pub provider_transaction_id: Option<String>,
    pub gross_amount_minor: i64,
    pub va_numbers: Option<serde_json::Value>,
    pub raw_payload: serde_json::Value,
}

#[async_trait]
pub trait PaymentProvider: Send + Sync {
    fn kind(&self) -> EscrowProviderKind;
    fn provider_name(&self) -> &'static str;
    fn is_sandbox(&self) -> bool;
    fn label(&self) -> String;
    async fn create_checkout(&self, req: CheckoutRequest) -> Result<CheckoutResponse, AppError>;
    async fn check_status(&self, order_id: &str) -> Result<ProviderTxStatus, AppError>;
    async fn refund_transaction(
        &self,
        order_id: &str,
        amount_minor: i64,
        reason: &str,
    ) -> Result<RefundResult, AppError>;
    async fn verify_webhook(&self, raw_body: &[u8]) -> Result<VerifiedWebhookEvent, AppError>;
}
