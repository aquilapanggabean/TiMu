use aws_config::Region;
use aws_credential_types::Credentials;
use aws_sdk_s3::config::{Builder as S3ConfigBuilder, RequestChecksumCalculation};
use aws_sdk_s3::presigning::PresigningConfig;
use aws_sdk_s3::Client;
use std::time::Duration;

use crate::config::AppConfig;
use crate::error::AppError;

pub const MAX_UPLOAD_BYTES: u64 = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES: &[&str] = &["image/jpeg", "image/png", "image/webp", "application/pdf"];

#[derive(Clone)]
pub struct S3Storage {
    client: Option<Client>,
    bucket: String,
}

impl S3Storage {
    pub async fn from_config_async(cfg: &AppConfig) -> Self {
        if cfg.aws_access_key_id.is_some() && cfg.aws_secret_access_key.is_some() {
            return Self::from_config(cfg);
        }

        if cfg.aws_endpoint_url_s3.is_none() && !cfg.s3_bucket_name.is_empty() {
            let shared = aws_config::defaults(aws_config::BehaviorVersion::latest())
                .region(Region::new(cfg.aws_region.clone()))
                .load()
                .await;
            let s3_cfg = aws_sdk_s3::config::Builder::from(&shared)
                .force_path_style(cfg.s3_force_path_style)
                .request_checksum_calculation(RequestChecksumCalculation::WhenRequired)
                .build();
            let client = Client::from_conf(s3_cfg);
            tracing::info!(
                bucket = %cfg.s3_bucket_name,
                region = %cfg.aws_region,
                "Initialized S3Storage using default AWS IAM credential chain"
            );
            return Self {
                client: Some(client),
                bucket: cfg.s3_bucket_name.clone(),
            };
        }

        tracing::warn!("S3 credentials not configured; presign endpoints will report unavailable");
        Self {
            client: None,
            bucket: cfg.s3_bucket_name.clone(),
        }
    }

    #[allow(dead_code)]
    pub fn from_config(cfg: &AppConfig) -> Self {
        let (Some(access_key), Some(secret_key)) = (
            cfg.aws_access_key_id.as_deref(),
            cfg.aws_secret_access_key.as_deref(),
        ) else {
            tracing::warn!(
                "S3 credentials not configured; presign endpoints will report unavailable"
            );
            return Self {
                client: None,
                bucket: cfg.s3_bucket_name.clone(),
            };
        };

        let creds = Credentials::new(access_key, secret_key, None, None, "timu-env");
        let mut builder = S3ConfigBuilder::new()
            .behavior_version(aws_sdk_s3::config::BehaviorVersion::latest())
            .region(Region::new(cfg.aws_region.clone()))
            .credentials_provider(creds)
            .force_path_style(cfg.s3_force_path_style)
            .request_checksum_calculation(RequestChecksumCalculation::WhenRequired);

        if let Some(endpoint) = cfg.aws_endpoint_url_s3.as_deref() {
            builder = builder.endpoint_url(endpoint);
        }

        let client = Client::from_conf(builder.build());
        Self {
            client: Some(client),
            bucket: cfg.s3_bucket_name.clone(),
        }
    }

    pub fn is_configured(&self) -> bool {
        self.client.is_some()
    }

    pub fn client(&self) -> Option<&Client> {
        self.client.as_ref()
    }

    /// Deletes all objects under a user prefix (e.g. `kyc/{user_id}/`) for UU PDP Right to Erasure.
    pub async fn delete_prefix(&self, prefix: &str) -> Result<u64, AppError> {
        let Some(client) = self.client.as_ref() else {
            return Ok(0);
        };
        let mut deleted = 0u64;
        let mut continuation: Option<String> = None;
        loop {
            let mut list_req = client.list_objects_v2().bucket(&self.bucket).prefix(prefix);
            if let Some(tok) = continuation.take() {
                list_req = list_req.continuation_token(tok);
            }
            let out = list_req
                .send()
                .await
                .map_err(|e| AppError::internal(format!("S3 list_objects_v2 error: {e}")))?;

            for obj in out.contents() {
                if let Some(key) = obj.key() {
                    client
                        .delete_object()
                        .bucket(&self.bucket)
                        .key(key)
                        .send()
                        .await
                        .map_err(|e| AppError::internal(format!("S3 delete_object error: {e}")))?;
                    deleted += 1;
                }
            }

            if out.is_truncated().unwrap_or(false) {
                continuation = out.next_continuation_token().map(str::to_string);
            } else {
                break;
            }
        }
        Ok(deleted)
    }

