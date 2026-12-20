use crate::presentation::dto::BlindTalentCardData;

pub fn get_career_group_for_field(field: &str) -> &'static str {
    let normalized = field.trim().to_lowercase();
    if normalized.is_empty() {
        return "Art, Desain & Kreatif";
    }
    match normalized.as_str() {
        "it & digital" => return "IT, Web & Digital",
        "art, desain & kreatif" => return "Art, Desain & Kreatif",
        "pemasaran & media sosial" | "penulisan & konten" => return "Marketing & Media Sosial",
        "hospitality & f&b" | "operasional & event" => return "Hospitality, F&B & Event",
        "administrasi & keuangan" => return "Bisnis, Administrasi & Keuangan",
        _ => {}
    }

    let groups: &[(&str, &[&str])] = &[
        (
            "IT, Web & Digital",
            &[
                "UI/UX & Product Design",
                "Frontend / Backend / Full-Stack Developer",
                "Mobile App Developer",
                "Pembuatan Website UMKM / WordPress",
                "IT Support & Troubleshooting",
                "Data Entry & Analyst",
            ],
        ),
        (
            "Art, Desain & Kreatif",
            &[
                "Desain Grafis & Feed Medsos",
                "Ilustrator",
                "Video Editor (Reels/TikTok/YouTube)",
                "Fotografer Produk",
                "Motion Graphics",
                "Branding & Logo Design",
            ],
        ),
        (
            "Marketing & Media Sosial",
            &[
                "Social Media Manager",
                "Content Creator / KOL",
                "Copywriter & Penulis Artikel",
                "Digital Ads Specialist (Meta/TikTok Ads)",
                "Admin Marketplace (Shopee/Tokopedia)",
                "Live Host / Presenter",
            ],
        ),
        (
            "Hospitality, F&B & Event",
            &[
                "Barista",
                "Waitstaff / Crew F&B",
                "Event Crew / Usher",
                "MC / Moderator",
                "Resepsionis & Customer Service",
                "Kitchen Helper / Baker",
            ],
        ),
        (
            "Bisnis, Administrasi & Keuangan",
            &[
                "Admin Operasional",
                "Pembukuan & Akuntansi UMKM",
                "Virtual Assistant",
                "Sales & Business Development",
                "Kasir / Store Crew",
            ],
        ),
        (
            "Pendidikan & Jasa Umum",
            &[
                "Tutor / Pengajar Les",
                "Penerjemah (Translator)",
                "MC / Voice Over",
                "Kurir / Logistik Lokal",
            ],
        ),
    ];

    for (group, roles) in groups {
        if group.to_lowercase() == normalized
            || roles.iter().any(|r| r.to_lowercase() == normalized)
        {
            return group;
        }
    }

    if [
        "barista",
        "waitstaff",
        "chef",
        "baker",
        "kitchen",
        "event",
        "usher",
        "f&b",
        "kafe",
        "kopi",
        "hotel",
        "resepsionis",
    ]
    .iter()
    .any(|kw| normalized.contains(kw))
    {
        return "Hospitality, F&B & Event";
    }
    if [
        "dev",
        "web",
        "mobile",
        "ui/ux",
        "ux",
        "frontend",
        "backend",
        "fullstack",
        "it ",
        "software",
        "data",
        "wordpress",
        "programmer",
    ]
    .iter()
    .any(|kw| normalized.contains(kw))
    {
        return "IT, Web & Digital";
    }
    if [
        "desain", "design", "grafis", "ilustra", "video", "foto", "motion", "logo", "brand",
        "kreatif", "editor",
    ]
    .iter()
    .any(|kw| normalized.contains(kw))
    {
        return "Art, Desain & Kreatif";
    }
    if [
        "market",
        "sosial",
        "medsos",
        "konten",
        "content",
        "copywrit",
        "ads",
        "iklan",
        "shopee",
        "tokopedia",
        "kol",
        "live host",
        "tiktok",
        "ig",
    ]
    .iter()
    .any(|kw| normalized.contains(kw))
    {
        return "Marketing & Media Sosial";
    }
    if [
        "admin",
        "akuntansi",
        "pembukuan",
        "keuangan",
        "kasir",
        "sales",
        "bisnis",
        "virtual assistant",
        "operasional",
        "finance",
    ]
    .iter()
    .any(|kw| normalized.contains(kw))
    {
        return "Bisnis, Administrasi & Keuangan";
    }
    if [
        "tutor", "les", "ajar", "guru", "terjemah", "translat", "voice", "kurir", "logistik", "mc",
    ]
    .iter()
    .any(|kw| normalized.contains(kw))
    {
        return "Pendidikan & Jasa Umum";
    }

    ""
}

