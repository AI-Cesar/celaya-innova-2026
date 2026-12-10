"""Descarga los catálogos oficiales vigentes del WebService SOAP SIAC Celaya.

Propósito:
    Consultar en vivo el servicio municipal `ConsultaCatalogosSIAC` y guardar
    copias locales limpias en JSON para que el clasificador IA y el backend
    FastAPI respondan en milisegundos sin depender de consultar SOAP en cada petición.

Archivos que genera:
    - `backend/data/catalogo_siac.json`: áreas activas y sus 72 servicios vigentes.
    - `backend/data/catalogo_colonias.json`: catálogo oficial de colonias de Celaya
      necesario para obtener `claveColonia` al registrar un reporte (`RegistraReporteSIAC`).

Uso:
    python backend/scripts/descargar_catalogos.py
"""

from __future__ import annotations

import json
import os
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

import requests
import urllib3
from dotenv import load_dotenv

# El servidor de pruebas municipal usa un certificado SSL autofirmado/no verificado
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# Rutas absolutas relativas a este script
SCRIPTS_DIR = Path(__file__).resolve().parent   # .../backend/scripts
BACKEND_DIR = SCRIPTS_DIR.parent                # .../backend
ROOT_DIR = BACKEND_DIR.parent                   # .../AppCelaya
DATA_DIR = BACKEND_DIR / "data"                 # .../backend/data

# Carga SIAC_URL desde .env si existe
load_dotenv(ROOT_DIR / ".env")
load_dotenv()

SIAC_URL = os.getenv(
    "SIAC_URL", "https://hackaton2026.celaya.gob.mx/WebService.asmx"
).strip()
HEADERS = {
    "Content-Type": "text/xml; charset=utf-8",
    "SOAPAction": '"http://siacApp.gob/ConsultaCatalogosSIAC"',
}
TIMEOUT_SECONDS = 25


def consultar_catalogo(nombre_catalogo: str, clave_area: str | int = "") -> list[dict]:
    """Envía una petición SOAP a `ConsultaCatalogosSIAC` y extrae la lista `Table`.

    Nota técnica del WSDL municipal (Manual_SIAC_API.pdf, pág. 5):
        - El parámetro XML se llama literalmente `<calveArea>` (con error de dedo).
        - La respuesta llega envuelta en XML y dentro de `ConsultaCatalogosSIACResult`
          viene un string JSON con la llave `"Table"`.
        - Se usa `xml_escape` en los parámetros para evitar inyección o XML inválido.

    Args:
        nombre_catalogo: Uno de `'catalogoAreas'`, `'catalogoServiciosxArea'` o `'catalogoColonias'`.
        clave_area: ID del área (requerido solo para `'catalogoServiciosxArea'`).

    Returns:
        Lista de diccionarios devueltos por el servidor municipal.
    """
    nombre_seguro = xml_escape(str(nombre_catalogo))
    area_segura = xml_escape(str(clave_area))

    xml_body = f"""<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <ConsultaCatalogosSIAC xmlns="http://siacApp.gob/">
      <nombreCatalogo>{nombre_seguro}</nombreCatalogo>
      <calveArea>{area_segura}</calveArea>
    </ConsultaCatalogosSIAC>
  </soap:Body>
</soap:Envelope>"""

    resp = requests.post(
        SIAC_URL,
        data=xml_body.encode("utf-8"),
        headers=HEADERS,
        verify=False,
        timeout=TIMEOUT_SECONDS,
    )
    resp.raise_for_status()

    # Extrae el JSON embebido dentro del nodo XML de resultado
    arbol = ET.fromstring(resp.text)
    for etiqueta in arbol.iter():
        if etiqueta.tag.endswith("ConsultaCatalogosSIACResult") and etiqueta.text:
            datos = json.loads(etiqueta.text)
            return datos.get("Table", [])
    return []


def descargar_servicios() -> list[dict]:
    """Obtiene todas las áreas vigentes y aplana todos sus servicios en una sola lista."""
    areas = consultar_catalogo("catalogoAreas")
    catalogo_completo: list[dict] = []

    for area in areas:
        clave_area = area["claveArea"]
        nombre_area = (area.get("nombre") or "").strip()
        servicios = consultar_catalogo("catalogoServiciosxArea", clave_area)
        for s in servicios:
            catalogo_completo.append(
                {
                    "claveArea": clave_area,
                    "area": nombre_area,
                    "claveServicio": s["claveServicio"],
                    "servicio": (s.get("servicio") or "").strip(),
                    "descripcion": (s.get("descripcion") or "").strip(),
                    "tiempoRespuesta": (s.get("tiempoRespuesta") or "").strip(),
                }
            )
    return catalogo_completo


def descargar_colonias() -> list[dict]:
    """Descarga el catálogo oficial de colonias excluyendo la opción placeholder."""
    filas = consultar_catalogo("catalogoColonias")
    colonias: list[dict] = []
    for fila in filas:
        clave = fila.get("claveColonia")
        # Soporta posibles variaciones de mayúsculas en el nombre de la columna
        nombre = (
            fila.get("Colonia")
            or fila.get("colonia")
            or fila.get("nombre")
            or ""
        ).strip()
        # Se omite claveColonia=1 ("SELECCIONE UNA COLONIA") para no contaminar búsquedas
        if clave is not None and nombre and nombre.upper() != "SELECCIONE UNA COLONIA":
            colonias.append(
                {
                    "claveColonia": clave,
                    "colonia": nombre,
                }
            )
    return colonias


def main() -> None:
    """Punto de entrada: descarga y guarda servicios y colonias en `backend/data/`."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    print(f"Consultando SIAC en: {SIAC_URL}")
    servicios = descargar_servicios()
    ruta_servicios = DATA_DIR / "catalogo_siac.json"
    with ruta_servicios.open("w", encoding="utf-8") as f:
        json.dump(servicios, f, ensure_ascii=False, indent=2)
    print(f"Guardados {len(servicios)} servicios en {ruta_servicios}")

    colonias = descargar_colonias()
    ruta_colonias = DATA_DIR / "catalogo_colonias.json"
    with ruta_colonias.open("w", encoding="utf-8") as f:
        json.dump(colonias, f, ensure_ascii=False, indent=2)
    print(f"Guardadas {len(colonias)} colonias en {ruta_colonias}")


if __name__ == "__main__":
    main()
