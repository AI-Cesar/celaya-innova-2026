"""Batería de pruebas y benchmark de precisión/latencia para el clasificador IA.

Qué valida este script:
1. Pruebas unitarias locales (sin internet): normalización de tiempos de respuesta
   del SIAC (`"10 DÍ"` -> `"10 días"`) y manejo seguro de imágenes corruptas.
2. Batería de 13 casos reales contra Gemini (`backend/app/ai/clasificador.py`):
   - Las 3 fotos de `backend/tests/fixtures/` (juguete inválido, alumbrado de noche y lámpara abierta).
   - Casos críticos de texto: 1 lámpara vs circuito apagado, JUMAPA con URL oficial,
     bache fuera de catálogo, animal muerto, escombros, camión recolector, árbol caído,
     enjambre de abejas y spam.
3. Métricas para la presentación del hackathon: porcentaje de precisión, latencia
   promedio/mínima/máxima, 0 claves inventadas y 0 servicios pagados indebidos.

Uso:
    python backend/tests/test_clasificador.py
"""

from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Any, Callable

# Agrega la raíz del monorepo a sys.path para poder importar `backend.app.ai...`
# sin importar desde qué carpeta se ejecute el comando.
ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.ai.clasificador import (
    SERVICIOS_POR_CLAVE,
    analizar_reporte,
    normalizar_tiempo_respuesta,
)
from backend.app.ai.prompts import JUMAPA_URL

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"

# Claves que NO deben asignarse a reportes ciudadanos comunes en vía pública
# (servicios con costo a particulares o apoyo entre dependencias).
SERVICIOS_PRIVADOS_PAGADOS = {35, 37, 39, 40, 59}


def verificar_pruebas_unitarias_locales() -> tuple[int, int]:
    """Ejecuta validaciones rápidas sin consumir cuota de la API de Gemini.

    Returns:
        Tupla `(pruebas_aprobadas, total_pruebas)`.
    """
    pruebas: list[tuple[str, bool, str]] = []

    pruebas.append(
        (
            "normalizar '10 DÍ' -> '10 días'",
            normalizar_tiempo_respuesta("10 DÍ") == "10 días",
            normalizar_tiempo_respuesta("10 DÍ"),
        )
    )
    pruebas.append(
        (
            "normalizar '1' -> '1 día'",
            normalizar_tiempo_respuesta("1") == "1 día",
            normalizar_tiempo_respuesta("1"),
        )
    )
    pruebas.append(
        (
            "normalizar '' -> 'No especificado'",
            normalizar_tiempo_respuesta("") == "No especificado",
            normalizar_tiempo_respuesta(""),
        )
    )

    # Verifica que unos bytes inválidos devuelvan error controlado y no lancen excepción
    res_corrupta = analizar_reporte(imagen_bytes=b"bytes_no_validos_de_imagen")
    pruebas.append(
        (
            "imagen corrupta controlada sin crash",
            res_corrupta.get("error") == "imagen_invalida"
            and res_corrupta.get("es_valido") is False,
            str(res_corrupta.get("error")),
        )
    )

    ok = 0
    print("=== PRUEBAS UNITARIAS LOCALES ===")
    for nombre, paso, detalle in pruebas:
        estado = "PASS" if paso else "FAIL"
        print(f"  [{estado}] {nombre} ({detalle})")
        if paso:
            ok += 1
    return ok, len(pruebas)


