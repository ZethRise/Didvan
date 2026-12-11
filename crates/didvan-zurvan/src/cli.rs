use std::path::Path;
use std::time::{Duration, Instant};

use didvan_shared::CliCommandOutput;
use thiserror::Error;
use tokio::process::Command;
use tokio::time::timeout;

#[derive(Debug, Error)]
pub enum CliError {
    #[error("failed to execute zurvan binary '{binary}': {source}")]
    Spawn {
        binary: String,
        #[source]
        source: std::io::Error,
    },
    #[error("zurvan command timed out after {secs}s")]
    Timeout { secs: u64 },
}

#[derive(Debug, Clone)]
pub struct ZurvanCli {
    binary_path: String,
    default_timeout: Duration,
}

impl ZurvanCli {
    pub fn new(binary_path: impl Into<String>) -> Self {
        Self {
            binary_path: binary_path.into(),
            default_timeout: Duration::from_secs(20),
        }
    }

    pub fn binary_path(&self) -> &str {
        &self.binary_path
    }

    pub fn is_available(&self) -> bool {
        let path = Path::new(&self.binary_path);
        if path.is_absolute() || self.binary_path.contains('/') {
            return path.exists();
        }
        std::env::var_os("PATH").is_some_and(|paths| {
            std::env::split_paths(&paths).any(|dir| dir.join(&self.binary_path).is_file())
        })
    }

    pub async fn run_args(&self, args: &[&str]) -> Result<CliCommandOutput, CliError> {
        let started = Instant::now();
        let fut = Command::new(&self.binary_path).args(args).output();
        let output = timeout(self.default_timeout, fut)
            .await
            .map_err(|_| CliError::Timeout {
                secs: self.default_timeout.as_secs(),
            })?
            .map_err(|source| CliError::Spawn {
                binary: self.binary_path.clone(),
                source,
            })?;

        let duration_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
        let exit_code = output.status.code().unwrap_or(-1);

        Ok(CliCommandOutput {
            success: output.status.success(),
            exit_code,
            stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
            duration_ms,
        })
    }

    pub async fn doctor(&self) -> Result<CliCommandOutput, CliError> {
        self.run_args(&["doctor"]).await
    }

    pub async fn keygen(&self) -> Result<CliCommandOutput, CliError> {
        self.run_args(&["keygen"]).await
    }

    pub async fn keygen_kind(&self, kind: &str) -> Result<CliCommandOutput, CliError> {
        let trimmed = kind.trim();
        if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("all") {
            self.run_args(&["keygen"]).await
        } else {
            self.run_args(&["keygen", trimmed]).await
        }
    }

    pub async fn check_config(&self, config_path: &str) -> Result<CliCommandOutput, CliError> {
        self.run_args(&["check", "-c", config_path, "--dump-redacted"])
            .await
    }

    pub async fn reality_check(&self, target: &str) -> Result<CliCommandOutput, CliError> {
        self.run_args(&["reality-check", target]).await
    }

    pub async fn compile_rules(
        &self,
        input_path: &str,
        output_path: &str,
    ) -> Result<CliCommandOutput, CliError> {
        self.run_args(&["compile-rules", "-i", input_path, "-o", output_path])
            .await
    }

    pub async fn convert_config(
        &self,
        input_path: &str,
        output_path: &str,
    ) -> Result<CliCommandOutput, CliError> {
        self.run_args(&["convert", "-i", input_path, "-o", output_path])
            .await
    }
}
