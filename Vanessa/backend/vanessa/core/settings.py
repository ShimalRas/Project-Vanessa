from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlparse

import yaml
from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from vanessa.core.errors import ConfigurationError


def read_yaml(path: Path) -> dict[str, Any]:
    try:
        result = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise ConfigurationError(f"Cannot read YAML configuration: {path}") from exc
    if not isinstance(result, dict):
        raise ConfigurationError(f"Configuration must be a YAML mapping: {path}")
    return result


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="VANESSA_", extra="forbid", validate_assignment=True
    )

    home: Path = Field(default_factory=Path.cwd)
    database_path: Path = Path("data/vanessa.sqlite3")
    persona_path: Path = Path("config/persona.yaml")
    inference_mode: Literal["local-only"] = "local-only"
    provider: Literal["ollama"] = "ollama"
    cloud_enabled: bool = False
    ollama_url: str = "http://127.0.0.1:11434"
    model: str = Field(default="qwen3:4b-instruct", min_length=1, max_length=200)
    request_timeout: float = Field(default=180, gt=0, le=900)
    history_turns: int = Field(default=12, ge=0, le=100)
    max_input_chars: int = Field(default=12000, ge=1, le=100000)
    max_context_chars: int = Field(default=24000, ge=100, le=200000)
    num_ctx: int = Field(default=8192, ge=512, le=131072)
    performance_profile: Literal["eco", "balanced", "advanced", "extended"] = "balanced"
    keep_alive_seconds: int = Field(default=300, ge=0, le=86400)
    num_predict: int = Field(default=768, ge=1, le=8192)
    temperature: float = Field(default=0.7, ge=0, le=2)
    api_token: SecretStr | None = None
    automatic_memory_candidates: bool = False
    memory_retrieval_enabled: bool = True
    memory_token_budget: int = Field(default=768, ge=0, le=8192)
    memory_max_results: int = Field(default=5, ge=1, le=20)
    tools_enabled: bool = True
    workspaces: dict[str, Path] = Field(default_factory=dict)
    application_allowlist: dict[str, Path] = Field(default_factory=dict)
    discover_vscode: bool = True
    browser_allowlist: dict[str, Path] = Field(default_factory=dict)
    allow_default_browser: bool = False
    default_browser: str = "default"
    website_aliases: dict[str, str] = Field(
        default_factory=lambda: {
            "youtube": "https://www.youtube.com/",
            "google": "https://www.google.com/",
            "github": "https://github.com/",
            "gmail": "https://mail.google.com/",
            "spotify": "https://open.spotify.com/",
        }
    )
    automatic_tools: list[
        Literal[
            "open_application", "open_browser", "open_website", "web_search", "open_approved_folder"
        ]
    ] = Field(default_factory=list)

    git_executable: Path | None = None
    tool_timeout_seconds: float = Field(default=8, gt=0, le=30)
    tool_request_timeout_seconds: float = Field(default=90, ge=1, le=300)
    tool_max_iterations: int = Field(default=3, ge=1, le=5)
    tool_max_calls: int = Field(default=6, ge=1, le=10)
    tool_max_file_bytes: int = Field(default=262144, ge=1024, le=1048576)
    tool_max_output_chars: int = Field(default=8000, ge=1024, le=16000)
    tool_max_scan_entries: int = Field(default=5000, ge=10, le=50000)
    tool_excluded_patterns: list[str] = Field(default_factory=list)

    @model_validator(mode="before")
    @classmethod
    def selected_profile_context(cls, values):
        if isinstance(values, dict) and "num_ctx" not in values and "performance_profile" in values:
            from vanessa.core.budget import PROFILES

            profile = values["performance_profile"]
            if isinstance(profile, str) and profile in PROFILES:
                values = {**values, "num_ctx": PROFILES[profile]}
        return values

    @field_validator("cloud_enabled")
    @classmethod
    def cloud_disabled(cls, value: bool) -> bool:
        if value:
            raise ValueError("Cloud inference is not supported in initial development releases")
        return value

    def provider_status(self) -> dict[str, str | bool]:
        """Configured policy, available without network access or inference."""
        return {
            "mode": self.inference_mode,
            "provider": self.provider,
            "model": self.model,
            "endpoint": self.ollama_url,
            "cloud_enabled": False,
            "automatic_fallback": False,
            "storage": "local-sqlite",
        }

    @field_validator("ollama_url")
    @classmethod
    def loopback_only(cls, value: str) -> str:
        parsed = urlparse(value)
        if (
            parsed.scheme != "http"
            or parsed.hostname not in {"localhost", "127.0.0.1", "::1"}
            or parsed.username
            or parsed.password
            or parsed.query
            or parsed.fragment
            or parsed.path not in {"", "/"}
        ):
            raise ValueError("Vanessa requires an HTTP loopback Ollama URL without credentials")
        try:
            _ = parsed.port
        except ValueError as exc:
            raise ValueError("Invalid Ollama port") from exc
        return value.rstrip("/")

    @property
    def db_path(self) -> Path:
        return (self.home / self.database_path).resolve()


def load_settings(home: Path | None = None) -> Settings:
    import os

    root = (home or Path(os.environ.get("VANESSA_HOME", Path.cwd()))).resolve()
    config = root / "config/settings.yaml"
    values = read_yaml(config) if config.exists() else {}
    from vanessa.core.preferences import CONVERSATION_KEYS, read_overrides

    try:
        values.update(read_overrides(root / "config/desktop-settings.yaml", CONVERSATION_KEYS))
        values.update(read_overrides(root / "config/intelligence-settings.yaml", {"model"}))
        performance = read_overrides(
            root / "config/performance-settings.yaml", {"performance_profile", "keep_alive_seconds"}
        )
        if performance:
            from vanessa.core.budget import PROFILES

            values.update(performance)
            profile = performance.get("performance_profile", "balanced")
            if not isinstance(profile, str) or profile not in PROFILES:
                raise ValueError("Unknown performance profile")
            values["num_ctx"] = PROFILES[profile]
    except ValueError as exc:
        raise ConfigurationError("Invalid desktop preference configuration.") from exc

    # Use YAML as a lower-priority source; BaseSettings normally puts
    # constructor arguments above the environment, which is inappropriate here.
    class FileSettings(Settings):
        @classmethod
        def settings_customise_sources(
            cls, settings_cls, init_settings, env_settings, dotenv_settings, file_secret_settings
        ):
            return (
                init_settings,
                env_settings,
                dotenv_settings,
                lambda: values,
            )

    try:
        settings = FileSettings(home=root, _env_file=root / ".env", _env_file_encoding="utf-8")
        if os.environ.get("VANESSA_PERFORMANCE_PROFILE") and not os.environ.get("VANESSA_NUM_CTX"):
            from vanessa.core.budget import PROFILES

            settings.num_ctx = PROFILES[settings.performance_profile]
        if settings.max_input_chars > settings.max_context_chars:
            raise ConfigurationError("max_input_chars cannot exceed max_context_chars")
        return settings
    except ValueError as exc:
        # Validation errors can echo secrets from configuration; don't print them.
        raise ConfigurationError(
            "Invalid configuration. Check config/settings.yaml and VANESSA_* environment values."
        ) from exc
