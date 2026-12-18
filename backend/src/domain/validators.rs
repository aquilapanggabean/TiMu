use url::Url;

pub fn is_safe_external_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return true;
    }
    match Url::parse(trimmed) {
        Ok(parsed) => matches!(parsed.scheme(), "http" | "https"),
        Err(_) => false,
    }
}

pub fn sanitize_session_key(raw: &str) -> String {
    let filtered: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(64)
        .collect();
    if filtered.is_empty() {
        "demo_default".to_string()
    } else {
        filtered
    }
}

pub fn generate_verification_code(year: i32, unique_seed: &str) -> String {
    let cleaned: String = unique_seed
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect();
    let padded = format!("{cleaned}X9K2M7");
    let suffix: String = padded.chars().take(6).collect();
    format!("TIMU-{year}-{suffix}")
}

pub fn is_valid_verification_code(code: &str) -> bool {
    let parts: Vec<&str> = code.trim().split('-').collect();
    if parts.len() != 3 {
        return false;
    }
    parts[0] == "TIMU"
        && parts[1].len() == 4
        && parts[1].chars().all(|c| c.is_ascii_digit())
        && parts[2].len() == 6
        && parts[2].chars().all(|c| c.is_ascii_alphanumeric())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_url_safety() {
        assert!(is_safe_external_url(""));
        assert!(is_safe_external_url(
            "https://portfolio.example.com/tm-1024"
        ));
        assert!(is_safe_external_url("http://localhost:3000"));
        assert!(!is_safe_external_url("javascript:alert(1)"));
        assert!(!is_safe_external_url(
            "data:text/html,<script>alert(1)</script>"
        ));
        assert!(!is_safe_external_url("file:///etc/passwd"));
    }

    #[test]
    fn test_session_sanitization_and_certificate_code() {
        assert_eq!(sanitize_session_key("sess_abc-123!@#"), "sess_abc-123");
        assert_eq!(sanitize_session_key("$$$"), "demo_default");
        let code = generate_verification_code(2026, "a84k2p99");
        assert_eq!(code, "TIMU-2026-A84K2P");
        assert!(is_valid_verification_code(&code));
        assert!(!is_valid_verification_code("TIMU-2026-BAD"));
    }
}
