from typing import Literal, Self

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_JWT_SECRET = "dev-only-secret-do-not-use-in-production"
MIN_SECRET_BYTES = 32


def normalize_db_url(url: str) -> str:
    """Make hosted Postgres URLs use the psycopg 3 driver we install."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url.removeprefix(prefix)
    return url


class Settings(BaseSettings):
    """Values come from environment variables, then from .env, then these defaults."""

    # hide_input_in_errors keeps passwords out of logs if startup fails.
    model_config = SettingsConfigDict(
        env_file=".env", extra="ignore", hide_input_in_errors=True
    )

    app_env: Literal["dev", "prod"] = "dev"
    database_url: str = "sqlite:///./app.db"
    jwt_secret: str = DEV_JWT_SECRET
    frontend_origin: str = ""

    # The assistant is off unless the chosen provider has a key.
    llm_provider: Literal["groq", "gemini"] = "groq"
    llm_model: str = ""  # empty means the provider's default
    groq_api_key: SecretStr = SecretStr("")
    gemini_api_key: SecretStr = SecretStr("")
    voice_model: str = "whisper-large-v3-turbo"  # speech to text, on Groq

    @model_validator(mode="after")
    def check_production_secret(self) -> Self:
        if self.app_env == "prod":
            too_short = len(self.jwt_secret.encode()) < MIN_SECRET_BYTES
            if too_short or self.jwt_secret == DEV_JWT_SECRET:
                raise ValueError("JWT_SECRET must be set to at least 32 bytes in prod")
        return self


settings = Settings()
