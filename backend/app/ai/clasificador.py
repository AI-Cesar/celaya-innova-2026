"""Motor de clasificación multimodal para reportes ciudadanos de Celaya Innova.

Responsabilidades principales:
1. Cargar el catálogo oficial de 72 servicios SIAC desde `backend/data/catalogo_siac.json`.
2. Preprocesar fotografías (corregir rotación EXIF, pasar a RGB, reducir a máx. 1024px y comprimir a JPEG).
3. Consultar a Gemini (`gemini-3.5-flash-lite` por defecto) exigiendo una salida estructurada Pydantic.
4. Manejar errores de forma segura (imágenes corruptas, timeouts, picos 503/429 con reintentos,
   y bloqueos de filtros de seguridad) sin tirar el servidor FastAPI.
5. Aplicar candados deterministas post-IA: nunca permitir claves inventadas, asegurar que
   `claveArea` coincida con `claveServicio`, normalizar `tiempoRespuesta` y garantizar la URL de JUMAPA.
"""

from __future__ import annotations

import io
import json
import logging
import os
import re
import time
from pathlib import Path
from typing import Literal, Optional

from dotenv import load_dotenv
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field

from backend.app.ai.prompts import JUMAPA_URL, construir_instrucciones_sistema

logger = logging.getLogger(__name__)

# =============================================================================
# 1. RUTAS Y CONFIGURACIÓN BASE
# =============================================================================
# Se resuelven a partir de la ubicación de este archivo para evitar errores
# de ruta relativa al arrancar FastAPI o scripts desde cualquier carpeta.
AI_DIR = Path(__file__).resolve().parent        # .../backend/app/ai
BACKEND_DIR = AI_DIR.parents[1]                 # .../backend
ROOT_DIR = AI_DIR.parents[2]                    # .../AppCelaya (raíz del monorepo)
CATALOGO_PATH = BACKEND_DIR / "data" / "catalogo_siac.json"

# Carga variables de entorno desde el .env en la raíz del proyecto
load_dotenv(ROOT_DIR / ".env")
load_dotenv()

DEFAULT_MODEL = "gemini-3.5-flash-lite"
MAX_IMAGE_SIDE = 1024       # Lado máximo en píxeles para reducir latencia y peso
MAX_TEXT_CHARS = 1000       # Límite de texto del ciudadano para evitar abuso/inyección
DEFAULT_TIMEOUT_MS = 25_000 # Timeout HTTP de 25 segundos hacia la API de Gemini
MAX_RETRIES = 3             # Reintentos automáticos ante picos temporales de demanda
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


def _cargar_catalogo() -> list[dict]:
    """Lee el archivo JSON con los 72 servicios oficiales del SIAC."""
    if not CATALOGO_PATH.exists():
        raise FileNotFoundError(
            f"No se encontró el catálogo SIAC en {CATALOGO_PATH}. "
            "Ejecuta backend/scripts/descargar_catalogos.py primero."
        )
    with CATALOGO_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


# Catálogo cargado en memoria una sola vez al arrancar el backend
CATALOGO_SIAC: list[dict] = _cargar_catalogo()
CATALOGO_TEXTO: str = json.dumps(CATALOGO_SIAC, ensure_ascii=False)

# Índice O(1) por claveServicio para validar y enriquecer respuestas al instante
SERVICIOS_POR_CLAVE: dict[int, dict] = {
    int(item["claveServicio"]): item for item in CATALOGO_SIAC
}
INSTRUCCIONES_SISTEMA: str = construir_instrucciones_sistema(CATALOGO_TEXTO)

# Cliente Gemini reutilizable (inicialización perezosa para no fallar al importar)
_client: Optional[genai.Client] = None


def _obtener_modelo() -> str:
    """Devuelve el nombre del modelo configurado en .env o el valor por defecto."""
    return (os.getenv("GEMINI_MODEL") or DEFAULT_MODEL).strip() or DEFAULT_MODEL


def _obtener_timeout_ms() -> int:
    """Lee el timeout HTTP en milisegundos desde .env con mínimo seguro de 5s."""
    try:
        return max(5_000, int(os.getenv("GEMINI_TIMEOUT_MS", str(DEFAULT_TIMEOUT_MS))))
    except ValueError:
        return DEFAULT_TIMEOUT_MS


