import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:  # carga .env si python-dotenv esta instalado (opcional)
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

from app import siac_client as siac  # noqa: E402
from app.config import settings  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--registrar", action="store_true", help="envia 1 reporte tecnico de prueba")
    ap.add_argument("--estatus", type=int, help="consulta el estatus de un folio")
    args = ap.parse_args()

    print(f"Endpoint: {settings.siac_url}\n")
    try:
        areas = siac.areas()
        print(f"[1] Areas activas ({len(areas)}):")
        for a in areas:
            print("   ", a)

        for a in areas:
            clave = a.get("claveArea")
            srv = siac.servicios(clave)
            print(f"[2] Area {clave}: {len(srv)} servicios, ej.: {srv[:2]}")

        cols = siac.colonias()
        print(f"[3] Colonias limpias: {len(cols)} (sin la colonia 1). Primera: {cols[0]}")

        if args.estatus:
            print(f"[4] Estatus folio {args.estatus}:", siac.estatus(args.estatus))

        if args.registrar:
            servicio = siac.servicios(areas[0]["claveArea"])[0]["claveServicio"]
            folio = siac.registrar({
                "claveServicio": servicio, "claveColonia": cols[0]["claveColonia"],
                "calle": "CALLE DE PRUEBA", "numero": "0",
                "entrecalle1": "ESQUINA DE PRUEBA 1", "entrecalle2": "ESQUINA DE PRUEBA 2",
                "peticion": "PRUEBA TECNICA - NO ATENDER",
                "nombreSolicitante": "USUARIO DE PRUEBA", "domicilioSolicitante": "DOMICILIO FICTICIO",
                "telefono": "0000000000", "mail": "prueba@example.com"})
            print(f"[5] Reporte de prueba registrado. FOLIO (Column1) = {folio}")
            print("[6] Estatus:", siac.estatus(folio))
    except siac.SiacError as e:
        print(f"\nERROR SIAC: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
