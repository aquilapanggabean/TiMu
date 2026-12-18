use aws_config::{BehaviorVersion, Region};
use aws_credential_types::{provider::ProvideCredentials, Credentials};
use aws_sigv4::{
    http_request::{sign, SignableBody, SignableRequest, SignatureLocation, SigningSettings},
    sign::v4,
};
use std::time::{Duration, SystemTime};
use url::{form_urlencoded, Url};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RdsIamTarget {
    pub base_url: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub region: String,
}

/// Returns `true` when RDS IAM database authentication should be used for `database_url`.
pub fn should_use_rds_iam_auth(database_url: &str) -> bool {
    if let Ok(raw) = std::env::var("RDS_IAM_AUTH") {
        let normalized = raw.trim().to_ascii_lowercase();
        if matches!(normalized.as_str(), "1" | "true" | "yes") {
            return true;
        }
        if matches!(normalized.as_str(), "0" | "false" | "no") {
            return false;
        }
    }

    let Ok(parsed) = Url::parse(database_url) else {
        return false;
    };

    let Some(host) = parsed.host_str() else {
        return false;
    };

    host.to_ascii_lowercase().ends_with(".rds.amazonaws.com")
        && parsed.password().unwrap_or("").is_empty()
}

/// Extracts hostname, port, username, and AWS region for generating RDS IAM DB tokens.
pub fn parse_rds_iam_target(database_url: &str, region: &str) -> Result<RdsIamTarget, String> {
    let parsed = Url::parse(database_url)
        .map_err(|e| format!("Invalid PostgreSQL URL for RDS IAM auth: {e}"))?;
    let host = parsed
        .host_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "DATABASE_URL missing hostname for RDS IAM auth".to_string())?
        .to_string();
    let port = parsed.port().unwrap_or(5432);
    let username = parsed.username().trim().to_string();
    if username.is_empty() {
        return Err("DATABASE_URL missing username for RDS IAM auth".to_string());
    }

    Ok(RdsIamTarget {
        base_url: database_url.to_string(),
        host,
        port,
        username,
        region: region.trim().to_string(),
    })
}

/// Signs an Amazon RDS/Aurora IAM database authentication token using SigV4 (`rds-db`).
pub fn sign_rds_iam_token_with_credentials(
    creds: &Credentials,
    hostname: &str,
    port: u16,
    username: &str,
    region: &str,
    now: SystemTime,
) -> Result<String, String> {
    let identity = creds.clone().into();
    let mut signing_settings = SigningSettings::default();
    signing_settings.expires_in = Some(Duration::from_secs(900));
    signing_settings.signature_location = SignatureLocation::QueryParams;

    let signing_params = v4::SigningParams::builder()
        .identity(&identity)
        .region(region)
        .name("rds-db")
        .time(now)
        .settings(signing_settings)
        .build()
        .map_err(|e| format!("Failed to build SigV4 signing params for RDS IAM: {e}"))?
        .into();

    let encoded_user: String = form_urlencoded::byte_serialize(username.as_bytes()).collect();
    let endpoint_url = format!("https://{hostname}:{port}/?Action=connect&DBUser={encoded_user}");
    let host_header = format!("{hostname}:{port}");

    let signable_request = SignableRequest::new(
        "GET",
        &endpoint_url,
        std::iter::once(("host", host_header.as_str())),
        SignableBody::Bytes(&[]),
    )
    .map_err(|e| format!("Failed to create signable request for RDS IAM: {e}"))?;

    let (signing_instructions, _signature) = sign(signable_request, &signing_params)
        .map_err(|e| format!("Failed to sign RDS IAM auth token: {e}"))?
        .into_parts();

    let mut request = http::Request::builder()
        .method("GET")
        .uri(&endpoint_url)
        .header("host", &host_header)
        .body(())
        .map_err(|e| format!("Failed to build HTTP request for RDS IAM token: {e}"))?;

    signing_instructions.apply_to_request_http1x(&mut request);

    let signed_uri = request.uri().to_string();
    let token = signed_uri
        .strip_prefix("https://")
        .ok_or_else(|| "Unexpected signed URI scheme for RDS IAM token".to_string())?;

    Ok(token.to_string())
}

/// Generates an RDS IAM auth token using the default AWS credential chain (IMDS, env, profile).
pub async fn generate_rds_iam_token(target: &RdsIamTarget) -> Result<String, String> {
    let shared = aws_config::defaults(BehaviorVersion::latest())
        .region(Region::new(target.region.clone()))
        .load()
        .await;
    let provider = shared
        .credentials_provider()
        .ok_or_else(|| "AWS credentials provider unavailable for RDS IAM auth".to_string())?;
    let creds = provider
        .provide_credentials()
        .await
        .map_err(|e| format!("Failed to load AWS credentials for RDS IAM auth: {e}"))?;

    sign_rds_iam_token_with_credentials(
        &creds,
        &target.host,
        target.port,
        &target.username,
        &target.region,
        SystemTime::now(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, UNIX_EPOCH};

    #[test]
    fn detects_passwordless_rds_urls_for_iam_auth() {
        assert!(should_use_rds_iam_auth(
            "postgresql://timu_app@timu-prod-aurora.cluster-c122wc8u65o6.ap-southeast-1.rds.amazonaws.com:5432/timu?sslmode=require"
        ));
        assert!(!should_use_rds_iam_auth(
            "postgresql://timu_app:static_secret@timu-prod-aurora.cluster-c122wc8u65o6.ap-southeast-1.rds.amazonaws.com:5432/timu?sslmode=require"
        ));
        assert!(!should_use_rds_iam_auth(
            "postgresql://neondb_owner:secret@ep-gentle-sky.ap-southeast-1.aws.neon.tech/timu?sslmode=require"
        ));
        assert!(!should_use_rds_iam_auth(
            "postgresql://postgres:postgres@127.0.0.1:5432/timu"
        ));
    }

    #[test]
    fn signs_rds_iam_token_with_expected_presigned_query_format() {
        let creds = Credentials::new(
            "AKIAIOSFODNN7EXAMPLE",
            "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
            Some("FwoGZXIvYXdzEBYaDExampleSessionToken".to_string()),
            None,
            "unit-test",
        );
        let host = "timu-prod-aurora.cluster-c122wc8u65o6.ap-southeast-1.rds.amazonaws.com";
        let now = UNIX_EPOCH + Duration::from_secs(1_760_000_000);

        let token = sign_rds_iam_token_with_credentials(
            &creds,
            host,
            5432,
            "timu_app",
            "ap-southeast-1",
            now,
        )
        .expect("token signing should succeed");

        assert!(token.starts_with(&format!("{host}:5432/?Action=connect&DBUser=timu_app&")));
        assert!(!token.starts_with("https://"));
        assert!(token.contains("X-Amz-Algorithm=AWS4-HMAC-SHA256"));
        assert!(token.contains("X-Amz-SignedHeaders=host"));
        assert!(token.contains("X-Amz-Security-Token="));
        assert!(token.contains("X-Amz-Signature="));
    }
}
