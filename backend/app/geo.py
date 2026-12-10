import difflib
import math
import unicodedata

import httpx

from .config import settings


def haversine_m(lat1, lon1, lat2, lon2) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def en_celaya(lat: float, lon: float) -> bool:
    a, b, c, d = settings.bbox
    return a <= lat <= b and c <= lon <= d


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return " ".join(s.upper().replace(".", " ").split())


def match_colonia(nombre: str, colonias: list[dict], cutoff: float = 0.6):
    """Coincidencia difusa contra el catalogo SIAC. Devuelve dict o None."""
    if not nombre:
        return None
    idx = {}
    for c in colonias:
        etiqueta = c.get("Colonia") or c.get("colonia") or ""
        if etiqueta:
            idx[_norm(etiqueta)] = c
    objetivo = _norm(nombre)
    if objetivo in idx:
        return idx[objetivo]
    hit = difflib.get_close_matches(objetivo, list(idx), n=1, cutoff=cutoff)
    return idx[hit[0]] if hit else None


def reverse_geocode(lat: float, lon: float) -> dict:
    """Nominatim (OpenStreetMap). Devuelve {'colonia','calle','numero'} (puede venir vacio)."""
    try:
        r = httpx.get(
            "https://nominatim.openstreetmap.org/reverse",
            params={"lat": lat, "lon": lon, "format": "jsonv2", "zoom": 18, "addressdetails": 1},
            headers={"User-Agent": "CelayaInnova-Hackathon/1.0"},
            timeout=5,
        )
        a = r.json().get("address", {})
    except Exception:
        return {}
    return {
        "colonia": a.get("suburb") or a.get("neighbourhood") or a.get("quarter") or a.get("city_district") or "",
        "calle": a.get("road", ""),
        "numero": a.get("house_number", ""),
    }