def construir_casos_ia() -> list[dict[str, Any]]:
    """Define los 13 casos de prueba (3 imágenes + 10 textos) y su función validadora."""
    return [
        {
            "nombre": "Foto inválida (prueba.jpg - juguete)",
            "kwargs": {"ruta_imagen": FIXTURES_DIR / "prueba.jpg"},
            "validar": lambda r: (
                r["es_valido"] is False
                and r["en_catalogo_siac"] is False
                and r["claveArea"] is None
                and r["claveServicio"] is None
            ),
        },
        {
            "nombre": "Foto nocturna alumbrado (prueba2.jpg)",
            "kwargs": {"ruta_imagen": FIXTURES_DIR / "prueba2.jpg"},
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 109
                and r["claveServicio"] in {15, 3, 8, 22}
            ),
        },
        {
            "nombre": "Foto diurna lámpara abierta (prueba.jpeg)",
            "kwargs": {"ruta_imagen": FIXTURES_DIR / "prueba.jpeg"},
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 109
                and r["claveServicio"] in {28, 6, 16, 20}
            ),
        },
        {
            "nombre": "1 lámpara apagada (priorizar 15 sobre 153)",
            "kwargs": {
                "texto": "La lámpara frente al número 210 de la calle Hidalgo lleva tres noches apagada."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 109
                and r["claveServicio"] == 15
            ),
        },
        {
            "nombre": "Circuito apagado (>3 lámparas seguidas)",
            "kwargs": {
                "texto": "Toda la cuadra está a oscuras, hay como 6 lámparas seguidas apagadas desde ayer."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 109
                and r["claveServicio"] == 3
            ),
        },
        {
            "nombre": "JUMAPA (fuga de agua + URL oficial)",
            "kwargs": {
                "texto": "Hay una fuga fuerte de agua potable saliendo de la banqueta y la coladera está tapada."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["es_jumapa"] is True
                and r["en_catalogo_siac"] is False
                and r["claveArea"] is None
                and r["claveServicio"] is None
                and r["url_redireccion"] == JUMAPA_URL
            ),
        },
        {
            "nombre": "Fuera de catálogo (bache en pavimento)",
            "kwargs": {
                "texto": "Hay un bache enorme en el pavimento de la avenida Tecnológico que ya ponchó dos llantas."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["es_jumapa"] is False
                and r["en_catalogo_siac"] is False
                and r["claveArea"] is None
                and r["claveServicio"] is None
            ),
        },
        {
            "nombre": "Animal muerto en vía pública (Aseo 106 -> 62)",
            "kwargs": {
                "texto": "Hay un perro muerto en medio de la avenida junto al camellón, huele muy mal."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 106
                and r["claveServicio"] in {60, 61, 62}
            ),
        },
        {
            "nombre": "Escombros / muebles viejos en esquina (Aseo 106 -> 60/61/62)",
            "kwargs": {
                "texto": "Dejaron un montón de escombros y sillones viejos tirados en la esquina estorbando la banqueta."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 106
                and r["claveServicio"] in {60, 61, 62}
            ),
        },
        {
            "nombre": "No pasó el camión recolector (Aseo 106 -> 155)",
            "kwargs": {
                "texto": "Hoy tocaba recolección de basura en mi calle y no pasó el camión recolector."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 106
                and r["claveServicio"] == 155
            ),
        },
        {
            "nombre": "Árbol caído en parque (Parques 105 -> 50, sin servicio particular)",
            "kwargs": {
                "texto": "Con el viento de anoche se cayó un árbol grande en el parque y bloquea el paso."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 105
                and r["claveServicio"] == 50
            ),
        },
        {
            "nombre": "Enjambre de abejas en parque (Parques 105 + '10 días')",
            "kwargs": {
                "texto": "Hay un enjambre de abejas en un árbol del parque público donde juegan niños."
            },
            "validar": lambda r: (
                r["es_valido"] is True
                and r["en_catalogo_siac"] is True
                and r["claveArea"] == 105
                and r["claveServicio"] in {149, 151}
                and r["tiempo_respuesta_dias"] == "10 días"
            ),
        },
        {
            "nombre": "Texto spam / broma",
            "kwargs": {
                "texto": "Hola buenas tardes, ¿a cuánto está el kilo de tortillas hoy? jajaja"
            },
            "validar": lambda r: (
                r["es_valido"] is False
                and r["en_catalogo_siac"] is False
                and r["claveArea"] is None
                and r["claveServicio"] is None
            ),
        },
    ]


def main() -> int:
    """Corre las pruebas locales y de IA e imprime el reporte final de métricas."""
    ok_local, total_local = verificar_pruebas_unitarias_locales()

    casos = construir_casos_ia()
    aciertos = 0
    claves_inventadas = 0
    servicios_pagados_indebidos = 0
    latencias: list[float] = []

    print("\n=== BATERÍA DE PRUEBAS IA (GEMINI) ===")
    for idx, caso in enumerate(casos, start=1):
        inicio = time.perf_counter()
        resultado = analizar_reporte(**caso["kwargs"])
        duracion = time.perf_counter() - inicio
        latencias.append(duracion)

        # Invariantes globales: ninguna clave inventada ni servicio pagado indebido
        if resultado.get("en_catalogo_siac"):
            cs = resultado.get("claveServicio")
            if cs not in SERVICIOS_POR_CLAVE:
                claves_inventadas += 1
            if cs in SERVICIOS_PRIVADOS_PAGADOS:
                servicios_pagados_indebidos += 1

        validar: Callable[[dict], bool] = caso["validar"]
        paso = (
            "error" not in resultado
            and 0.0 <= float(resultado.get("confianza", -1)) <= 1.0
            and isinstance(resultado.get("requiere_mas_detalle"), bool)
            and validar(resultado)
        )
        if paso:
            aciertos += 1

        estado = "PASS" if paso else "FAIL"
        print(
            f"  [{estado}] #{idx:02d} {caso['nombre']} | "
            f"{duracion:.2f}s | valido={resultado['es_valido']} "
            f"jumapa={resultado['es_jumapa']} siac={resultado['en_catalogo_siac']} "
            f"area={resultado['claveArea']} serv={resultado['claveServicio']} "
            f"conf={resultado['confianza']} tiempo='{resultado['tiempo_respuesta_dias']}'"
        )
        if not paso:
            print(f"         -> Detalle: {resultado}")

    precision = (aciertos / len(casos)) * 100
    latencia_prom = sum(latencias) / len(latencias) if latencias else 0.0

    print("\n=== RESUMEN BENCHMARK ===")
    print(f"  Unitarias locales : {ok_local}/{total_local}")
    print(f"  Precisión IA      : {aciertos}/{len(casos)} ({precision:.1f}%)")
    print(
        f"  Latencia promedio : {latencia_prom:.2f}s "
        f"(min {min(latencias):.2f}s / max {max(latencias):.2f}s)"
    )
    print(f"  Claves inventadas : {claves_inventadas}")
    print(f"  Servicios pagados : {servicios_pagados_indebidos}")

    # Devuelve código de salida 0 solo si pasaron absolutamente todas las pruebas
    return 0 if (ok_local == total_local and aciertos == len(casos)) else 1


if __name__ == "__main__":
    raise SystemExit(main())
