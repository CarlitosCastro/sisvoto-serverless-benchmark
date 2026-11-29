
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
    crearMesa,
    cerrarMesa,
    ejecutarExperimento
} = require('./ejecutar-experimento.cjs');

const {
    verificarIntegridad,
    verificarDisponibilidad,
    cerrarVerificador
} = require('./verificar-integridad.cjs');

// ==========================================
// CONFIGURACIÓN EXPERIMENTAL
// ==========================================

const {
    recuperarEvento,
    cerrarRecuperacion
} = require('./recuperacion-automatica.cjs');

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');

const MODELOS = ['M0', 'M1', 'M2'];

const ESCENARIOS = [1, 4, 8, 13, 16];

const REPETICIONES = 30;

const SEMILLA = 20261129;

const modo = process.argv[2];

const esPiloto = modo === '--piloto';

if (!esPiloto && modo !== '--completa') {

    console.error(
        'Uso: node experimentos/ejecutar-campana.cjs --piloto'
    );

    console.error(
        'Uso: node experimentos/ejecutar-campana.cjs --completa'
    );

    process.exit(1);

}

// ==========================================
// CARPETA DE RESULTADOS
// ==========================================

const carpeta = path.join(

    __dirname,

    '../datos-experimentales',

    esPiloto ? 'piloto-concurrente-v2' : 'campana-definitiva-v2'

);

const archivoJSONL = path.join(
    carpeta,
    'observaciones.jsonl'
);

const archivoCSV = path.join(
    carpeta,
    'observaciones.csv'
);

const archivoEjecuciones = path.join(
    carpeta,
    'ejecuciones.jsonl'
);

const archivoPlan = path.join(
    carpeta,
    'plan.json'
);

// ==========================================
// GENERADOR ALEATORIO REPRODUCIBLE
// ==========================================

let estado = SEMILLA >>> 0;

function aleatorio() {

    estado = (

        Math.imul(1664525, estado) +

        1013904223

    ) >>> 0;

    return estado / 4294967296;

}

function mezclar(arreglo) {

    const copia = [...arreglo];

    for (let i = copia.length - 1; i > 0; i--) {

        const j = Math.floor(
            aleatorio() * (i + 1)
        );

        [copia[i], copia[j]] =
            [copia[j], copia[i]];

    }

    return copia;

}

function numero(n, longitud = 2) {

    return String(n).padStart(longitud, '0');

}

// ==========================================
// GENERAR PLAN EXPERIMENTAL
// ==========================================

function generarPlan() {

    const plan = [];

    let indiceElector = esPiloto ? 20 : 116;

    if (esPiloto) {

        for (const modelo of mezclar(MODELOS)) {

            plan.push({

                modelo,

                concurrencia: 4,

                bloque: 0,

                indiceElector: indiceElector++,

                tipo: 'PILOTO',

                desfaseMs: Math.floor(
                    aleatorio() * 1000
                )

            });

        }

        return plan;

    }

    // Calentamiento por escenario y modelo.
    // No formará parte del análisis definitivo.

    for (const concurrencia of ESCENARIOS) {

        for (const modelo of mezclar(MODELOS)) {

            plan.push({

                modelo,

                concurrencia,

                bloque: 0,

                indiceElector: indiceElector++,

                tipo: 'CALENTAMIENTO',

                desfaseMs: Math.floor(
                    aleatorio() * 1000
                )

            });

        }

    }

    // Diseño en bloques aleatorizados.

    for (

        let bloque = 1;

        bloque <= REPETICIONES;

        bloque++

    ) {

        for (

            const concurrencia of mezclar(ESCENARIOS)

        ) {

            // Mismo desfase para los tres modelos
            // dentro del bloque correspondiente.

            const desfaseMs = Math.floor(
                aleatorio() * 1000
            );

            for (const modelo of mezclar(MODELOS)) {

                plan.push({

                    modelo,

                    concurrencia,

                    bloque,

                    indiceElector: indiceElector++,

                    tipo: 'MEDICION',

                    desfaseMs

                });

            }

        }

    }

    return plan;

}

