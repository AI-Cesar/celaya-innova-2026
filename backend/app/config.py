import os
from pathlib import Path
from dotenv import load_dotenv

APP_DIR = Path(__file__).resolve().parent        # .../backend/app
BACKEND_DIR = APP_DIR.parent                     # .../backend
ROOT_DIR = BACKEND_DIR.parent                    # .../AppCelaya

# Carga .env desde la raíz del monorepo y/o backend sin sobrescribir variables ya exportadas
load_dotenv(ROOT_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env")
load_dotenv()


def _bool(v: str) -> bool:
    return str(v).strip().lower() in ("1", "true", "yes", "si", "sí")


def _sqlite_path(url: str) -> str:
    prefix = "sqlite:///"
    if not url.startswith(prefix):
        raise ValueError("DATABASE_URL debe ser sqlite:/// (el backend usa SQLite)")
    return url[len(prefix):]


_DEFAULT_DB_URL = f"sqlite:///{(BACKEND_DIR / 'data' / 'siac_bridge.db').as_posix()}"
_DEFAULT_UPLOAD_DIR = str(BACKEND_DIR / "uploads")


class Settings:
    siac_http = os.getenv("SIAC_ENDPOINT_HTTP", "http://td.celaya.biz:9095/WebService.asmx")
    siac_https = os.getenv("SIAC_ENDPOINT_HTTPS", "https://hackaton2026.celaya.gob.mx/WebService.asmx")
    siac_use_https = _bool(os.getenv("SIAC_USE_HTTPS", "false"))
    siac_ca_bundle = os.getenv("SIAC_CA_BUNDLE") or None
    siac_timeout = float(os.getenv("SIAC_TIMEOUT_SECONDS", "6.0"))
    db_path = _sqlite_path(os.getenv("DATABASE_URL", _DEFAULT_DB_URL))
    uploads_dir = os.getenv("UPLOAD_DIR", _DEFAULT_UPLOAD_DIR)
    catalog_ttl = int(os.getenv("CATALOG_TTL_SECONDS", "3600"))
    dedup_radio_m = float(os.getenv("DEDUP_RADIO_METROS", "80"))
    jumapa_url = "http://ventanillavirtual.jumapacelaya.gob.mx/noagua"

    bbox = (20.40, 20.65, -101.00, -100.65)

    @property
    def siac_url(self) -> str:
        return self.siac_https if self.siac_use_https else self.siac_http


settings = Settings()
