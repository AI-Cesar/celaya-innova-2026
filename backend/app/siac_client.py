import json
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

import httpx

from .config import settings

NS = "http://siacApp.gob/"
ESTATUS = {1: "NUEVO", 2: "EN PROCESO", 3: "TERMINADO", 4: "NO PROCEDE"}


class SiacError(Exception):
    pass


def _envelope(op: str, params: dict) -> str:
    body = "".join(f"<{k}>{escape(str(v))}</{k}>" for k, v in params.items())
    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">'
        f'<soap:Body><{op} xmlns="{NS}">{body}</{op}></soap:Body></soap:Envelope>'
    )


def parse_response(xml_text: str) -> list:
    """Extrae el JSON del elemento *Result y devuelve la lista Table."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as e:
        raise SiacError(f"XML invalido: {e}") from e
    for el in root.iter():
        if el.tag.endswith("Result"):
            txt = (el.text or "").strip()
            if not txt:
                return []
            try:
                data = json.loads(txt)
            except json.JSONDecodeError as e:
                raise SiacError(f"JSON invalido en Result: {txt[:200]}") from e
            if isinstance(data, dict):
                return data.get("Table", [])
            return data if isinstance(data, list) else []
    raise SiacError("La respuesta no contiene un elemento *Result")


def _call(op: str, params: dict) -> list:
    headers = {"Content-Type": "text/xml; charset=utf-8", "SOAPAction": f"{NS}{op}"}
    try:
        r = httpx.post(
            settings.siac_url,
            content=_envelope(op, params).encode("utf-8"),
            headers=headers,
            timeout=settings.siac_timeout,
            verify=settings.siac_ca_bundle or True,
        )
    except httpx.HTTPError as e:
        raise SiacError(f"Error de red/SSL: {e}") from e
    if r.status_code != 200:
        raise SiacError(f"HTTP {r.status_code}: {r.text[:300]}")
    return parse_response(r.text)


# ---------- Catalogos ----------
def areas() -> list[dict]:
    return _call("ConsultaCatalogosSIAC", {"nombreCatalogo": "catalogoAreas", "calveArea": ""})


def servicios(clave_area) -> list[dict]:
    rows = _call(
        "ConsultaCatalogosSIAC",
        {"nombreCatalogo": "catalogoServiciosxArea", "calveArea": clave_area},
    )
    out = []
    for r in rows:
        out.append({
            "claveServicio": r.get("claveServicio"),
            "servicio": (r.get("servicio") or "").strip(),
            "descripcion": (r.get("descripcion") or "").strip(),
            "tiempoRespuesta": (str(r.get("tiempoRespuesta") or "")).strip() or None,
        })
    return out


def colonias() -> list[dict]:
    rows = _call("ConsultaCatalogosSIAC", {"nombreCatalogo": "catalogoColonias", "calveArea": ""})
    return [
        {"claveColonia": r["claveColonia"], "Colonia": (r.get("Colonia") or "").strip()}
        for r in rows
        if r.get("claveColonia") != 1 and "SELECCIONE" not in (r.get("Colonia") or "").upper()
    ]


# ---------- Registro y estatus ----------
def registrar(d: dict) -> int:
    """Registra el reporte y devuelve el folio (Column1)."""
    campos = ["claveServicio", "claveColonia", "calle", "numero", "entrecalle1",
              "entrecalle2", "peticion", "nombreSolicitante", "domicilioSolicitante",
              "telefono", "mail"]
    rows = _call("RegistraReporteSIAC", {c: d.get(c, "") for c in campos})
    if not rows:
        raise SiacError("RegistraReporteSIAC no devolvio folio")
    row = rows[0]
    folio = row.get("Column1")
    if folio is None:
        folio = next(iter(row.values()), None)
    if folio is None:
        raise SiacError(f"No se encontro Column1 en: {row}")
    return int(folio)


def estatus(folio: int) -> dict:
    """Consulta y normaliza el estatus (consolida filas y limpia llaves)."""
    rows = _call("ConsultaEstatusReporteSIAC", {"Column1": folio})
    if not rows:
        return {"folio": folio, "estatus": None, "estatusTexto": "SIN INFORMACION",
                "observaciones": "", "fechaCaptura": None, "fechaModificacion": None}
    norm = [{k.replace(" ", ""): v for k, v in r.items()} for r in rows]
    norm.sort(key=lambda r: r.get("fechaModificacion") or "")
    last = norm[-1]
    obs = []
    for r in norm:
        o = (r.get("Observaciones") or "").strip()
        if o and o not in obs:
            obs.append(o)
    code = last.get("estatus")
    return {
        "folio": folio,
        "estatus": code,
        "estatusTexto": last.get("estatus1") or ESTATUS.get(code, "DESCONOCIDO"),
        "observaciones": " | ".join(obs),
        "fechaCaptura": last.get("fechaCaptura"),
        "fechaModificacion": last.get("fechaModificacion"),
    }
