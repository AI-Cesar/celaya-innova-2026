# Celaya Innova 2026 — App de Reporte Ciudadano Inteligente

Aplicación móvil ciudadana y backend puente para el **Hackathon Celaya Innova 2026** (Gobierno Municipal de Celaya 2024–2027). Permite reportar fallas en servicios públicos municipales en menos de un minuto, sin crear cuentas ni contraseñas, utilizando inteligencia artificial multimodal para clasificar automáticamente cada incidencia contra el catálogo oficial de **72 servicios vigentes del SIAC** y generar un folio oficial en tiempo real.

## Accesos rápidos

| Recurso | Enlace |
| :--- | :--- |
| Video Demostrativo (YouTube) | https://youtube.com/shorts/O-I5NWF6vKE |
| Descarga de APK (Android - EAS Build) | https://expo.dev/accounts/ai-cesar/projects/celaya-innova/builds/a908f1fe-ccb7-45b2-a69e-f800f298fd34 |
| Repositorio GitHub | https://github.com/AI-Cesar/celaya-innova-2026 |
| API en Producción (Render) | https://celaya-innova-2026.onrender.com ([Documentación Swagger](https://celaya-innova-2026.onrender.com/docs)) |
| Manual Técnico | [PDF](docs/Manual%20T%C3%A9cnico%20%E2%80%94%20Celaya%20Innova_%20Reporte%20Ciudadano%20Inteligente.pdf) / [Markdown](docs/MANUAL_TECNICO.md) |
| Manual de Usuario | [PDF](docs/Manual%20de%20Usuario%20%E2%80%94%20Celaya%20Innova_%20Reporte%20Ciudadano.pdf) / [Markdown](docs/MANUAL_USUARIO.md) |

## Funcionalidades principales

- **Análisis multimodal con Gemini AI:** clasifica fotografías y/o descripciones de texto contra el catálogo oficial de 72 servicios del SIAC (Alumbrado Público, Aseo Público y Parques y Jardines), redactando una petición formal y asignando área, servicio y prioridad.
- **Geolocalización GPS automática:** obtiene coordenadas del dispositivo, prellena calle, número y colonia mediante geocodificación inversa y vincula la ubicación con el catálogo oficial de colonias de Celaya.
- **Integración oficial con SIAC y folio real:** consume el WebService SOAP del SIAC (`RegistraReporteSIAC`) para generar un número de folio oficial (`Column1`), conservando evidencia fotográfica y coordenadas en una base de datos SQLite local con respaldo ante caídas (`PENDIENTE_SINCRONIZAR`).
- **Candados inteligentes:**
  - Redirección directa a la Ventanilla Virtual de JUMAPA (`http://ventanillavirtual.jumapacelaya.gob.mx/noagua`) para reportes de agua potable, fugas o drenaje.
  - Filtro anti-spam para rechazar imágenes o textos que no correspondan a problemas urbanos en vía pública.
  - Validación de coherencia entre fotografía y descripción escrita, así como aviso claro para reportes urbanos fuera de catálogo.
- **Seguimiento en vivo en Mis Reportes:** almacena el historial de folios en el dispositivo y consulta en tiempo real el estatus oficial del SIAC (`Recibido`, `En proceso`, `Terminado`, `No procede`) junto con las observaciones de la cuadrilla.
- **Soporte multiplataforma Android/iOS:** construida con React Native y Expo desde una sola base de código, con permisos, componentes y configuración listos para distribución en Android (APK / AAB) y futura compilación en iOS mediante EAS Build.

## Arquitectura y tecnologías

```text
App Móvil (React Native / Expo)
        |
        |  HTTPS (REST / multipart)
        v
Backend Puente (FastAPI en Render - Docker)
   ├── Motor IA (Google Gemini API + Pydantic + Pillow)
   ├── Cliente SOAP 1.1 -> WebService Oficial SIAC Celaya
   ├── Geolocalización  -> OpenStreetMap Nominatim + Catálogo de Colonias
   └── Persistencia     -> SQLite (WAL) + almacenamiento de evidencias
```

| Capa | Tecnologías |
| :--- | :--- |
| Aplicación móvil (`mobile/`) | React Native 0.88, Expo SDK 58, `expo-location`, `expo-image-picker`, `AsyncStorage`, EAS Build |
| Backend puente (`backend/`) | Python 3.11+, FastAPI, Uvicorn, SQLite (WAL), Pillow, `httpx`, Docker desplegado en [Render](https://celaya-innova-2026.onrender.com) |
| Inteligencia Artificial | Google Gemini API (`google-genai`) con esquema estructurado Pydantic |
| Integración municipal | WebService SOAP 1.1 SIAC Celaya (`ConsultaCatalogosSIAC`, `RegistraReporteSIAC`, `ConsultaEstatusReporteSIAC`) |

### Estructura del repositorio

```text
celaya-innova-2026/
├── backend/              # API puente FastAPI, motor IA, cliente SOAP SIAC, catálogos y pruebas
├── mobile/               # Aplicación móvil multiplataforma React Native + Expo
├── docs/                 # Manual Técnico, Manual de Usuario (PDF/MD/HTML), API SIAC y capturas
├── Dockerfile            # Contenedor Python 3.11-slim listo para producción en Render
├── .env.example          # Plantilla de variables de entorno
└── README.md             # Documentación principal del proyecto
```

## Instalación y ejecución local

### Requisitos previos

- Python 3.11 o superior
- Node.js 20 LTS o superior y npm
- Clave activa de Google Gemini (`GEMINI_API_KEY`)

### 1. Backend (`backend/`)

Desde la raíz del repositorio:

```bash
# Crear y activar entorno virtual
python -m venv .venv
# Windows (PowerShell): .\.venv\Scripts\Activate.ps1
# Linux / macOS:        source .venv/bin/activate

# Instalar dependencias
pip install -r backend/requirements.txt

# Configurar variables de entorno (editar GEMINI_API_KEY en .env)
cp .env.example .env

# Iniciar el servidor local (Swagger disponible en http://localhost:8000/docs)
uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000
```

Para ejecutar las pruebas unitarias del backend:

```bash
pytest backend/tests/test_basico.py
```

### 2. Aplicación móvil (`mobile/`)

```bash
cd mobile
npm install
npx expo start
```

La aplicación apunta por defecto al backend en producción (`https://celaya-innova-2026.onrender.com`). Para conectar contra una instancia local en la misma red Wi-Fi, toca el logotipo de Celaya en el encabezado de la app para abrir la configuración de servidor e ingresar la URL local.

## Equipo

César Noé Martínez Rodríguez · Luis Enrique Calderón Galván · Eliceo Cárdenas Rodríguez  
Universidad Politécnica de Guanajuato — Hackathon Celaya Innova 2026
