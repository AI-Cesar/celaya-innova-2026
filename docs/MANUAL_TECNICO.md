<p align="center">
  <img src="../mobile/assets/logo-celaya.svg" alt="Gobierno Municipal de Celaya 2024–2027" width="260" />
</p>

# Manual Técnico — Celaya Innova: Reporte Ciudadano Inteligente

> **Documentación técnica oficial · Hackathon Celaya Innova 2026**  
> Basada estrictamente en la implementación real del monorepo (`backend/` y `mobile/`).

| Campo | Detalle |
| :--- | :--- |
| **Proyecto** | Celaya Innova — Reporte Ciudadano Inteligente |
| **Evento** | Hackathon Celaya Innova 2026 · Gobierno Municipal de Celaya 2024–2027 |
| **Equipo** | César Noé Martínez Rodríguez - Luis Enrique Calderón Galván - Eliceo Cárdenas Rodríguez (Universidad Politécnica de Guanajuato) |
| **Versión** | 1.0.0 |
| **Fecha** | Diciembre 2026 |
| **Repositorio GitHub** | https://github.com/AI-Cesar/celaya-innova-2026 |
| **API en Producción (Swagger / OpenAPI)** | https://celaya-innova-2026.onrender.com/docs |

---

## Tabla de Contenidos

