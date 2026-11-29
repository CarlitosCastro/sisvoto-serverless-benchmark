
'use strict';

const {
    initializeApp,
    cert,
    deleteApp
} = require('firebase-admin/app');

const {
    getFirestore
} = require('firebase-admin/firestore');

// ==========================================
// CONFIGURACIÓN
// ==========================================

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');

const INSTITUCION_ID = 'RESEARCH-IE';

const ELECCION_ID = 'ELECCION-001';

const NUM_MESAS = 16;

const ELECTORES_ORIGINALES = 100;

const ELECTORES_OBJETIVO = 600;

const TAMANO_LOTE = 200;

const credenciales = require('../key-research.json');

// ==========================================
// PROTECCIÓN DEL ENTORNO
// ==========================================

if (credenciales.project_id !== PROJECT_ID) {

    throw new Error(
        'Proyecto no autorizado. Operación cancelada.'
    );

}

const app = initializeApp({

    credential: cert(credenciales),

    projectId: PROJECT_ID

});

const db = getFirestore(app);

const eleccionRef = db.doc(

    `experimentos_sisvoto/config/instituciones/${INSTITUCION_ID}/elecciones/${ELECCION_ID}`

);

const padronRef = eleccionRef.collection('padron');

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function numero(valor, longitud = 2) {

    return String(valor).padStart(longitud, '0');

}

async function contarVotos() {

    const snapshot = await padronRef
        .where('votoEmitido', '==', true)
        .count()
        .get();

    return snapshot.data().count;

}

// ==========================================
// AMPLIAR PADRÓN DE UNA MESA
// ==========================================

async function ampliarMesa(i) {

    const mesaId = `MESA-${numero(i)}`;

    const mesaRef = eleccionRef
        .collection('mesas')
        .doc(mesaId);

    const mesa = await mesaRef.get();

    if (
        !mesa.exists ||
        mesa.data().experimental !== true
    ) {

        throw new Error(
            `Mesa experimental inválida: ${mesaId}`
        );

    }

    // Recuperar electores existentes.

    const existentes = await padronRef
        .where('mesaId', '==', mesaId)
        .get();

    const idsExistentes = new Set(

        existentes.docs.map(doc => doc.id)

    );

    let batch = db.batch();

    let pendientes = 0;

    let creados = 0;

    // Crear únicamente los documentos faltantes.

    for (
        let j = ELECTORES_ORIGINALES + 1;
        j <= ELECTORES_OBJETIVO;
        j++
    ) {

        const dni =
            `E${numero(i)}${numero(j, 4)}`;

        if (idsExistentes.has(dni)) {

            continue;

        }

        batch.create(

            padronRef.doc(dni),

            {

                dni,

                nombres:
                    `Elector ${numero(j, 4)}`,

                apellidos:
                    `Experimental ${numero(i)}`,

                mesaId,

                habilitado: true,

                votoEmitido: false,

                habilitacionActiva: false,

                experimental: true

            }

        );

        pendientes++;

        creados++;

        if (pendientes >= TAMANO_LOTE) {

            await batch.commit();

            batch = db.batch();

            pendientes = 0;

        }

    }

    if (pendientes > 0) {

        await batch.commit();

    }

    // Verificar cantidad final.

    const total = await padronRef
        .where('mesaId', '==', mesaId)
        .count()
        .get();

    const cantidad = total.data().count;

    if (cantidad !== ELECTORES_OBJETIVO) {

        throw new Error(

            `${mesaId}: cantidad inesperada ${cantidad}`

        );

    }

    await mesaRef.update({

        cantidadElectores: cantidad

    });

    console.log(

        `${mesaId}: ${creados} nuevos | Total: ${cantidad}`

    );

    return creados;

}

// ==========================================
// PROGRAMA PRINCIPAL
// ==========================================

async function main() {

    console.log('================================');
    console.log('SISVOTO RESEARCH');
    console.log('AMPLIACIÓN DEL PADRÓN');
    console.log('================================');

    try {

        const eleccion = await eleccionRef.get();

        if (
            !eleccion.exists ||
            eleccion.data().experimental !== true
        ) {

            throw new Error(
                'Elección experimental no válida.'
            );

        }

        const votosIniciales = await contarVotos();

        const padronInicial =
            await padronRef.count().get();

        console.log(
            'Electores iniciales:',
            padronInicial.data().count
        );

        console.log(
            'Votos existentes:',
            votosIniciales
        );

        let totalCreados = 0;

        for (let i = 1; i <= NUM_MESAS; i++) {

            totalCreados += await ampliarMesa(i);

        }

        const padronFinal =
            await padronRef.count().get();

        const votosFinales = await contarVotos();

        const totalElectores =
            padronFinal.data().count;

        if (

            totalElectores !==
                NUM_MESAS * ELECTORES_OBJETIVO

        ) {

            throw new Error(
                'Cantidad final incorrecta.'
            );

        }

        if (votosIniciales !== votosFinales) {

            throw new Error(
                'La cantidad de votos cambió inesperadamente.'
            );

        }

        await eleccionRef.update({

            cantidadElectores: totalElectores,

            cantidadMesas: NUM_MESAS

        });

        console.log('\n================================');
        console.log('AMPLIACIÓN FINALIZADA');
        console.log('================================');

        console.log('Proyecto:', PROJECT_ID);

        console.log('Mesas:', NUM_MESAS);

        console.log(
            'Nuevos electores:',
            totalCreados
        );

        console.log(
            'Total de electores:',
            totalElectores
        );

        console.log(
            'Votos anteriores:',
            votosIniciales
        );

        console.log(
            'Votos actuales:',
            votosFinales
        );

        console.log(
            'Integridad del padrón: CORRECTA'
        );

        console.log('================================');

    } finally {

        await db.terminate();

        await deleteApp(app);

    }

}

main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
