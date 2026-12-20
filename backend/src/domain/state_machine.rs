use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

pub const MAX_REVISIONS: i32 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum OpportunityStatus {
    PendingPayment,
    Open,
    Active,
    AwaitingApproval,
    Completed,
    Disputed,
    Closed,
}

impl OpportunityStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            OpportunityStatus::PendingPayment => "pending_payment",
            OpportunityStatus::Open => "open",
            OpportunityStatus::Active => "active",
            OpportunityStatus::AwaitingApproval => "awaiting_approval",
            OpportunityStatus::Completed => "completed",
            OpportunityStatus::Disputed => "disputed",
            OpportunityStatus::Closed => "closed",
        }
    }

    pub fn from_str_status(raw: &str) -> Option<Self> {
        match raw {
            "pending_payment" => Some(Self::PendingPayment),
            "open" => Some(Self::Open),
            "active" => Some(Self::Active),
            "awaiting_approval" => Some(Self::AwaitingApproval),
            "completed" => Some(Self::Completed),
            "disputed" => Some(Self::Disputed),
            "closed" => Some(Self::Closed),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum EscrowStatus {
    PendingFunding,
    Funded,
    DeliverableSubmitted,
    RevisionRequested,
    Released,
    Disputed,
    Refunded,
    AwaitingAcceptance,
    Cancelled,
}

impl EscrowStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            EscrowStatus::PendingFunding => "pending_funding",
            EscrowStatus::Funded => "funded",
            EscrowStatus::DeliverableSubmitted => "deliverable_submitted",
            EscrowStatus::RevisionRequested => "revision_requested",
            EscrowStatus::Released => "released",
            EscrowStatus::Disputed => "disputed",
            EscrowStatus::Refunded => "refunded",
            EscrowStatus::AwaitingAcceptance => "awaiting_acceptance",
            EscrowStatus::Cancelled => "cancelled",
        }
    }

    pub fn from_str_status(raw: &str) -> Option<Self> {
        match raw {
            "pending_funding" => Some(Self::PendingFunding),
            "funded" => Some(Self::Funded),
            "deliverable_submitted" => Some(Self::DeliverableSubmitted),
            "revision_requested" => Some(Self::RevisionRequested),
            "released" => Some(Self::Released),
            "disputed" => Some(Self::Disputed),
            "refunded" => Some(Self::Refunded),
            "awaiting_acceptance" => Some(Self::AwaitingAcceptance),
            "cancelled" => Some(Self::Cancelled),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ApplicationStatus {
    Applied,
    Shortlisted,
    Hired,
    Closed,
}

impl ApplicationStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            ApplicationStatus::Applied => "applied",
            ApplicationStatus::Shortlisted => "shortlisted",
            ApplicationStatus::Hired => "hired",
            ApplicationStatus::Closed => "closed",
        }
    }

    pub fn from_str_status(raw: &str) -> Option<Self> {
        match raw {
            "applied" => Some(Self::Applied),
            "shortlisted" => Some(Self::Shortlisted),
            "hired" => Some(Self::Hired),
            "closed" => Some(Self::Closed),
            _ => None,
        }
    }
}

pub fn can_talent_submit_deliverable(status: EscrowStatus) -> bool {
    matches!(
        status,
        EscrowStatus::Funded | EscrowStatus::RevisionRequested
    )
}

pub fn can_employer_approve_release(status: EscrowStatus) -> bool {
    matches!(status, EscrowStatus::DeliverableSubmitted)
}

pub fn can_employer_request_revision(status: EscrowStatus) -> bool {
    matches!(status, EscrowStatus::DeliverableSubmitted)
}

/// Returns true when the employer has already used the 2 allowed revisions (revision_count >= 2),
/// so a further rejection automatically escalates to ST-06 Disputed.
pub fn should_escalate_revision_to_dispute(revision_count: i32) -> bool {
    revision_count >= MAX_REVISIONS
}

pub fn can_file_dispute(status: EscrowStatus) -> bool {
    matches!(
        status,
        EscrowStatus::Funded | EscrowStatus::DeliverableSubmitted | EscrowStatus::RevisionRequested
    )
}