1. [Arquitectura General](#1-arquitectura-general)
2. [Estructura del Monorepo](#2-estructura-del-monorepo)
3. [Motor de Inteligencia Artificial](#3-motor-de-inteligencia-artificial)
4. [Integración SOAP con SIAC, Geolocalización y Base de Datos Propia](#4-integración-soap-con-siac-geolocalización-y-base-de-datos-propia)
5. [Referencia de API REST](#5-referencia-de-api-rest)
6. [Guía de Instalación, Despliegue y Portabilidad iOS](#6-guía-de-instalación-despliegue-y-portabilidad-ios)

---

## 1. Arquitectura General

**Celaya Innova** implementa una arquitectura de **backend puente desacoplado** que conecta una aplicación móvil ciudadana multiplataforma (React Native / Expo) con tres piezas centrales: un motor de clasificación multimodal con Inteligencia Artificial (Google Gemini), el WebService SOAP oficial del SIAC Celaya y una base de datos propia en SQLite con almacenamiento de evidencias fotográficas y coordenadas GPS.

```mermaid
flowchart LR
    subgraph Mobile["App Móvil (React Native 0.88 / Expo 58)"]
        M1["ReportarScreen<br/>Cámara/Galería + GPS + Formulario"]
        M2["ConfirmacionModal<br/>Resumen IA + Datos de contacto"]
        M3["MisReportesScreen<br/>Historial local + Consulta de folio"]
        M4["AsyncStorage<br/>Contacto, reportes y URL API"]
    end

    subgraph Backend["Backend Puente (FastAPI · Docker / Render)"]
        B1["API REST (main.py)<br/>/api/clasificar · /api/reportes<br/>/api/catalogos · /api/mapa/incidencias"]
        B2["Motor IA (ai/clasificador.py)<br/>Preprocesamiento Pillow + Candados"]
        B3["Geo & Dedup (geo.py)<br/>BBox Celaya + Haversine 80m + Match colonia"]
        B4["Cliente SOAP (siac_client.py)<br/>XML saxutils + Circuit Breaker"]
    end

    subgraph Externos["Servicios Externos y Persistencia"]
        E1["Google Gemini API<br/>gemini-3.5-flash-lite<br/>Salida Pydantic estructurada"]
        E2["WebService SOAP SIAC Celaya<br/>ConsultaCatalogosSIAC<br/>RegistraReporteSIAC (Column1)<br/>ConsultaEstatusReporteSIAC"]
        E3["SQLite WAL + /uploads<br/>Fotos (8 MB), GPS lat/lon,<br/>apoyos y cola PENDIENTE_SINCRONIZAR"]
        E4["OpenStreetMap Nominatim<br/>Geocodificación inversa GPS"]
        E5["Ventanilla Virtual JUMAPA<br/>Redirección agua/drenaje"]
    end

    M1 -->|"POST /api/clasificar (multipart)"| B1
    M2 -->|"POST /api/reportes (multipart)"| B1
    M3 -->|"GET /api/reportes/{folio}/estatus"| B1
    M1 -.-> M4
    M3 -.-> M4

    B1 --> B2
    B1 --> B3
    B1 --> B4

    B2 -->|"Imagen 1024px JPEG + Prompt 72 servicios"| E1
    B2 -.->|"URL oficial si es_jumapa=true"| E5
    B3 -->|"Reverse Geocode (si falta colonia/calle)"| E4
    B4 -->|"SOAP 1.1 text/xml"| E2
    B1 -->|"Persistencia local ligada a folio_siac"| E3
```

### Flujo operativo de extremo a extremo

1. **Despertar silencioso (*warm-up*)**: Al abrir la aplicación móvil (`mobile/App.js`), se envía una petición silenciosa `GET /health` a `https://celaya-innova-2026.onrender.com` para reactivar el contenedor de Render y se hidratan contacto y reportes previos desde `AsyncStorage`.
2. **Captura y ubicación en el dispositivo**: `ReportarScreen.js` solicita permiso de ubicación (`expo-location`) para prellenar calle, número y colonia mediante geocodificación inversa nativa, y permite adjuntar fotografía con `expo-image-picker` (cámara o galería, `quality: 0.78`) y/o texto descriptivo (hasta 1,000 caracteres).
3. **Clasificación multimodal**: La app envía `multipart/form-data` (mediante `XMLHttpRequest` nativo en `mobile/src/services/api.js` para evitar incidencias conocidas de `fetch` + `AbortController` en Android) a `POST /api/clasificar`. FastAPI delega a `analizar_reporte()`, que preprocesa la imagen, invoca Gemini con esquema Pydantic estricto y aplica candados deterministas contra los 72 servicios vigentes.
4. **Confirmación y registro dual**: En `ConfirmacionModal.js` el ciudadano verifica el resumen, puede ajustar la descripción formal y opcionalmente guarda sus datos de contacto en el dispositivo. Al confirmar, la app llama a `POST /api/reportes`, que guarda fotografía y GPS en SQLite + `/uploads`, resuelve `claveColonia` y ejecuta `RegistraReporteSIAC` por SOAP para obtener el folio oficial `Column1`.
5. **Seguimiento en vivo**: Desde `MisReportesScreen.js`, la app consulta `GET /api/reportes/{folio}/estatus` para refrescar en vivo los 4 estados oficiales del SIAC (`1=NUEVO`, `2=EN PROCESO`, `3=TERMINADO`, `4=NO PROCEDE`) y las observaciones de la cuadrilla.

---

## 2. Estructura del Monorepo

```text
celaya-innova-2026/
├── Dockerfile                        # Imagen Python 3.11-slim lista para Render / contenedores
├── .dockerignore                     # Excluye .env, mobile/, docs/, BD local y cachés del build
├── .env.example                      # Plantilla oficial de variables de entorno
├── backend/                          # API puente FastAPI, motor IA, cliente SOAP y pruebas
│   ├── requirements.txt              # Dependencias Python (FastAPI, google-genai, Pillow, httpx, etc.)
│   ├── app/
│   │   ├── main.py                   # Aplicación FastAPI, rutas REST, CORS, /uploads y circuit breaker
│   │   ├── config.py                 # Carga de .env y objeto Settings centralizado
│   │   ├── db.py                     # Esquema SQLite (tabla reportes, WAL, zona America/Mexico_City)
│   │   ├── geo.py                    # BBox Celaya, Haversine, Nominatim y match difuso de colonias
│   │   ├── siac_client.py            # Cliente SOAP 1.1 SIAC con escape XML (saxutils) y parser JSON
│   │   └── ai/
│   │       ├── clasificador.py       # Preprocesamiento Pillow, cliente Gemini, Pydantic y candados
│   │       └── prompts.py            # Reglas de negocio, prompt del sistema y URL oficial JUMAPA
│   ├── data/
│   │   ├── catalogo_siac.json        # 72 servicios vigentes (áreas 105, 106 y 109)
│   │   ├── catalogo_colonias.json    # 423 colonias oficiales de Celaya (respaldo local limpio)
│   │   └── siac_bridge.db            # Base de datos SQLite generada en ejecución local
│   ├── scripts/
│   │   ├── descargar_catalogos.py    # Descarga/actualiza catálogos JSON desde ConsultaCatalogosSIAC
│   │   └── probar_siac.py            # Utilidad CLI para probar SOAP en vivo (catálogos, registro, estatus)
│   ├── tests/
│   │   ├── test_basico.py            # Pruebas pytest (parser SOAP, circuit breaker, precheck, CORS, API)
│   │   ├── test_clasificador.py      # Suite unitaria (4 pruebas) + benchmark IA (13 casos reales)
│   │   └── fixtures/                 # Imágenes de prueba (prueba.jpg, prueba2.jpg, prueba.jpeg)
│   └── uploads/                      # Evidencias fotográficas servidas vía StaticFiles (/uploads)
├── mobile/                           # Aplicación móvil React Native + Expo
│   ├── App.js                        # Raíz, warm-up /health, navegación de 2 pestañas y splash
│   ├── app.json                      # Configuración Expo, permisos Android/iOS e ID de proyecto EAS
│   ├── eas.json                      # Perfiles de compilación EAS (development, preview APK, production AAB)
│   ├── package.json                  # Dependencias JS/Expo SDK 58 y scripts
│   ├── assets/                       # Logo oficial Celaya (SVG/PNG), íconos adaptativos y splash
│   └── src/
│       ├── screens/
│       │   ├── ReportarScreen.js     # Captura foto/texto, GPS automático/manual y disparo de análisis
│       │   └── MisReportesScreen.js  # Buscador manual de folios e historial local actualizable
│       ├── components/
│       │   ├── AppHeader.js          # Encabezado institucional guinda/dorado con acceso a config técnica
│       │   ├── BottomTabBar.js       # Navegación inferior ("Reportar" y "Mis Reportes" con contador)
│       │   ├── ConfirmacionModal.js  # Modal de revisión IA, redirección JUMAPA, contacto y folio
│       │   ├── SiacStatusBar.js      # Línea de tiempo visual de 3 pasos + tarjeta "No procede"
│       │   ├── ServerConfigModal.js  # Modal técnico para probar/cambiar URL de backend
│       │   └── SplashView.js         # Pantalla de bienvenida animada con identidad municipal
│       ├── services/
│       │   ├── api.js                # Cliente HTTP (XHR para multipart + fetch con timeout para GET)
│       │   └── storage.js            # Persistencia en AsyncStorage (contacto, reportes, URL API)
│       └── theme/
│           └── colors.js             # Paleta PANTONE oficial Gobierno Municipal de Celaya 2024–2027
└── docs/                             # Documentación oficial del proyecto
    ├── Manual_SIAC_API.pdf           # Especificación oficial del WebService SOAP SIAC
    ├── MANUAL_TECNICO.md             # Este documento (versión GitHub)
    ├── Manual_Tecnico.html           # Versión editorial imprimible a PDF
    ├── MANUAL_USUARIO.md             # Manual ciudadano en Markdown
    └── Manual_Usuario.html           # Manual ciudadano editorial imprimible a PDF
```

---

## 3. Motor de Inteligencia Artificial

El motor de clasificación reside en `backend/app/ai/clasificador.py` (ejecución, preprocesamiento, resiliencia y candados) y `backend/app/ai/prompts.py` (reglas de negocio y construcción del *system prompt*). Esta separación permite ajustar criterios de clasificación sin tocar la integración con el SDK `google-genai`.

### 3.1 Catálogo oficial cargado en memoria

Al iniciar el backend, `clasificador.py` lee una sola vez `backend/data/catalogo_siac.json` (generado con `backend/scripts/descargar_catalogos.py`) y construye el índice `SERVICIOS_POR_CLAVE` para validación en tiempo `O(1)`:

| `claveArea` | Nombre oficial en SIAC | Servicios vigentes |
| :---: | :--- | :---: |
| `109` | `ReportedeAlumbradoPublico` | 38 |
| `105` | `ReportedeParquesyJardines` | 26 |
| `106` | `ReportedeAseoPublico` | 8 |
| **Total** | **3 áreas municipales activas** | **72 servicios** |

### 3.2 Preprocesamiento seguro de fotografías (`_preparar_imagen`)

Antes de enviar cualquier fotografía a Gemini, el módulo aplica cinco pasos deterministas con **Pillow**:

1. **Lectura flexible**: Acepta bytes en memoria (`imagen_bytes`, usados por FastAPI) o ruta local (`ruta_imagen`, usada por el benchmark).
2. **Corrección de rotación EXIF**: Ejecuta `ImageOps.exif_transpose(img)` para evitar que fotografías tomadas en vertical desde teléfonos celulares lleguen rotadas 90° al modelo visual.
3. **Normalización de espacio de color**: Compone imágenes con canal alfa (`RGBA`, `LA` o paleta `P` con transparencia) sobre fondo blanco `(255, 255, 255)` y convierte cualquier otro modo a `RGB`.
4. **Redimensionamiento proporcional**: Reduce el lado mayor a un máximo de **1024 px** (`MAX_IMAGE_SIDE = 1024`) mediante remuestreo `Image.Resampling.LANCZOS`, optimizando latencia y consumo de tokens.
5. **Compresión JPEG**: Serializa en memoria con calidad **85** (`optimize=True`) y construye un `types.Part.from_bytes(..., mime_type="image/jpeg")`.

El texto ciudadano se recorta a un máximo de **1,000 caracteres** (`MAX_TEXT_CHARS = 1000`) y se envuelve entre delimitadores `"""..."""` para mitigar intentos de *prompt injection*.

### 3.3 Salidas estructuradas con Pydantic (`ResultadoClasificacion`)

Las llamadas utilizan `gemini-3.5-flash-lite` (configurable mediante `GEMINI_MODEL`), `temperature=0.1`, `response_mime_type="application/json"` y `response_schema=ResultadoClasificacion`:

| Campo | Tipo | Función en el sistema |
| :--- | :--- | :--- |
| `coincide_imagen_texto` | `bool` | Detecta contradicciones cuando se envían foto y texto simultáneamente (ej. foto de luminaria + texto de bache). |
| `es_valido` | `bool` | Distingue incidencias urbanas reales en vía pública de spam, selfies, juguetes o bromas. |
| `es_jumapa` | `bool` | Identifica agua potable, fugas, baja presión, medidores, drenaje o coladeras tapadas. |
| `en_catalogo_siac` | `bool` | Indica si existe un servicio adecuado dentro de los 72 servicios activos. |
| `claveArea` | `Optional[int]` | Clave exacta del área SIAC (`105`, `106`, `109`) o `null`. |
| `claveServicio` | `Optional[int]` | Clave exacta del servicio SIAC o `null`. |
| `categoria_legible` | `str` | Etiqueta clara para el ciudadano (ej. `"Alumbrado Público"`, `"Agua / JUMAPA"`). |
| `prioridad` | `"Alta" \| "Media" \| "Baja"` | Riesgo de seguridad/salud (`Alta`), falla común (`Media`), solicitud menor (`Baja`). |
| `confianza` | `float` (`0.0–1.0`) | Nivel de certeza de la clasificación (acotado y redondeado a 3 decimales). |
| `requiere_mas_detalle` | `bool` | `True` si la incidencia parece real pero la evidencia es borrosa/ambigua (`confianza < 0.65`). |
| `url_redireccion` | `Optional[str]` | URL oficial de JUMAPA si `es_jumapa=True`; `null` en cualquier otro caso. |
| `descripcion_formal` | `str` | Redacción formal de 1–2 oraciones lista para el campo `peticion` del SIAC. |
| `mensaje_ciudadano` | `str` | Explicación amable para mostrar en el modal de la app móvil. |

Post-clasificación, `analizar_reporte()` enriquece la respuesta con `servicio_oficial` (nombre exacto en el catálogo) y `tiempo_respuesta_dias` (normalizado con `normalizar_tiempo_respuesta()`: `"10 DÍ"` → `"10 días"`, `"1"` → `"1 día"`, `""` → `"No especificado"`).

### 3.4 Reglas de negocio, candados deterministas y manejo de errores

- **Candado anti-alucinaciones**: Tras recibir el JSON de Gemini, el código verifica `claveServicio in SERVICIOS_POR_CLAVE`. Si es válida, sobrescribe `claveArea`, `claveServicio` y `servicio_oficial` directamente desde el catálogo oficial. Si el modelo llegara a inventar una clave inexistente, se bloquea de inmediato (`en_catalogo_siac=False`, claves a `None`, `confianza <= 0.4`, `requiere_mas_detalle=True`).
- **Coherencia imagen–texto (Caso 0)**: Si se enviaron foto y texto y `coincide_imagen_texto` es `False`, el candado invalida las claves y detiene el envío; la app móvil despliega una alerta solicitando corregir foto o descripción.
- **Detección de JUMAPA (Caso 2)**: Fuerza `en_catalogo_siac=False`, claves a `None` y `url_redireccion = "http://ventanillavirtual.jumapacelaya.gob.mx/noagua"`. Adicionalmente, `main.py` aplica una segunda salvaguarda textual (`_es_jumapa`) al momento de registrar.
- **Exclusión de servicios con costo a particulares e interdependencias**: La regla 7 de `prompts.py` prohíbe asignar a reportes ciudadanos en vía pública las 5 claves privadas/interinstitucionales:
  - `35` — *Apoyo técnico en interdependencias* (Área 109)
  - `37` — *Recolección poda de ramas y pasto a particulares* (Área 105)
  - `39` — *Cotización de poda y/o tala de árboles en predios particulares* (Área 105)
  - `40` — *Cotización de limpieza de lotes baldíos (predio particular)* (Área 105)
  - `59` — *Servicio de recolección especial (comercios e industrias)* (Área 106)
- **Priorización de claves específicas**: Desempata casos frecuentes del catálogo (ej. 1–3 lámparas apagadas → `15` en lugar de `153`; >3 lámparas consecutivas o cuadra a oscuras → `3`; no pasó camión recolector → `155`; árbol caído → `50`; enjambre en vialidad `149` o parque `151` evitando los duplicados `150`/`152`; evitar genéricos `34`, `51` y `54`).
- **Manejo seguro de errores y reintentos**:
  - Configura `HARM_CATEGORY_DANGEROUS_CONTENT` con `BLOCK_ONLY_HIGH` para evitar bloqueos falsos en fotografías legítimas de cables eléctricos caídos o animales muertos en vía pública.
  - Aplica hasta **3 reintentos con *backoff* exponencial** (`1.5 s`, `3.0 s`, `6.0 s`) ante códigos temporales `429, 500, 502, 503, 504` y timeout HTTP configurable (`GEMINI_TIMEOUT_MS=25000`).
  - Ante cualquier fallo controlado, `_respuesta_error()` preserva exactamente el mismo contrato de llaves agregando `"error"` (`imagen_invalida`, `error_api_gemini`, `timeout_gemini`, `bloqueo_seguridad_o_vacio`, `error_interno`) sin derribar FastAPI ni romper la app móvil.

### 3.5 Métricas reales del benchmark (`backend/tests/test_clasificador.py`)

El script `backend/tests/test_clasificador.py` ejecuta **4 pruebas unitarias locales** (normalización de tiempos `"10 DÍ"`, `"1"`, `""` y tolerancia sin *crash* ante bytes de imagen corrupta) y **13 casos reales contra Gemini** (3 fotografías de `backend/tests/fixtures/` + 10 casos críticos de texto):

| Métrica del Benchmark | Resultado Obtenido | Criterio / Validación |
| :--- | :---: | :--- |
| **Pruebas unitarias locales (offline)** | **4 / 4 (100%)** | Normalización SIAC + manejo seguro de imagen corrupta |
| **Precisión en clasificación IA** | **13 / 13 (100%)** | 3 imágenes fixture + 10 textos (alumbrado, aseo, parques, JUMAPA, baches, spam) |
| **Claves SIAC inventadas (alucinaciones)** | **0 (0%)** | Validación estricta contra `SERVICIOS_POR_CLAVE` (72 claves) |
| **Servicios pagados asignados indebidamente** | **0 (0%)** | Exclusión garantizada de claves `{35, 37, 39, 40, 59}` |
| **Latencia promedio de clasificación** | **4.93 s** | Medida de extremo a extremo con `gemini-3.5-flash-lite` |

<details>
<summary>Ver los 13 casos evaluados en <code>backend/tests/test_clasificador.py</code></summary>

1. Foto inválida (`prueba.jpg` — juguete) → `es_valido=False`, claves `None`.
2. Foto nocturna alumbrado (`prueba2.jpg`) → Área `109`, clave válida en `{15, 3, 8, 22}`.
3. Foto diurna lámpara abierta (`prueba.jpeg`) → Área `109`, clave válida en `{28, 6, 16, 20}`.
4. 1 lámpara apagada → Área `109`, clave `15` (priorizada sobre `153`).
5. Circuito apagado (>3 lámparas seguidas) → Área `109`, clave `3`.
6. Fuga de agua potable y coladera tapada → `es_jumapa=True`, `url_redireccion=JUMAPA_URL`.
7. Bache en pavimento (fuera de catálogo activo) → `es_valido=True`, `en_catalogo_siac=False`.
8. Animal muerto en vía pública → Área `106`, clave en `{60, 61, 62}`.
9. Escombros y muebles viejos en esquina → Área `106`, clave en `{60, 61, 62}`.
10. No pasó el camión recolector → Área `106`, clave `155`.
11. Árbol caído en parque → Área `105`, clave `50`.
12. Enjambre de abejas en parque → Área `105`, clave en `{149, 151}` y tiempo normalizado `"10 días"`.
13. Texto spam / broma → `es_valido=False`, claves `None`.

</details>

---

## 4. Integración SOAP con SIAC, Geolocalización y Base de Datos Propia

### 4.1 Consumo SOAP en `backend/app/siac_client.py`

El cliente SOAP se comunica con el servicio municipal (`NS = "http://siacApp.gob/"`) mediante `httpx.post` con encabezados `Content-Type: text/xml; charset=utf-8` y `SOAPAction: http://siacApp.gob/<Operacion>`, soportando alternar entre el entorno HTTP de pruebas (`http://td.celaya.biz:9095/WebService.asmx`) y HTTPS (`https://hackaton2026.celaya.gob.mx/WebService.asmx`) con certificado opcional (`SIAC_CA_BUNDLE`) y timeout de `6.0 s`.

- **Escape seguro de XML**: `_envelope()` sanitiza todos los valores con `xml.sax.saxutils.escape(str(v))` para prevenir inyección XML o errores de parseo por caracteres como `&`, `<` o `>` presentes en descripciones o nombres ciudadanos.
- **Extracción XML → JSON**: `parse_response()` recorre el árbol XML (`xml.etree.ElementTree`), localiza el nodo `*Result`, decodifica el texto JSON embebido y retorna la lista `Table`.
- **Operaciones implementadas**:
  - `ConsultaCatalogosSIAC`: Consulta `catalogoAreas`, `catalogoServiciosxArea` (respetando el parámetro literal `<calveArea>` definido en el WSDL municipal) y `catalogoColonias` (filtrando `claveColonia != 1` y el texto placeholder `"SELECCIONE..."`). Las respuestas se cachean en memoria durante `CATALOG_TTL_SECONDS=3600` y las colonias cuentan con respaldo local en `backend/data/catalogo_colonias.json` (423 colonias).
  - `RegistraReporteSIAC`: Envía los 11 campos oficiales (`claveServicio`, `claveColonia`, `calle`, `numero`, `entrecalle1`, `entrecalle2`, `peticion`, `nombreSolicitante`, `domicilioSolicitante`, `telefono`, `mail`) y extrae el folio entero `Column1`.
  - `ConsultaEstatusReporteSIAC`: Consulta por `{"Column1": folio}`, consolida múltiples filas devueltas por SIAC, elimina espacios en llaves (ej. `"fecha Captura"` → `"fechaCaptura"`), ordena por `fechaModificacion`, concatena observaciones únicas con `" | "` y mapea el estatus oficial (`1: NUEVO`, `2: EN PROCESO`, `3: TERMINADO`, `4: NO PROCEDE`).
- **Patrón Circuit Breaker (`_try_register` y `POST /api/sincronizar`)**: Todo reporte se inserta primero en SQLite como `PENDIENTE_SINCRONIZAR`. Si `RegistraReporteSIAC` responde con éxito, pasa a `SINCRONIZADO` con su `folio_siac` (`Column1`); si el WebService municipal no responde o arroja `SiacError`, la evidencia y los datos quedan resguardados localmente junto con `siac_error` para reintentarse posteriormente vía `POST /api/sincronizar`.

### 4.2 Resolución de `claveColonia` y detección de duplicados (`backend/app/geo.py`)

- **Validación geográfica (`en_celaya`)**: Verifica que las coordenadas caigan dentro del *bounding box* de Celaya, Guanajuato (`lat ∈ [20.40, 20.65]`, `lon ∈ [-101.00, -100.65]`). Coordenadas fuera de rango producen `HTTP 422`.
- **Resolución automática de `claveColonia` (`match_colonia` + `reverse_geocode`)**:
  1. Si el cliente ya envió `clave_colonia`, se utiliza directamente.
  2. Si se envió el nombre textual `colonia`, `match_colonia()` normaliza acentos (Unicode NFD), puntos y mayúsculas (`_norm`) y busca coincidencia exacta o difusa (`difflib.get_close_matches(..., n=1, cutoff=0.6)`) contra el catálogo oficial de colonias SIAC.
  3. Si aún no hay coincidencia y se recibieron coordenadas GPS (`lat`, `lon`), `reverse_geocode()` consulta OpenStreetMap Nominatim (`format=jsonv2`, `zoom=18`, `addressdetails=1`, timeout `5 s`) para inferir `colonia`, `calle` y `numero` y volver a ejecutar `match_colonia()`.
- **Detección espacial de duplicados (`haversine_m`)**: En `POST /api/reportes/precheck`, calcula la distancia geodésica en metros (`R = 6,371,000 m`) contra reportes abiertos (`estatus IS NULL OR estatus IN (1, 2)`) del mismo `clave_servicio`. Cualquier reporte dentro del radio `DEDUP_RADIO_METROS` (**80 metros** por defecto) marca `duplicado_probable: true` y se devuelve ordenado por `distancia_m`, permitiendo apoyar el reporte existente (`POST /api/reportes/{rep_id}/apoyar`) y elevar su `urgencia = clamp(0, 100, int(0.7 * severidad + min(apoyos * 6, 30)))`.

### 4.3 Base de Datos propia (`backend/app/db.py`)

**Justificación técnica**: El contrato SOAP del SIAC (`RegistraReporteSIAC`) únicamente admite campos de texto y claves numéricas; **no recibe archivos de imagen ni coordenadas GPS (`lat`, `lon`)**, ni ofrece deduplicación espacial, conteo de apoyos comunitarios o persistencia temporal ante indisponibilidad del WebService. Por ello, el backend puente mantiene una base de datos propia en **SQLite 3** (`PRAGMA journal_mode=WAL`, `PRAGMA foreign_keys=ON`, `timeout=10`, timestamps en zona horaria `America/Mexico_City`) que vincula cada fotografía almacenada en `/uploads/<uuid>.<ext>` (máx. 8 MB) y sus coordenadas GPS con el folio oficial municipal mediante la columna `folio_siac INTEGER UNIQUE` (`Column1`).

#### Esquema real de la tabla `reportes`

| Columna | Tipo SQLite / Restricciones | Descripción |
| :--- | :--- | :--- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Identificador local interno en la BD puente |
| `folio_siac` | `INTEGER UNIQUE` | Folio oficial `Column1` devuelto por `RegistraReporteSIAC` |
| `sync_status` | `TEXT NOT NULL DEFAULT 'PENDIENTE_SINCRONIZAR'` | Estado de sincronización (`SINCRONIZADO` \| `PENDIENTE_SINCRONIZAR`) |
| `siac_error` | `TEXT` | Detalle del error SOAP (máx. 500 chars) si falló el envío |
| `clave_servicio` | `INTEGER NOT NULL` | Clave oficial del servicio SIAC |
| `servicio` | `TEXT` | Nombre oficial del servicio (resuelto desde catálogo si no se envía) |
| `clave_colonia` | `INTEGER` | Clave oficial de colonia SIAC resuelta |
| `colonia` | `TEXT` | Nombre oficial de la colonia |
| `calle`, `numero`, `entrecalle1`, `entrecalle2` | `TEXT` | Dirección y referencias del incidente |
| `peticion` | `TEXT` | Descripción formal enviada al SIAC |
| `nombre`, `domicilio`, `telefono`, `mail` | `TEXT` | Datos del solicitante (opcionales, con valores por defecto) |
| `lat`, `lon` | `REAL` | Coordenadas GPS capturadas en Celaya |
| `foto_path` | `TEXT` | Ruta en disco del archivo de evidencia (expuesta en API como `foto_url`) |
| `categoria` | `TEXT` | Categoría legible asignada por IA |
| `severidad` | `INTEGER DEFAULT 50` | Severidad inicial (`Alta=85`, `Media=55`, `Baja=25`, default `50`) |
| `apoyos` | `INTEGER NOT NULL DEFAULT 0` | Contador de apoyos ciudadanos recibidos |
| `urgencia` | `INTEGER NOT NULL DEFAULT 50` | Índice compuesto `0–100` calculado a partir de severidad y apoyos |
| `estatus` | `INTEGER` | Último código de estatus SIAC conocido (`1..4`) |
| `estatus_texto` | `TEXT` | Etiqueta textual del estatus (`NUEVO`, `EN PROCESO`, `TERMINADO`, `NO PROCEDE`) |
| `observaciones` | `TEXT` | Observaciones consolidadas desde SIAC |
| `created_at`, `updated_at` | `TEXT NOT NULL` | Fechas ISO-8601 en zona `America/Mexico_City` (default `-6 hours`) |

**Índices definidos**: `idx_rep_servicio ON reportes(clave_servicio)` y `idx_rep_sync ON reportes(sync_status)`.

---

## 5. Referencia de API REST

Todos los endpoints listados a continuación corresponden exactamente a `backend/app/main.py` (documentación interactiva disponible en `/docs` y `/redoc`):

| Método | Ruta | Qué recibe | Qué devuelve |
| :---: | :--- | :--- | :--- |
| `GET` | `/health` | Sin parámetros | Estado de salud de SQLite y SOAP SIAC (`status`, `db`, `siac`, `siac_error`, `siac_latency_ms`, `total_ms`). |
| `POST` | `/api/clasificar`<br/>*(alias `/clasificar`)* | `multipart/form-data`: `texto` (Form, opcional) y/o `foto` o `imagen` (File, máx. 8 MB). Requiere al menos uno (`422` si faltan, `415` si no es imagen, `413` si >8 MB). | JSON de `analizar_reporte()`: clasificación Pydantic validada (`coincide_imagen_texto`, `es_valido`, `es_jumapa`, `en_catalogo_siac`, `claveArea`, `claveServicio`, `categoria_legible`, `prioridad`, `confianza`, `requiere_mas_detalle`, `url_redireccion`, `descripcion_formal`, `mensaje_ciudadano`, `servicio_oficial`, `tiempo_respuesta_dias`). |
| `GET` | `/api/catalogos` | Query opcional `clave_area` (`int`). | Sin parámetro: `areas`, `areas_fallback`, `colonias` (limpias) y `jumapa_url`. Con `clave_area`: `{claveArea, servicios}`. (`503` si SIAC falla). |
| `POST` | `/api/reportes/precheck` | `Form`: `lat` (`float`), `lon` (`float`), `clave_servicio` (`int`). | `{duplicado_probable: bool, cercanos: [...]}` con reportes abiertos del mismo servicio a `<= 80 m` y su `distancia_m`. |
| `POST` | `/api/reportes` | `multipart/form-data`: `clave_servicio` (obligatorio); opcionales `lat`, `lon`, `texto`, `categoria`, `servicio`, `prioridad`, `severidad`, `clave_colonia`, `colonia`, `calle`, `numero`, `entrecalle1`, `entrecalle2`, `nombre`, `domicilio`, `telefono`, `mail`, `foto` o `imagen`. | `201 Created`: `{registrado, sync_status, folio_siac, Column1, folio, estatus_codigo, estatus_texto, fecha_registro, mensaje, reporte}` (o redirección JUMAPA `{registrado: false, redirigir_a, mensaje}`). `422` si fuera de Celaya o colonia no resuelta. |
| `POST` | `/reportes` | `application/json` (`ReporteJsonIn`): `claveServicio` (obligatorio) y campos opcionales (`claveArea`, `claveColonia`, `colonia`, `calle`, `numero`, `entrecalle1`, `entrecalle2`, `peticion`, `nombreSolicitante`, `domicilioSolicitante`, `telefono`, `mail`, `latitud`/`lat`, `longitud`/`lon`, `categoria_legible`/`categoria`, `servicio_oficial`, `prioridad`, `severidad`, `tiempo_respuesta_dias`). | `201 Created`: Misma estructura de respuesta que `POST /api/reportes` (sin archivo adjunto). |
| `POST` | `/api/reportes/{rep_id}/apoyar` | Path: `rep_id` (`int`, ID local SQLite). | Registro del reporte actualizado con `apoyos + 1` y `urgencia` recalculada (`404` si no existe). |
| `GET` | `/api/reportes` | Query opcional `limit` (`int`, default `50`, máximo `200`). | Arreglo JSON con los reportes más recientes almacenados en SQLite (con `foto_url`). |
| `GET` | `/api/reportes/{folio}/estatus`<br/>*(alias `/reportes/{folio}/estatus`)* | Path: `folio` (`int`, folio oficial SIAC `Column1`). | Estatus en vivo consolidado desde SIAC (actualizando SQLite si existe localmente) con `Column1`, `folio`, `folio_siac`, `estatus`, `estatus_codigo`, `estatus_texto`, `observacion`/`observaciones`, `fecha_captura`, `fecha_actualizacion`, `categoria_legible`, `servicio_oficial`, `reporte`, `estatus_en_vivo` y `aviso`. (`404` si no existe, `503` si falla SIAC sin registro local). |
| `GET` | `/api/reportes/{rep_id}` | Path: `rep_id` (`int`, ID local SQLite). | `{reporte, estatus_en_vivo, aviso}` refrescando SIAC si tiene `folio_siac` (`404` si no existe). |
| `POST` | `/api/sincronizar` | Sin cuerpo. | `{pendientes, sincronizados}` tras reintentar en SIAC los registros en `PENDIENTE_SINCRONIZAR`. |
| `GET` | `/api/mapa/incidencias` | Sin parámetros. | `FeatureCollection` GeoJSON con puntos `[lon, lat]` de reportes geolocalizados y propiedades (`id`, `folio_siac`, `servicio`, `estatus`, `urgencia`, `apoyos`). |
| `GET` | `/uploads/{archivo}` | Path: nombre de archivo generado por el backend. | Archivo binario de imagen servido vía `StaticFiles`. |

---

## 6. Guía de Instalación, Despliegue y Portabilidad iOS

### 6.1 Requisitos previos

- **Python 3.13** en entorno de desarrollo local *(la imagen Docker de producción utiliza `python:3.11-slim`, totalmente compatible con Python 3.11+)*.
- **Node.js** (v20 LTS o superior) y **npm**.
- **Expo** (`npx expo`) y **EAS CLI** (`npx eas-cli@latest`, versión `>= 12.0.0` definida en `mobile/eas.json`).
- Clave activa de **Google Gemini** (`GEMINI_API_KEY`).
- **Docker** (opcional, para reproducir localmente el contenedor de producción).

### 6.2 Variables de entorno (`.env.example`)

Copiar `.env.example` a `.env` en la raíz del proyecto (nunca subir `.env` a Git):

| Variable | Valor por defecto / Ejemplo | Propósito |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | `tu_api_key_de_gemini_aqui` | Llave obligatoria para el SDK `google-genai`. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Modelo Gemini utilizado por `clasificador.py`. |
| `GEMINI_TIMEOUT_MS` | `25000` | Timeout HTTP en milisegundos hacia Gemini (mínimo seguro `5000`). |
| `SIAC_ENDPOINT_HTTP` | `http://td.celaya.biz:9095/WebService.asmx` | Endpoint SOAP de pruebas (activo por defecto). |
| `SIAC_ENDPOINT_HTTPS` | `https://hackaton2026.celaya.gob.mx/WebService.asmx` | Endpoint SOAP sobre HTTPS. |
| `SIAC_USE_HTTPS` | `false` | `true` para enrutar peticiones al endpoint HTTPS. |
| `SIAC_CA_BUNDLE` | *(vacío)* | Ruta opcional a archivo `.pem` con cadena de certificados si `SIAC_USE_HTTPS=true`. |
| `SIAC_TIMEOUT_SECONDS` | `6.0` | Timeout por petición SOAP hacia SIAC. |
| `SIAC_URL` | `https://hackaton2026.celaya.gob.mx/WebService.asmx` | URL empleada por el script `backend/scripts/descargar_catalogos.py`. |
| `DATABASE_URL` | `sqlite:///./backend/data/siac_bridge.db` | Ruta de la base de datos SQLite (`sqlite:////data/siac_bridge.db` en Docker). |
| `UPLOAD_DIR` | `./backend/uploads` | Carpeta de almacenamiento de evidencias fotográficas (`/data/uploads` en Docker). |
| `CATALOG_TTL_SECONDS` | `3600` | Tiempo de vida en segundos de la caché de catálogos SIAC. |
| `DEDUP_RADIO_METROS` | `80` | Radio en metros para detección de reportes duplicados cercanos. |

### 6.3 Ejecución en local

#### Backend (FastAPI)

```bash
# 1. Crear y activar entorno virtual desde la raíz del monorepo
python -m venv .venv
# Windows (PowerShell): .\.venv\Scripts\Activate.ps1
# Linux / macOS:        source .venv/bin/activate

# 2. Instalar dependencias
pip install -r backend/requirements.txt

# 3. Configurar variables de entorno
cp .env.example .env   # Editar GEMINI_API_KEY en .env

# 4. (Opcional) Actualizar catálogos oficiales desde SIAC y validar conectividad
python backend/scripts/descargar_catalogos.py
python backend/scripts/probar_siac.py

# 5. Ejecutar pruebas automatizadas y benchmark IA
pytest backend/tests/test_basico.py
python backend/tests/test_clasificador.py

# 6. Iniciar servidor de desarrollo (Swagger en http://localhost:8000/docs)
uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000
```

#### Aplicación Móvil (Expo)

```bash
cd mobile
npm install
npx expo start
```

> La aplicación apunta por defecto al backend en producción (`https://celaya-innova-2026.onrender.com`). Para pruebas técnicas contra un servidor local en la misma red Wi-Fi, basta tocar el logotipo de Celaya en el encabezado (`AppHeader`) para abrir el modal de conexión (`ServerConfigModal`), ingresar la URL local y pulsar **Probar** / **Guardar**.

### 6.4 Despliegue en Render con Docker

El repositorio incluye un `Dockerfile` en la raíz optimizado para producción:

- Parte de `python:3.11-slim`, fija `TZ=America/Mexico_City`, `DATABASE_URL=sqlite:////data/siac_bridge.db` y `UPLOAD_DIR=/data/uploads`.
- Ejecuta bajo un usuario sin privilegios (`appuser`) y declara `VOLUME ["/data"]` para persistir SQLite y fotografías.
- Escucha automáticamente en el puerto inyectado por la plataforma (`${PORT:-8000}`).

**Pasos en Render:**
1. Crear un nuevo **Web Service** conectado al repositorio `https://github.com/AI-Cesar/celaya-innova-2026` seleccionando el entorno **Docker** (toma automáticamente `./Dockerfile`).
2. Configurar en **Environment Variables** al menos `GEMINI_API_KEY` (y opcionalmente las variables de SIAC / `GEMINI_MODEL`).
3. *(Recomendado en producción municipal)* Adjuntar un **Persistent Disk** montado en `/data` para conservar `siac_bridge.db` y `/data/uploads` entre despliegues.
4. Verificar el arranque en `https://celaya-innova-2026.onrender.com/health` y la documentación interactiva en `https://celaya-innova-2026.onrender.com/docs`.

### 6.5 Compilación del APK con EAS Build

`mobile/eas.json` define tres perfiles (`development`, `preview` y `production`) vinculados al identificador `com.celayainnova.reporteciudadano` en `mobile/app.json`:

```bash
cd mobile
npx eas-cli@latest login

# Generar APK instalable directo para Android (perfil preview -> buildType: "apk")
npx eas-cli@latest build --platform android --profile preview

# Generar Android App Bundle (.aab) para publicación en Google Play Store
npx eas-cli@latest build --platform android --profile production
```

### 6.6 Portabilidad a iOS (App Store) para futura adopción municipal

Aunque el entregable instalable del hackathon se distribuye como APK de Android para facilitar la evaluación en sitio, **la misma base de código en `mobile/` (React Native + Expo SDK 58) es 100% compatible con iOS sin reescribir pantallas ni lógica de negocio**:

- Todos los módulos nativos utilizados (`expo-image-picker`, `expo-location`, `@react-native-async-storage/async-storage`, `react-native-safe-area-context`, `@expo/vector-icons`) ofrecen soporte nativo de primera clase en iOS y Android.
- `mobile/app.json` ya declara explícitamente el soporte para iPad (`supportsTablet: true`) y las tres descripciones obligatorias de privacidad exigidas por Apple (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription` y `NSLocationWhenInUseUsageDescription`).
- Los componentes (`ReportarScreen.js`, `ConfirmacionModal.js`, `ServerConfigModal.js` y `colors.js`) ya contemplan comportamiento adaptativo `Platform.OS === 'ios'` para teclado (`KeyboardAvoidingView`), tipografía monoespaciada (`Menlo`) y sombras nativas.
- Para su publicación oficial en **Apple App Store**, el Gobierno Municipal únicamente requiere registrar una cuenta de Apple Developer Program, asignar el `ios.bundleIdentifier` en `mobile/app.json` y compilar/subir en la nube mediante `npx eas-cli@latest build --platform ios --profile production` y `eas submit` (sin requerir hardware macOS local).

---

<p align="center">
  <em>Celaya Innova — Reporte Ciudadano Inteligente · Gobierno Municipal de Celaya 2024–2027 · Diciembre 2026</em>
</p>
