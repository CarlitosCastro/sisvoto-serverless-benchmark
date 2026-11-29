
'use strict';

const { randomUUID } = require('node:crypto');

const fs = require('node:fs');

const {
    crearMesa,
    cerrarMesa
} = require('./ejecutar-experimento.cjs');

const {
    recuperarEvento,
    cerrarRecuperacion
} = require('./recuperacion-automatica.cjs');

const {
    verificarIntegridad,
    verificarDisponibilidad,
    cerrarVerificador
} = require('./verificar-integridad.cjs');

// ==========================================
// CONFIGURACIÓN
// ==========================================

const DNI = 'E010030';

async function main() {

    let mesa = null;

    console.log('================================');
    console.log('SISVOTO RESEARCH');
    console.log('PRUEBA CONTROLADA DE RECUPERACIÓN');
    console.log('================================');

    try {

        // ==================================
        // VERIFICAR ESTADO INICIAL
        // ==================================

        const inicial = await verificarIntegridad();

        if (
            !inicial.integridad ||
            inicial.camarasOcupadas !== 0
        ) {

            throw new Error(
                'El escenario inicial no es consistente.'
            );

        }

        console.log(
            'Votos iniciales:',
            inicial.global
        );

        await verificarDisponibilidad([DNI]);

        // ==================================
        // AUTENTICAR CLIENTES
        // ==================================

        mesa = await crearMesa(1);

        console.log(
            'Mesa autenticada:',
            mesa.mesaId
        );

        // ==================================
        // HABILITAR ELECTOR
        // ==================================

        const habilitacion = await mesa.habilitar({

            dni: DNI

        });

        if (
            habilitacion.data.ok !== true ||
            habilitacion.data.camaraId !== 'CAM01'
        ) {

            throw new Error(
                'Habilitación incorrecta.'
            );

        }

        console.log(
            'Elector habilitado:',
            DNI
        );

        // ==================================
        // SIMULAR FALLO DE EMISIÓN
        // ==================================

        // No invocamos researchEmitirVoto.
        // Simulamos que el cliente falló antes
        // de enviar la solicitud al servidor.

        const resultado = {

            ejecucionId: randomUUID(),

            fecha: new Date().toISOString(),

            tipo: 'FALLO_CONTROLADO',

            modelo: 'PRUEBA_RECUPERACION',

            bloque: 0,

            mesaId: mesa.mesaId,

            elector: DNI,

            solicitudId: randomUUID(),

            estado: 'ERROR',

            fase: 'EMISION',

            error: 'SIMULACION_FALLO_CLIENTE'

        };

        console.log('\nFALLO CONTROLADO SIMULADO');

        console.log(
            'La cámara debe permanecer ocupada.'
        );

        const durante = await verificarIntegridad();

        if (
            durante.camarasOcupadas !== 1 ||
            durante.global !== inicial.global ||
            !durante.integridad
        ) {

            throw new Error(
                'El fallo simulado no produjo el estado esperado.'
            );

        }

        console.log(
            'Cámaras ocupadas:',
            durante.camarasOcupadas
        );

        // ==================================
        // EJECUTAR RECUPERACIÓN AUTOMÁTICA
        // ==================================

        const recuperacion = await recuperarEvento(

            mesa,

            resultado

        );

        console.log('\nRESULTADO DE RECUPERACIÓN');

        console.log(
            JSON.stringify(recuperacion, null, 2)
        );

        // ==================================
        // VERIFICACIÓN FINAL
        // ==================================

        const final = await verificarIntegridad();

        const correcto =

            recuperacion.recuperado === true &&

            recuperacion.votoConfirmado === false &&

            final.integridad === true &&

            final.camarasOcupadas === 0 &&

            final.global === inicial.global;

        const evidencia = {

            tipo: 'PRUEBA_CONTROLADA',

            fecha: new Date().toISOString(),

            resultado,

            recuperacion,

            integridadInicial: inicial,

            integridadDuranteFallo: durante,

            integridadFinal: final,

            correcto

        };

        fs.writeFileSync(

            'datos-experimentales/prueba-recuperacion.json',

            JSON.stringify(evidencia, null, 2)

        );

        console.log('\n================================');

        console.log(
            'Votos iniciales:',
            inicial.global
        );

        console.log(
            'Votos finales:',
            final.global
        );

        console.log(
            'Cámaras ocupadas:',
            final.camarasOcupadas
        );

        console.log(
            'Integridad:',
            final.integridad
        );

        console.log(
            'Recuperación automática:',
            correcto
        );

        console.log('================================');

        if (!correcto) {

            throw new Error(
                'La recuperación no superó la prueba.'
            );

        }

        console.log(
            'PRUEBA DE RECUPERACIÓN EXITOSA'
        );

    } finally {

        if (mesa) {

            await cerrarMesa(mesa);

        }

        await Promise.allSettled([

            cerrarRecuperacion(),

            cerrarVerificador()

        ]);

    }

}

main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