def _obtener_cliente() -> genai.Client:
    """Crea (una sola vez) y devuelve el cliente autenticado de Google GenAI."""
    global _client
    if _client is None:
        api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
        if not api_key:
            raise RuntimeError(
                "Falta la variable de entorno GEMINI_API_KEY. "
                "Configúrala en el archivo .env en la raíz del proyecto."
            )
        _client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=_obtener_timeout_ms()),
        )
    return _client


# =============================================================================
# 2. CONTRATO DE SALIDA ESTRUCTURADA (PYDANTIC)
# =============================================================================
class ResultadoClasificacion(BaseModel):
    """Esquema estricto que Gemini está obligado a respetar en su respuesta JSON."""

    coincide_imagen_texto: bool = Field(
        default=True,
        description="False si se enviaron imagen y texto pero se contradicen (ej. foto de luminaria y texto de bache). True si coinciden o si solo se envió uno de los dos.",
    )
    es_valido: bool = Field(
        description="True si es una incidencia ciudadana real en vía pública; False si es una foto/texto sin relación (selfie, juguete, comida, spam)."
    )
    es_jumapa: bool = Field(
        description="True SOLO si trata de agua potable, falta de agua, fugas de agua, drenaje o alcantarillado (corresponde a JUMAPA)."
    )
    en_catalogo_siac: bool = Field(
        description="True si existe un servicio adecuado dentro del catálogo SIAC proporcionado."
    )
    claveArea: Optional[int] = Field(
        default=None,
        description="Número exacto de claveArea del catálogo SIAC, o null si no aplica.",
    )
    claveServicio: Optional[int] = Field(
        default=None,
        description="Número exacto de claveServicio del catálogo SIAC, o null si no aplica.",
    )
    categoria_legible: str = Field(
        description="Nombre corto y amigable para mostrar al ciudadano (ej. 'Alumbrado Público', 'Aseo Público', 'Parques y Jardines', 'Agua / JUMAPA', 'Baches / Vialidad')."
    )
    prioridad: Literal["Alta", "Media", "Baja"] = Field(
        description="Alta si hay riesgo de accidente, seguridad o salud (ej. árbol por caer, cables, animal muerto, circuito apagado); Media para fallas normales; Baja para solicitudes menores."
    )
    confianza: float = Field(
        ge=0.0,
        le=1.0,
        description="Nivel de confianza de la clasificación entre 0.0 y 1.0.",
    )
    requiere_mas_detalle: bool = Field(
        description="True solo si el reporte parece válido pero la imagen o texto es demasiado ambiguo/borroso para clasificar con certeza."
    )
    url_redireccion: Optional[str] = Field(
        default=None,
        description=f"URL de redirección externa. Usar '{JUMAPA_URL}' si es_jumapa=True; null en cualquier otro caso.",
    )
    descripcion_formal: str = Field(
        description="Redacción clara, breve y formal del problema para enviar al campo 'peticion' del gobierno."
    )
    mensaje_ciudadano: str = Field(
        description="Mensaje corto y amable para el usuario en la app confirmando a dónde se enviará o por qué no procede."
    )


# =============================================================================
# 3. UTILIDADES DE PREPROCESAMIENTO Y NORMALIZACIÓN
# =============================================================================
def normalizar_tiempo_respuesta(valor: Optional[str]) -> str:
    """Estandariza los textos heterogéneos de `tiempoRespuesta` del SIAC.

    Ejemplos:
        - "10 DÍ" -> "10 días"
        - "1"     -> "1 día"
        - "5"     -> "5 días"
        - ""      -> "No especificado"
    """
    if not valor:
        return "No especificado"
    limpio = str(valor).strip()
    if not limpio:
        return "No especificado"
    match = re.search(r"(\d+)", limpio)
    if not match:
        return limpio
    dias = int(match.group(1))
    return "1 día" if dias == 1 else f"{dias} días"


