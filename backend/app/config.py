from functools import cached_property
from pathlib import Path
import re
import secrets

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL


ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore", hide_input_in_errors=True)

    db_host: str = "localhost"
    db_port: int = 3306
    db_user: str = "root"
    db_password: str = Field(default="", repr=False)
    db_name: str = "onevisit_multitenant_grocery"
    app_env: str = "development"
    app_jwt_secret: str = Field(default="", repr=False)
    app_base_domain: str = "onevisit.site"
    app_allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
    app_cookie_secure: bool = False
    app_upload_dir: Path = ROOT / "uploads"
    app_max_upload_bytes: int = 5 * 1024 * 1024
    smtp_username: str = Field(default="", repr=False)
    smtp_app_password: str = Field(default="", repr=False)

    @model_validator(mode="after")
    def validate_settings(self):
        if not re.fullmatch(r"[a-zA-Z0-9_]{1,64}", self.db_name):
            raise ValueError("Invalid database name.")
        if self.app_env not in {"development", "test", "production"}:
            raise ValueError("Invalid application environment.")
        if self.app_env == "production" and (len(self.app_jwt_secret) < 32 or not self.app_cookie_secure):
            raise ValueError("Production requires a random JWT secret and secure cookies.")
        if self.app_jwt_secret and len(self.app_jwt_secret) < 32:
            raise ValueError("The JWT secret must be at least 32 characters.")
        return self

    @cached_property
    def jwt_secret(self):
        return self.app_jwt_secret or secrets.token_urlsafe(48)

    @property
    def upload_root(self):
        return (ROOT / self.app_upload_dir).resolve()

    @property
    def origins(self):
        return [origin.strip() for origin in self.app_allowed_origins.split(",") if origin.strip()]

    def allows_origin(self, origin):
        if origin in self.origins:
            return True
        platform = rf"https://(?:[a-z0-9](?:[a-z0-9-]{{0,61}}[a-z0-9])?\.)?{re.escape(self.app_base_domain)}"
        if re.fullmatch(platform, origin):
            return True
        return self.app_env == "development" and bool(re.fullmatch(
            r"http://(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?", origin,
        ))

    def database_url(self, database=True):
        return URL.create("mysql+pymysql", username=self.db_user, password=self.db_password,
                          host=self.db_host, port=self.db_port, database=self.db_name if database else None,
                          query={"charset": "utf8mb4"})


settings = Settings()
