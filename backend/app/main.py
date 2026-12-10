import json
import os
import sys
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# Permite importar `backend.app.ai.clasificador` tanto al arrancar desde la raíz
# (`uvicorn backend.app.main:app`) como desde `backend/` (`uvicorn app.main:app`).
_ROOT_DIR = Path(__file__).resolve().parents[2]
if str(_ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(_ROOT_DIR))

from backend.app.ai.clasificador import SERVICIOS_POR_CLAVE, analizar_reporte  # noqa: E402

from . import siac_client as siac  # noqa: E402
from .config import BACKEND_DIR, settings  # noqa: E402
from .db import ahora_mexico_iso, get_conn, init_db  # noqa: E402
from .geo import en_celaya, haversine_m, match_colonia, reverse_geocode  # noqa: E402

MAX_FOTO_BYTES = 8 * 1024 * 1024
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".bmp", ".gif"}
PRIORIDAD_A_SEVERIDAD = {"alta": 85, "media": 55, "baja": 25}

JUMAPA_KEYWORDS = ("fuga de agua", "fuga", "agua potable", "sin agua", "jumapa", "drenaje tapado")
# Areas citadas en la convocatoria que pueden no estar activas en el sandbox
FALLBACK_AREAS = [{"claveArea": 157, "nombre": "ReportedeBaches", "activa": False, "fallback": True}]
_COLONIAS_FALLBACK_PATH = BACKEND_DIR / "data" / "catalogo_colonias.json"

_cache: dict = {}


def _cached(key: str, fn):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < settings.catalog_ttl:
        return hit[1]
    val = fn()
    _cache[key] = (time.time(), val)
    return val


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="API Puente SIAC + IA - Celaya Innova 2026",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

os.makedirs(settings.uploads_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.uploads_dir), name="uploads")


# ---------------- esquemas ----------------
class ReporteJsonIn(BaseModel):
    claveServicio: int
    claveArea: Optional[int] = None
    claveColonia: Optional[int] = None
    colonia: Optional[str] = None
    calle: str = ""
    numero: str = "S/N"
    entrecalle1: str = ""
    entrecalle2: str = ""
    peticion: str = ""
    nombreSolicitante: str = "CIUDADANO APP"
    domicilioSolicitante: str = "SIN DATO"
    telefono: str = "0000000000"
    mail: str = "sin@correo.com"
    latitud: Optional[float] = None
    longitud: Optional[float] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    categoria_legible: Optional[str] = None
    categoria: Optional[str] = None
    servicio_oficial: Optional[str] = None
    prioridad: Optional[str] = None
    severidad: Optional[int] = None
    tiempo_respuesta_dias: Optional[str] = None


# ---------------- util ----------------
def urgencia(severidad: int, apoyos: int) -> int:
    return max(0, min(100, int(0.7 * severidad + min(apoyos * 6, 30))))


def _row(r) -> dict:
    d = dict(r)
    d["foto_url"] = f"/uploads/{os.path.basename(d['foto_path'])}" if d.get("foto_path") else None
    d.pop("foto_path", None)
    return d


def _es_jumapa(categoria: Optional[str], texto: str) -> bool:
    if categoria and "JUMAPA" in categoria.upper():
        return True
    t = (texto or "").lower()
    return any(k in t for k in JUMAPA_KEYWORDS)


def _colonias_locales() -> list[dict]:
    if not _COLONIAS_FALLBACK_PATH.exists():
        return []
    try:
        with _COLONIAS_FALLBACK_PATH.open("r", encoding="utf-8") as f:
            raw = json.load(f)
        return [
            {
                "claveColonia": item["claveColonia"],
                "Colonia": (item.get("Colonia") or item.get("colonia") or "").strip(),
            }
            for item in raw
            if item.get("claveColonia") is not None
        ]
    except Exception:
        return []


def _obtener_colonias() -> list[dict]:
    try:
        cols = _cached("colonias", siac.colonias)
        if cols:
            return cols
    except siac.SiacError:
        pass
    return _colonias_locales()


