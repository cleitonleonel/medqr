from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "MedQR"
    environment: str = "development"  # development | production
    database_url: str = "sqlite:///./medqr.db"
    secret_key: str = "dev-only-change-me"
    access_token_expire_minutes: int = 480
    cors_origins: str = "http://localhost:5173"
    upload_dir: str = "./uploads"
    max_photo_bytes: int = 5 * 1024 * 1024

    # Administrador criado na primeira execução (somente se não houver usuários).
    admin_username: str = "admin"
    admin_password: str | None = None

    # Limite de caracteres Base64 por QR Code antes de oferecer fragmentação.
    qr_max_chars: int = 900
    # URL base opcional do leitor para gerar QR Code no formato <url>#MQ1... (câmera nativa).
    qr_reader_base_url: str | None = None
    # Rate limit simples de login (falhas por janela) e confiança em headers de proxy (Nginx/Cloudflare).
    login_max_failures: int = 5
    login_window_seconds: int = 900
    trust_proxy_headers: bool = True

    # Configurações SMTP para envio de e-mails (ex.: Gmail com Senha de App).
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False
    app_base_url: str = "https://medqr.isolutionstech.com.br"
    welcome_tutorial_url: str | None = None

    # Assinatura digital offline opcional (Ed25519, chave privada raw 32 bytes em Base64 URL-safe)
    signing_private_key: str | None = None
    signing_key_id: str = "v1"

    # Login com Google opcional (Google Identity Services — apenas Client ID, gratuito)
    google_client_id: str | None = None
    google_auto_approve: bool = False

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @model_validator(mode="after")
    def _check_production(self):
        if self.environment == "production" and (
            self.secret_key == "dev-only-change-me" or len(self.secret_key) < 32
        ):
            raise ValueError("SECRET_KEY forte (>= 32 caracteres) é obrigatória em produção.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