    pub fn validate_upload_request(
        &self,
        content_type: &str,
        content_length_bytes: u64,
    ) -> Result<(), AppError> {
        let ct = content_type.trim().to_lowercase();
        if !ALLOWED_MIME_TYPES.contains(&ct.as_str()) {
            return Err(AppError::bad_request(
                "Tipe berkas tidak diizinkan. Gunakan JPEG, PNG, WEBP, atau PDF.",
            ));
        }
        if content_length_bytes == 0 || content_length_bytes > MAX_UPLOAD_BYTES {
            return Err(AppError::bad_request(
                "Ukuran berkas harus antara 1 byte hingga 10 MB.",
            ));
        }
        Ok(())
    }

    pub async fn presign_put(
        &self,
        s3_key: &str,
        content_type: &str,
        content_length_bytes: u64,
        expires_in_secs: u64,
    ) -> Result<String, AppError> {
        let client = self
            .client
            .as_ref()
            .ok_or_else(|| AppError::internal("S3 object storage is not configured"))?;

        let presign_cfg = PresigningConfig::expires_in(Duration::from_secs(expires_in_secs))
            .map_err(|e| AppError::internal(format!("Presign config error: {e}")))?;

        let req = client
            .put_object()
            .bucket(&self.bucket)
            .key(s3_key)
            .content_type(content_type)
            .content_length(content_length_bytes as i64)
            .presigned(presign_cfg)
            .await
            .map_err(|e| AppError::internal(format!("S3 presign PUT error: {e}")))?;

        Ok(req.uri().to_string())
    }

    pub async fn presign_get(
        &self,
        s3_key: &str,
        expires_in_secs: u64,
    ) -> Result<String, AppError> {
        let client = self
            .client
            .as_ref()
            .ok_or_else(|| AppError::internal("S3 object storage is not configured"))?;

        let presign_cfg = PresigningConfig::expires_in(Duration::from_secs(expires_in_secs))
            .map_err(|e| AppError::internal(format!("Presign config error: {e}")))?;

        let req = client
            .get_object()
            .bucket(&self.bucket)
            .key(s3_key)
            .presigned(presign_cfg)
            .await
            .map_err(|e| AppError::internal(format!("S3 presign GET error: {e}")))?;

        Ok(req.uri().to_string())
    }

    pub async fn get_bytes(&self, s3_key: &str) -> Result<Vec<u8>, AppError> {
        let client = self
            .client
            .as_ref()
            .ok_or_else(|| AppError::internal("S3 object storage is not configured"))?;
        let out = client
            .get_object()
            .bucket(&self.bucket)
            .key(s3_key)
            .send()
            .await
            .map_err(|e| AppError::internal(format!("S3 get_object error: {e}")))?;
        let data = out
            .body
            .collect()
            .await
            .map_err(|e| AppError::internal(format!("S3 read body error: {e}")))?;
        Ok(data.into_bytes().to_vec())
    }

    pub async fn put_bytes(
        &self,
        s3_key: &str,
        content_type: &str,
        bytes: Vec<u8>,
    ) -> Result<(), AppError> {
        let client = self
            .client
            .as_ref()
            .ok_or_else(|| AppError::internal("S3 object storage is not configured"))?;
        client
            .put_object()
            .bucket(&self.bucket)
            .key(s3_key)
            .content_type(content_type)
            .body(bytes.into())
            .send()
            .await
            .map_err(|e| AppError::internal(format!("S3 put_object error: {e}")))?;
        Ok(())
    }
}
