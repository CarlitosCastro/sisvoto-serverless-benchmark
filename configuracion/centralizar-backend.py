
from pathlib import Path
import shutil
import re

BASE = Path(__file__).resolve().parent.parent

FUNCTIONS = BASE / "functions"

RESPALDO = BASE / "backups" / "backend-experimental-original"

ARCHIVOS = [
    FUNCTIONS / "index.js",
    FUNCTIONS / "research-votacion.js"
]

IMPORTACION = """const {
    REGION,
    verificarEntorno
} = require('./research.config.js');"""

cambios = {}

# ==========================================
# PREPARAR MODIFICACIONES
# ==========================================

for archivo in ARCHIVOS:

    codigo = archivo.read_text(encoding="utf-8")

    patron = (
        r"const PROJECT_ID = 'sirada-c6793';\s*"
        r"const REGION = 'us-central1';"
        r"|"
        r"const REGION = 'us-central1';\s*"
        r"const PROJECT_ID = 'sirada-c6793';"
    )

    codigo, cantidad = re.subn(
        patron,
        IMPORTACION,
        codigo
    )

    if cantidad != 1:
        raise RuntimeError(
            f"Configuración inesperada: {archivo.name}"
        )

    codigo, cantidad = re.subn(
        r"function verificarEntorno\(\)\s*\{.*?^\}",
        "",
        codigo,
        flags=re.DOTALL | re.MULTILINE
    )

    if cantidad != 1:
        raise RuntimeError(
            f"Validación inesperada: {archivo.name}"
        )

    if archivo.name == "index.js":

        codigo = codigo.replace(
            "    verificarEntorno();",
            "    const proyecto = verificarEntorno();",
            1
        )

        codigo = codigo.replace(
            "proyecto: PROJECT_ID,",
            "proyecto,",
            1
        )

    else:

        codigo = codigo.replace(
            "const { getApp } = require('firebase-admin/app');",
            "",
            1
        )

    if re.search(r"\bPROJECT_ID\b", codigo):
        raise RuntimeError(
            f"Referencia pendiente: {archivo.name}"
        )

    cambios[archivo] = codigo

# ==========================================
# RESPALDAR CÓDIGO ORIGINAL
# ==========================================

RESPALDO.mkdir(
    parents=True,
    exist_ok=True
)

for archivo in ARCHIVOS:

    destino = RESPALDO / archivo.name

    if not destino.exists():
        shutil.copy2(archivo, destino)

# ==========================================
# APLICAR MODIFICACIONES
# ==========================================

for archivo, codigo in cambios.items():

    archivo.write_text(
        codigo,
        encoding="utf-8"
    )

    print("[ACTUALIZADO]", archivo.name)

print()
print("BACKEND PORTABLE: OK")
print("Respaldo:", RESPALDO)
print("Transacciones electorales: sin cambios")
print("Despliegue: no realizado")