def _preparar_imagen(
    ruta_imagen: Optional[str | Path] = None,
    imagen_bytes: Optional[bytes] = None,
) -> types.Part:
    """Prepara una fotografía para enviarla a Gemini de forma rápida y segura.

    Pasos que realiza:
    1. Abre la imagen desde memoria (`imagen_bytes`) o disco (`ruta_imagen`).
    2. Corrige la orientación EXIF (evita fotos de celular rotadas 90°).
    3. Convierte transparencias (RGBA/PNG) o modos raros a RGB sobre fondo blanco.
    4. Redimensiona proporcionalmente a máx. 1024px por lado (`thumbnail`).
    5. Comprime a JPEG (calidad 85) y devuelve un `types.Part` listo para Gemini.
    """
    fuente: io.BytesIO | Path
    if imagen_bytes is not None:
        if not imagen_bytes:
            raise UnidentifiedImageError("Los bytes de la imagen están vacíos.")
        fuente = io.BytesIO(imagen_bytes)
    elif ruta_imagen is not None:
        path_img = Path(ruta_imagen)
        if not path_img.exists():
            raise FileNotFoundError(f"No se encontró la imagen: {path_img}")
        fuente = path_img
    else:
        raise ValueError("No se proporcionó imagen.")

    with Image.open(fuente) as img:
        img_corregida = ImageOps.exif_transpose(img)
        if img_corregida.mode in ("RGBA", "LA") or (
            img_corregida.mode == "P" and "transparency" in img_corregida.info
        ):
            fondo = Image.new("RGB", img_corregida.size, (255, 255, 255))
            img_rgba = img_corregida.convert("RGBA")
            fondo.paste(img_rgba, mask=img_rgba.split()[-1])
            img_rgb = fondo
        elif img_corregida.mode != "RGB":
            img_rgb = img_corregida.convert("RGB")
        else:
            img_rgb = img_corregida.copy()

    img_rgb.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE), Image.Resampling.LANCZOS)

    buffer = io.BytesIO()
    img_rgb.save(buffer, format="JPEG", quality=85, optimize=True)
    return types.Part.from_bytes(data=buffer.getvalue(), mime_type="image/jpeg")


def _respuesta_error(
    codigo_error: str,
    mensaje_ciudadano: str,
    requiere_mas_detalle: bool = True,
) -> dict:
    """Construye una respuesta consistente cuando ocurre un error controlado.

    Mantiene exactamente las mismas llaves que una clasificación normal,
    agregando `"error"` para diagnóstico en el backend sin romper la app móvil.
    """
    return {
        "coincide_imagen_texto": True,
        "es_valido": False,
        "es_jumapa": False,
        "en_catalogo_siac": False,
        "claveArea": None,
        "claveServicio": None,
        "categoria_legible": "No clasificado",
        "prioridad": "Media",
        "confianza": 0.0,
        "requiere_mas_detalle": requiere_mas_detalle,
        "url_redireccion": None,
        "descripcion_formal": "",
        "mensaje_ciudadano": mensaje_ciudadano,
        "servicio_oficial": None,
        "tiempo_respuesta_dias": "No especificado",
        "error": codigo_error,
    }


def _extraer_resultado(respuesta: types.GenerateContentResponse) -> Optional[dict]:
    """Extrae el diccionario validado desde `respuesta.parsed` o `respuesta.text`."""
    parsed = getattr(respuesta, "parsed", None)
    if isinstance(parsed, ResultadoClasificacion):
        return parsed.model_dump()
    if isinstance(parsed, dict):
        return ResultadoClasificacion.model_validate(parsed).model_dump()

    texto_resp = getattr(respuesta, "text", None)
    if texto_resp:
        return ResultadoClasificacion.model_validate_json(texto_resp).model_dump()

    return None


