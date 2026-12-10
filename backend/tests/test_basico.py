import os
import sys
import tempfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(tempfile.mkdtemp(), "t.db")
os.environ["UPLOAD_DIR"] = tempfile.mkdtemp()

from fastapi.testclient import TestClient  # noqa: E402
from app import siac_client as siac  # noqa: E402
from app.main import app  # noqa: E402

XML = lambda j: (
    '<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">'
    '<soap:Body><X xmlns="http://siacApp.gob/"><XResult>'
    + j.replace('"', "&quot;")
    + "</XResult></X></soap:Body></soap:Envelope>"
)


def test_parse_y_estatus(monkeypatch):
    rows = siac.parse_response(
        XML(
            '{"Table":[{"claveColonia":1,"Colonia":" SELECCIONE UNA COLONIA"},'
            '{"claveColonia":2,"Colonia":"ZONA CENTRO"}]}'
        )
    )
    assert len(rows) == 2
    monkeypatch.setattr(
        siac,
        "_call",
        lambda op, p: [
            {
                "claveReporte": 1,
                "estatus": 3,
                "fecha Captura": "a",
                "estatus1": "TERMINADO",
                "Observaciones": "LISTO",
                "fechaModificacion": "2023-01-02",
            },
            {
                "claveReporte": 1,
                "estatus": 3,
                "fecha Captura": "a",
                "estatus1": "TERMINADO",
                "Observaciones": "",
                "fechaModificacion": "2023-01-02",
            },
        ],
    )
    e = siac.estatus(1)
    assert e["observaciones"] == "LISTO" and e["fechaCaptura"] == "a"


def test_flujo_y_circuit_breaker(monkeypatch):
    import app.main as m

    m._cache.clear()
    monkeypatch.setattr(siac, "colonias", lambda: [{"claveColonia": 2, "Colonia": "ZONA CENTRO"}])
    monkeypatch.setattr(m, "reverse_geocode", lambda a, b: {"colonia": "Zona Centro", "calle": "Hidalgo"})
    with TestClient(app) as c:
        monkeypatch.setattr(siac, "registrar", lambda d: 777)
        r = c.post(
            "/api/reportes",
            data={"clave_servicio": 15, "lat": 20.52, "lon": -100.81, "texto": "lampara apagada"},
            files={"foto": ("evidencia.jpg", b"\xff\xd8\xff\xe0fakejpeg", "image/jpeg")},
        )
        body = r.json()
        assert r.status_code == 201 and body["folio_siac"] == 777 and body["Column1"] == 777
        assert body["reporte"]["foto_url"] is not None
        assert body["reporte"]["lat"] == 20.52 and body["reporte"]["lon"] == -100.81

        def boom(d):
            raise siac.SiacError("caido")

        monkeypatch.setattr(siac, "registrar", boom)
        r = c.post("/api/reportes", data={"clave_servicio": 15, "lat": 20.5201, "lon": -100.8101, "texto": "otra"})
        assert r.json()["sync_status"] == "PENDIENTE_SINCRONIZAR"
        p = c.post("/api/reportes/precheck", data={"lat": 20.52, "lon": -100.81, "clave_servicio": 15}).json()
        assert p["duplicado_probable"]
        assert c.post("/api/reportes", data={"clave_servicio": 15, "lat": 19.0, "lon": -99.0}).status_code == 422
        j = c.post("/api/reportes", data={"clave_servicio": 1, "lat": 20.52, "lon": -100.81, "texto": "fuga de agua"}).json()
        assert j["registrado"] is False and "jumapa" in j["redirigir_a"]
        assert len(c.get("/api/mapa/incidencias").json()["features"]) == 2


def test_clasificar_estatus_y_cors(monkeypatch):
    import app.main as m

    m._cache.clear()
    llamadas = []

    def fake_analizar(texto="", ruta_imagen=None, imagen_bytes=None):
        llamadas.append((texto, imagen_bytes))
        return {
            "es_valido": True,
            "es_jumapa": False,
            "en_catalogo_siac": True,
            "claveArea": 109,
            "claveServicio": 15,
            "categoria_legible": "Alumbrado Público",
            "prioridad": "Media",
            "confianza": 0.95,
            "requiere_mas_detalle": False,
            "url_redireccion": None,
            "descripcion_formal": "Luminaria apagada en vía pública.",
            "mensaje_ciudadano": "Tu reporte fue clasificado en Alumbrado Público.",
            "servicio_oficial": "Lampara apagada",
            "tiempo_respuesta_dias": "5 días",
        }

    monkeypatch.setattr(m, "analizar_reporte", fake_analizar)
    monkeypatch.setattr(siac, "colonias", lambda: [{"claveColonia": 2, "Colonia": "ZONA CENTRO"}])
    monkeypatch.setattr(siac, "registrar", lambda d: 888)
    monkeypatch.setattr(
        siac,
        "estatus",
        lambda folio: {
            "folio": folio,
            "estatus": 2,
            "estatusTexto": "EN PROCESO",
            "observaciones": "Cuadrilla asignada",
            "fechaCaptura": "2026-12-10",
            "fechaModificacion": "2026-12-10",
        },
    )

    with TestClient(app) as c:
        # 1. Clasificación con texto y foto en /api/clasificar y alias /clasificar
        r_vacio = c.post("/api/clasificar")
        assert r_vacio.status_code == 422

        r_txt = c.post("/api/clasificar", data={"texto": "lampara apagada"}, headers={"Origin": "http://localhost:8081"})
        assert r_txt.status_code == 200
        assert r_txt.headers.get("access-control-allow-origin") == "*"
        assert r_txt.json()["claveServicio"] == 15

        r_foto = c.post(
            "/clasificar",
            data={"texto": "poste sin luz"},
            files={"imagen": ("foto.jpg", b"\xff\xd8\xff\xe0img", "image/jpeg")},
        )
        assert r_foto.status_code == 200 and llamadas[-1][1] == b"\xff\xd8\xff\xe0img"

        # 2. Registro JSON (/reportes) y consulta de estatus por folio oficial (Column1)
        r_json = c.post(
            "/reportes",
            json={
                "claveServicio": 15,
                "colonia": "ZONA CENTRO",
                "calle": "Hidalgo",
                "numero": "210",
                "peticion": "Luminaria apagada",
                "latitud": 20.522,
                "longitud": -100.812,
                "categoria_legible": "Alumbrado Público",
                "prioridad": "Alta",
            },
        )
        assert r_json.status_code == 201
        assert r_json.json()["Column1"] == 888
        assert r_json.json()["folio"] == "888"

        r_est = c.get("/api/reportes/888/estatus")
        assert r_est.status_code == 200
        est_body = r_est.json()
        assert est_body["Column1"] == "888"
        assert est_body["estatus_codigo"] == 2
        assert est_body["estatus_texto"] == "EN PROCESO"
        assert est_body["observacion"] == "Cuadrilla asignada"