pub fn calculate_talent_weighted_score(
    card: &BlindTalentCardData,
    preferred_field: Option<&str>,
    target_skills: &[String],
) -> i32 {
    let t = &card.talent;
    let mut score: i32 = 20;

    if let Some(pref) = preferred_field.map(str::trim).filter(|s| !s.is_empty()) {
        if !pref.eq_ignore_ascii_case("all") {
            let exact_match = t.career_field.eq_ignore_ascii_case(pref);
            let talent_group = get_career_group_for_field(&t.career_field);
            let pref_group = get_career_group_for_field(pref);
            if exact_match {
                score += 24;
            } else if !talent_group.is_empty() && talent_group == pref_group {
                score += 20;
            }
        } else {
            score += 18;
        }
    } else {
        score += 18;
    }

    let targets: Vec<String> = target_skills.iter().map(|s| s.to_lowercase()).collect();
    if !targets.is_empty() {
        let matched = t
            .top_skills
            .iter()
            .filter(|sk| {
                let low = sk.to_lowercase();
                targets
                    .iter()
                    .any(|tg| low.contains(tg) || tg.contains(&low))
            })
            .count() as i32;
        score += (matched * 6).min(16);
    } else {
        score += ((t.top_skills.len() as i32) * 5).min(16);
    }

    score += (t.tier_level * 4).min(12);
    score += (t.exp_points / 45).min(10);

    if t.is_verified {
        score += 8;
    }
    if t.first_quest_completed {
        score += 5;
    }
    if t.is_premium {
        score += 3;
    }

    score.clamp(50, 99)
}

pub fn rank_talents_with_rookie_rotation(
    cards: Vec<BlindTalentCardData>,
    preferred_field: Option<&str>,
    target_skills: &[String],
) -> Vec<BlindTalentCardData> {
    if cards.len() <= 1 {
        return cards
            .into_iter()
            .map(|mut c| {
                c.match_score = Some(calculate_talent_weighted_score(
                    &c,
                    preferred_field,
                    target_skills,
                ));
                c.is_rookie_spotlight =
                    Some(c.talent.tier_level <= 1 || c.talent.completed_gigs_count <= 1);
                c
            })
            .collect();
    }

    let mut established = Vec::new();
    let mut rookies = Vec::new();

    for mut c in cards {
        let score = calculate_talent_weighted_score(&c, preferred_field, target_skills);
        let is_rookie = c.talent.tier_level <= 1 || c.talent.completed_gigs_count <= 1;
        c.match_score = Some(score);
        c.is_rookie_spotlight = Some(false);
        if is_rookie {
            rookies.push((score, c));
        } else {
            established.push((score, c));
        }
    }

    established.sort_by_key(|a| std::cmp::Reverse(a.0));
    rookies.sort_by_key(|a| std::cmp::Reverse(a.0));

    if established.is_empty() || rookies.is_empty() {
        let mut combined: Vec<(i32, bool, BlindTalentCardData)> = established
            .into_iter()
            .map(|(s, c)| (s, false, c))
            .chain(rookies.into_iter().map(|(s, c)| (s, true, c)))
            .collect();
        combined.sort_by_key(|a| std::cmp::Reverse(a.0));
        return combined
            .into_iter()
            .map(|(_, is_rookie, mut c)| {
                c.is_rookie_spotlight = Some(is_rookie);
                c
            })
            .collect();
    }

    let mut result = Vec::with_capacity(established.len() + rookies.len());
    let mut e_idx = 0;
    let mut r_idx = 0;

    while e_idx < established.len() || r_idx < rookies.len() {
        let pos = result.len();
        let is_rookie_slot = (pos == 1 || (pos > 1 && pos % 4 == 0)) && r_idx < rookies.len();
        if is_rookie_slot {
            let mut card = rookies[r_idx].1.clone();
            card.is_rookie_spotlight = Some(true);
            result.push(card);
            r_idx += 1;
        } else if e_idx < established.len() {
            result.push(established[e_idx].1.clone());
            e_idx += 1;
        } else if r_idx < rookies.len() {
            let mut card = rookies[r_idx].1.clone();
            card.is_rookie_spotlight = Some(true);
            result.push(card);
            r_idx += 1;
        }
    }

    result
}

