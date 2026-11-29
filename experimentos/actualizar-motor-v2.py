
from pathlib import Path

BASE = Path(__file__).resolve().parent

motor = BASE / "ejecutar-experimento.cjs"
campana = BASE / "ejecutar-campana.cjs"

codigo_motor = motor.read_text()
codigo_campana = campana.read_text()


def reemplazar(codigo, anterior, nuevo):

    if codigo.count(anterior) != 1:
        raise RuntimeError(
            f"No se encontró un bloque único:\n{anterior}"
        )

    return codigo.replace(anterior, nuevo, 1)


# ==========================================
# MOTOR: REGISTRO DETALLADO DE ERRORES
# ==========================================

codigo_motor = reemplazar(
    codigo_motor,
    """resultado.error = String(
            error.code || error.message
        );""",
    """resultado.error = String(
            error.code || error.message
        );

        resultado.errorMensaje =
            error.message || null;

        resultado.errorNombre =
            error.name || null;

        resultado.errorStack =
            error.stack || null;"""
)


# ==========================================
# CAMPAÑA: IMPORTAR RECUPERACIÓN
# ==========================================

codigo_campana = reemplazar(
    codigo_campana,
    "const PROJECT_ID = 'sirada-c6793';",
    """const {
    recuperarEvento,
    cerrarRecuperacion
} = require('./recuperacion-automatica.cjs');

const PROJECT_ID = 'sirada-c6793';"""
)


# ==========================================
# CAMPAÑA: NUEVO RANGO DE ELECTORES
# ==========================================

codigo_campana = reemplazar(
    codigo_campana,
    "let indiceElector = esPiloto ? 10 : 101;",
    "let indiceElector = esPiloto ? 20 : 116;"
)


# ==========================================
# CAMPAÑA: NUEVA CARPETA DE RESULTADOS
# ==========================================

codigo_campana = reemplazar(
    codigo_campana,
    "esPiloto ? 'piloto-concurrente' : 'campana-definitiva'",
    "esPiloto ? 'piloto-concurrente-v2' : 'campana-definitiva-v2'"
)


# ==========================================
# CAMPAÑA: CONTADORES ADICIONALES
# ==========================================

codigo_campana = reemplazar(
    codigo_campana,
    "let errores = 0;",
    """let errores = 0;

    let votosConfirmadosTrasError = 0;

    let recuperacionesExitosas = 0;"""
)


# ==========================================
# CAMPAÑA: NUEVAS COLUMNAS CSV
# ==========================================

codigo_campana = reemplazar(
    codigo_campana,
    "    'error'\n",
    """    'error',
    'errorMensaje',
    'errorNombre'
"""
)


# ==========================================
# CAMPAÑA: RECUPERACIÓN AUTOMÁTICA
# ==========================================

inicio = codigo_campana.index(
    "            if (ejecucion.errores > 0) {"
)

final = codigo_campana.index(
    "\n        }\n",
    inicio
)

codigo_campana = (
    codigo_campana[:inicio]
    + """            if (ejecucion.errores > 0) {

                for (const resultado of ejecucion.resultados) {

                    if (resultado.estado !== 'ERROR') {
                        continue;
                    }

                    const mesa = activas.find(
                        m => m.mesaId === resultado.mesaId
                    );

                    const recuperacion =
                        await recuperarEvento(mesa, resultado);

                    fs.appendFileSync(
                        path.join(
                            carpeta,
                            'recuperaciones.jsonl'
                        ),
                        JSON.stringify(recuperacion) + '\\n'
                    );

                    if (recuperacion.votoConfirmado) {
                        votosConfirmadosTrasError++;
                    }

                    if (!recuperacion.recuperado) {

                        throw new Error(
                            'Estado electoral no recuperado: ' +
                            resultado.mesaId
                        );

                    }

                    recuperacionesExitosas++;

                    console.log(
                        '[RECUPERADO]',
                        resultado.mesaId,
                        recuperacion.estadoFinal
                    );

                }

                const control =
                    await verificarIntegridad();

                const votosEsperados =
                    integridadInicial.global +
                    exitosos +
                    votosConfirmadosTrasError;

                if (
                    !control.integridad ||
                    control.camarasOcupadas !== 0 ||
                    control.global !== votosEsperados
                ) {

                    throw new Error(
                        'Integridad posterior al fallo incorrecta.'
                    );

                }

                console.log(
                    'Estado consistente. Continuando campaña.'
                );

            }"""
    + codigo_campana[final:]
)


# ==========================================
# CAMPAÑA: INTEGRIDAD FINAL
# ==========================================

codigo_campana = reemplazar(
    codigo_campana,
    "incremento === exitosos;",
    """incremento === (
                        exitosos +
                        votosConfirmadosTrasError
                    );"""
)

codigo_campana = reemplazar(
    codigo_campana,
    "votosExitosos: exitosos,",
    """votosExitosos: exitosos,

                    votosConfirmadosTrasError,

                    recuperacionesExitosas,

                    intentosRegistrados:
                        exitosos + errores,"""
)

codigo_campana = reemplazar(
    codigo_campana,
    "await cerrarVerificador();",
    """await Promise.allSettled([
            cerrarVerificador(),
            cerrarRecuperacion()
        ]);"""
)


# ==========================================
# GUARDAR ARCHIVOS
# ==========================================

motor.write_text(codigo_motor)
campana.write_text(codigo_campana)

print("================================")
print("MOTOR EXPERIMENTAL V2 ACTUALIZADO")
print("================================")
print("Motor concurrente: actualizado")
print("Registro de errores: actualizado")
print("Recuperación automática: integrada")
print("Nuevo rango: 116 a 580")
print("Resultados anteriores: conservados")
print("================================")
