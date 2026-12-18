pub mod midtrans;
pub mod payout;
pub mod resilience;
pub mod sandbox;
pub mod types;

pub use types::*;

use std::{sync::Arc, time::Duration};

use crate::config::{AppConfig, MidtransFlowMode};
use crate::domain::money::CurrencyCode;
use crate::error::AppError;
use crate::presentation::dto::PaymentProvidersSummary;
use midtrans::MidtransAdapter;
use payout::{DirectPayoutProvider, SandboxDirectPayoutAdapter, XenditXenPlatformAdapter};
use resilience::MidtransCircuitBreaker;
use sandbox::SandboxSimulatorAdapter;

#[derive(Clone)]
pub struct PaymentRegistry {
    pub sandbox: Arc<SandboxSimulatorAdapter>,
    pub midtrans: Option<Arc<MidtransAdapter>>,
    pub payout: Arc<dyn DirectPayoutProvider>,
    pub midtrans_client_key: Option<String>,
    pub circuit_breaker: MidtransCircuitBreaker,
    pub flow_mode: MidtransFlowMode,
    pub strict_live_payments: bool,
    pub has_stripe: bool,
}

impl PaymentRegistry {
    pub fn from_config(cfg: &AppConfig, http: reqwest::Client) -> Self {
        let midtrans = cfg.midtrans_server_key.as_ref().map(|server_key| {
            Arc::new(MidtransAdapter::new(
                server_key.clone(),
                cfg.midtrans_signature_secret_key.clone(),
                cfg.midtrans_is_production,
                cfg.midtrans_flow_mode,
                http.clone(),
            ))
        });

        let payout: Arc<dyn DirectPayoutProvider> = match cfg.xendit_secret_key.as_ref() {
            Some(secret_key) => Arc::new(XenditXenPlatformAdapter::new(
                secret_key.clone(),
                cfg.xendit_platform_account_id.clone(),
                http,
            )),
            None => Arc::new(SandboxDirectPayoutAdapter::new()),
        };

        Self {
            sandbox: Arc::new(SandboxSimulatorAdapter::new()),
            midtrans,
            payout,
            midtrans_client_key: cfg.midtrans_client_key.clone(),
            circuit_breaker: MidtransCircuitBreaker::new(5, Duration::from_secs(60)),
            flow_mode: cfg.midtrans_flow_mode,
            strict_live_payments: cfg.midtrans_is_production,
            has_stripe: cfg
                .stripe_secret_key
                .as_ref()
                .map(|k| k.len() > 8)
                .unwrap_or(false),
        }
    }

    pub fn resolve(&self, currency: CurrencyCode) -> Result<Arc<dyn PaymentProvider>, AppError> {
        if currency == CurrencyCode::IDR {
            if let Some(mt) = &self.midtrans {
                return Ok(mt.clone());
            }
            if !self.strict_live_payments {
                return Ok(self.sandbox.clone());
            }
            return Err(AppError::service_unavailable(
                "Payment gateway IDR produksi belum terkonfigurasi.",
            ));
        }

        if self.strict_live_payments {
            return Err(AppError::bad_request(
                "Mata uang non-IDR belum didukung di mode pembayaran produksi aktif. Gunakan IDR.",
            ));
        }

        Ok(self.sandbox.clone())
    }

    pub fn summary(&self) -> PaymentProvidersSummary {
        let regional = match &self.midtrans {
            Some(mt) if !mt.is_sandbox() => "Midtrans Snap (Production)".to_string(),
            Some(_) => "Midtrans Snap (Sandbox)".to_string(),
            None => "Sistem Escrow Dummy TiMu (Simulasi)".to_string(),
        };

        let is_sandbox = self
            .midtrans
            .as_ref()
            .map(|m| m.is_sandbox())
            .unwrap_or(true)
            && !self.has_stripe;

        PaymentProvidersSummary {
            is_sandbox,
            international_provider: if self.has_stripe {
                "Stripe Connect Express (Live)".to_string()
            } else {
                "Sandbox Payment Simulator".to_string()
            },
            regional_provider: regional,
            midtrans_client_key: self.midtrans_client_key.clone(),
            async_snap: self.midtrans.is_some() && self.flow_mode == MidtransFlowMode::AsyncSnap,
        }
    }
}