pub fn calculate_distance_km(lat1: f64, lng1: f64, lat2: f64, lng2: f64) -> f64 {
    let r = 6371.0_f64;
    let d_lat = (lat2 - lat1).to_radians();
    let d_lng = (lng2 - lng1).to_radians();
    let a = (d_lat / 2.0).sin().powi(2)
        + lat1.to_radians().cos() * lat2.to_radians().cos() * (d_lng / 2.0).sin().powi(2);
    let c = 2.0 * a.sqrt().atan2((1.0 - a).sqrt());
    (r * c * 10.0).round() / 10.0
}

pub fn parse_utc_offset_hours(tz: &str) -> f64 {
    let upper = tz.trim().to_uppercase();
    if let Some(pos) = upper.find("UTC") {
        let rest = &upper[pos + 3..];
        let num_str: String = rest
            .chars()
            .take_while(|c| *c == '+' || *c == '-' || *c == '.' || c.is_ascii_digit())
            .collect();
        if let Ok(parsed) = num_str.parse::<f64>() {
            return parsed;
        }
    }
    0.0
}

pub fn calculate_timezone_overlap_hours(tz_a: &str, tz_b: &str) -> f64 {
    let diff = (parse_utc_offset_hours(tz_a) - parse_utc_offset_hours(tz_b)).abs();
    let overlap = (8.0 - diff).clamp(0.0, 8.0);
    (overlap * 10.0).round() / 10.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::presentation::dto::TalentPublicProfile;

    fn make_card(id: &str, tier: i32, exp: i32, gigs: i32, field: &str) -> BlindTalentCardData {
        BlindTalentCardData {
            talent: TalentPublicProfile {
                user_id: id.to_string(),
                candidate_code: format!("TM-{id}"),
                category: "Mahasiswa".to_string(),
                education_detail: "ITB".to_string(),
                experience_summary: "Summary".to_string(),
                has_no_formal_experience: false,
                career_field: field.to_string(),
                interests: vec!["UMKM".to_string()],
                top_skills: vec![
                    "Canva".to_string(),
                    "Copywriting".to_string(),
                    "Figma".to_string(),
                ],
                work_modes: vec!["remote".to_string()],
                bootcamp_history: String::new(),
                portfolio_url: String::new(),
                linkedin_url: String::new(),
                city: "Bandung".to_string(),
                country_code: "ID".to_string(),
                lat: -6.9175,
                lng: 107.6191,
                timezone: "UTC+7".to_string(),
                exp_points: exp,
                tier_level: tier,
                first_quest_completed: true,
                profile_completion_exp_awarded: Some(false),
                is_verified: true,
                is_premium: false,
                open_to_work: true,
                completed_gigs_count: gigs,
                avatar_palette: "#4F46E5".to_string(),
                last_active_at: None,
            },
            is_unlocked: false,
            revealed_identity: None,
            distance_km: None,
            timezone_overlap_hours: None,
            conversation_id: None,
            match_score: None,
            is_rookie_spotlight: None,
        }
    }

    #[test]
    fn test_rookie_rotation_slot_2_and_every_4th() {
        let cards = vec![
            make_card("e1", 3, 550, 5, "Desain Grafis & Feed Medsos"),
            make_card("e2", 2, 340, 4, "Desain Grafis & Feed Medsos"),
            make_card("e3", 2, 260, 3, "Desain Grafis & Feed Medsos"),
            make_card("e4", 3, 600, 6, "Desain Grafis & Feed Medsos"),
            make_card("r1", 1, 115, 1, "Social Media Manager"),
            make_card("r2", 1, 100, 0, "Barista"),
        ];
        let ranked = rank_talents_with_rookie_rotation(cards, None, &[]);
        assert_eq!(ranked.len(), 6);
        assert_eq!(ranked[1].is_rookie_spotlight, Some(true));
        assert_eq!(ranked[4].is_rookie_spotlight, Some(true));
    }

    #[test]
    fn test_distance_and_timezone_overlap() {
        let d = calculate_distance_km(-6.9175, 107.6191, -6.2088, 106.8456);
        assert!(d > 100.0 && d < 140.0);
        assert_eq!(calculate_timezone_overlap_hours("UTC+7", "UTC+7"), 8.0);
        assert_eq!(calculate_timezone_overlap_hours("UTC+7", "UTC+9"), 6.0);
    }
}
