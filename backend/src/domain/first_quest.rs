use std::collections::HashSet;

pub const STARTER_EMPLOYER_TOKENS_DEFAULT: i32 = 5;
pub const UNLOCK_TALENT_TOKEN_COST: i32 = 1;
pub const POST_PROJECT_TOKEN_COST: i32 = 5;
pub const POST_TEAM_OR_HIRE_TOKEN_COST: i32 = 10;
pub const FIRST_QUEST_STEP_EXP: [i32; 5] = [17, 17, 17, 16, 33];
pub const PROFILE_COMPLETION_EXP_REWARD: i32 = 20;
pub const POST_PAYOUT_EXP_REWARD: i32 = 75;
pub const REVIEW_WINDOW_HOURS: i64 = 72;

#[derive(Debug, Clone, serde::Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TierInfo {
    pub level: i32,
    pub label_en: &'static str,
    pub label_id: &'static str,
    pub min_exp: i32,
    pub next_tier_exp: Option<i32>,
}

pub const TIER_THRESHOLDS: [TierInfo; 5] = [
    TierInfo {
        level: 0,
        label_en: "Starter Lv 0",
        label_id: "Pemula Lv 0",
        min_exp: 0,
        next_tier_exp: Some(100),
    },
    TierInfo {
        level: 1,
        label_en: "Rookie Lv 1",
        label_id: "Rookie Lv 1",
        min_exp: 100,
        next_tier_exp: Some(250),
    },
    TierInfo {
        level: 2,
        label_en: "Rising Lv 2",
        label_id: "Rising Lv 2",
        min_exp: 250,
        next_tier_exp: Some(500),
    },
    TierInfo {
        level: 3,
        label_en: "Proven Lv 3",
        label_id: "Proven Lv 3",
        min_exp: 500,
        next_tier_exp: Some(900),
    },
    TierInfo {
        level: 4,
        label_en: "Master Lv 4",
        label_id: "Master Lv 4",
        min_exp: 900,
        next_tier_exp: None,
    },
];

pub fn get_tier_from_exp(exp_points: i32) -> TierInfo {
    let safe = exp_points.max(0);
    let mut current = TIER_THRESHOLDS[0].clone();
    for tier in &TIER_THRESHOLDS {
        if safe >= tier.min_exp {
            current = tier.clone();
        }
    }
    current
}

pub fn validate_top_skills(skills: &[String]) -> Result<Vec<String>, String> {
    let mut seen = HashSet::new();
    let mut unique = Vec::new();
    for s in skills {
        let trimmed = s.trim();
        if !trimmed.is_empty() && seen.insert(trimmed.to_string()) {
            unique.push(trimmed.to_string());
        }
    }
    if unique.len() < 3 {
        return Err(format!(
            "Pilih minimal 3 keahlian utama ({}/3 terpilih).",
            unique.len()
        ));
    }
    if unique.len() > 10 {
        return Err(format!(
            "Maksimal 10 keahlian utama ({}/10 terpilih).",
            unique.len()
        ));
    }
    Ok(unique)
}

pub struct FirstQuestInput<'a> {
    pub full_name: &'a str,
    pub phone_private: &'a str,
    pub city: &'a str,
    pub timezone: &'a str,
    pub work_modes: &'a [String],
    pub category: &'a str,
    pub education_detail: &'a str,
    pub has_no_formal_experience: bool,
    pub experience_summary: &'a str,
    pub career_field: &'a str,
    pub top_skills: &'a [String],
    pub interests: &'a [String],
}

pub fn evaluate_first_quest_steps(draft: &FirstQuestInput<'_>) -> [bool; 5] {
    let step1 = draft.full_name.trim().chars().count() >= 2
        && draft.phone_private.trim().chars().count() >= 6
        && draft.city.trim().chars().count() >= 2
        && draft.timezone.trim().chars().count() >= 3
        && !draft.work_modes.is_empty();

    let step2 = draft.category.trim().chars().count() >= 2
        && draft.education_detail.trim().chars().count() >= 3;

    let step3 =
        draft.has_no_formal_experience || draft.experience_summary.trim().chars().count() >= 10;

    let step4 = draft.career_field.trim().chars().count() >= 2;

    let step5 = validate_top_skills(draft.top_skills).is_ok() && !draft.interests.is_empty();

    [step1, step2, step3, step4, step5]
}