def _validar_tipo_imagen(archivo: UploadFile) -> str:
    content_type = (archivo.content_type or "").lower()
    ext = os.path.splitext(archivo.filename or "")[1].lower()
    es_imagen = (
        content_type.startswith("image/")
        or (content_type in ("", "application/octet-stream") and (not ext or ext in IMAGE_EXTENSIONS))
    )
    if not es_imagen:
        raise HTTPException(415, "La foto debe ser una imagen.")
    return ext if ext in IMAGE_EXTENSIONS else ".jpg"


def _leer_bytes_imagen(archivo: Optional[UploadFile]) -> tuple[Optional[bytes], str]:
    if archivo is None:
        return None, ".jpg"
    content = archivo.file.read(MAX_FOTO_BYTES + 1)
    if len(content) == 0 and not (archivo.filename or "").strip():
        return None, ".jpg"
    ext = _validar_tipo_imagen(archivo)
    if len(content) > MAX_FOTO_BYTES:
        raise HTTPException(413, "Foto mayor a 8 MB.")
    return content, ext


def _guardar_foto(archivo: Optional[UploadFile]) -> Optional[str]:
    content, ext = _leer_bytes_imagen(archivo)
    if content is None:
        return None
    os.makedirs(settings.uploads_dir, exist_ok=True)
    foto_path = os.path.join(settings.uploads_dir, f"{uuid.uuid4().hex}{ext}")
    with open(foto_path, "wb") as f:
        f.write(content)
    return foto_path


def _try_register(rep_id: int, data: dict) -> dict:
    """Intenta registrar en SIAC; si falla deja PENDIENTE_SINCRONIZAR (circuit breaker)."""
    ahora = ahora_mexico_iso()
    try:
        folio = siac.registrar(data)
        with get_conn() as c:
            c.execute(
                "UPDATE reportes SET folio_siac=?, sync_status='SINCRONIZADO', siac_error=NULL, "
                "estatus=1, estatus_texto='NUEVO', updated_at=? WHERE id=?",
                (folio, ahora, rep_id),
            )
        return {"sync_status": "SINCRONIZADO", "folio_siac": folio}
    except siac.SiacError as e:
        with get_conn() as c:
            c.execute(
                "UPDATE reportes SET sync_status='PENDIENTE_SINCRONIZAR', siac_error=?, "
                "updated_at=? WHERE id=?",
                (str(e)[:500], ahora, rep_id),
            )
        return {"sync_status": "PENDIENTE_SINCRONIZAR", "folio_siac": None}


