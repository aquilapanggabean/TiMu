use chrono::{DateTime, Duration, Utc};
use serde_json::{json, Value};
use sqlx::{FromRow, PgPool, Postgres, Transaction};
use std::collections::HashMap;
use uuid::Uuid;

use crate::domain::blind_card::{build_blind_talent_card, CandidateRecord};
use crate::domain::first_quest::REVIEW_WINDOW_HOURS;
use crate::domain::money::{
    calculate_escrow_breakdown, compute_pph22_pmk37, compute_ppn_on_fee_pmk131,
};
use crate::domain::ranking::{calculate_distance_km, calculate_timezone_overlap_hours};
use crate::domain::state_machine::{
    can_cancel_opportunity_with_refund, can_cancel_shortlist, can_employer_approve_release,
    can_employer_request_revision, can_file_dispute, can_talent_submit_deliverable,
    should_escalate_revision_to_dispute, EscrowStatus, OpportunityStatus,
};
use crate::domain::validators::generate_verification_code;
use crate::error::AppError;
use crate::infrastructure::crypto::pii_cipher::PiiCipher;
use crate::infrastructure::db::audit_repo::{append_audit_log, AuditLogInput};
use crate::presentation::dto::{
    Application, BlindTalentCardData, ChatMessage, Conversation, DisputeReport, EmployerProfile,
    EscrowContract, Opportunity, PaymentProvidersSummary, RevisionRecord, SharedContactPayload,
    SkillBadge, SubscriptionRecord, TalentPublicProfile, TokenLedgerEntry, UserProfile,
    VerifiableCertificate, WalletTransaction, WorkspaceBootstrapPayload, WorkspacePayload,
};
use crate::presentation::pagination::{
    decode_cursor, encode_cursor, CodeIdCursor, PriorityTimeIdCursor, TimeIdCursor,
};

