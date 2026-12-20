use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use utoipa::ToSchema;

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PaymentProvidersSummary {
    pub is_sandbox: bool,
    pub international_provider: String,
    pub regional_provider: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub midtrans_client_key: Option<String>,
    #[serde(default)]
    pub async_snap: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UserProfile {
    pub id: String,
    pub full_name: String,
    pub email: String,
    pub avatar_url: String,
    pub active_mode: String,
    pub platform_role: String,
    pub has_talent_profile: bool,
    pub has_employer_profile: bool,
    pub easy_mode: bool,
    pub country_code: String,
    pub city: String,
    pub lat: f64,
    pub lng: f64,
    pub timezone: String,
    pub preferred_currency: String,
    pub preferred_locale: String,
    pub theme_preference: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TalentPublicProfile {
    pub user_id: String,
    pub candidate_code: String,
    pub category: String,
    pub education_detail: String,
    pub experience_summary: String,
    pub has_no_formal_experience: bool,
    pub career_field: String,
    pub interests: Vec<String>,
    pub top_skills: Vec<String>,
    pub work_modes: Vec<String>,
    pub bootcamp_history: String,
    pub portfolio_url: String,
    pub linkedin_url: String,
    pub city: String,
    pub country_code: String,
    pub lat: f64,
    pub lng: f64,
    pub timezone: String,
    pub exp_points: i32,
    pub tier_level: i32,
    pub first_quest_completed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile_completion_exp_awarded: Option<bool>,
    pub is_verified: bool,
    pub is_premium: bool,
    #[serde(default = "default_true")]
    pub open_to_work: bool,
    pub completed_gigs_count: i32,
    pub avatar_palette: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_active_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TalentRevealedIdentity {
    pub user_id: String,
    pub full_name: String,
    pub avatar_url: String,
    pub headline: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BlindTalentCardData {
    pub talent: TalentPublicProfile,
    pub is_unlocked: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub revealed_identity: Option<TalentRevealedIdentity>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub distance_km: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timezone_overlap_hours: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conversation_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub match_score: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_rookie_spotlight: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EmployerProfile {
    pub user_id: String,
    pub business_name: String,
    pub industry: String,
    pub city: String,
    pub country_code: String,
    pub timezone: String,
    pub token_balance: i32,
    pub is_verified: bool,
    pub is_premium: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub premium_expires_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Opportunity {
    pub id: String,
    pub employer_id: String,
    pub business_name: String,
    pub employer_verified: bool,
    pub opportunity_type: String,
    pub title: String,
    pub description: String,
    pub deliverable_scope: String,
    pub career_field: String,
    pub work_mode: String,
    pub city: String,
    pub lat: f64,
    pub lng: f64,
    pub timezone: String,
    pub budget_minor: i64,
    pub currency: String,
    pub deadline: String,
    pub quota_total: i32,
    pub quota_filled: i32,
    pub is_priority: bool,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub escrow_funded_minor: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub escrow_payment_ref: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub escrow_paid_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Application {
    pub id: String,
    pub opportunity_id: String,
    pub opportunity_title: String,
    pub employer_id: String,
    pub business_name: String,
    pub talent_id: String,
    pub candidate_code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_headline: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_education: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_city: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_career_field: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_completed_gigs_count: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub talent_avatar_url: Option<String>,
    pub talent_skills: Vec<String>,
    pub talent_tier_level: i32,
    pub talent_verified: bool,
    pub pitch: String,
    pub portfolio_link: String,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TokenLedgerEntry {
    pub id: String,
    pub employer_id: String,
    pub delta: i32,
    pub reason: String,
    pub reference_id: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionRecord {
    pub id: String,
    pub user_id: String,
    pub plan_type: String,
    pub status: String,
    pub amount_minor: i64,
    pub currency: String,
    pub current_period_end: String,
    pub provider_subscription_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RevisionRecord {
    pub note: String,
    pub requested_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DisputeReport {
    pub id: String,
    pub contract_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub opportunity_id: Option<String>,
    pub reported_by_role: String,
    pub reason: String,
    pub chronology: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evidence_file_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evidence_url: Option<String>,
    pub chat_transcript_attached: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conversation_id: Option<String>,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EscrowContract {
    pub id: String,
    pub opportunity_id: String,
    pub employer_id: String,
    pub business_name: String,
    pub talent_id: String,
    pub talent_name: String,
    pub title: String,
    pub scope_summary: String,
    pub gross_amount_minor: i64,
    pub platform_fee_minor: i64,
    pub net_talent_minor: i64,
    pub currency: String,
    pub escrow_provider: String,
    pub escrow_status: String,
    pub provider_payment_intent_id: String,
    pub deliverable_url: String,
    pub deliverable_note: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub deliverable_submitted_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub review_deadline_at: Option<String>,
    pub revision_notes: Vec<RevisionRecord>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dispute: Option<DisputeReport>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct VerifiableCertificate {
    pub id: String,
    pub verification_code: String,
    pub contract_id: String,
    pub talent_id: String,
    pub talent_name: String,
    pub employer_id: String,
    pub business_name: String,
    pub project_title: String,
    pub skills_validated: Vec<String>,
    pub audit_hash: String,
    pub issued_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub revoked_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub revocation_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SkillBadge {
    pub id: String,
    pub talent_id: String,
    pub badge_name: String,
    pub career_field: String,
    pub earned_from_contract_id: String,
    pub awarded_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub employer_id: String,
    pub business_name: String,
    pub talent_id: String,
    pub talent_name: String,
    pub talent_avatar_url: String,
    pub talent_candidate_code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contract_id: Option<String>,
    pub last_message_preview: String,
    pub last_message_at: String,
    /// Set when the discussion was closed without agreement; sending is blocked.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub closed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SharedContactPayload {
    pub phone: String,
    pub channel: String,
    pub consented_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub conversation_id: String,
    pub sender_id: String,
    pub sender_name: String,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub attachment_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shared_contact_payload: Option<SharedContactPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub read_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WalletTransaction {
    pub id: String,
    pub talent_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contract_id: Option<String>,
    #[serde(rename = "type")]
    pub tx_type: String,
    pub description: String,
    pub amount_minor: i64,
    pub currency: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payout_destination: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkspacePayload {
    pub profile: UserProfile,
    pub talent_profile: TalentPublicProfile,
    pub employer_profile: EmployerProfile,
    pub blind_talents: Vec<BlindTalentCardData>,
    pub opportunities: Vec<Opportunity>,
    pub applications: Vec<Application>,
    pub token_ledger: Vec<TokenLedgerEntry>,
    pub subscriptions: Vec<SubscriptionRecord>,
    pub contracts: Vec<EscrowContract>,
    pub certificates: Vec<VerifiableCertificate>,
    pub skill_badges: Vec<SkillBadge>,
    pub conversations: Vec<Conversation>,
    pub messages_by_conversation: HashMap<String, Vec<ChatMessage>>,
    pub wallet_transactions: Vec<WalletTransaction>,
    pub payment_providers: PaymentProvidersSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceBootstrapPayload {
    pub profile: UserProfile,
    pub talent_profile: TalentPublicProfile,
    pub employer_profile: EmployerProfile,
    pub wallet_available_minor_by_currency: HashMap<String, i64>,
    pub unread_messages_count: i64,
    pub active_contracts_count: i64,
    pub payment_providers: PaymentProvidersSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReviewRecord {
    pub id: String,
    pub contract_id: String,
    pub reviewer_id: String,
    pub reviewee_id: String,
    pub rating: i32,
    pub comment: String,
    pub created_at: String,
}

// --- Request DTOs ---

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RegisterRequest {
    pub full_name: String,
    pub email: String,
    pub password: String,
    pub role: Option<String>,
    pub business_name: Option<String>,
    pub industry: Option<String>,
    pub birth_year: Option<i32>,
    pub city: Option<String>,
    pub timezone: Option<String>,
    #[serde(default)]
    pub captcha_token: Option<String>,
    #[serde(default)]
    pub challenge_id: Option<String>,
    #[serde(default)]
    pub challenge_nonce: Option<String>,
    #[serde(default)]
    pub challenge_issued_at_ms: Option<i64>,
    #[serde(default)]
    pub challenge_expires_at_ms: Option<i64>,
    #[serde(default)]
    pub challenge_signature: Option<String>,
    #[serde(default)]
    pub pow_nonce: Option<String>,
    #[serde(default)]
    pub website: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
    #[serde(default)]
    pub captcha_token: Option<String>,
    #[serde(default)]
    pub challenge_id: Option<String>,
    #[serde(default)]
    pub challenge_nonce: Option<String>,
    #[serde(default)]
    pub challenge_issued_at_ms: Option<i64>,
    #[serde(default)]
    pub challenge_expires_at_ms: Option<i64>,
    #[serde(default)]
    pub challenge_signature: Option<String>,
    #[serde(default)]
    pub pow_nonce: Option<String>,
    #[serde(default)]
    pub website: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GoogleAuthRequest {
    pub id_token: Option<String>,
    pub email: Option<String>,
    pub full_name: Option<String>,
    pub avatar_url: Option<String>,
    pub role: Option<String>,
    pub birth_year: Option<i32>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct VerifyEmailOtpRequest {
    pub email: String,
    pub code: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ResendEmailOtpRequest {
    pub email: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ForgotPasswordRequest {
    pub email: String,
    #[serde(default)]
    pub captcha_token: Option<String>,
    #[serde(default)]
    pub challenge_id: Option<String>,
    #[serde(default)]
    pub challenge_nonce: Option<String>,
    #[serde(default)]
    pub challenge_issued_at_ms: Option<i64>,
    #[serde(default)]
    pub challenge_expires_at_ms: Option<i64>,
    #[serde(default)]
    pub challenge_signature: Option<String>,
    #[serde(default)]
    pub pow_nonce: Option<String>,
    #[serde(default)]
    pub website: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ResetPasswordRequest {
    pub email: String,
    pub code: String,
    pub new_password: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AuthResponse {
    pub token: String,
    pub profile: UserProfile,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub requires_email_verification: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dev_otp_code: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePreferencesRequest {
    pub active_mode: Option<String>,
    pub has_talent_profile: Option<bool>,
    pub has_employer_profile: Option<bool>,
    pub full_name: Option<String>,
    pub email: Option<String>,
    pub preferred_locale: Option<String>,
    pub preferred_currency: Option<String>,
    pub theme_preference: Option<String>,
    pub easy_mode: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ActivateRoleRequest {
    pub role: String,
    pub business_name: Option<String>,
    pub industry: Option<String>,
    pub city: Option<String>,
    pub timezone: Option<String>,
    pub full_name: Option<String>,
    pub category: Option<String>,
    pub career_field: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct FirstQuestRequest {
    pub full_name: String,
    pub phone_private: String,
    pub city: String,
    pub country_code: String,
    pub timezone: String,
    pub work_modes: Vec<String>,
    pub category: String,
    pub education_detail: String,
    pub has_no_formal_experience: bool,
    pub experience_summary: String,
    pub bootcamp_history: String,
    pub interests: Vec<String>,
    pub career_field: String,
    pub top_skills: Vec<String>,
    pub portfolio_url: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTalentProfileRequest {
    pub full_name: String,
    pub education_detail: String,
    pub experience_summary: String,
    pub bootcamp_history: String,
    pub portfolio_url: String,
    pub linkedin_url: String,
    pub city: String,
    pub timezone: String,
    pub career_field: Option<String>,
    pub top_skills: Option<Vec<String>>,
    pub interests: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateEmployerProfileRequest {
    pub business_name: String,
    pub industry: String,
    pub city: String,
    pub timezone: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UnlockTalentRequest {
    pub talent_id: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CreateOpportunityRequest {
    pub opportunity_type: String,
    pub title: String,
    pub description: String,
    pub deliverable_scope: String,
    pub career_field: String,
    pub work_mode: String,
    pub city: String,
    pub timezone: String,
    pub budget_minor: i64,
    pub currency: String,
    pub deadline: String,
    pub quota_total: Option<i32>,
    #[serde(default)]
    pub is_priority: Option<bool>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateOpportunityPriorityRequest {
    pub is_priority: bool,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ApplyOpportunityRequest {
    pub pitch: String,
    pub portfolio_link: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateApplicationStatusRequest {
    pub status: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct FundContractRequest {
    pub conversation_id: Option<String>,
    pub opportunity_id: Option<String>,
    pub talent_id: String,
    pub title: String,
    pub scope_summary: String,
    pub gross_amount_minor: i64,
    pub currency: String,
    #[serde(default)]
    pub clickwrap_accepted: bool,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SubmitDeliverableRequest {
    pub deliverable_url: String,
    pub deliverable_note: String,
    pub deliverable_s3_key: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RequestRevisionRequest {
    pub note: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct FileDisputeRequest {
    pub reported_by_role: String,
    pub reason: String,
    pub chronology: String,
    pub evidence_file_name: Option<String>,
    pub evidence_url: Option<String>,
    pub evidence_s3_key: Option<String>,
    #[serde(default = "default_true")]
    pub chat_transcript_attached: bool,
    pub conversation_id: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CreateReviewRequest {
    pub rating: i32,
    #[serde(default)]
    pub comment: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SendMessageRequest {
    pub body: String,
    pub attachment_url: Option<String>,
    pub attachment_s3_key: Option<String>,
    pub share_contact_opt_in: Option<bool>,
    pub contact_channel: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WithdrawRequest {
    pub amount_minor: i64,
    pub currency: String,
    pub payout_destination: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BuyTokensRequest {
    pub pack_id: String,
    pub currency: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ActivateSubscriptionRequest {
    pub plan_type: String,
    pub currency: String,
    pub target_role: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PresignPutRequest {
    pub folder: String,
    pub reference_id: Option<String>,
    pub file_name: String,
    pub content_type: String,
    pub content_length_bytes: u64,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PresignPutResponse {
    pub upload_url: String,
    pub s3_key: String,
    pub expires_in_secs: u64,
    pub method: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PresignGetQuery {
    pub s3_key: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PresignGetResponse {
    pub download_url: String,
    pub s3_key: String,
    pub expires_in_secs: u64,
}
