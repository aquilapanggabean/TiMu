use crate::presentation::dto::{BlindTalentCardData, TalentPublicProfile, TalentRevealedIdentity};

#[derive(Debug, Clone)]
pub struct CandidateRecord {
    pub public_profile: TalentPublicProfile,
    pub full_name: String,
    pub avatar_url: String,
    pub headline: String,
}

/// Server-enforced Blind Discovery sanitizer.
/// Guarantees `revealed_identity` and `conversation_id` are NEVER present on locked cards.
pub fn build_blind_talent_card(
    candidate: &CandidateRecord,
    is_unlocked: bool,
    distance_km: Option<f64>,
    timezone_overlap_hours: Option<f64>,
    conversation_id: Option<String>,
) -> BlindTalentCardData {
    if !is_unlocked {
        let mut sanitized = candidate.public_profile.clone();
        sanitized.linkedin_url.clear();
        sanitized.lat = 0.0;
        sanitized.lng = 0.0;
        return BlindTalentCardData {
            talent: sanitized,
            is_unlocked: false,
            revealed_identity: None,
            distance_km,
            timezone_overlap_hours,
            conversation_id: None,
            match_score: None,
            is_rookie_spotlight: None,
        };
    }

    BlindTalentCardData {
        talent: candidate.public_profile.clone(),
        is_unlocked: true,
        revealed_identity: Some(TalentRevealedIdentity {
            user_id: candidate.public_profile.user_id.clone(),
            full_name: candidate.full_name.clone(),
            avatar_url: candidate.avatar_url.clone(),
            headline: candidate.headline.clone(),
        }),
        distance_km,
        timezone_overlap_hours,
        conversation_id,
        match_score: None,
        is_rookie_spotlight: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_locked_card_strips_identity() {
        let rec = CandidateRecord {
            public_profile: TalentPublicProfile {
                user_id: "cand_1".to_string(),
                candidate_code: "TM-4082".to_string(),
                category: "Mahasiswa".to_string(),
                education_detail: "Unpad".to_string(),
                experience_summary: "Desain".to_string(),
                has_no_formal_experience: false,
                career_field: "Desain Grafis & Feed Medsos".to_string(),
                interests: vec!["UMKM Kuliner & F&B".to_string()],
                top_skills: vec!["Canva".to_string()],
                work_modes: vec!["remote".to_string()],
                bootcamp_history: String::new(),
                portfolio_url: "https://example.com".to_string(),
                linkedin_url: "https://linkedin.com/in/nadia-kusuma".to_string(),
                city: "Bandung".to_string(),
                country_code: "ID".to_string(),
                lat: -6.9,
                lng: 107.6,
                timezone: "UTC+7".to_string(),
                exp_points: 260,
                tier_level: 2,
                first_quest_completed: true,
                profile_completion_exp_awarded: Some(false),
                is_verified: true,
                is_premium: false,
                open_to_work: true,
                completed_gigs_count: 3,
                avatar_palette: "#5E7413".to_string(),
                last_active_at: None,
            },
            full_name: "Nadia Kusuma".to_string(),
            avatar_url: "https://cdn.example.com/a.png".to_string(),
            headline: "Desainer".to_string(),
        };

        let locked = build_blind_talent_card(
            &rec,
            false,
            Some(1.2),
            Some(8.0),
            Some("conv_1".to_string()),
        );
        assert!(!locked.is_unlocked);
        assert!(locked.revealed_identity.is_none());
        assert!(locked.conversation_id.is_none());
        assert!(locked.talent.linkedin_url.is_empty());
        assert_eq!(locked.talent.lat, 0.0);
        assert_eq!(locked.talent.lng, 0.0);

        let unlocked =
            build_blind_talent_card(&rec, true, Some(1.2), Some(8.0), Some("conv_1".to_string()));
        assert!(unlocked.is_unlocked);
        assert_eq!(
            unlocked.revealed_identity.unwrap().full_name,
            "Nadia Kusuma"
        );
        assert_eq!(unlocked.conversation_id.as_deref(), Some("conv_1"));
    }
}