pub fn is_terminal_escrow_status(status: EscrowStatus) -> bool {
    matches!(
        status,
        EscrowStatus::Released | EscrowStatus::Refunded | EscrowStatus::Cancelled
    )
}

pub fn can_cancel_opportunity_with_refund(status: OpportunityStatus, quota_filled: i32) -> bool {
    match status {
        OpportunityStatus::PendingPayment => true,
        OpportunityStatus::Open => quota_filled == 0,
        _ => false,
    }
}

pub fn can_cancel_shortlist(app_status: ApplicationStatus, has_active_contract: bool) -> bool {
    matches!(app_status, ApplicationStatus::Shortlisted) && !has_active_contract
}

/// Escrow for a posted project may only be funded for an applicant the employer
/// has explicitly hired and who has no active contract on that project yet.
pub fn can_fund_from_application(app_status: ApplicationStatus, has_active_contract: bool) -> bool {
    matches!(app_status, ApplicationStatus::Hired) && !has_active_contract
}

/// Guards against creating escrow obligations larger than the money actually
/// collected for the project. `allocated_minor` is the sum of existing
/// non-refunded contracts; `prepaid_minor` is the opportunity's escrow balance.
pub fn funding_within_prepaid(
    allocated_minor: i64,
    requested_minor: i64,
    prepaid_minor: i64,
) -> bool {
    match allocated_minor.checked_add(requested_minor) {
        Some(total) => total <= prepaid_minor,
        None => false,
    }
}

/// Status where the escrow actually backs an ongoing engagement. Used to decide
/// whether a conversation may grant contact exchange without a paid unlock.
pub fn is_active_escrow_status(status: EscrowStatus) -> bool {
    matches!(
        status,
        EscrowStatus::Funded
            | EscrowStatus::DeliverableSubmitted
            | EscrowStatus::RevisionRequested
            | EscrowStatus::Disputed
    )
}

/// A direct-hire offer may only be answered while it is still awaiting acceptance.
pub fn can_talent_respond_to_offer(status: EscrowStatus) -> bool {
    matches!(status, EscrowStatus::AwaitingAcceptance)
}