# =============================================================================
# 4. FUNCIÓN PRINCIPAL DE CLASIFICACIÓN (SÍNCRONA)
# =============================================================================
def analizar_reporte(
    texto: str = "",
    ruta_imagen: Optional[str | Path] = None,
    imagen_bytes: Optional[bytes] = None,
) -> dict:
    """Clasifica un reporte ciudadano a partir de texto, imagen o ambos.

    Args:
        texto: Descripción escrita o dictada por voz por el ciudadano.
        ruta_imagen: Ruta local a una imagen (útil para pruebas locales).
        imagen_bytes: Bytes crudos de la imagen (útil para uploads en FastAPI).

    Returns:
        Diccionario JSON-serializable con la clasificación, nivel de confianza,
        prioridad, tiempo estimado normalizado, URL de redirección (si es JUMAPA)
        y claves oficiales validadas contra el catálogo SIAC.

    Raises:
        ValueError: Si no se envía ni texto ni imagen.
    """
    texto_limpio = (texto or "").strip()[:MAX_TEXT_CHARS]
    tiene_imagen = imagen_bytes is not None or ruta_imagen is not None

    if not texto_limpio and not tiene_imagen:
        raise ValueError("Debes enviar al menos un texto o una imagen.")

    contenido: list = []

    # Paso A: Preprocesar imagen si fue enviada
    if tiene_imagen:
        try:
            contenido.append(
                _preparar_imagen(ruta_imagen=ruta_imagen, imagen_bytes=imagen_bytes)
            )
        except (UnidentifiedImageError, FileNotFoundError, OSError, ValueError) as exc:
            logger.warning("Error procesando imagen del reporte: %s", exc)
            return _respuesta_error(
                codigo_error="imagen_invalida",
                mensaje_ciudadano=(
                    "No pudimos procesar la fotografía enviada. "
                    "Por favor intenta subir otra foto o describe el problema con texto."
                ),
                requiere_mas_detalle=True,
            )

    # Paso B: Agregar el texto delimitado para minimizar riesgos de prompt injection
    if texto_limpio:
        contenido.append(f"Reporte del ciudadano:\n\"\"\"\n{texto_limpio}\n\"\"\"")
    else:
        contenido.append(
            "El ciudadano solo envió esta fotografía sin texto. Analízala y clasifícala."
        )

    # Paso C: Llamar a Gemini con reintentos exponenciales ante picos 503/429
    try:
        client = _obtener_cliente()
        config_ia = types.GenerateContentConfig(
            system_instruction=INSTRUCCIONES_SISTEMA,
            response_mime_type="application/json",
            response_schema=ResultadoClasificacion,
            temperature=0.1,
            # Evita bloqueos indebidos en fotos de cables caídos o animales muertos
            safety_settings=[
                types.SafetySetting(
                    category=types.HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
                    threshold=types.HarmBlockThreshold.BLOCK_ONLY_HIGH,
                ),
            ],
        )
        respuesta = None
        for intento in range(MAX_RETRIES + 1):
            try:
                respuesta = client.models.generate_content(
                    model=_obtener_modelo(),
                    contents=contenido,
                    config=config_ia,
                )
                break
            except genai_errors.APIError as exc:
                codigo = getattr(exc, "code", None)
                if codigo in RETRYABLE_STATUS_CODES and intento < MAX_RETRIES:
                    espera = 1.5 * (2**intento)  # 1.5s, 3.0s, 6.0s
                    logger.warning(
                        "Gemini devolvió %s (intento %d/%d). Reintentando en %.1fs...",
                        codigo,
                        intento + 1,
                        MAX_RETRIES,
                        espera,
                    )
                    time.sleep(espera)
                    continue
                raise
    except genai_errors.APIError as exc:
        logger.error("Error de API Gemini: %s", exc)
        return _respuesta_error(
            codigo_error="error_api_gemini",
            mensaje_ciudadano=(
                "El servicio de clasificación inteligente está temporalmente saturado. "
                "Por favor intenta nuevamente en unos segundos."
            ),
            requiere_mas_detalle=False,
        )
    except TimeoutError as exc:
        logger.error("Timeout llamando a Gemini: %s", exc)
        return _respuesta_error(
            codigo_error="timeout_gemini",
            mensaje_ciudadano=(
                "El análisis tardó más de lo esperado. "
                "Por favor intenta nuevamente con una conexión estable."
            ),
            requiere_mas_detalle=False,
        )
    except Exception as exc:
        logger.exception("Error inesperado en analizar_reporte: %s", exc)
        return _respuesta_error(
            codigo_error="error_interno",
            mensaje_ciudadano=(
                "Ocurrió un problema inesperado al analizar tu reporte. "
                "Por favor intenta de nuevo."
            ),
            requiere_mas_detalle=False,
        )

    # Paso D: Extraer respuesta estructurada o manejar bloqueo de seguridad
    try:
        resultado = _extraer_resultado(respuesta)
    except Exception as exc:
        logger.warning("Respuesta malformada de Gemini: %s", exc)
        resultado = None

    if resultado is None:
        razon = None
        if getattr(respuesta, "candidates", None):
            razon = str(getattr(respuesta.candidates[0], "finish_reason", ""))
        logger.warning("Respuesta vacía o bloqueada por seguridad (finish_reason=%s)", razon)
        return _respuesta_error(
            codigo_error="bloqueo_seguridad_o_vacio",
            mensaje_ciudadano=(
                "No pudimos analizar automáticamente esta evidencia (posible imagen sensible o poco clara). "
                "Por favor describe brevemente el problema con texto para ayudarte a canalizarlo."
            ),
            requiere_mas_detalle=True,
        )

    # Paso E: Candados deterministas y enriquecimiento con datos oficiales SIAC
    resultado["confianza"] = round(
        max(0.0, min(1.0, float(resultado.get("confianza", 0.0)))), 3
    )
    resultado["descripcion_formal"] = " ".join(
        str(resultado.get("descripcion_formal", "")).split()
    )
    resultado["servicio_oficial"] = None
    resultado["tiempo_respuesta_dias"] = "No especificado"

    # Caso 0: Contradicción entre fotografía y texto -> detener y pedir corrección
    if tiene_imagen and texto_limpio and not resultado.get("coincide_imagen_texto", True):
        resultado["es_valido"] = False
        resultado["es_jumapa"] = False
        resultado["en_catalogo_siac"] = False
        resultado["claveArea"] = None
        resultado["claveServicio"] = None
        resultado["url_redireccion"] = None
        if not resultado.get("mensaje_ciudadano"):
            resultado["mensaje_ciudadano"] = (
                "La fotografía y la descripción no coinciden. "
                "Asegúrate de que ambos correspondan al mismo problema urbano."
            )
        return resultado

    # Caso 1: Reporte inválido o spam -> limpiar todas las claves
    if not resultado.get("es_valido"):
        resultado["es_jumapa"] = False
        resultado["en_catalogo_siac"] = False
        resultado["claveArea"] = None
        resultado["claveServicio"] = None
        resultado["url_redireccion"] = None
        return resultado

    # Caso 2: Reporte de agua/drenaje -> forzar redirección oficial a JUMAPA
    if resultado.get("es_jumapa"):
        resultado["en_catalogo_siac"] = False
        resultado["claveArea"] = None
        resultado["claveServicio"] = None
        resultado["url_redireccion"] = JUMAPA_URL
        return resultado

    # Caso 3: Reporte urbano normal -> validar que la clave realmente exista en SIAC
    resultado["url_redireccion"] = None
    clave_serv = resultado.get("claveServicio")

    if resultado.get("en_catalogo_siac") and clave_serv in SERVICIOS_POR_CLAVE:
        oficial = SERVICIOS_POR_CLAVE[clave_serv]
        resultado["claveArea"] = int(oficial["claveArea"])
        resultado["claveServicio"] = int(oficial["claveServicio"])
        resultado["servicio_oficial"] = oficial["servicio"]
        resultado["tiempo_respuesta_dias"] = normalizar_tiempo_respuesta(
            oficial.get("tiempoRespuesta")
        )
    elif resultado.get("en_catalogo_siac"):
        # Candado anti-alucinación: si Gemini inventa una clave, se bloquea aquí
        logger.warning("La IA devolvió una claveServicio inexistente: %s", clave_serv)
        resultado["en_catalogo_siac"] = False
        resultado["claveArea"] = None
        resultado["claveServicio"] = None
        resultado["confianza"] = min(resultado["confianza"], 0.4)
        resultado["requiere_mas_detalle"] = True

    return resultado


if __name__ == "__main__":
    # Ejecución rápida desde consola para probar una sola imagen de fixture
    ejemplo = BACKEND_DIR / "tests" / "fixtures" / "prueba2.jpg"
    print(f"--- PRUEBA RÁPIDA ({ejemplo.name}) ---")
    res = analizar_reporte(ruta_imagen=ejemplo)
    print(json.dumps(res, indent=2, ensure_ascii=False))
