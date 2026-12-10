import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo

    TZ_MEXICO = ZoneInfo("America/Mexico_City")
except Exception:
    TZ_MEXICO = timezone(timedelta(hours=-6))

from .config import settings


def ahora_mexico_iso() -> str:
    """Devuelve la fecha/hora actual de México (America/Mexico_City) en ISO-8601 con offset."""
    return datetime.now(TZ_MEXICO).replace(microsecond=0).isoformat()


SCHEMA = """
CREATE TABLE IF NOT EXISTS reportes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    folio_siac INTEGER UNIQUE,
    sync_status TEXT NOT NULL DEFAULT 'PENDIENTE_SINCRONIZAR',
    siac_error TEXT,
    clave_servicio INTEGER NOT NULL,
    servicio TEXT,
    clave_colonia INTEGER,
    colonia TEXT,
    calle TEXT, numero TEXT, entrecalle1 TEXT, entrecalle2 TEXT,
    peticion TEXT,
    nombre TEXT, domicilio TEXT, telefono TEXT, mail TEXT,
    lat REAL, lon REAL,
    foto_path TEXT,
    categoria TEXT,
    severidad INTEGER DEFAULT 50,
    apoyos INTEGER NOT NULL DEFAULT 0,
    urgencia INTEGER NOT NULL DEFAULT 50,
    estatus INTEGER,
    estatus_texto TEXT,
    observaciones TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now', '-6 hours')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', '-6 hours'))
);
CREATE INDEX IF NOT EXISTS idx_rep_servicio ON reportes(clave_servicio);
CREATE INDEX IF NOT EXISTS idx_rep_sync ON reportes(sync_status);
"""


def init_db():
    os.makedirs(os.path.dirname(os.path.abspath(settings.db_path)), exist_ok=True)
    os.makedirs(settings.uploads_dir, exist_ok=True)
    with get_conn() as c:
        c.executescript(SCHEMA)


@contextmanager
def get_conn():
    conn = sqlite3.connect(settings.db_path, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
