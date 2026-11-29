
'use strict';

const {
    initializeApp,
    cert,
    deleteApp
} = require('firebase-admin/app');

const {
    getFirestore
} = require('firebase-admin/firestore');

const credenciales = require('../key-research.json');

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');

if (credenciales.project_id !== PROJECT_ID) {

    throw new Error('Proyecto no autorizado.');

}

const app = initializeApp({

    credential: cert(credenciales),

    projectId: PROJECT_ID

}, 'verificador-research');

const db = getFirestore(app);

const eleccion = db.doc(

    'experimentos_sisvoto/config/instituciones/' +

    'RESEARCH-IE/elecciones/ELECCION-001'

);

function sumar(snapshot) {

    return snapshot.docs.reduce(

        (total, documento) =>

            total + Number(documento.data().total || 0),

        0

    );

}

async function verificarIntegridad() {

    const [

        global,

        mesas,

        electores,

        solicitudes

    ] = await Promise.all([

        eleccion.collection('conteos').get(),

        eleccion.collection('mesas').get(),

        eleccion.collection('padron')
            .where('votoEmitido', '==', true)
            .count().get(),

        eleccion.collection('solicitudesVoto')
            .count().get()

    ]);

    const detalles = await Promise.all(

        mesas.docs.map(async mesa => {

            const [conteos, votantes, camaras] =

                await Promise.all([

                    mesa.ref.collection('conteos').get(),

                    eleccion.collection('padron')
                        .where('mesaId', '==', mesa.id)
                        .where('votoEmitido', '==', true)
                        .count().get(),

                    mesa.ref.collection('camaras').get()

                ]);

            const votos = sumar(conteos);

            const cantidad = votantes.data().count;

            const ocupadas = camaras.docs.filter(

                c => Boolean(
                    c.data().electorHabilitadoDni
                )

            ).length;

            return {

                mesaId: mesa.id,

                conteos: votos,

                electores: cantidad,

                camarasOcupadas: ocupadas,

                correcto: votos === cantidad

            };

        })

    );

    const resultado = {

        fecha: new Date().toISOString(),

        proyecto: PROJECT_ID,

        global: sumar(global),

        mesas: detalles.reduce(
            (s, m) => s + m.conteos,
            0
        ),

        electores: electores.data().count,

        solicitudes: solicitudes.data().count,

        camarasOcupadas: detalles.reduce(
            (s, m) => s + m.camarasOcupadas,
            0
        ),

        detalleMesas: detalles

    };

    resultado.integridad =

        resultado.global === resultado.mesas &&

        resultado.global === resultado.electores &&

        resultado.global === resultado.solicitudes &&

        detalles.every(m => m.correcto);

    return resultado;

}

// ==========================================
// VERIFICAR ELECTORES DISPONIBLES
// ==========================================

async function verificarDisponibilidad(ids) {

    for (let i = 0; i < ids.length; i += 200) {

        const grupo = ids.slice(i, i + 200);

        const documentos = await db.getAll(

            ...grupo.map(id =>

                eleccion.collection('padron').doc(id)

            )

        );

        for (const d of documentos) {

            const datos = d.data();

            if (

                !d.exists ||

                datos.experimental !== true ||

                datos.habilitado !== true ||

                datos.votoEmitido !== false ||

                datos.habilitacionActiva !== false

            ) {

                throw new Error(

                    `Elector no disponible: ${d.id}`

                );

            }

        }

    }

}

async function cerrarVerificador() {

    await db.terminate();

    await deleteApp(app);

}

if (require.main === module) {

    verificarIntegridad()

        .then(resultado => {

            console.log(
                JSON.stringify(resultado, null, 2)
            );

            if (!resultado.integridad) {

                process.exitCode = 1;

            }

        })

        .catch(error => {

            console.error(error);

            process.exitCode = 1;

        })

        .finally(cerrarVerificador);

}

module.exports = {

    verificarIntegridad,

    verificarDisponibilidad,

    cerrarVerificador

};