def _registrar_reporte_interno(
    *,
    clave_servicio: int,
    lat: Optional[float],
    lon: Optional[float],
    texto: str,
    categoria: Optional[str],
    servicio: Optional[str],
    severidad: int,
    clave_colonia: Optional[int],
    colonia: Optional[str],
    calle: str,
    numero: str,
    entrecalle1: str,
    entrecalle2: str,
    nombre: str,
    domicilio: str,
    telefono: str,
    mail: str,
    foto_path: Optional[str],
) -> dict:
    if _es_jumapa(categoria, texto):
        return {
            "registrado": False,
            "redirigir_a": settings.jumapa_url,
            "mensaje": "Los reportes de agua se atienden en JUMAPA.",
        }

    if lat is not None and lon is not None and not en_celaya(lat, lon):
        raise HTTPException(422, "Las coordenadas estan fuera de Celaya, Gto.")

    # Colonia automatica: respeta el texto confirmado por el usuario o usa GPS inverso
    colonia_nombre = None
    geo = {}
    cols = _obtener_colonias()
    if clave_colonia is None:
        if colonia:
            m = match_colonia(colonia, cols)
            if m:
                clave_colonia = m["claveColonia"]
                colonia_nombre = m.get("Colonia") or m.get("colonia")
        if clave_colonia is None and lat is not None and lon is not None:
            geo = reverse_geocode(lat, lon)
            m = match_colonia(geo.get("colonia", ""), cols)
            if m:
                clave_colonia = m["claveColonia"]
                colonia_nombre = m.get("Colonia") or m.get("colonia")
    else:
        colonia_nombre = next(
            (c.get("Colonia") or c.get("colonia") for c in cols if c["claveColonia"] == clave_colonia),
            colonia,
        )
    if clave_colonia is None:
        raise HTTPException(422, "No se pudo determinar la colonia; envia clave_colonia.")

    if not (calle or "").strip() and not geo and lat is not None and lon is not None:
        geo = reverse_geocode(lat, lon)

    calle_limpia = (calle or "").strip() or geo.get("calle") or "SIN DATO"
    numero_limpio = (numero or "").strip() or geo.get("numero") or "S/N"
    entre1_limpia = (entrecalle1 or "").strip()
    entre2_limpia = (entrecalle2 or "").strip()
    peticion_limpia = (texto or "").strip() or "REPORTE CIUDADANO"
    nombre_limpio = (nombre or "").strip() or "CIUDADANO APP"
    domicilio_limpio = (domicilio or "").strip() or "SIN DATO"
    telefono_limpio = (telefono or "").strip() or "0000000000"
    mail_limpio = (mail or "").strip() or "sin@correo.com"
    servicio_nombre = servicio or SERVICIOS_POR_CLAVE.get(clave_servicio, {}).get("servicio")

    severidad = max(0, min(100, int(severidad)))
    ahora = ahora_mexico_iso()
    with get_conn() as c:
        cur = c.execute(
            "INSERT INTO reportes (clave_servicio, servicio, clave_colonia, colonia, calle, numero, "
            "entrecalle1, entrecalle2, peticion, nombre, domicilio, telefono, mail, lat, lon, "
            "foto_path, categoria, severidad, urgencia, created_at, updated_at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                clave_servicio,
                servicio_nombre,
                clave_colonia,
                colonia_nombre,
                calle_limpia,
                numero_limpio,
                entre1_limpia,
                entre2_limpia,
                peticion_limpia,
                nombre_limpio,
                domicilio_limpio,
                telefono_limpio,
                mail_limpio,
                lat,
                lon,
                foto_path,
                categoria,
                severidad,
                urgencia(severidad, 0),
                ahora,
                ahora,
            ),
        )
        rep_id = cur.lastrowid

    res = _try_register(
        rep_id,
        {
            "claveServicio": clave_servicio,
            "claveColonia": clave_colonia,
            "calle": calle_limpia,
            "numero": numero_limpio,
            "entrecalle1": entre1_limpia or "SIN DATO",
            "entrecalle2": entre2_limpia or "SIN DATO",
            "peticion": peticion_limpia,
            "nombreSolicitante": nombre_limpio,
            "domicilioSolicitante": domicilio_limpio,
            "telefono": telefono_limpio,
            "mail": mail_limpio,
        },
    )
    with get_conn() as c:
        rep = _row(c.execute("SELECT * FROM reportes WHERE id=?", (rep_id,)).fetchone())

    folio_siac = res["folio_siac"]
    return {
        "registrado": True,
        **res,
        "Column1": folio_siac,
        "folio": str(folio_siac) if folio_siac is not None else None,
        "estatus_codigo": rep.get("estatus") or 1,
        "estatus_texto": rep.get("estatus_texto") or "NUEVO",
        "fecha_registro": rep.get("created_at"),
        "mensaje": (
            "Reporte registrado exitosamente ante el SIAC Celaya."
            if res["sync_status"] == "SINCRONIZADO"
            else "Reporte guardado localmente; pendiente de sincronizar con SIAC."
        ),
        "reporte": rep,
    }


# ---------------- endpoints ----------------
@app.get("/health")
def health():
    t0 = time.time()
    try:
        with get_conn() as c:
            c.execute("SELECT 1")
        db_ok = True
    except Exception:
        db_ok = False
    t1 = time.time()
    try:
        siac.areas()
        siac_ok, err = True, None
    except Exception as e:
        siac_ok, err = False, str(e)[:200]
    return {
        "status": "ok" if db_ok else "degraded",
        "db": db_ok,
        "siac": siac_ok,
        "siac_error": err,
        "siac_latency_ms": int((time.time() - t1) * 1000),
        "total_ms": int((time.time() - t0) * 1000),
    }