pub fn calculate_first_quest_exp(steps: [bool; 5]) -> i32 {
    steps
        .iter()
        .enumerate()
        .filter_map(|(i, done)| {
            if *done {
                Some(FIRST_QUEST_STEP_EXP[i])
            } else {
                None
            }
        })
        .sum()
}

pub fn compute_profile_completeness(
    full_name: &str,
    education_detail: &str,
    experience_summary: &str,
    top_skills: &[String],
    interests: &[String],
    career_field: &str,
) -> bool {
    full_name.trim().chars().count() >= 2
        && education_detail.trim().chars().count() >= 3
        && experience_summary.trim().chars().count() >= 10
        && top_skills.len() >= 3
        && !interests.is_empty()
        && career_field.trim().chars().count() >= 2
}

pub fn get_opportunity_post_token_cost(opportunity_type: &str, quota_total: i32) -> i32 {
    let quota = quota_total.max(1);
    if opportunity_type == "part_time" || opportunity_type == "full_time" || quota > 1 {
        POST_TEAM_OR_HIRE_TOKEN_COST
    } else {
        POST_PROJECT_TOKEN_COST
    }
}

pub fn get_opportunity_post_tier_label(opportunity_type: &str, quota_total: i32) -> String {
    let quota = quota_total.max(1);
    if opportunity_type == "full_time" {
        "Lowongan Full-Time".to_string()
    } else if opportunity_type == "part_time" {
        "Lowongan Part-Time".to_string()
    } else if quota > 1 {
        format!("Proyek Tim ({quota} Orang)")
    } else {
        "Proyek Satuan (1 Orang)".to_string()
    }
}

/// Active application quota per tier in Release 1.0 strict mode.
/// Lv 0: 2, Lv 1: 3, Lv 2: 5, Lv 3: 10, Lv 4: unlimited.
pub fn max_active_applications_for_tier(tier_level: i32) -> Option<usize> {
    match tier_level {
        0 => Some(2),
        1 => Some(3),
        2 => Some(5),
        3 => Some(10),
        _ => None,
    }
}

/// In Release 1.0 strict mode, budgets > Rp500.000 (or equivalent) require Tier >= 2 (Rising Lv 2+).
pub fn can_apply_to_budget_for_tier(tier_level: i32, currency: &str, budget_minor: i64) -> bool {
    let limit_minor = match currency.trim().to_ascii_uppercase().as_str() {
        "IDR" => 500_000,
        "USD" => 3_200,
        "EUR" => 2_900,
        "GBP" => 2_500,
        "SGD" => 4_200,
        _ => return false,
    };
    if budget_minor > limit_minor {
        tier_level >= 2
    } else {
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_first_quest_exp_sum_and_tier_promotion() {
        let total = calculate_first_quest_exp([true, true, true, true, true]);
        assert_eq!(total, 100);
        let tier = get_tier_from_exp(total);
        assert_eq!(tier.level, 1);
        assert_eq!(get_tier_from_exp(250).level, 2);
        assert_eq!(get_tier_from_exp(500).level, 3);
        assert_eq!(get_tier_from_exp(900).level, 4);
    }

    #[test]
    fn test_token_costs_and_tier_quotas() {
        assert_eq!(get_opportunity_post_token_cost("escrow_gig", 1), 5);
        assert_eq!(get_opportunity_post_token_cost("escrow_gig", 3), 10);
        assert_eq!(get_opportunity_post_token_cost("part_time", 1), 10);
        assert_eq!(get_opportunity_post_token_cost("full_time", 1), 10);
        assert_eq!(max_active_applications_for_tier(0), Some(2));
        assert_eq!(max_active_applications_for_tier(2), Some(5));
        assert_eq!(max_active_applications_for_tier(4), None);
        assert!(!can_apply_to_budget_for_tier(1, "IDR", 600_000));
        assert!(can_apply_to_budget_for_tier(2, "IDR", 600_000));
        assert!(!can_apply_to_budget_for_tier(1, "USD", 5_000));
        assert!(can_apply_to_budget_for_tier(2, "USD", 5_000));
        assert!(!can_apply_to_budget_for_tier(1, "EUR", 3_500));
        assert!(!can_apply_to_budget_for_tier(1, "GBP", 3_000));
        assert!(!can_apply_to_budget_for_tier(1, "SGD", 5_000));
        assert!(can_apply_to_budget_for_tier(1, "USD", 2_500));
        assert!(!can_apply_to_budget_for_tier(4, "XYZ", 100));
    }
}