#[derive(Debug, FromRow)]
pub struct UserRow {
    pub id: String,
    pub email_enc: Vec<u8>,
    pub password_hash: Option<String>,
    pub auth_provider: String,
    pub full_name: String,
    pub avatar_url: String,
    pub active_mode: String,
    #[sqlx(default)]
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
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
pub struct TalentProfileRow {
    pub user_id: String,
    pub candidate_code: String,
    pub category: String,
    pub education_detail: String,
    pub experience_summary: String,
    pub has_no_formal_experience: bool,
    pub career_field: String,
    pub interests: Value,
    pub top_skills: Value,
    pub work_modes: Value,
    pub bootcamp_history: String,
    pub portfolio_url: String,
    pub linkedin_url: String,
    pub headline: String,
    pub exp_points: i32,
    pub tier_level: i32,
    pub first_quest_completed: bool,
    pub profile_completion_exp_awarded: bool,
    pub is_verified: bool,
    pub is_premium: bool,
    pub open_to_work: bool,
    pub completed_gigs_count: i32,
    pub avatar_palette: String,
    pub last_active_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
pub struct EmployerProfileRow {
    pub user_id: String,
    pub business_name: String,
    pub industry: String,
    pub city: String,
    pub country_code: String,
    pub timezone: String,
    pub token_balance: i32,
    pub is_verified: bool,
    pub is_premium: bool,
    pub premium_expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, FromRow)]
struct CandidateJoinedRow {
    pub user_id: String,
    pub full_name: String,
    pub avatar_url: String,
    pub city: String,
    pub country_code: String,
    pub lat: f64,
    pub lng: f64,
    pub timezone: String,
    pub candidate_code: String,
    pub category: String,
    pub education_detail: String,
    pub experience_summary: String,
    pub has_no_formal_experience: bool,
    pub career_field: String,
    pub interests: Value,
    pub top_skills: Value,
    pub work_modes: Value,
    pub bootcamp_history: String,
    pub portfolio_url: String,
    pub linkedin_url: String,
    pub headline: String,
    pub exp_points: i32,
    pub tier_level: i32,
    pub first_quest_completed: bool,
    pub profile_completion_exp_awarded: bool,
    pub is_verified: bool,
    pub is_premium: bool,
    pub open_to_work: bool,
    pub completed_gigs_count: i32,
    pub avatar_palette: String,
    pub last_active_at: DateTime<Utc>,
    pub is_unlocked: bool,
    pub existing_conversation_id: Option<String>,
}

#[derive(Debug, FromRow)]
struct OpportunityJoinedRow {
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
    pub escrow_funded_minor: Option<i64>,
    pub escrow_payment_ref: Option<String>,
    pub escrow_paid_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
struct ApplicationJoinedRow {
    pub id: String,
    pub opportunity_id: String,
    pub opportunity_title: String,
    pub employer_id: String,
    pub business_name: String,
    pub talent_id: String,
    pub candidate_code: String,
    pub talent_name: String,
    pub talent_headline: String,
    pub talent_education: String,
    pub talent_city: String,
    pub talent_career_field: String,
    pub talent_completed_gigs_count: i32,
    pub talent_avatar_url: String,
    pub talent_skills: Value,
    pub talent_tier_level: i32,
    pub talent_verified: bool,
    pub pitch: String,
    pub portfolio_link: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
struct ContractWithDisputeRow {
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
    pub deliverable_submitted_at: Option<DateTime<Utc>>,
    pub review_deadline_at: Option<DateTime<Utc>>,
    #[allow(dead_code)]
    pub revision_count: i32,
    pub revision_notes: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub d_id: Option<String>,
    pub d_contract_id: Option<String>,
    pub d_opportunity_id: Option<String>,
    pub d_reported_by_role: Option<String>,
    pub d_reason: Option<String>,
    pub d_chronology: Option<String>,
    pub d_evidence_file_name: Option<String>,
    pub d_evidence_url: Option<String>,
    pub d_chat_transcript_attached: Option<bool>,
    pub d_conversation_id: Option<String>,
    pub d_status: Option<String>,
    pub d_created_at: Option<DateTime<Utc>>,
}

#[derive(Debug, FromRow)]
struct ConversationJoinedRow {
    pub id: String,
    pub employer_id: String,
    pub business_name: String,
    pub talent_id: String,
    pub talent_name: String,
    pub talent_avatar_url: String,
    pub talent_candidate_code: String,
    pub contract_id: Option<String>,
    pub last_message_preview: String,
    pub last_message_at: DateTime<Utc>,
    pub closed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, FromRow)]
struct ChatMessageRow {
    pub id: String,
    pub conversation_id: String,
    pub sender_id: String,
    pub sender_name: String,
    pub body: String,
    pub attachment_url: Option<String>,
    pub shared_contact_payload: Option<Value>,
    pub read_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
struct WalletTxRow {
    pub id: String,
    pub talent_id: String,
    pub contract_id: Option<String>,
    pub tx_type: String,
    pub description: String,
    pub amount_minor: i64,
    pub currency: String,
    pub status: String,
    pub payout_destination: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
pub struct TokenLedgerEntryRowCompat {
    pub id: String,
    pub employer_id: String,
    pub delta: i32,
    pub reason: String,
    pub reference_id: String,
    pub created_at: DateTime<Utc>,
}

impl From<TokenLedgerEntryRowCompat> for TokenLedgerEntry {
    fn from(t: TokenLedgerEntryRowCompat) -> Self {
        Self {
            id: t.id,
            employer_id: t.employer_id,
            delta: t.delta,
            reason: t.reason,
            reference_id: t.reference_id,
            created_at: t.created_at.to_rfc3339(),
        }
    }
}

#[derive(Debug, FromRow)]
struct TokenLedgerRow {
    pub id: String,
    pub employer_id: String,
    pub delta: i32,
    pub reason: String,
    pub reference_id: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
pub struct SubscriptionRowCompat {
    pub id: String,
    pub user_id: String,
    pub plan_type: String,
    pub status: String,
    pub amount_minor: i64,
    pub currency: String,
    pub current_period_end: DateTime<Utc>,
    pub provider_subscription_id: String,
}

impl From<SubscriptionRowCompat> for SubscriptionRecord {
    fn from(s: SubscriptionRowCompat) -> Self {
        Self {
            id: s.id,
            user_id: s.user_id,
            plan_type: s.plan_type,
            status: s.status,
            amount_minor: s.amount_minor,
            currency: s.currency,
            current_period_end: s.current_period_end.to_rfc3339(),
            provider_subscription_id: s.provider_subscription_id,
        }
    }
}

#[derive(Debug, FromRow)]
struct SubscriptionRow {
    pub id: String,
    pub user_id: String,
    pub plan_type: String,
    pub status: String,
    pub amount_minor: i64,
    pub currency: String,
    pub current_period_end: DateTime<Utc>,
    pub provider_subscription_id: String,
}

#[derive(Debug, FromRow)]
struct CertificateJoinedRow {
    pub id: String,
    pub verification_code: String,
    pub contract_id: String,
    pub talent_id: String,
    pub talent_name: String,
    pub employer_id: String,
    pub business_name: String,
    pub project_title: String,
    pub skills_validated: Value,
    pub audit_hash: String,
    pub issued_at: DateTime<Utc>,
    #[sqlx(default)]
    pub revoked_at: Option<DateTime<Utc>>,
    #[sqlx(default)]
    pub revocation_reason: Option<String>,
}

#[derive(Debug, FromRow)]
struct SkillBadgeRow {
    pub id: String,
    pub talent_id: String,
    pub badge_name: String,
    pub career_field: String,
    pub earned_from_contract_id: String,
    pub awarded_at: DateTime<Utc>,
}

fn json_to_vec_string(v: Value) -> Vec<String> {
    serde_json::from_value(v).unwrap_or_default()
}

pub fn user_row_to_dto(row: &UserRow, cipher: &PiiCipher) -> Result<UserProfile, AppError> {
    let email = cipher.decrypt(&row.id, &row.email_enc).unwrap_or_default();
    Ok(UserProfile {
        id: row.id.clone(),
        full_name: row.full_name.clone(),
        email,
        avatar_url: row.avatar_url.clone(),
        active_mode: row.active_mode.clone(),
        platform_role: if row.platform_role.trim().is_empty() {
            "user".to_string()
        } else {
            row.platform_role.clone()
        },
        has_talent_profile: row.has_talent_profile,
        has_employer_profile: row.has_employer_profile,
        easy_mode: row.easy_mode,
        country_code: row.country_code.clone(),
        city: row.city.clone(),
        lat: row.lat,
        lng: row.lng,
        timezone: row.timezone.clone(),
        preferred_currency: row.preferred_currency.clone(),
        preferred_locale: row.preferred_locale.clone(),
        theme_preference: row.theme_preference.clone(),
        created_at: row.created_at.to_rfc3339(),
    })
}

pub fn talent_row_to_dto(user: &UserRow, t: &TalentProfileRow) -> TalentPublicProfile {
    TalentPublicProfile {
        user_id: t.user_id.clone(),
        candidate_code: t.candidate_code.clone(),
        category: t.category.clone(),
        education_detail: t.education_detail.clone(),
        experience_summary: t.experience_summary.clone(),
        has_no_formal_experience: t.has_no_formal_experience,
        career_field: t.career_field.clone(),
        interests: json_to_vec_string(t.interests.clone()),
        top_skills: json_to_vec_string(t.top_skills.clone()),
        work_modes: json_to_vec_string(t.work_modes.clone()),
        bootcamp_history: t.bootcamp_history.clone(),
        portfolio_url: t.portfolio_url.clone(),
        linkedin_url: t.linkedin_url.clone(),
        city: user.city.clone(),
        country_code: user.country_code.clone(),
        lat: user.lat,
        lng: user.lng,
        timezone: user.timezone.clone(),
        exp_points: t.exp_points,
        tier_level: t.tier_level,
        first_quest_completed: t.first_quest_completed,
        profile_completion_exp_awarded: Some(t.profile_completion_exp_awarded),
        is_verified: t.is_verified,
        is_premium: t.is_premium,
        open_to_work: t.open_to_work,
        completed_gigs_count: t.completed_gigs_count,
        avatar_palette: t.avatar_palette.clone(),
        last_active_at: Some(t.last_active_at.to_rfc3339()),
    }
}

pub fn employer_row_to_dto(e: &EmployerProfileRow) -> EmployerProfile {
    EmployerProfile {
        user_id: e.user_id.clone(),
        business_name: e.business_name.clone(),
        industry: e.industry.clone(),
        city: e.city.clone(),
        country_code: e.country_code.clone(),
        timezone: e.timezone.clone(),
        token_balance: e.token_balance,
        is_verified: e.is_verified,
        is_premium: e.is_premium,
        premium_expires_at: e.premium_expires_at.map(|t| t.to_rfc3339()),
    }
}

pub async fn fetch_user_profile(
    pool: &PgPool,
    cipher: &PiiCipher,
    user_id: &str,
) -> Result<UserProfile, AppError> {
    let row: UserRow = sqlx::query_as(
        r#"
        SELECT id, email_enc, password_hash, auth_provider, full_name, avatar_url,
               active_mode, platform_role, has_talent_profile, has_employer_profile, easy_mode,
               country_code, city, lat, lng, timezone, preferred_currency,
               preferred_locale, theme_preference, created_at
        FROM users WHERE id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(pool)
    .await?;
    user_row_to_dto(&row, cipher)
}

pub async fn fetch_user_checkout_identity(
    pool: &PgPool,
    cipher: &PiiCipher,
    user_id: &str,
) -> Result<(String, String), AppError> {
    let (full_name, email_enc): (String, Vec<u8>) =
        sqlx::query_as("SELECT full_name, email_enc FROM users WHERE id = $1")
            .bind(user_id)
            .fetch_one(pool)
            .await?;
    let email = cipher.decrypt(user_id, &email_enc)?;
    Ok((full_name, email))
}

fn map_candidate_row_to_card(
    c: CandidateJoinedRow,
    employer_user: &UserRow,
    employer_tz: &str,
) -> BlindTalentCardData {
    let dist = calculate_distance_km(employer_user.lat, employer_user.lng, c.lat, c.lng);
    let tz_overlap = calculate_timezone_overlap_hours(employer_tz, &c.timezone);
    let conv_id = if c.is_unlocked {
        c.existing_conversation_id
    } else {
        None
    };

    let rec = CandidateRecord {
        public_profile: TalentPublicProfile {
            user_id: c.user_id.clone(),
            candidate_code: c.candidate_code,
            category: c.category,
            education_detail: c.education_detail,
            experience_summary: c.experience_summary,
            has_no_formal_experience: c.has_no_formal_experience,
            career_field: c.career_field,
            interests: json_to_vec_string(c.interests),
            top_skills: json_to_vec_string(c.top_skills),
            work_modes: json_to_vec_string(c.work_modes),
            bootcamp_history: c.bootcamp_history,
            portfolio_url: c.portfolio_url,
            linkedin_url: c.linkedin_url,
            city: c.city,
            country_code: c.country_code,
            lat: c.lat,
            lng: c.lng,
            timezone: c.timezone,
            exp_points: c.exp_points,
            tier_level: c.tier_level,
            first_quest_completed: c.first_quest_completed,
            profile_completion_exp_awarded: Some(c.profile_completion_exp_awarded),
            is_verified: c.is_verified,
            is_premium: c.is_premium,
            open_to_work: c.open_to_work,
            completed_gigs_count: c.completed_gigs_count,
            avatar_palette: c.avatar_palette,
            last_active_at: Some(c.last_active_at.to_rfc3339()),
        },
        full_name: c.full_name,
        avatar_url: c.avatar_url,
        headline: c.headline,
    };
    build_blind_talent_card(&rec, c.is_unlocked, Some(dist), Some(tz_overlap), conv_id)
}

fn map_contract_row(c: ContractWithDisputeRow) -> EscrowContract {
    let revision_notes: Vec<RevisionRecord> =
        serde_json::from_value(c.revision_notes).unwrap_or_default();
    let dispute = match (
        c.d_id,
        c.d_contract_id,
        c.d_reported_by_role,
        c.d_reason,
        c.d_chronology,
        c.d_chat_transcript_attached,
        c.d_status,
        c.d_created_at,
    ) {
        (
            Some(id),
            Some(cid),
            Some(role),
            Some(reason),
            Some(chronology),
            Some(attached),
            Some(status),
            Some(created_at),
        ) => Some(DisputeReport {
            id,
            contract_id: cid,
            opportunity_id: c.d_opportunity_id,
            reported_by_role: role,
            reason,
            chronology,
            evidence_file_name: c.d_evidence_file_name,
            evidence_url: c.d_evidence_url,
            chat_transcript_attached: attached,
            conversation_id: c.d_conversation_id,
            status,
            created_at: created_at.to_rfc3339(),
        }),
        _ => None,
    };

    EscrowContract {
        id: c.id,
        opportunity_id: c.opportunity_id,
        employer_id: c.employer_id,
        business_name: c.business_name,
        talent_id: c.talent_id,
        talent_name: c.talent_name,
        title: c.title,
        scope_summary: c.scope_summary,
        gross_amount_minor: c.gross_amount_minor,
        platform_fee_minor: c.platform_fee_minor,
        net_talent_minor: c.net_talent_minor,
        currency: c.currency,
        escrow_provider: c.escrow_provider,
        escrow_status: c.escrow_status,
        provider_payment_intent_id: c.provider_payment_intent_id,
        deliverable_url: c.deliverable_url,
        deliverable_note: c.deliverable_note,
        deliverable_submitted_at: c.deliverable_submitted_at.map(|t| t.to_rfc3339()),
        review_deadline_at: c.review_deadline_at.map(|t| t.to_rfc3339()),
        revision_notes,
        dispute,
        created_at: c.created_at.to_rfc3339(),
        updated_at: c.updated_at.to_rfc3339(),
    }
}

fn map_opp_row(o: OpportunityJoinedRow) -> Opportunity {
    Opportunity {
        id: o.id,
        employer_id: o.employer_id,
        business_name: o.business_name,
        employer_verified: o.employer_verified,
        opportunity_type: o.opportunity_type,
        title: o.title,
        description: o.description,
        deliverable_scope: o.deliverable_scope,
        career_field: o.career_field,
        work_mode: o.work_mode,
        city: o.city,
        lat: o.lat,
        lng: o.lng,
        timezone: o.timezone,
        budget_minor: o.budget_minor,
        currency: o.currency,
        deadline: o.deadline,
        quota_total: o.quota_total,
        quota_filled: o.quota_filled,
        is_priority: o.is_priority,
        status: o.status,
        escrow_funded_minor: o.escrow_funded_minor,
        escrow_payment_ref: o.escrow_payment_ref,
        escrow_paid_at: o.escrow_paid_at.map(|t| t.to_rfc3339()),
        created_at: o.created_at.to_rfc3339(),
    }
}

fn map_chat_msg_row(m: ChatMessageRow) -> ChatMessage {
    ChatMessage {
        id: m.id,
        conversation_id: m.conversation_id,
        sender_id: m.sender_id,
        sender_name: m.sender_name,
        body: m.body,
        attachment_url: m.attachment_url,
        shared_contact_payload: m
            .shared_contact_payload
            .and_then(|v| serde_json::from_value::<SharedContactPayload>(v).ok()),
        read_at: m.read_at.map(|t| t.to_rfc3339()),
        created_at: m.created_at.to_rfc3339(),
    }
}

fn map_wallet_tx_row(w: WalletTxRow) -> WalletTransaction {
    WalletTransaction {
        id: w.id,
        talent_id: w.talent_id,
        contract_id: w.contract_id,
        tx_type: w.tx_type,
        description: w.description,
        amount_minor: w.amount_minor,
        currency: w.currency,
        status: w.status,
        payout_destination: w.payout_destination,
        created_at: w.created_at.to_rfc3339(),
    }
}

pub async fn fetch_blind_talents_paginated(
    pool: &PgPool,
    employer_user: &UserRow,
    employer_tz: &str,
    cursor: Option<&str>,
    limit: i64,
) -> Result<(Vec<BlindTalentCardData>, Option<String>, bool), AppError> {
    let parsed: Option<CodeIdCursor> = match cursor {
        Some(c) if !c.trim().is_empty() => Some(decode_cursor(c)?),
        _ => None,
    };
    let fetch_limit = limit.clamp(1, 50) + 1;

    let mut rows: Vec<CandidateJoinedRow> = sqlx::query_as(
        r#"
        SELECT u.id AS user_id, u.full_name, u.avatar_url, u.city, u.country_code,
               u.lat, u.lng, u.timezone,
               tp.candidate_code, tp.category, tp.education_detail, tp.experience_summary,
               tp.has_no_formal_experience, tp.career_field, tp.interests, tp.top_skills,
               tp.work_modes, tp.bootcamp_history, tp.portfolio_url, tp.linkedin_url,
               tp.headline, tp.exp_points, tp.tier_level, tp.first_quest_completed,
               tp.profile_completion_exp_awarded, tp.is_verified, tp.is_premium,
               tp.open_to_work, tp.completed_gigs_count, tp.avatar_palette, tp.last_active_at,
               (
                   tu.talent_id IS NOT NULL
                   OR c.id IS NOT NULL
                   OR EXISTS(
                       SELECT 1 FROM applications a
                       WHERE a.employer_id = $1
                         AND a.talent_id = tp.user_id
                         AND a.status IN ('shortlisted', 'hired')
                   )
                   OR EXISTS(
                       SELECT 1 FROM escrow_contracts ec
                       WHERE ec.employer_id = $1
                         AND ec.talent_id = tp.user_id
                   )
               ) AS is_unlocked,
               c.id AS existing_conversation_id
        FROM talent_profiles tp
        JOIN users u ON u.id = tp.user_id
        LEFT JOIN talent_unlocks tu
               ON tu.employer_id = $1 AND tu.talent_id = tp.user_id AND tu.refunded_at IS NULL
        LEFT JOIN LATERAL (
            SELECT id FROM conversations
            WHERE employer_id = $1 AND talent_id = tp.user_id
            ORDER BY last_message_at DESC
            LIMIT 1
        ) c ON TRUE
        WHERE tp.first_quest_completed = TRUE
          AND tp.user_id <> $1
          AND u.erased_at IS NULL
          AND tp.user_id NOT LIKE 'sess_%'
          AND tp.user_id NOT LIKE 'qa_%'
          AND (tp.open_to_work = TRUE OR tu.talent_id IS NOT NULL OR c.id IS NOT NULL)
          AND ($2::text IS NULL OR (tp.candidate_code, tp.user_id) > ($2, $3))
        ORDER BY tp.candidate_code ASC, tp.user_id ASC
        LIMIT $4
        "#,
    )
    .bind(&employer_user.id)
    .bind(parsed.as_ref().map(|p| p.code.as_str()))
    .bind(parsed.as_ref().map(|p| p.id.as_str()))
    .bind(fetch_limit)
    .fetch_all(pool)
    .await?;

    let has_more = (rows.len() as i64) > limit.clamp(1, 50);
    if has_more {
        rows.truncate(limit.clamp(1, 50) as usize);
    }
    let next_cursor = if has_more {
        rows.last()
            .map(|last| {
                encode_cursor(&CodeIdCursor {
                    code: last.candidate_code.clone(),
                    id: last.user_id.clone(),
                })
            })
            .transpose()?
    } else {
        None
    };

    let cards = rows
        .into_iter()
        .map(|c| map_candidate_row_to_card(c, employer_user, employer_tz))
        .collect();
    Ok((cards, next_cursor, has_more))
}

pub async fn fetch_blind_talents_for_employer(
    pool: &PgPool,
    employer_user: &UserRow,
    employer_tz: &str,
) -> Result<Vec<BlindTalentCardData>, AppError> {
    let (cards, _, _) =
        fetch_blind_talents_paginated(pool, employer_user, employer_tz, None, 50).await?;
    Ok(cards)
}

pub async fn fetch_talent_profile_dto(
    pool: &PgPool,
    user_id: &str,
) -> Result<TalentPublicProfile, AppError> {
    #[derive(FromRow)]
    struct JoinedTalentUser {
        pub user_id: String,
        pub candidate_code: String,
        pub category: String,
        pub education_detail: String,
        pub experience_summary: String,
        pub has_no_formal_experience: bool,
        pub career_field: String,
        pub interests: Value,
        pub top_skills: Value,
        pub work_modes: Value,
        pub bootcamp_history: String,
        pub portfolio_url: String,
        pub linkedin_url: String,
        pub exp_points: i32,
        pub tier_level: i32,
        pub first_quest_completed: bool,
        pub profile_completion_exp_awarded: bool,
        pub is_verified: bool,
        pub is_premium: bool,
        pub open_to_work: bool,
        pub completed_gigs_count: i32,
        pub avatar_palette: String,
        pub last_active_at: DateTime<Utc>,
        pub city: String,
        pub country_code: String,
        pub lat: f64,
        pub lng: f64,
        pub timezone: String,
    }

    let r: JoinedTalentUser = sqlx::query_as(
        r#"
        SELECT tp.user_id, tp.candidate_code, tp.category, tp.education_detail, tp.experience_summary,
               tp.has_no_formal_experience, tp.career_field, tp.interests, tp.top_skills, tp.work_modes,
               tp.bootcamp_history, tp.portfolio_url, tp.linkedin_url, tp.exp_points,
               tp.tier_level, tp.first_quest_completed, tp.profile_completion_exp_awarded,
               tp.is_verified, tp.is_premium, tp.open_to_work, tp.completed_gigs_count, tp.avatar_palette, tp.last_active_at,
               u.city, u.country_code, u.lat, u.lng, u.timezone
        FROM talent_profiles tp
        JOIN users u ON u.id = tp.user_id
        WHERE tp.user_id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(pool)
    .await?;

    Ok(TalentPublicProfile {
        user_id: r.user_id,
        candidate_code: r.candidate_code,
        category: r.category,
        education_detail: r.education_detail,
        experience_summary: r.experience_summary,
        has_no_formal_experience: r.has_no_formal_experience,
        career_field: r.career_field,
        interests: json_to_vec_string(r.interests),
        top_skills: json_to_vec_string(r.top_skills),
        work_modes: json_to_vec_string(r.work_modes),
        bootcamp_history: r.bootcamp_history,
        portfolio_url: r.portfolio_url,
        linkedin_url: r.linkedin_url,
        city: r.city,
        country_code: r.country_code,
        lat: r.lat,
        lng: r.lng,
        timezone: r.timezone,
        exp_points: r.exp_points,
        tier_level: r.tier_level,
        first_quest_completed: r.first_quest_completed,
        profile_completion_exp_awarded: Some(r.profile_completion_exp_awarded),
        is_verified: r.is_verified,
        is_premium: r.is_premium,
        open_to_work: r.open_to_work,
        completed_gigs_count: r.completed_gigs_count,
        avatar_palette: r.avatar_palette,
        last_active_at: Some(r.last_active_at.to_rfc3339()),
    })
}

pub async fn fetch_user_opportunities(
    pool: &PgPool,
    user_id: &str,
    limit: i64,
) -> Result<Vec<Opportunity>, AppError> {
    let rows: Vec<OpportunityJoinedRow> = sqlx::query_as(
        r#"
        SELECT o.id, o.employer_id, ep.business_name, ep.is_verified AS employer_verified,
               o.opportunity_type, o.title, o.description, o.deliverable_scope,
               o.career_field, o.work_mode, o.city, o.lat, o.lng, o.timezone,
               o.budget_minor, o.currency, o.deadline, o.quota_total, o.quota_filled,
               o.is_priority, o.status, o.escrow_funded_minor, o.escrow_payment_ref,
               o.escrow_paid_at, o.created_at
        FROM opportunities o
        JOIN employer_profiles ep ON ep.user_id = o.employer_id
        WHERE o.employer_id = $1
           OR o.employer_id LIKE 'sme_%'
           OR (o.status = 'open' AND o.employer_id NOT LIKE 'sess_%' AND o.employer_id NOT LIKE 'qa_%' AND o.employer_id != 'demo_user_1')
        ORDER BY o.is_priority DESC, o.created_at DESC, o.id DESC
        LIMIT $2
        "#,
    )
    .bind(user_id)
    .bind(limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;

    Ok(rows.into_iter().map(map_opp_row).collect())
}

pub async fn fetch_open_opportunities_paginated(
    pool: &PgPool,
    cursor: Option<&str>,
    limit: i64,
) -> Result<(Vec<Opportunity>, Option<String>, bool), AppError> {
    let parsed: Option<PriorityTimeIdCursor> = match cursor {
        Some(c) if !c.trim().is_empty() => Some(decode_cursor(c)?),
        _ => None,
    };
    let clamped = limit.clamp(1, 50);
    let mut rows: Vec<OpportunityJoinedRow> = sqlx::query_as(
        r#"
        SELECT o.id, o.employer_id, ep.business_name, ep.is_verified AS employer_verified,
               o.opportunity_type, o.title, o.description, o.deliverable_scope,
               o.career_field, o.work_mode, o.city, o.lat, o.lng, o.timezone,
               o.budget_minor, o.currency, o.deadline, o.quota_total, o.quota_filled,
               o.is_priority, o.status, o.escrow_funded_minor, o.escrow_payment_ref,
               o.escrow_paid_at, o.created_at
        FROM opportunities o
        JOIN employer_profiles ep ON ep.user_id = o.employer_id
        WHERE o.status = 'open'
          AND ($1::bool IS NULL OR (o.is_priority, o.created_at, o.id) < ($1, $2, $3))
        ORDER BY o.is_priority DESC, o.created_at DESC, o.id DESC
        LIMIT $4
        "#,
    )
    .bind(parsed.as_ref().map(|p| p.is_priority))
    .bind(parsed.as_ref().map(|p| p.ts))
    .bind(parsed.as_ref().map(|p| p.id.as_str()))
    .bind(clamped + 1)
    .fetch_all(pool)
    .await?;

    let has_more = (rows.len() as i64) > clamped;
    if has_more {
        rows.truncate(clamped as usize);
    }
    let next_cursor = if has_more {
        rows.last()
            .map(|last| {
                encode_cursor(&PriorityTimeIdCursor {
                    is_priority: last.is_priority,
                    ts: last.created_at,
                    id: last.id.clone(),
                })
            })
            .transpose()?
    } else {
        None
    };

    Ok((
        rows.into_iter().map(map_opp_row).collect(),
        next_cursor,
        has_more,
    ))
}

pub async fn fetch_user_applications(
    pool: &PgPool,
    user_id: &str,
    limit: i64,
) -> Result<Vec<Application>, AppError> {
    let app_rows: Vec<ApplicationJoinedRow> = sqlx::query_as(
        r#"
        SELECT a.id, a.opportunity_id, o.title AS opportunity_title, a.employer_id,
               ep.business_name, a.talent_id, tp.candidate_code,
               u.full_name AS talent_name,
               COALESCE(NULLIF(tp.headline, ''), tp.category || ' · ' || tp.career_field) AS talent_headline,
               tp.education_detail AS talent_education,
               u.city AS talent_city,
               tp.career_field AS talent_career_field,
               tp.completed_gigs_count AS talent_completed_gigs_count,
               u.avatar_url AS talent_avatar_url,
               tp.top_skills AS talent_skills,
               tp.tier_level AS talent_tier_level,
               tp.is_verified AS talent_verified,
               a.pitch, a.portfolio_link, a.status, a.created_at
        FROM applications a
        JOIN opportunities o ON o.id = a.opportunity_id
        JOIN employer_profiles ep ON ep.user_id = a.employer_id
        JOIN users u ON u.id = a.talent_id
        JOIN talent_profiles tp ON tp.user_id = a.talent_id
        WHERE a.employer_id = $1 OR a.talent_id = $1
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $2
        "#,
    )
    .bind(user_id)
    .bind(limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;

    Ok(app_rows
        .into_iter()
        .map(|a| Application {
            id: a.id,
            opportunity_id: a.opportunity_id,
            opportunity_title: a.opportunity_title,
            employer_id: a.employer_id,
            business_name: a.business_name,
            talent_id: a.talent_id,
            candidate_code: a.candidate_code,
            talent_name: Some(a.talent_name),
            talent_headline: Some(a.talent_headline),
            talent_education: Some(a.talent_education),
            talent_city: Some(a.talent_city),
            talent_career_field: Some(a.talent_career_field),
            talent_completed_gigs_count: Some(a.talent_completed_gigs_count),
            talent_avatar_url: if a.talent_avatar_url.is_empty() {
                None
            } else {
                Some(a.talent_avatar_url)
            },
            talent_skills: json_to_vec_string(a.talent_skills),
            talent_tier_level: a.talent_tier_level,
            talent_verified: a.talent_verified,
            pitch: a.pitch,
            portfolio_link: a.portfolio_link,
            status: a.status,
            created_at: a.created_at.to_rfc3339(),
        })
        .collect())
}

pub async fn fetch_user_contracts(
    pool: &PgPool,
    user_id: &str,
    limit: i64,
) -> Result<Vec<EscrowContract>, AppError> {
    let rows: Vec<ContractWithDisputeRow> = sqlx::query_as(
        r#"
        SELECT ec.id, ec.opportunity_id, ec.employer_id, ep.business_name,
               ec.talent_id, tu.full_name AS talent_name,
               ec.title, ec.scope_summary, ec.gross_amount_minor, ec.platform_fee_minor,
               ec.net_talent_minor, ec.currency, ec.escrow_provider, ec.escrow_status,
               ec.provider_payment_intent_id, ec.deliverable_url, ec.deliverable_note,
               ec.deliverable_submitted_at, ec.review_deadline_at, ec.revision_count,
               ec.revision_notes, ec.created_at, ec.updated_at,
               dr.id AS d_id, dr.contract_id AS d_contract_id, dr.opportunity_id AS d_opportunity_id,
               dr.reported_by_role AS d_reported_by_role, dr.reason AS d_reason,
               dr.chronology AS d_chronology, dr.evidence_file_name AS d_evidence_file_name,
               dr.evidence_url AS d_evidence_url, dr.chat_transcript_attached AS d_chat_transcript_attached,
               dr.conversation_id AS d_conversation_id, dr.status AS d_status, dr.created_at AS d_created_at
        FROM escrow_contracts ec
        JOIN employer_profiles ep ON ep.user_id = ec.employer_id
        JOIN users tu ON tu.id = ec.talent_id
        LEFT JOIN dispute_reports dr ON dr.contract_id = ec.id
        WHERE ec.employer_id = $1 OR ec.talent_id = $1
        ORDER BY ec.created_at DESC, ec.id DESC
        LIMIT $2
        "#,
    )
    .bind(user_id)
    .bind(limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;

    Ok(rows.into_iter().map(map_contract_row).collect())
}

/// Fetches up to `conv_limit` conversations and their latest `msg_limit_per_conv` messages
/// in 2 total SQL queries using `CROSS JOIN LATERAL` (eliminates N+1 query loops).
pub async fn fetch_user_conversations_with_messages(
    pool: &PgPool,
    user_id: &str,
    conv_limit: i64,
    msg_limit_per_conv: i64,
) -> Result<(Vec<Conversation>, HashMap<String, Vec<ChatMessage>>), AppError> {
    let conv_rows: Vec<ConversationJoinedRow> = sqlx::query_as(
        r#"
        SELECT c.id, c.employer_id, ep.business_name, c.talent_id,
               tu.full_name AS talent_name, tu.avatar_url AS talent_avatar_url,
               tp.candidate_code AS talent_candidate_code,
               c.contract_id, c.last_message_preview, c.last_message_at, c.closed_at
        FROM conversations c
        JOIN employer_profiles ep ON ep.user_id = c.employer_id
        JOIN users tu ON tu.id = c.talent_id
        JOIN talent_profiles tp ON tp.user_id = c.talent_id
        WHERE c.employer_id = $1 OR c.talent_id = $1
        ORDER BY c.last_message_at DESC, c.id DESC
        LIMIT $2
        "#,
    )
    .bind(user_id)
    .bind(conv_limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;

    let conv_ids: Vec<String> = conv_rows.iter().map(|c| c.id.clone()).collect();
    let mut messages_by_conversation: HashMap<String, Vec<ChatMessage>> =
        HashMap::with_capacity(conv_ids.len());
    for cid in &conv_ids {
        messages_by_conversation.insert(cid.clone(), Vec::new());
    }

    if !conv_ids.is_empty() {
        let msgs: Vec<ChatMessageRow> = sqlx::query_as(
            r#"
            SELECT m.id, m.conversation_id, m.sender_id, m.sender_name, m.body,
                   m.attachment_url, m.shared_contact_payload, m.read_at, m.created_at
            FROM unnest($1::text[]) AS conv(cid)
            CROSS JOIN LATERAL (
                SELECT id, conversation_id, sender_id, sender_name, body,
                       attachment_url, shared_contact_payload, read_at, created_at
                FROM chat_messages
                WHERE conversation_id = conv.cid
                ORDER BY created_at DESC, id DESC
                LIMIT $2
            ) m
            ORDER BY m.conversation_id, m.created_at ASC, m.id ASC
            "#,
        )
        .bind(&conv_ids)
        .bind(msg_limit_per_conv.clamp(1, 100))
        .fetch_all(pool)
        .await?;

        for m in msgs {
            let cid = m.conversation_id.clone();
            if let Some(bucket) = messages_by_conversation.get_mut(&cid) {
                bucket.push(map_chat_msg_row(m));
            }
        }
    }

    let conversations = conv_rows
        .into_iter()
        .map(|c| Conversation {
            id: c.id,
            employer_id: c.employer_id,
            business_name: c.business_name,
            talent_id: c.talent_id,
            talent_name: c.talent_name,
            talent_avatar_url: c.talent_avatar_url,
            talent_candidate_code: c.talent_candidate_code,
            contract_id: c.contract_id,
            last_message_preview: c.last_message_preview,
            last_message_at: c.last_message_at.to_rfc3339(),
            closed_at: c.closed_at.map(|t| t.to_rfc3339()),
        })
        .collect();

    Ok((conversations, messages_by_conversation))
}

pub async fn fetch_conversation_messages_paginated(
    pool: &PgPool,
    conv_id: &str,
    cursor: Option<&str>,
    limit: i64,
) -> Result<(Vec<ChatMessage>, Option<String>, bool), AppError> {
    let parsed: Option<TimeIdCursor> = match cursor {
        Some(c) if !c.trim().is_empty() => Some(decode_cursor(c)?),
        _ => None,
    };
    let clamped = limit.clamp(1, 100);
    let mut rows: Vec<ChatMessageRow> = sqlx::query_as(
        r#"
        SELECT id, conversation_id, sender_id, sender_name, body,
               attachment_url, shared_contact_payload, read_at, created_at
        FROM chat_messages
        WHERE conversation_id = $1
          AND ($2::timestamptz IS NULL OR (created_at, id) < ($2, $3))
        ORDER BY created_at DESC, id DESC
        LIMIT $4
        "#,
    )
    .bind(conv_id)
    .bind(parsed.as_ref().map(|p| p.ts))
    .bind(parsed.as_ref().map(|p| p.id.as_str()))
    .bind(clamped + 1)
    .fetch_all(pool)
    .await?;

    let has_more = (rows.len() as i64) > clamped;
    if has_more {
        rows.truncate(clamped as usize);
    }
    let next_cursor = if has_more {
        rows.last()
            .map(|oldest| {
                encode_cursor(&TimeIdCursor {
                    ts: oldest.created_at,
                    id: oldest.id.clone(),
                })
            })
            .transpose()?
    } else {
        None
    };

    rows.reverse();
    Ok((
        rows.into_iter().map(map_chat_msg_row).collect(),
        next_cursor,
        has_more,
    ))
}

pub async fn fetch_user_wallet_transactions(
    pool: &PgPool,
    user_id: &str,
    limit: i64,
) -> Result<Vec<WalletTransaction>, AppError> {
    let rows: Vec<WalletTxRow> = sqlx::query_as(
        "SELECT id, talent_id, contract_id, tx_type, description, amount_minor, currency, status, payout_destination, created_at FROM wallet_transactions WHERE talent_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2",
    )
    .bind(user_id)
    .bind(limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(map_wallet_tx_row).collect())
}

pub async fn fetch_wallet_transactions_paginated(
    pool: &PgPool,
    user_id: &str,
    cursor: Option<&str>,
    limit: i64,
) -> Result<(Vec<WalletTransaction>, Option<String>, bool), AppError> {
    let parsed: Option<TimeIdCursor> = match cursor {
        Some(c) if !c.trim().is_empty() => Some(decode_cursor(c)?),
        _ => None,
    };
    let clamped = limit.clamp(1, 50);
    let mut rows: Vec<WalletTxRow> = sqlx::query_as(
        r#"
        SELECT id, talent_id, contract_id, tx_type, description, amount_minor,
               currency, status, payout_destination, created_at
        FROM wallet_transactions
        WHERE talent_id = $1
          AND ($2::timestamptz IS NULL OR (created_at, id) < ($2, $3))
        ORDER BY created_at DESC, id DESC
        LIMIT $4
        "#,
    )
    .bind(user_id)
    .bind(parsed.as_ref().map(|p| p.ts))
    .bind(parsed.as_ref().map(|p| p.id.as_str()))
    .bind(clamped + 1)
    .fetch_all(pool)
    .await?;

    let has_more = (rows.len() as i64) > clamped;
    if has_more {
        rows.truncate(clamped as usize);
    }
    let next_cursor = if has_more {
        rows.last()
            .map(|last| {
                encode_cursor(&TimeIdCursor {
                    ts: last.created_at,
                    id: last.id.clone(),
                })
            })
            .transpose()?
    } else {
        None
    };

    Ok((
        rows.into_iter().map(map_wallet_tx_row).collect(),
        next_cursor,
        has_more,
    ))
}

pub async fn fetch_user_token_ledger(
    pool: &PgPool,
    user_id: &str,
    limit: i64,
) -> Result<Vec<TokenLedgerEntry>, AppError> {
    let token_rows: Vec<TokenLedgerRow> = sqlx::query_as(
        "SELECT id, employer_id, delta, reason, reference_id, created_at FROM token_ledger WHERE employer_id = $1 ORDER BY created_at DESC LIMIT $2",
    )
    .bind(user_id)
    .bind(limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;
    Ok(token_rows
        .into_iter()
        .map(|t| TokenLedgerEntry {
            id: t.id,
            employer_id: t.employer_id,
            delta: t.delta,
            reason: t.reason,
            reference_id: t.reference_id,
            created_at: t.created_at.to_rfc3339(),
        })
        .collect())
}

async fn fetch_user_subscriptions(
    pool: &PgPool,
    user_id: &str,
    limit: i64,
) -> Result<Vec<SubscriptionRecord>, AppError> {
    let sub_rows: Vec<SubscriptionRow> = sqlx::query_as(
        "SELECT id, user_id, plan_type, status, amount_minor, currency, current_period_end, provider_subscription_id FROM subscriptions WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2",
    )
    .bind(user_id)
    .bind(limit.clamp(1, 50))
    .fetch_all(pool)
    .await?;
    Ok(sub_rows
        .into_iter()
        .map(|s| SubscriptionRecord {
            id: s.id,
            user_id: s.user_id,
            plan_type: s.plan_type,
            status: s.status,
            amount_minor: s.amount_minor,
            currency: s.currency,
            current_period_end: s.current_period_end.to_rfc3339(),
            provider_subscription_id: s.provider_subscription_id,
        })
        .collect())
}

async fn fetch_user_certificates(
    pool: &PgPool,
    user_id: &str,
    limit: i64,
) -> Result<Vec<VerifiableCertificate>, AppError> {
    let cert_rows: Vec<CertificateJoinedRow> = sqlx::query_as(
        r#"
        SELECT id, verification_code, contract_id, talent_id, talent_name,
               employer_id, business_name, project_title, skills_validated,
               audit_hash, issued_at, revoked_at, revocation_reason
        FROM verifiable_certificates
        WHERE talent_id = $1 OR employer_id = $1
        ORDER BY issued_at DESC
        LIMIT $2
        "#,
    )
    .bind(user_id)
    .bind(limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;
    Ok(cert_rows
        .into_iter()
        .map(|c| VerifiableCertificate {
            id: c.id,
            verification_code: c.verification_code,
            contract_id: c.contract_id,
            talent_id: c.talent_id,
            talent_name: c.talent_name,
            employer_id: c.employer_id,
            business_name: c.business_name,
            project_title: c.project_title,
            skills_validated: json_to_vec_string(c.skills_validated),
            audit_hash: c.audit_hash,
            issued_at: c.issued_at.to_rfc3339(),
            revoked_at: c.revoked_at.map(|dt| dt.to_rfc3339()),
            revocation_reason: c.revocation_reason,
        })
        .collect())
}

async fn fetch_user_skill_badges(
    pool: &PgPool,
    user_id: &str,
    limit: i64,
) -> Result<Vec<SkillBadge>, AppError> {
    let badge_rows: Vec<SkillBadgeRow> = sqlx::query_as(
        "SELECT id, talent_id, badge_name, career_field, earned_from_contract_id, awarded_at FROM skill_badges WHERE talent_id = $1 ORDER BY awarded_at DESC LIMIT $2",
    )
    .bind(user_id)
    .bind(limit.clamp(1, 100))
    .fetch_all(pool)
    .await?;
    Ok(badge_rows
        .into_iter()
        .map(|b| SkillBadge {
            id: b.id,
            talent_id: b.talent_id,
            badge_name: b.badge_name,
            career_field: b.career_field,
            earned_from_contract_id: b.earned_from_contract_id,
            awarded_at: b.awarded_at.to_rfc3339(),
        })
        .collect())
}

async fn fetch_core_profiles(
    pool: &PgPool,
    user_id: &str,
) -> Result<(UserRow, TalentProfileRow, EmployerProfileRow), AppError> {
    let user_fut = sqlx::query_as::<_, UserRow>(
        r#"
        SELECT id, email_enc, password_hash, auth_provider, full_name, avatar_url,
               active_mode, platform_role, has_talent_profile, has_employer_profile, easy_mode,
               country_code, city, lat, lng, timezone, preferred_currency,
               preferred_locale, theme_preference, created_at
        FROM users WHERE id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(pool);

    let talent_fut = sqlx::query_as::<_, TalentProfileRow>(
        r#"
        SELECT user_id, candidate_code, category, education_detail, experience_summary,
               has_no_formal_experience, career_field, interests, top_skills, work_modes,
               bootcamp_history, portfolio_url, linkedin_url, headline, exp_points,
               tier_level, first_quest_completed, profile_completion_exp_awarded,
               is_verified, is_premium, open_to_work, completed_gigs_count, avatar_palette, last_active_at
        FROM talent_profiles WHERE user_id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(pool);

    let employer_fut = sqlx::query_as::<_, EmployerProfileRow>(
        r#"
        SELECT user_id, business_name, industry, city, country_code, timezone,
               token_balance, is_verified, is_premium, premium_expires_at
        FROM employer_profiles WHERE user_id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(pool);

    let (u, t, e) = tokio::try_join!(user_fut, talent_fut, employer_fut)?;
    Ok((u, t, e))
}

pub async fn fetch_workspace_bootstrap(
    pool: &PgPool,
    cipher: &PiiCipher,
    user_id: &str,
    payment_providers: PaymentProvidersSummary,
) -> Result<WorkspaceBootstrapPayload, AppError> {
    let (user_row, talent_row, employer_row) = fetch_core_profiles(pool, user_id).await?;

    let wallet_balances_fut = sqlx::query_as::<_, (String, i64)>(
        r#"
        SELECT currency,
               COALESCE(SUM(
                   CASE
                       WHEN tx_type = 'escrow_release' THEN amount_minor
                       WHEN tx_type = 'withdrawal' AND status <> 'failed' THEN -amount_minor
                       ELSE 0
                   END
               ), 0)::BIGINT AS balance
        FROM wallet_transactions
        WHERE talent_id = $1
        GROUP BY currency
        "#,
    )
    .bind(user_id)
    .fetch_all(pool);

    let unread_fut = sqlx::query_scalar::<_, i64>(
        r#"
        SELECT COUNT(*)
        FROM chat_messages cm
        JOIN conversations c ON c.id = cm.conversation_id
        WHERE (c.employer_id = $1 OR c.talent_id = $1)
          AND cm.sender_id <> $1
          AND cm.read_at IS NULL
        "#,
    )
    .bind(user_id)
    .fetch_one(pool);

    let active_contracts_fut = sqlx::query_scalar::<_, i64>(
        r#"
        SELECT COUNT(*)
        FROM escrow_contracts
        WHERE (employer_id = $1 OR talent_id = $1)
          AND escrow_status IN ('funded', 'deliverable_submitted', 'revision_requested', 'disputed')
        "#,
    )
    .bind(user_id)
    .fetch_one(pool);

    let (wallet_rows, unread_messages_count, active_contracts_count) =
        tokio::try_join!(wallet_balances_fut, unread_fut, active_contracts_fut)?;

    let wallet_available_minor_by_currency: HashMap<String, i64> =
        wallet_rows.into_iter().collect();

    Ok(WorkspaceBootstrapPayload {
        profile: user_row_to_dto(&user_row, cipher)?,
        talent_profile: talent_row_to_dto(&user_row, &talent_row),
        employer_profile: employer_row_to_dto(&employer_row),
        wallet_available_minor_by_currency,
        unread_messages_count,
        active_contracts_count,
        payment_providers,
    })
}

/// Fetches the full workspace payload using bounded 3-way parallel waves (`tokio::try_join!`)
/// with N+1 elimination (`LEFT JOIN dispute_reports`, `CROSS JOIN LATERAL` chat messages)
/// and safe bounds (`50` items/collection, `30` messages/room).
pub async fn fetch_workspace_snapshot(
    pool: &PgPool,
    cipher: &PiiCipher,
    user_id: &str,
    payment_providers: PaymentProvidersSummary,
) -> Result<WorkspacePayload, AppError> {
    // Wave 1 (3 queries max)
    let (user_row, talent_row, employer_row) = fetch_core_profiles(pool, user_id).await?;

    // Wave 2 (3 queries max)
    let (blind_talents, opportunities, applications) = tokio::try_join!(
        fetch_blind_talents_for_employer(pool, &user_row, &employer_row.timezone),
        fetch_user_opportunities(pool, user_id, 50),
        fetch_user_applications(pool, user_id, 50)
    )?;

    // Wave 3 (3 queries max)
    let (token_ledger, subscriptions, contracts) = tokio::try_join!(
        fetch_user_token_ledger(pool, user_id, 50),
        fetch_user_subscriptions(pool, user_id, 50),
        fetch_user_contracts(pool, user_id, 50)
    )?;

    // Wave 4 (3 queries max)
    let (certificates, skill_badges, wallet_transactions) = tokio::try_join!(
        fetch_user_certificates(pool, user_id, 50),
        fetch_user_skill_badges(pool, user_id, 50),
        fetch_user_wallet_transactions(pool, user_id, 50)
    )?;

    // Wave 5 (2 queries: conversations + LATERAL 30 latest messages)
    let (conversations, messages_by_conversation) =
        fetch_user_conversations_with_messages(pool, user_id, 50, 30).await?;

    Ok(WorkspacePayload {
        profile: user_row_to_dto(&user_row, cipher)?,
        talent_profile: talent_row_to_dto(&user_row, &talent_row),
        employer_profile: employer_row_to_dto(&employer_row),
        blind_talents,
        opportunities,
        applications,
        token_ledger,
        subscriptions,
        contracts,
        certificates,
        skill_badges,
        conversations,
        messages_by_conversation,
        wallet_transactions,
        payment_providers,
    })
}

pub async fn fetch_contract_by_id(
    pool: &PgPool,
    contract_id: &str,
) -> Result<EscrowContract, AppError> {
    let row: ContractWithDisputeRow = sqlx::query_as(
        r#"
        SELECT ec.id, ec.opportunity_id, ec.employer_id, ep.business_name,
               ec.talent_id, tu.full_name AS talent_name,
               ec.title, ec.scope_summary, ec.gross_amount_minor, ec.platform_fee_minor,
               ec.net_talent_minor, ec.currency, ec.escrow_provider, ec.escrow_status,
               ec.provider_payment_intent_id, ec.deliverable_url, ec.deliverable_note,
               ec.deliverable_submitted_at, ec.review_deadline_at, ec.revision_count,
               ec.revision_notes, ec.created_at, ec.updated_at,
               dr.id AS d_id, dr.contract_id AS d_contract_id, dr.opportunity_id AS d_opportunity_id,
               dr.reported_by_role AS d_reported_by_role, dr.reason AS d_reason,
               dr.chronology AS d_chronology, dr.evidence_file_name AS d_evidence_file_name,
               dr.evidence_url AS d_evidence_url, dr.chat_transcript_attached AS d_chat_transcript_attached,
               dr.conversation_id AS d_conversation_id, dr.status AS d_status, dr.created_at AS d_created_at
        FROM escrow_contracts ec
        JOIN employer_profiles ep ON ep.user_id = ec.employer_id
        JOIN users tu ON tu.id = ec.talent_id
        LEFT JOIN dispute_reports dr ON dr.contract_id = ec.id
        WHERE ec.id = $1
        "#,
    )
    .bind(contract_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    Ok(map_contract_row(row))
}

pub async fn fetch_opportunity_by_id(pool: &PgPool, opp_id: &str) -> Result<Opportunity, AppError> {
    let o: OpportunityJoinedRow = sqlx::query_as(
        r#"
        SELECT o.id, o.employer_id, ep.business_name, ep.is_verified AS employer_verified,
               o.opportunity_type, o.title, o.description, o.deliverable_scope,
               o.career_field, o.work_mode, o.city, o.lat, o.lng, o.timezone,
               o.budget_minor, o.currency, o.deadline, o.quota_total, o.quota_filled,
               o.is_priority, o.status, o.escrow_funded_minor, o.escrow_payment_ref,
               o.escrow_paid_at, o.created_at
        FROM opportunities o
        JOIN employer_profiles ep ON ep.user_id = o.employer_id
        WHERE o.id = $1
        "#,
    )
    .bind(opp_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::not_found("Proyek tidak ditemukan."))?;

    Ok(Opportunity {
        id: o.id,
        employer_id: o.employer_id,
        business_name: o.business_name,
        employer_verified: o.employer_verified,
        opportunity_type: o.opportunity_type,
        title: o.title,
        description: o.description,
        deliverable_scope: o.deliverable_scope,
        career_field: o.career_field,
        work_mode: o.work_mode,
        city: o.city,
        lat: o.lat,
        lng: o.lng,
        timezone: o.timezone,
        budget_minor: o.budget_minor,
        currency: o.currency,
        deadline: o.deadline,
        quota_total: o.quota_total,
        quota_filled: o.quota_filled,
        is_priority: o.is_priority,
        status: o.status,
        escrow_funded_minor: o.escrow_funded_minor,
        escrow_payment_ref: o.escrow_payment_ref,
        escrow_paid_at: o.escrow_paid_at.map(|t| t.to_rfc3339()),
        created_at: o.created_at.to_rfc3339(),
    })
}

pub async fn schedule_job_tx(
    tx: &mut Transaction<'_, Postgres>,
    job_type: &str,
    target_id: &str,
    run_at: DateTime<Utc>,
) -> Result<(), AppError> {
    sqlx::query(
        r#"
        INSERT INTO scheduled_jobs (id, job_type, target_id, run_at, status)
        VALUES ($1, $2, $3, $4, 'pending')
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(job_type)
    .bind(target_id)
    .bind(run_at)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

pub async fn cancel_pending_jobs_tx(
    tx: &mut Transaction<'_, Postgres>,
    job_type: &str,
    target_id: &str,
) -> Result<(), AppError> {
    sqlx::query(
        "UPDATE scheduled_jobs SET status = 'cancelled', updated_at = NOW() WHERE job_type = $1 AND target_id = $2 AND status = 'pending'",
    )
    .bind(job_type)
    .bind(target_id)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

/// Atomically deducts `cost` tokens using `token_balance >= cost`. Returns updated balance or HTTP 402.
pub async fn deduct_tokens_tx(
    tx: &mut Transaction<'_, Postgres>,
    employer_id: &str,
    cost: i32,
    reason: &str,
    reference_id: &str,
    insufficient_msg: String,
) -> Result<i32, AppError> {
    let next_balance: Option<i32> = sqlx::query_scalar(
        r#"
        UPDATE employer_profiles
        SET token_balance = token_balance - $1
        WHERE user_id = $2 AND token_balance >= $1
        RETURNING token_balance
        "#,
    )
    .bind(cost)
    .bind(employer_id)
    .fetch_optional(&mut **tx)
    .await?;

    let Some(balance) = next_balance else {
        return Err(AppError::insufficient_tokens(insufficient_msg, Some(cost)));
    };

    let ledger_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
    sqlx::query(
        "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(&ledger_id)
    .bind(employer_id)
    .bind(-cost)
    .bind(reason)
    .bind(reference_id)
    .execute(&mut **tx)
    .await?;

    append_audit_log(
        tx,
        AuditLogInput {
            actor_user_id: Some(employer_id),
            actor_role: Some("employer"),
            entity_type: "token_ledger",
            entity_id: &ledger_id,
            action: "TOKEN_DEDUCT",
            before_state: None,
            after_state: json!({
                "delta": -cost,
                "nextBalance": balance,
                "reason": reason,
                "referenceId": reference_id
            }),
        },
    )
    .await?;

    Ok(balance)
}

#[derive(Debug, Clone, Copy)]
pub struct ReleaseComplianceOptions<'a> {
    pub enable_pmk37_pph22: bool,
    pub is_pkp_ppn_enabled: bool,
    pub direct_payout_mode: bool,
    pub payout_provider_name: &'a str,
    pub payout_is_sandbox: bool,
}

/// Executes atomic escrow release (90% direct payout ledger + tax/invoice compliance, 10% platform fee, +75 EXP, badge, certificate, audit log).
/// Used both by `POST /api/contracts/:id/release` and the 72h background `auto_release_escrow` scheduler.
pub async fn execute_escrow_release_tx(
    tx: &mut Transaction<'_, Postgres>,
    contract_id: &str,
    actor_user_id: Option<&str>,
    actor_role: &str,
    compliance: ReleaseComplianceOptions<'_>,
) -> Result<
    (
        VerifiableCertificate,
        SkillBadge,
        Option<ChatMessage>,
        String,
        Option<String>,
    ),
    AppError,
> {
    #[derive(FromRow)]
    struct LockedContract {
        id: String,
        opportunity_id: String,
        employer_id: String,
        talent_id: String,
        title: String,
        gross_amount_minor: i64,
        platform_fee_minor: i64,
        net_talent_minor: i64,
        currency: String,
        escrow_status: String,
    }

    let locked: LockedContract = sqlx::query_as(
        r#"
        SELECT id, opportunity_id, employer_id, talent_id, title,
               gross_amount_minor, platform_fee_minor, net_talent_minor,
               currency, escrow_status
        FROM escrow_contracts WHERE id = $1 FOR UPDATE
        "#,
    )
    .bind(contract_id)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    let status = EscrowStatus::from_str_status(&locked.escrow_status)
        .ok_or_else(|| AppError::internal("Invalid escrow_status in DB"))?;
    if status == EscrowStatus::Released {
        return Err(AppError::conflict(
            "Dana Escrow sudah dicairkan sebelumnya.",
        ));
    }
    if !can_employer_approve_release(status) {
        return Err(AppError::conflict(
            "Dana hanya dapat dicairkan setelah talenta mengunggah hasil kerja dan tidak dalam peninjauan sengketa.",
        ));
    }

    let now = Utc::now();
    let ym = now.format("%Y%m");
    let doc_suffix = &Uuid::new_v4().simple().to_string()[..6].to_ascii_uppercase();
    let invoice_number = format!("INV-TIMU-{ym}-{doc_suffix}");
    let fee_receipt_number = format!("RCP-TIMU-{ym}-{doc_suffix}");

    sqlx::query(
        r#"
        UPDATE escrow_contracts
        SET escrow_status = 'released',
            invoice_number = COALESCE(invoice_number, $1),
            service_fee_receipt_number = COALESCE(service_fee_receipt_number, $2),
            updated_at = $3
        WHERE id = $4
        "#,
    )
    .bind(&invoice_number)
    .bind(&fee_receipt_number)
    .bind(now)
    .bind(&locked.id)
    .execute(&mut **tx)
    .await?;

    if !locked.opportunity_id.is_empty() && locked.opportunity_id != "direct_hire" {
        sqlx::query(
            r#"
            UPDATE opportunities
            SET status = 'completed', updated_at = $1
            WHERE id = $2
              AND quota_filled >= quota_total
              AND NOT EXISTS (
                  SELECT 1 FROM escrow_contracts
                  WHERE opportunity_id = $2
                    AND id <> $3
                    AND escrow_status IN (
                        'pending_funding',
                        'funded',
                        'deliverable_submitted',
                        'revision_requested',
                        'disputed'
                    )
              )
            "#,
        )
        .bind(now)
        .bind(&locked.opportunity_id)
        .bind(&locked.id)
        .execute(&mut **tx)
        .await?;
    }

    let business_name: String =
        sqlx::query_scalar("SELECT business_name FROM employer_profiles WHERE user_id = $1")
            .bind(&locked.employer_id)
            .fetch_optional(&mut **tx)
            .await?
            .unwrap_or_else(|| "UMKM TiMu".to_string());

    let talent_name: String = sqlx::query_scalar("SELECT full_name FROM users WHERE id = $1")
        .bind(&locked.talent_id)
        .fetch_optional(&mut **tx)
        .await?
        .unwrap_or_else(|| "Talenta TiMu".to_string());

    // 1. Direct Payout Ledger (PBI 10/2025 + PSAK 115 / PMK 37/2025 / PMK 131/2024) & compatibility wallet log
    #[derive(FromRow)]
    struct TalentTaxPayoutRow {
        legal_entity_type: String,
        pmk37_under_500m_declared: bool,
        pmk37_skb_s3_key: Option<String>,
        payout_bank_code: Option<String>,
        payout_account_masked: Option<String>,
    }
    let talent_vault: Option<TalentTaxPayoutRow> = sqlx::query_as(
        r#"
        SELECT legal_entity_type, pmk37_under_500m_declared, pmk37_skb_s3_key,
               payout_bank_code, payout_account_masked
        FROM user_pii_vault
        WHERE user_id = $1
        "#,
    )
    .bind(&locked.talent_id)
    .fetch_optional(&mut **tx)
    .await?;

    let is_exempt = talent_vault.as_ref().is_some_and(|tv| {
        (tv.legal_entity_type == "individual" && tv.pmk37_under_500m_declared)
            || tv.pmk37_skb_s3_key.is_some()
    });
    let pph22_withheld_minor = compute_pph22_pmk37(
        locked.gross_amount_minor,
        compliance.enable_pmk37_pph22,
        is_exempt,
    );
    let ppn_on_fee_minor =
        compute_ppn_on_fee_pmk131(locked.platform_fee_minor, compliance.is_pkp_ppn_enabled);
    let net_disbursable_minor = locked.net_talent_minor.saturating_sub(pph22_withheld_minor);

    let has_bank = talent_vault.as_ref().is_some_and(|tv| {
        tv.payout_bank_code
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty())
    });
    let payout_status = if compliance.payout_is_sandbox {
        "disbursed"
    } else if has_bank {
        "queued"
    } else {
        "requires_bank_details"
    };
    let dest_masked = talent_vault.as_ref().and_then(|tv| {
        match (
            tv.payout_bank_code.as_deref(),
            tv.payout_account_masked.as_deref(),
        ) {
            (Some(b), Some(a)) if !b.is_empty() && !a.is_empty() => Some(format!("{b} {a}")),
            _ => None,
        }
    });
    let payout_ledger_id = format!("pay_{}", &Uuid::new_v4().simple().to_string()[..10]);
    let disbursed_at_opt = if payout_status == "disbursed" {
        Some(now)
    } else {
        None
    };

    sqlx::query(
        r#"
        INSERT INTO payout_ledgers (
            id, contract_id, talent_id, employer_id, provider,
            gross_amount_minor, platform_fee_minor, pph22_withheld_minor, ppn_on_fee_minor,
            net_talent_minor, currency, destination_masked, status, created_at, disbursed_at
        ) VALUES (
            $1, $2, $3, $4, $5,
            $6, $7, $8, $9,
            $10, $11, $12, $13, $14, $15
        )
        "#,
    )
    .bind(&payout_ledger_id)
    .bind(&locked.id)
    .bind(&locked.talent_id)
    .bind(&locked.employer_id)
    .bind(compliance.payout_provider_name)
    .bind(locked.gross_amount_minor)
    .bind(locked.platform_fee_minor)
    .bind(pph22_withheld_minor)
    .bind(ppn_on_fee_minor)
    .bind(net_disbursable_minor)
    .bind(&locked.currency)
    .bind(&dest_masked)
    .bind(payout_status)
    .bind(now)
    .bind(disbursed_at_opt)
    .execute(&mut **tx)
    .await?;

    let queued_ledger_opt = if payout_status == "queued" {
        Some(payout_ledger_id)
    } else {
        None
    };

    let compat_wallet_status = if compliance.direct_payout_mode
        && payout_status == "disbursed"
        && !compliance.payout_is_sandbox
    {
        "completed"
    } else {
        "available"
    };
    let wtx_rel_id = format!("wtx_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let wtx_fee_id = format!("wtx_{}", &Uuid::new_v4().simple().to_string()[..8]);
    sqlx::query(
        r#"
        INSERT INTO wallet_transactions (id, talent_id, contract_id, tx_type, description, amount_minor, currency, status, payout_destination, created_at)
        VALUES
        ($1, $2, $3, 'escrow_release', $4, $5, $6, $7, $8, $9),
        ($10, $2, $3, 'platform_fee', $11, $12, $6, 'completed', NULL, $9)
        "#,
    )
    .bind(&wtx_rel_id)
    .bind(&locked.talent_id)
    .bind(&locked.id)
    .bind(format!("Pencairan Langsung 90% ({payout_status}) - {}", locked.title))
    .bind(net_disbursable_minor)
    .bind(&locked.currency)
    .bind(compat_wallet_status)
    .bind(&dest_masked)
    .bind(now)
    .bind(&wtx_fee_id)
    .bind(format!("Biaya Layanan Platform (10%) - {}", business_name))
    .bind(locked.platform_fee_minor)
    .execute(&mut **tx)
    .await?;

    // 2. Award +75 EXP & promote tier
    #[derive(FromRow)]
    struct TalentExpRow {
        exp_points: i32,
        career_field: String,
        top_skills: Value,
    }
    let t_row: TalentExpRow = sqlx::query_as(
        "SELECT exp_points, career_field, top_skills FROM talent_profiles WHERE user_id = $1 FOR UPDATE",
    )
    .bind(&locked.talent_id)
    .fetch_one(&mut **tx)
    .await?;

    let new_exp = t_row.exp_points + 75;
    let new_tier = crate::domain::first_quest::get_tier_from_exp(new_exp).level;
    sqlx::query(
        "UPDATE talent_profiles SET exp_points = $1, tier_level = $2, completed_gigs_count = completed_gigs_count + 1 WHERE user_id = $3",
    )
    .bind(new_exp)
    .bind(new_tier)
    .bind(&locked.talent_id)
    .execute(&mut **tx)
    .await?;

    // 3. Award SkillBadge
    let skills_vec = json_to_vec_string(t_row.top_skills);
    let primary_skill = skills_vec
        .first()
        .cloned()
        .unwrap_or_else(|| t_row.career_field.clone());
    let badge_id = format!("badge_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let badge_name = format!("Verified {primary_skill}");

    sqlx::query(
        "INSERT INTO skill_badges (id, talent_id, badge_name, career_field, earned_from_contract_id, awarded_at) VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(&badge_id)
    .bind(&locked.talent_id)
    .bind(&badge_name)
    .bind(&t_row.career_field)
    .bind(&locked.id)
    .bind(now)
    .execute(&mut **tx)
    .await?;

    let badge = SkillBadge {
        id: badge_id,
        talent_id: locked.talent_id.clone(),
        badge_name,
        career_field: t_row.career_field,
        earned_from_contract_id: locked.id.clone(),
        awarded_at: now.to_rfc3339(),
    };

    // 4. Cancel pending auto_release_escrow and staged reminder jobs before taking advisory lock
    cancel_pending_jobs_tx(tx, "auto_release_escrow", &locked.id).await?;
    cancel_pending_jobs_tx(tx, "auto_release_reminder_24h", &locked.id).await?;
    cancel_pending_jobs_tx(tx, "auto_release_reminder_60h", &locked.id).await?;

    // 5. Prepare certificate code & append system message BEFORE taking audit advisory lock
    let verification_code = generate_verification_code(
        now.format("%Y").to_string().parse().unwrap_or(2026),
        &Uuid::new_v4().simple().to_string()[..8],
    );
    let cert_id = format!("cert_{}", &Uuid::new_v4().simple().to_string()[..8]);
    let skills_validated: Vec<String> = skills_vec.into_iter().take(3).collect();

    let conv_id_opt: Option<String> =
        sqlx::query_scalar("SELECT id FROM conversations WHERE contract_id = $1 LIMIT 1")
            .bind(&locked.id)
            .fetch_optional(&mut **tx)
            .await?;

    let mut release_msg_opt = None;
    let mut conv_id_out = String::new();
    if let Some(conv_id) = conv_id_opt {
        conv_id_out = conv_id.clone();
        let msg_id = format!("msg_{}", &Uuid::new_v4().simple().to_string()[..8]);
        let body = format!(
            "Proyek disetujui selesai! Dana Escrow cair ke {talent_name} (+75 EXP) dan Sertifikat {verification_code} terbit."
        );
        sqlx::query(
            "INSERT INTO chat_messages (id, conversation_id, sender_id, sender_name, body, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(&msg_id)
        .bind(&conv_id)
        .bind(&locked.employer_id)
        .bind(&business_name)
        .bind(&body)
        .bind(now)
        .execute(&mut **tx)
        .await?;

        sqlx::query(
            "UPDATE conversations SET last_message_preview = $1, last_message_at = $2 WHERE id = $3",
        )
        .bind(&body)
        .bind(now)
        .bind(&conv_id)
        .execute(&mut **tx)
        .await?;

        release_msg_opt = Some(ChatMessage {
            id: msg_id,
            conversation_id: conv_id,
            sender_id: locked.employer_id.clone(),
            sender_name: business_name.clone(),
            body,
            attachment_url: None,
            shared_contact_payload: None,
            read_at: None,
            created_at: now.to_rfc3339(),
        });
    }

    // 6. Write audit log at the tail of tx to minimize advisory lock hold duration
    let audit_receipt = append_audit_log(
        tx,
        AuditLogInput {
            actor_user_id,
            actor_role: Some(actor_role),
            entity_type: "escrow_contract",
            entity_id: &locked.id,
            action: "ESCROW_RELEASE",
            before_state: Some(json!({ "escrowStatus": locked.escrow_status })),
            after_state: json!({
                "escrowStatus": "released",
                "grossAmountMinor": locked.gross_amount_minor,
                "netTalentMinor": locked.net_talent_minor,
                "platformFeeMinor": locked.platform_fee_minor,
                "currency": locked.currency
            }),
        },
    )
    .await?;

    // 7. Mint VerifiableCertificate embedding the exact audit_hash
    sqlx::query(
        r#"
        INSERT INTO verifiable_certificates (
            id, verification_code, contract_id, talent_id, talent_name,
            employer_id, business_name, project_title, skills_validated, audit_hash, issued_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        "#,
    )
    .bind(&cert_id)
    .bind(&verification_code)
    .bind(&locked.id)
    .bind(&locked.talent_id)
    .bind(&talent_name)
    .bind(&locked.employer_id)
    .bind(&business_name)
    .bind(&locked.title)
    .bind(json!(&skills_validated))
    .bind(&audit_receipt.entry_hash)
    .bind(now)
    .execute(&mut **tx)
    .await?;

    let certificate = VerifiableCertificate {
        id: cert_id,
        verification_code: verification_code.clone(),
        contract_id: locked.id.clone(),
        talent_id: locked.talent_id.clone(),
        talent_name: talent_name.clone(),
        employer_id: locked.employer_id.clone(),
        business_name: business_name.clone(),
        project_title: locked.title.clone(),
        skills_validated,
        audit_hash: audit_receipt.entry_hash,
        issued_at: now.to_rfc3339(),
        revoked_at: None,
        revocation_reason: None,
    };

    Ok((
        certificate,
        badge,
        release_msg_opt,
        conv_id_out,
        queued_ledger_opt,
    ))
}

/// Processes a Midtrans or internal settlement for a `payment_intent` inside a transaction.
pub async fn settle_payment_intent_tx(
    tx: &mut Transaction<'_, Postgres>,
    order_id: &str,
    provider_tx_id: Option<&str>,
    payment_type: Option<&str>,
    va_numbers: Option<Value>,
) -> Result<(), AppError> {
    #[derive(FromRow)]
    struct IntentRow {
        id: String,
        user_id: String,
        purpose: String,
        reference_id: String,
        amount_minor: i64,
        currency: String,
        status: String,
        raw_metadata: Value,
    }

    let intent: IntentRow = sqlx::query_as(
        r#"
        SELECT id, user_id, purpose, reference_id, amount_minor, currency, status, raw_metadata
        FROM payment_intents WHERE id = $1 FOR UPDATE
        "#,
    )
    .bind(order_id)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or_else(|| AppError::not_found("Payment intent tidak ditemukan."))?;

    if intent.status == "settled" {
        return Ok(());
    }
    if intent.status != "pending" && intent.status != "captured" {
        return Err(AppError::conflict(format!(
            "Payment intent tidak dapat diselesaikan dari status '{}'.",
            intent.status
        )));
    }

    sqlx::query(
        r#"
        UPDATE payment_intents
        SET status = 'settled',
            provider_transaction_id = COALESCE($1, provider_transaction_id),
            payment_type = COALESCE($2, payment_type),
            va_numbers = COALESCE($3, va_numbers),
            updated_at = NOW()
        WHERE id = $4
        "#,
    )
    .bind(provider_tx_id)
    .bind(payment_type)
    .bind(va_numbers)
    .bind(&intent.id)
    .execute(&mut **tx)
    .await?;

    match intent.purpose.as_str() {
        "escrow_contract" => {
            let updated = sqlx::query(
                "UPDATE escrow_contracts SET escrow_status = 'funded', updated_at = NOW() WHERE id = $1 AND escrow_status = 'pending_funding'",
            )
            .bind(&intent.reference_id)
            .execute(&mut **tx)
            .await?;

            if updated.rows_affected() == 0 {
                let current: Option<String> =
                    sqlx::query_scalar("SELECT escrow_status FROM escrow_contracts WHERE id = $1")
                        .bind(&intent.reference_id)
                        .fetch_optional(&mut **tx)
                        .await?;
                match current.as_deref() {
                    // Replaying the same settlement is harmless.
                    Some("funded") => {}
                    Some(other) => {
                        return Err(AppError::conflict(format!(
                            "Dana Escrow tidak dapat diselesaikan karena kontrak berstatus '{}'.",
                            other
                        )));
                    }
                    None => {
                        return Err(AppError::not_found("Kontrak Escrow tidak ditemukan."));
                    }
                }
            } else {
                // Async settlement must also retire the payment-deadline job.
                cancel_pending_jobs_tx(tx, "expire_contract_payment", &intent.reference_id).await?;
            }
        }
        "escrow_opportunity" => {
            #[derive(FromRow)]
            struct OppLock {
                id: String,
                employer_id: String,
                title: String,
                opportunity_type: String,
                quota_total: i32,
                budget_minor: i64,
                status: String,
            }
            let opp: OppLock = sqlx::query_as(
                "SELECT id, employer_id, title, opportunity_type, quota_total, budget_minor, status FROM opportunities WHERE id = $1 FOR UPDATE",
            )
            .bind(&intent.reference_id)
            .fetch_one(&mut **tx)
            .await?;

            if opp.status == "pending_payment" {
                let cost = crate::domain::first_quest::get_opportunity_post_token_cost(
                    &opp.opportunity_type,
                    opp.quota_total,
                );
                let tier_label = crate::domain::first_quest::get_opportunity_post_tier_label(
                    &opp.opportunity_type,
                    opp.quota_total,
                );
                deduct_tokens_tx(
                    tx,
                    &opp.employer_id,
                    cost,
                    &format!("Posting {tier_label}: {}", opp.title),
                    &opp.id,
                    format!("Saldo Token tidak mencukupi. Dibutuhkan {cost} Token."),
                )
                .await?;

                let now = Utc::now();
                sqlx::query(
                    r#"
                    UPDATE opportunities
                    SET status = 'open',
                        escrow_funded_minor = $1,
                        escrow_payment_ref = $2,
                        escrow_paid_at = $3,
                        updated_at = $3
                    WHERE id = $4
                    "#,
                )
                .bind(
                    crate::domain::state_machine::total_escrow_required_minor(
                        opp.budget_minor,
                        opp.quota_total,
                    )
                    .ok_or_else(|| {
                        AppError::unprocessable(
                            "TOTAL_ESCROW_OVERFLOW",
                            "Nilai Escrow proyek terlalu besar.",
                        )
                    })?,
                )
                .bind(&intent.id)
                .bind(now)
                .bind(&opp.id)
                .execute(&mut **tx)
                .await?;

                // Schedule 7 business days (approx 9 calendar days / 216h) auto-refund check
                schedule_job_tx(
                    tx,
                    "auto_refund_open_project",
                    &opp.id,
                    now + Duration::days(9),
                )
                .await?;
            }
        }
        "token_pack" => {
            let tokens: i32 = intent
                .raw_metadata
                .get("tokens")
                .and_then(|v| v.as_i64())
                .unwrap_or(1) as i32;
            sqlx::query(
                "UPDATE employer_profiles SET token_balance = token_balance + $1 WHERE user_id = $2",
            )
            .bind(tokens)
            .bind(&intent.user_id)
            .execute(&mut **tx)
            .await?;

            let tl_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
            sqlx::query(
                "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, $3, $4, $5)",
            )
            .bind(&tl_id)
            .bind(&intent.user_id)
            .bind(tokens)
            .bind(format!("Token Pack Purchase (+{tokens})"))
            .bind(&intent.id)
            .execute(&mut **tx)
            .await?;
        }
        "subscription" => {
            let target_role = intent
                .raw_metadata
                .get("targetRole")
                .and_then(|v| v.as_str())
                .unwrap_or("talent");
            let period_end = Utc::now() + Duration::days(30);
            let sub_id = format!("sub_{}", &Uuid::new_v4().simple().to_string()[..8]);

            sqlx::query(
                r#"
                INSERT INTO subscriptions (id, user_id, plan_type, status, amount_minor, currency, current_period_end, provider_subscription_id)
                VALUES ($1, $2, $3, 'active', $4, $5, $6, $7)
                "#,
            )
            .bind(&sub_id)
            .bind(&intent.user_id)
            .bind(&intent.reference_id)
            .bind(intent.amount_minor)
            .bind(&intent.currency)
            .bind(period_end)
            .bind(&intent.id)
            .execute(&mut **tx)
            .await?;

            match intent.reference_id.as_str() {
                "talent_premium" => {
                    sqlx::query("UPDATE talent_profiles SET is_premium = true WHERE user_id = $1")
                        .bind(&intent.user_id)
                        .execute(&mut **tx)
                        .await?;
                }
                "employer_premium" => {
                    sqlx::query("UPDATE employer_profiles SET is_premium = true, premium_expires_at = $1, token_balance = token_balance + 5 WHERE user_id = $2")
                        .bind(period_end)
                        .bind(&intent.user_id)
                        .execute(&mut **tx)
                        .await?;

                    let tl_id = format!("tl_{}", &Uuid::new_v4().simple().to_string()[..8]);
                    sqlx::query(
                        "INSERT INTO token_ledger (id, employer_id, delta, reason, reference_id) VALUES ($1, $2, 5, 'Employer Premium Monthly Bonus Tokens', $3)",
                    )
                    .bind(&tl_id)
                    .bind(&intent.user_id)
                    .bind(&sub_id)
                    .execute(&mut **tx)
                    .await?;
                }
                "verification_badge" => {
                    if target_role == "talent" {
                        sqlx::query(
                            "UPDATE talent_profiles SET is_verified = true WHERE user_id = $1",
                        )
                        .bind(&intent.user_id)
                        .execute(&mut **tx)
                        .await?;
                    } else {
                        sqlx::query(
                            "UPDATE employer_profiles SET is_verified = true WHERE user_id = $1",
                        )
                        .bind(&intent.user_id)
                        .execute(&mut **tx)
                        .await?;
                    }
                }
                _ => {}
            }
        }
        _ => {}
    }

    append_audit_log(
        tx,
        AuditLogInput {
            actor_user_id: Some(&intent.user_id),
            actor_role: None,
            entity_type: "payment",
            entity_id: &intent.id,
            action: "PAYMENT_SETTLED",
            before_state: Some(json!({ "status": intent.status })),
            after_state: json!({
                "status": "settled",
                "purpose": intent.purpose,
                "referenceId": intent.reference_id,
                "amountMinor": intent.amount_minor
            }),
        },
    )
    .await?;

    Ok(())
}

// Keep unused-warning clean while keeping helper exports
#[allow(dead_code)]
fn _state_machine_smoke() {
    let _ = (
        calculate_escrow_breakdown(100),
        can_talent_submit_deliverable(EscrowStatus::Funded),
        can_employer_request_revision(EscrowStatus::DeliverableSubmitted),
        should_escalate_revision_to_dispute(2),
        can_file_dispute(EscrowStatus::Funded),
        can_cancel_opportunity_with_refund(OpportunityStatus::Open, 0),
        can_cancel_shortlist(
            crate::domain::state_machine::ApplicationStatus::Shortlisted,
            false,
        ),
        REVIEW_WINDOW_HOURS,
    );
}