// ==========================================
// EXPORTACIÓN CSV
// ==========================================

const columnas = [

    'ejecucionId',

    'fecha',

    'tipo',

    'modelo',

    'concurrencia',

    'bloque',

    'mesaId',

    'elector',

    'solicitudId',

    'estado',

    'fase',

    'latenciaSincronizacionMs',

    'latenciaHabilitacionMs',

    'latenciaEmisionMs',

    'latenciaLiberacionMs',

    'diferenciaNotificacionRespuestaMs',

    'duracionEventoMs',

    'solicitudesLectura',

    'lecturasExitosas',

    'notificacionesServidor',

    'notificacionesCache',

    'erroresLectura',

    'ciclosOmitidos',

    'error',
    'errorMensaje',
    'errorNombre'

];

function csv(valor) {

    if (valor === null || valor === undefined) {

        return '';

    }

    return '"' +

        String(valor).replace(/"/g, '""') +

        '"';

}

function guardarEjecucion(ejecucion) {

    fs.appendFileSync(

        archivoEjecuciones,

        JSON.stringify(ejecucion) + '\n'

    );

    for (const resultado of ejecucion.resultados) {

        fs.appendFileSync(

            archivoJSONL,

            JSON.stringify(resultado) + '\n'

        );

        fs.appendFileSync(

            archivoCSV,

            columnas.map(

                columna => csv(resultado[columna])

            ).join(',') + '\n'

        );

    }

}

function guardarJSON(nombre, datos) {

    fs.writeFileSync(

        path.join(carpeta, nombre),

        JSON.stringify(datos, null, 2)

    );

}

// ==========================================
// PROGRAMA PRINCIPAL
// ==========================================

async function main() {

    const mesas = [];

    let carpetaCreada = false;

    let exitosos = 0;

    let errores = 0;

    let votosConfirmadosTrasError = 0;

    let recuperacionesExitosas = 0;

    let completadas = 0;

    let integridadInicial = null;

    let fallo = null;

    const plan = generarPlan();

    try {

        // Impedir sobrescribir resultados existentes.

        fs.mkdirSync(carpeta, {

            recursive: false

        });

        carpetaCreada = true;

        guardarJSON('plan.json', {

            proyecto: PROJECT_ID,

            semilla: SEMILLA,

            modo,

            repeticiones: esPiloto ? 1 : REPETICIONES,

            plan

        });

        fs.writeFileSync(

            archivoCSV,

            columnas.join(',') + '\n'

        );

        const totalVotos = plan.reduce(

            (suma, p) => suma + p.concurrencia,

            0

        );

        console.log('================================');

        console.log('SISVOTO RESEARCH');

        console.log('CAMPAÑA EXPERIMENTAL');

        console.log('================================');

        console.log('Proyecto:', PROJECT_ID);

        console.log('Modo:', modo);

        console.log('Ejecuciones:', plan.length);

        console.log('Votos previstos:', totalVotos);

        // ==================================
        // VERIFICAR INTEGRIDAD INICIAL
        // ==================================

        integridadInicial = await verificarIntegridad();

        guardarJSON(

            'integridad-inicial.json',

            integridadInicial

        );

        if (

            !integridadInicial.integridad ||

            integridadInicial.camarasOcupadas !== 0

        ) {

            throw new Error(

                'El escenario inicial no es consistente.'

            );

        }

        console.log(

            'Votos iniciales:',

            integridadInicial.global

        );

        // ==================================
        // VERIFICAR ELECTORES DISPONIBLES
        // ==================================

        const ids = [];

        for (const p of plan) {

            for (

                let i = 1;

                i <= p.concurrencia;

                i++

            ) {

                ids.push(

                    `E${numero(i)}${numero(p.indiceElector, 4)}`

                );

            }

        }

        await verificarDisponibilidad(ids);

        console.log('Electores disponibles: OK');

        // ==================================
        // AUTENTICAR CLIENTES
        // ==================================

        const cantidadMesas = esPiloto ? 4 : 16;

        for (let i = 1; i <= cantidadMesas; i++) {

            mesas.push(await crearMesa(i));

            console.log(

                `MESA-${numero(i)}: autenticada`

            );

        }

        // ==================================
        // EJECUTAR PLAN
        // ==================================

        for (let i = 0; i < plan.length; i++) {

            const parametros = plan[i];

            const activas = mesas.slice(

                0,

                parametros.concurrencia

            );

            const ejecucion =

                await ejecutarExperimento(

                    activas,

                    parametros

                );

            guardarEjecucion(ejecucion);

            completadas++;

            exitosos += ejecucion.exitosos;

            errores += ejecucion.errores;

            const latencias = ejecucion.resultados

                .filter(r =>

                    r.latenciaSincronizacionMs !== null

                )

                .map(r => r.latenciaSincronizacionMs);

            const media = latencias.length

                ? latencias.reduce(

                    (s, v) => s + v,

                    0

                ) / latencias.length

                : null;

            console.log(

                `[${i + 1}/${plan.length}]`,

                parametros.tipo,

                parametros.modelo,

                `Mesas=${parametros.concurrencia}`,

                `Bloque=${parametros.bloque}`,

                `OK=${ejecucion.exitosos}`,

                `Errores=${ejecucion.errores}`,

                `Media=${media === null ? 'NA' : media.toFixed(2)} ms`

            );

            // Detener ante un error para no
            // contaminar las ejecuciones siguientes.

            if (ejecucion.errores > 0) {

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
                        JSON.stringify(recuperacion) + '\n'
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

            }
        }

    } catch (error) {

        fallo = String(error.message);

        console.error('\nCAMPAÑA INTERRUMPIDA:', fallo);

        process.exitCode = 1;

    } finally {

        await Promise.allSettled(

            mesas.map(cerrarMesa)

        );

        if (carpetaCreada && integridadInicial) {

            try {

                const final = await verificarIntegridad();

                guardarJSON(

                    'integridad-final.json',

                    final

                );

                const incremento =

                    final.global - integridadInicial.global;

                const incrementoCorrecto =

                    incremento === (
                        exitosos +
                        votosConfirmadosTrasError
                    );

                const correcto =

                    final.integridad &&

                    final.camarasOcupadas === 0 &&

                    incrementoCorrecto;

                guardarJSON('resumen.json', {

                    proyecto: PROJECT_ID,

                    modo,

                    ejecucionesPrevistas: plan.length,

                    ejecucionesCompletadas: completadas,

                    votosExitosos: exitosos,

                    votosConfirmadosTrasError,

                    recuperacionesExitosas,

                    intentosRegistrados:
                        exitosos + errores,

                    errores,

                    votosIniciales: integridadInicial.global,

                    votosFinales: final.global,

                    incremento,

                    integridadFinal: final.integridad,

                    incrementoCorrecto,

                    camarasOcupadas: final.camarasOcupadas,

                    campanaCompleta:

                        !fallo &&

                        completadas === plan.length &&

                        correcto,

                    fallo

                });

                console.log('\n================================');

                console.log('RESUMEN DE CAMPAÑA');

                console.log('================================');

                console.log('Ejecuciones:', completadas);

                console.log('Votos exitosos:', exitosos);

                console.log('Errores:', errores);

                console.log('Incremento real:', incremento);

                console.log('Integridad:', correcto);

                console.log('Resultados:', carpeta);

                if (!correcto) {

                    process.exitCode = 1;

                }

            } catch (error) {

                console.error(

                    'Error al verificar integridad final:',

                    error

                );

                process.exitCode = 1;

            }

        }

        await Promise.allSettled([
            cerrarVerificador(),
            cerrarRecuperacion()
        ]);

    }

}

main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
