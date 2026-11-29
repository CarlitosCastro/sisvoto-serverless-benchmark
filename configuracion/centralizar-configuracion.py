from pathlib import Path
import shutil

BASE = Path(__file__).resolve().parent.parent

EXPERIMENTOS = BASE / "experimentos"

RESPALDO = Path("/tmp/sisvoto-config-original")

RESPALDO.mkdir(parents=True, exist_ok=True)

ANTERIOR = "const PROJECT_ID = 'sirada-c6793';"

NUEVO = """const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');"""

archivos = [
    archivo
    for archivo in sorted(EXPERIMENTOS.glob("*.cjs"))
    if not archivo.name.endswith(".v1.cjs")
    and ANTERIOR in archivo.read_text()
]

if len(archivos) != 13:
    raise RuntimeError(
        f"Se esperaban 13 archivos, "
        f"se encontraron {len(archivos)}."
    )

for archivo in archivos:

    contenido = archivo.read_text()

    if contenido.count(ANTERIOR) != 1:
        raise RuntimeError(
            f"Configuración inesperada: {archivo.name}"
        )

for archivo in archivos:

    shutil.copy2(
        archivo,
        RESPALDO / archivo.name
    )

    contenido = archivo.read_text()

    contenido = contenido.replace(
        ANTERIOR,
        NUEVO,
        1
    )

    archivo.write_text(contenido)

    print("[ACTUALIZADO]", archivo.name)

print()
print("Archivos modificados:", len(archivos))
print("Respaldo:", RESPALDO)
print("CONFIGURACIÓN CENTRALIZADA: OK")