/// Money that must be collected up front for a project: per-talent budget times
/// the number of seats. Returns None on overflow so callers can reject the request.
pub fn total_escrow_required_minor(budget_minor: i64, quota_total: i32) -> Option<i64> {
    let seats = i64::from(quota_total.max(1));
    budget_minor.checked_mul(seats)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_escrow_state_machine_guards() {
        assert!(!can_talent_submit_deliverable(EscrowStatus::PendingFunding));
        assert!(can_talent_submit_deliverable(EscrowStatus::Funded));
        assert!(can_talent_submit_deliverable(
            EscrowStatus::RevisionRequested
        ));
        assert!(!can_talent_submit_deliverable(EscrowStatus::Released));

        assert!(can_employer_approve_release(
            EscrowStatus::DeliverableSubmitted
        ));
        assert!(!can_employer_approve_release(EscrowStatus::Disputed));
        assert!(!can_employer_approve_release(EscrowStatus::Released));

        assert!(can_employer_request_revision(
            EscrowStatus::DeliverableSubmitted
        ));
        assert!(!should_escalate_revision_to_dispute(0));
        assert!(!should_escalate_revision_to_dispute(1));
        assert!(should_escalate_revision_to_dispute(2));

        assert!(is_terminal_escrow_status(EscrowStatus::Released));
        assert!(is_terminal_escrow_status(EscrowStatus::Refunded));
        assert!(is_terminal_escrow_status(EscrowStatus::Cancelled));
        assert!(!is_terminal_escrow_status(EscrowStatus::Disputed));
    }

    #[test]
    fn test_opportunity_cancel_and_shortlist_guards() {
        assert!(can_cancel_opportunity_with_refund(
            OpportunityStatus::PendingPayment,
            0
        ));
        assert!(can_cancel_opportunity_with_refund(
            OpportunityStatus::Open,
            0
        ));
        assert!(!can_cancel_opportunity_with_refund(
            OpportunityStatus::Open,
            1
        ));
        assert!(!can_cancel_opportunity_with_refund(
            OpportunityStatus::Active,
            0
        ));
        assert!(can_cancel_shortlist(ApplicationStatus::Shortlisted, false));
        assert!(!can_cancel_shortlist(ApplicationStatus::Shortlisted, true));
    }

    #[test]
    fn test_funding_requires_hired_application() {
        assert!(can_fund_from_application(ApplicationStatus::Hired, false));
        assert!(!can_fund_from_application(ApplicationStatus::Hired, true));
        assert!(!can_fund_from_application(
            ApplicationStatus::Shortlisted,
            false
        ));
        assert!(!can_fund_from_application(
            ApplicationStatus::Applied,
            false
        ));
        assert!(!can_fund_from_application(ApplicationStatus::Closed, false));
        assert_eq!(
            ApplicationStatus::from_str_status("hired"),
            Some(ApplicationStatus::Hired)
        );
        assert_eq!(ApplicationStatus::from_str_status("unknown"), None);
    }

    #[test]
    fn test_funding_never_exceeds_prepaid_escrow() {
        assert!(funding_within_prepaid(0, 40_000, 40_000));
        assert!(!funding_within_prepaid(40_000, 40_000, 40_000));
        assert!(funding_within_prepaid(0, 40_000, 120_000));
        assert!(funding_within_prepaid(40_000, 40_000, 120_000));
        assert!(!funding_within_prepaid(90_000, 40_000, 120_000));
        assert!(!funding_within_prepaid(120_000, 40_000, 120_000));
        assert!(!funding_within_prepaid(i64::MAX, 1, i64::MAX));
    }

    #[test]
    fn test_new_escrow_statuses_roundtrip() {
        assert_eq!(
            EscrowStatus::AwaitingAcceptance.as_str(),
            "awaiting_acceptance"
        );
        assert_eq!(EscrowStatus::Cancelled.as_str(), "cancelled");
        assert_eq!(
            EscrowStatus::from_str_status("awaiting_acceptance"),
            Some(EscrowStatus::AwaitingAcceptance)
        );
        assert_eq!(
            EscrowStatus::from_str_status("cancelled"),
            Some(EscrowStatus::Cancelled)
        );
    }

    #[test]
    fn test_active_escrow_status_excludes_closed_and_pending() {
        assert!(is_active_escrow_status(EscrowStatus::Funded));
        assert!(is_active_escrow_status(EscrowStatus::DeliverableSubmitted));
        assert!(is_active_escrow_status(EscrowStatus::RevisionRequested));
        assert!(is_active_escrow_status(EscrowStatus::Disputed));
        assert!(!is_active_escrow_status(EscrowStatus::AwaitingAcceptance));
        assert!(!is_active_escrow_status(EscrowStatus::PendingFunding));
        assert!(!is_active_escrow_status(EscrowStatus::Released));
        assert!(!is_active_escrow_status(EscrowStatus::Refunded));
        assert!(!is_active_escrow_status(EscrowStatus::Cancelled));
    }

    #[test]
    fn test_talent_only_responds_to_pending_offer() {
        assert!(can_talent_respond_to_offer(
            EscrowStatus::AwaitingAcceptance
        ));
        assert!(!can_talent_respond_to_offer(EscrowStatus::PendingFunding));
        assert!(!can_talent_respond_to_offer(EscrowStatus::Funded));
        assert!(!can_talent_respond_to_offer(EscrowStatus::Cancelled));
    }

    #[test]
    fn test_total_escrow_required_minor() {
        assert_eq!(total_escrow_required_minor(40_000, 1), Some(40_000));
        assert_eq!(total_escrow_required_minor(40_000, 3), Some(120_000));
        assert_eq!(total_escrow_required_minor(40_000, 0), Some(40_000));
        assert_eq!(total_escrow_required_minor(i64::MAX, 2), None);
    }
}
