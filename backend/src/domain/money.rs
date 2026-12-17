use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

pub const PLATFORM_ADMIN_FEE_RATE_BPS: i64 = 1000; // 10%
pub const MIN_WITHDRAW_IDR_MINOR: i64 = 50_000;
pub const MAX_ESCROW_GROSS_MINOR: i64 = 10_000_000_000_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
pub enum CurrencyCode {
    USD,
    IDR,
    EUR,
    GBP,
    SGD,
}

impl CurrencyCode {
    pub fn as_str(&self) -> &'static str {
        match self {
            CurrencyCode::USD => "USD",
            CurrencyCode::IDR => "IDR",
            CurrencyCode::EUR => "EUR",
            CurrencyCode::GBP => "GBP",
            CurrencyCode::SGD => "SGD",
        }
    }

    pub fn from_str_code(raw: &str) -> Option<Self> {
        match raw.trim().to_uppercase().as_str() {
            "USD" => Some(Self::USD),
            "IDR" => Some(Self::IDR),
            "EUR" => Some(Self::EUR),
            "GBP" => Some(Self::GBP),
            "SGD" => Some(Self::SGD),
            _ => None,
        }
    }

    pub fn minor_units(&self) -> u32 {
        match self {
            CurrencyCode::IDR => 0,
            CurrencyCode::USD | CurrencyCode::EUR | CurrencyCode::GBP | CurrencyCode::SGD => 2,
        }
    }

    fn usd_minor_multiplier(&self) -> f64 {
        match self {
            CurrencyCode::USD => 1.0,
            CurrencyCode::IDR => 100.0,
            CurrencyCode::EUR => 0.92,
            CurrencyCode::GBP => 0.79,
            CurrencyCode::SGD => 1.34,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EscrowBreakdown {
    pub gross_amount_minor: i64,
    pub platform_fee_minor: i64,
    pub net_talent_minor: i64,
    pub fee_percentage: i32,
}

/// Calculates exact integer minor-unit escrow breakdown:
/// 100% gross -> 10% Platform Admin Fee (nearest integer) + 90% Net Talent Payout.
pub fn calculate_escrow_breakdown(gross_amount_minor: i64) -> Result<EscrowBreakdown, String> {
    if gross_amount_minor <= 0 || gross_amount_minor > MAX_ESCROW_GROSS_MINOR {
        return Err(
            "Gross amount must be a positive integer within supported escrow bounds.".to_string(),
        );
    }
    let platform_fee_minor = (((gross_amount_minor as i128) * 10 + 50) / 100) as i64;
    let net_talent_minor = gross_amount_minor - platform_fee_minor;
    debug_assert_eq!(platform_fee_minor + net_talent_minor, gross_amount_minor);
    Ok(EscrowBreakdown {
        gross_amount_minor,
        platform_fee_minor,
        net_talent_minor,
        fee_percentage: 10,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum TokenPackId {
    Pack1,
    Pack5,
    Pack15,
}

impl TokenPackId {
    pub fn as_str(&self) -> &'static str {
        match self {
            TokenPackId::Pack1 => "pack_1",
            TokenPackId::Pack5 => "pack_5",
            TokenPackId::Pack15 => "pack_15",
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct TokenPackSpec {
    pub id: TokenPackId,
    pub tokens: i32,
    pub price_idr_minor: i64,
    pub price_usd_minor: i64,
}

pub const TOKEN_PACKS: [TokenPackSpec; 3] = [
    TokenPackSpec {
        id: TokenPackId::Pack1,
        tokens: 1,
        price_idr_minor: 10_000,
        price_usd_minor: 100,
    },
    TokenPackSpec {
        id: TokenPackId::Pack5,
        tokens: 5,
        price_idr_minor: 50_000,
        price_usd_minor: 500,
    },
    TokenPackSpec {
        id: TokenPackId::Pack15,
        tokens: 15,
        price_idr_minor: 150_000,
        price_usd_minor: 1_500,
    },
];

pub fn get_token_pack(pack_id: TokenPackId) -> TokenPackSpec {
    match pack_id {
        TokenPackId::Pack1 => TOKEN_PACKS[0],
        TokenPackId::Pack5 => TOKEN_PACKS[1],
        TokenPackId::Pack15 => TOKEN_PACKS[2],
    }
}

pub fn get_token_pack_price_minor(pack: TokenPackSpec, currency: CurrencyCode) -> i64 {
    match currency {
        CurrencyCode::IDR => pack.price_idr_minor,
        CurrencyCode::USD => pack.price_usd_minor,
        _ => ((pack.price_usd_minor as f64) * currency.usd_minor_multiplier()).round() as i64,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum PlanType {
    TalentPremium,
    EmployerPremium,
    VerificationBadge,
}

impl PlanType {
    pub fn as_str(&self) -> &'static str {
        match self {
            PlanType::TalentPremium => "talent_premium",
            PlanType::EmployerPremium => "employer_premium",
            PlanType::VerificationBadge => "verification_badge",
        }
    }
}

pub fn get_subscription_price_minor(plan: PlanType, currency: CurrencyCode) -> i64 {
    let (idr, usd) = match plan {
        PlanType::TalentPremium => (100_000_i64, 699_i64),
        PlanType::EmployerPremium => (100_000_i64, 699_i64),
        PlanType::VerificationBadge => (50_000_i64, 349_i64),
    };
    match currency {
        CurrencyCode::IDR => idr,
        CurrencyCode::USD => usd,
        _ => ((usd as f64) * currency.usd_minor_multiplier()).round() as i64,
    }
}

/// PMK No. 131 Tahun 2024: Effective 11% VAT (`12% * 11/12` DPP Nilai Lain) on PT TiMu's platform fee when PKP is active.
pub fn compute_ppn_on_fee_pmk131(fee_minor: i64, is_pkp: bool) -> i64 {
    if !is_pkp || fee_minor <= 0 {
        return 0;
    }
    (((fee_minor as i128) * 11 + 50) / 100) as i64
}

/// PMK No. 37 Tahun 2025: 0.5% PPh Pasal 22 withholding on gross domestic service revenue when designated by DJP and not exempt.
pub fn compute_pph22_pmk37(gross_minor: i64, enabled: bool, exempt: bool) -> i64 {
    if !enabled || exempt || gross_minor <= 0 {
        return 0;
    }
    (((gross_minor as i128) * 5 + 500) / 1000) as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_escrow_breakdown_invariant_across_currencies() {
        for gross in [1_i64, 10, 99, 250_000, 300_000, 388_889, 1_500_000, 4550] {
            let b = calculate_escrow_breakdown(gross).expect("valid gross");
            assert_eq!(
                b.platform_fee_minor + b.net_talent_minor,
                b.gross_amount_minor
            );
            assert!(b.platform_fee_minor >= 0);
            assert!(b.net_talent_minor > 0 || gross < 10);
        }
        let exact = calculate_escrow_breakdown(388_889).unwrap();
        assert_eq!(exact.platform_fee_minor, 38_889);
        assert_eq!(exact.net_talent_minor, 350_000);
    }

    #[test]
    fn test_zero_or_negative_gross_rejected() {
        assert!(calculate_escrow_breakdown(0).is_err());
        assert!(calculate_escrow_breakdown(-100).is_err());
        assert!(calculate_escrow_breakdown(i64::MAX).is_err());
        assert!(calculate_escrow_breakdown(MAX_ESCROW_GROSS_MINOR + 1).is_err());
        assert!(calculate_escrow_breakdown(MAX_ESCROW_GROSS_MINOR).is_ok());
    }

    #[test]
    fn test_currency_minor_units_and_pricing() {
        assert_eq!(CurrencyCode::IDR.minor_units(), 0);
        assert_eq!(CurrencyCode::USD.minor_units(), 2);
        assert_eq!(CurrencyCode::SGD.minor_units(), 2);
        assert_eq!(
            get_token_pack_price_minor(get_token_pack(TokenPackId::Pack15), CurrencyCode::IDR),
            150_000
        );
        assert_eq!(
            get_subscription_price_minor(PlanType::EmployerPremium, CurrencyCode::IDR),
            100_000
        );
        assert_eq!(compute_ppn_on_fee_pmk131(100_000, false), 0);
        assert_eq!(compute_ppn_on_fee_pmk131(100_000, true), 11_000);
        assert_eq!(compute_pph22_pmk37(1_000_000, false, false), 0);
        assert_eq!(compute_pph22_pmk37(1_000_000, true, true), 0);
        assert_eq!(compute_pph22_pmk37(1_000_000, true, false), 5_000);
    }
}