@app.post("/api/clasificar")
@app.post("/clasificar")
def clasificar_reporte(
    texto: str = Form(""),
    foto: Optional[UploadFile] = File(None),
    imagen: Optional[UploadFile] = File(None),
):
    """Clasifica un reporte ciudadano (foto y/o texto) mediante Gemini (`analizar_reporte`)."""
    archivo = foto or imagen
    imagen_bytes, _ = _leer_bytes_imagen(archivo)
    texto_limpio = (texto or "").strip()

    if not texto_limpio and imagen_bytes is None:
        raise HTTPException(422, "Debes enviar al menos un texto o una fotografia.")

    try:
        return analizar_reporte(texto=texto_limpio, imagen_bytes=imagen_bytes)
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.get("/api/catalogos")
def catalogos(clave_area: Optional[int] = None):
    """Sin parametro: areas + colonias limpias. Con clave_area: servicios de esa area."""
    try:
        if clave_area is not None:
            return {
                "claveArea": clave_area,
                "servicios": _cached(f"srv{clave_area}", lambda: siac.servicios(clave_area)),
            }
        areas = _cached("areas", siac.areas)
        cols = _cached("colonias", siac.colonias)
    except siac.SiacError as e:
        raise HTTPException(503, f"SIAC no disponible: {e}")
    activas = {a.get("claveArea") for a in areas}
    extra = [a for a in FALLBACK_AREAS if a["claveArea"] not in activas]
    return {
        "areas": areas,
        "areas_fallback": extra,
        "colonias": cols,
        "jumapa_url": settings.jumapa_url,
    }


@app.post("/api/reportes/precheck")
def precheck(lat: float = Form(...), lon: float = Form(...), clave_servicio: int = Form(...)):
    with get_conn() as c:
        rows = c.execute(
            "SELECT * FROM reportes WHERE clave_servicio=? AND (estatus IS NULL OR estatus IN (1,2)) "
            "AND lat IS NOT NULL",
            (clave_servicio,),
        ).fetchall()
    cercanos = []
    for r in rows:
        d = haversine_m(lat, lon, r["lat"], r["lon"])
        if d <= settings.dedup_radio_m:
            x = _row(r)
            x["distancia_m"] = round(d, 1)
            cercanos.append(x)
    cercanos.sort(key=lambda x: x["distancia_m"])
    return {"duplicado_probable": bool(cercanos), "cercanos": cercanos}


@app.post("/api/reportes", status_code=201)
def crear_reporte(
    clave_servicio: int = Form(...),
    lat: Optional[float] = Form(None),
    lon: Optional[float] = Form(None),
    texto: str = Form(""),
    categoria: Optional[str] = Form(None),
    servicio: Optional[str] = Form(None),
    prioridad: Optional[str] = Form(None),
    severidad: Optional[int] = Form(None),
    clave_colonia: Optional[int] = Form(None),
    colonia: Optional[str] = Form(None),
    calle: str = Form(""),
    numero: str = Form("S/N"),
    entrecalle1: str = Form(""),
    entrecalle2: str = Form(""),
    nombre: str = Form("CIUDADANO APP"),
    domicilio: str = Form("SIN DATO"),
    telefono: str = Form("0000000000"),
    mail: str = Form("sin@correo.com"),
    foto: Optional[UploadFile] = File(None),
    imagen: Optional[UploadFile] = File(None),
):
    foto_path = _guardar_foto(foto or imagen)
    sev = severidad
    if sev is None:
        sev = PRIORIDAD_A_SEVERIDAD.get((prioridad or "").strip().lower(), 50)
    return _registrar_reporte_interno(
        clave_servicio=clave_servicio,
        lat=lat,
        lon=lon,
        texto=texto,
        categoria=categoria,
        servicio=servicio,
        severidad=sev,
        clave_colonia=clave_colonia,
        colonia=colonia,
        calle=calle,
        numero=numero,
        entrecalle1=entrecalle1,
        entrecalle2=entrecalle2,
        nombre=nombre,
        domicilio=domicilio,
        telefono=telefono,
        mail=mail,
        foto_path=foto_path,
    )


