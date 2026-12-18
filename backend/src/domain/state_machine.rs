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
    matches!(status, EscrowStatus::Released | EscrowStatus::Refunded)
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
}
