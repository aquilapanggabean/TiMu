pub mod midtrans;
pub mod resilience;
pub mod sandbox;
pub mod types;

pub use types::*;

use std::{sync::Arc, time::Duration};

use crate::config::{AppConfig, MidtransFlowMode};
use crate::domain::money::CurrencyCode;
use crate::presentation::dto::PaymentProvidersSummary;
use midtrans::MidtransAdapter;
use resilience::MidtransCircuitBreaker;
use sandbox::SandboxSimulatorAdapter;

#[derive(Clone)]
pub struct PaymentRegistry {
    pub sandbox: Arc<SandboxSimulatorAdapter>,
    pub midtrans: Option<Arc<MidtransAdapter>>,
    pub midtrans_client_key: Option<String>,
    pub circuit_breaker: MidtransCircuitBreaker,
    pub flow_mode: MidtransFlowMode,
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
                http,
            ))
        });

        Self {
            sandbox: Arc::new(SandboxSimulatorAdapter::new()),
            midtrans,
            midtrans_client_key: cfg.midtrans_client_key.clone(),
            circuit_breaker: MidtransCircuitBreaker::new(5, Duration::from_secs(60)),
            flow_mode: cfg.midtrans_flow_mode,
            has_stripe: cfg
                .stripe_secret_key
                .as_ref()
                .map(|k| k.len() > 8)
                .unwrap_or(false),
        }
    }

    pub fn resolve(&self, currency: CurrencyCode) -> Arc<dyn PaymentProvider> {
        if currency == CurrencyCode::IDR {
            if let Some(mt) = &self.midtrans {
                // Only use external Midtrans in production; sandbox/demo uses in-app Sistem Escrow Dummy.
                if !mt.is_sandbox() {
                    return mt.clone();
                }
            }
        }
        self.sandbox.clone()
    }

    pub fn summary(&self) -> PaymentProvidersSummary {
        let regional = match &self.midtrans {
            Some(mt) if !mt.is_sandbox() => "Midtrans Snap (Production)".to_string(),
            _ => "Sistem Escrow Dummy TiMu (Simulasi)".to_string(),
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
        }
    }
}