@app.post("/reportes", status_code=201)
def crear_reporte_json(payload: ReporteJsonIn):
    """Registra un reporte enviado en JSON (compatible con la app movil) ante SIAC y BD local."""
    lat = payload.latitud if payload.latitud is not None else payload.lat
    lon = payload.longitud if payload.longitud is not None else payload.lon
    severidad = payload.severidad
    if severidad is None:
        severidad = PRIORIDAD_A_SEVERIDAD.get((payload.prioridad or "").strip().lower(), 50)

    return _registrar_reporte_interno(
        clave_servicio=payload.claveServicio,
        lat=lat,
        lon=lon,
        texto=payload.peticion,
        categoria=payload.categoria_legible or payload.categoria,
        servicio=payload.servicio_oficial,
        severidad=severidad,
        clave_colonia=payload.claveColonia,
        colonia=payload.colonia,
        calle=payload.calle,
        numero=payload.numero,
        entrecalle1=payload.entrecalle1,
        entrecalle2=payload.entrecalle2,
        nombre=payload.nombreSolicitante,
        domicilio=payload.domicilioSolicitante,
        telefono=payload.telefono,
        mail=payload.mail,
        foto_path=None,
    )


@app.post("/api/reportes/{rep_id}/apoyar")
def apoyar(rep_id: int):
    with get_conn() as c:
        r = c.execute("SELECT * FROM reportes WHERE id=?", (rep_id,)).fetchone()
        if not r:
            raise HTTPException(404, "Reporte no encontrado")
        apoyos = r["apoyos"] + 1
        c.execute(
            "UPDATE reportes SET apoyos=?, urgencia=?, updated_at=? WHERE id=?",
            (apoyos, urgencia(r["severidad"], apoyos), ahora_mexico_iso(), rep_id),
        )
        return _row(c.execute("SELECT * FROM reportes WHERE id=?", (rep_id,)).fetchone())


@app.get("/api/reportes")
def listar(limit: int = 50):
    with get_conn() as c:
        rows = c.execute("SELECT * FROM reportes ORDER BY id DESC LIMIT ?", (min(limit, 200),)).fetchall()
    return [_row(r) for r in rows]


@app.get("/api/reportes/{folio}/estatus")
@app.get("/reportes/{folio}/estatus")
def consultar_estatus_folio(folio: int):
    """Consulta el estatus en vivo en SIAC usando el folio oficial (Column1)."""
    with get_conn() as c:
        local_row = c.execute("SELECT * FROM reportes WHERE folio_siac=?", (folio,)).fetchone()

    live, aviso = None, None
    try:
        live = siac.estatus(folio)
    except siac.SiacError as e:
        if not local_row:
            raise HTTPException(503, f"SIAC no disponible: {e}")
        aviso = f"SIAC no respondio; mostrando ultimo estatus conocido ({str(e)[:80]})"

    if live is not None:
        if live["estatus"] is None and not local_row:
            raise HTTPException(404, f"No se encontro el folio {folio} en el SIAC.")
        if local_row and live["estatus"] is not None:
            with get_conn() as c:
                c.execute(
                    "UPDATE reportes SET estatus=?, estatus_texto=?, observaciones=?, "
                    "updated_at=? WHERE id=?",
                    (live["estatus"], live["estatusTexto"], live["observaciones"], ahora_mexico_iso(), local_row["id"]),
                )
                local_row = c.execute("SELECT * FROM reportes WHERE id=?", (local_row["id"],)).fetchone()

    rep = _row(local_row) if local_row else None
    tiene_live = live is not None and live["estatus"] is not None
    estatus_codigo = live["estatus"] if tiene_live else (rep["estatus"] if rep else None)
    estatus_texto = (
        live["estatusTexto"]
        if tiene_live
        else (rep["estatus_texto"] if rep and rep.get("estatus_texto") else "SIN INFORMACION")
    )
    observaciones = (
        live["observaciones"]
        if tiene_live
        else (rep["observaciones"] if rep and rep.get("observaciones") else "")
    )

    return {
        "Column1": str(folio),
        "folio": str(folio),
        "folio_siac": folio,
        "estatus": estatus_codigo,
        "estatus_codigo": estatus_codigo,
        "estatus_texto": estatus_texto,
        "estatusTexto": estatus_texto,
        "observacion": observaciones,
        "observaciones": observaciones,
        "fecha_captura": live["fechaCaptura"] if live else (rep["created_at"] if rep else None),
        "fecha_actualizacion": live["fechaModificacion"] if live else (rep["updated_at"] if rep else None),
        "categoria_legible": rep["categoria"] if rep else None,
        "servicio_oficial": rep["servicio"] if rep else None,
        "reporte": rep,
        "estatus_en_vivo": live,
        "aviso": aviso,
    }


@app.get("/api/reportes/{rep_id}")
def detalle(rep_id: int):
    """rep_id = id local. Consulta estatus en vivo en SIAC; si falla, devuelve el ultimo conocido."""
    with get_conn() as c:
        r = c.execute("SELECT * FROM reportes WHERE id=?", (rep_id,)).fetchone()
    if not r:
        raise HTTPException(404, "Reporte no encontrado")
    live, aviso = None, None
    if r["folio_siac"]:
        try:
            live = siac.estatus(r["folio_siac"])
            with get_conn() as c:
                c.execute(
                    "UPDATE reportes SET estatus=?, estatus_texto=?, observaciones=?, "
                    "updated_at=? WHERE id=?",
                    (live["estatus"], live["estatusTexto"], live["observaciones"], ahora_mexico_iso(), rep_id),
                )
        except siac.SiacError as e:
            aviso = f"SIAC no respondio; mostrando ultimo estatus conocido ({str(e)[:80]})"
    with get_conn() as c:
        rep = _row(c.execute("SELECT * FROM reportes WHERE id=?", (rep_id,)).fetchone())
    return {"reporte": rep, "estatus_en_vivo": live, "aviso": aviso}


@app.post("/api/sincronizar")
def sincronizar():
    """Reintenta los reportes en PENDIENTE_SINCRONIZAR."""
    with get_conn() as c:
        pend = c.execute("SELECT * FROM reportes WHERE sync_status='PENDIENTE_SINCRONIZAR'").fetchall()
    ok = 0
    for r in pend:
        res = _try_register(
            r["id"],
            {
                "claveServicio": r["clave_servicio"],
                "claveColonia": r["clave_colonia"],
                "calle": r["calle"],
                "numero": r["numero"],
                "entrecalle1": r["entrecalle1"] or "SIN DATO",
                "entrecalle2": r["entrecalle2"] or "SIN DATO",
                "peticion": r["peticion"],
                "nombreSolicitante": r["nombre"],
                "domicilioSolicitante": r["domicilio"],
                "telefono": r["telefono"],
                "mail": r["mail"],
            },
        )
        ok += res["sync_status"] == "SINCRONIZADO"
    return {"pendientes": len(pend), "sincronizados": ok}


@app.get("/api/mapa/incidencias")
def mapa():
    with get_conn() as c:
        rows = c.execute("SELECT * FROM reportes WHERE lat IS NOT NULL").fetchall()
    feats = []
    for r in rows:
        feats.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [r["lon"], r["lat"]]},
            "properties": {
                "id": r["id"],
                "folio_siac": r["folio_siac"],
                "servicio": r["clave_servicio"],
                "estatus": r["estatus_texto"],
                "urgencia": r["urgencia"],
                "apoyos": r["apoyos"],
            },
        })
    return {"type": "FeatureCollection", "features": feats}
