
'use strict';

const {
    initializeApp,
    deleteApp
} = require('firebase/app');

const {
    getAuth,
    signInWithEmailAndPassword,
    signOut
} = require('firebase/auth');

const {
    getFirestore,
    doc,
    getDocFromServer,
    terminate
} = require('firebase/firestore');

const config = require(
    '../configuracion/firebase.config.cjs'
);

const usuarios = require(
    '../configuracion/presidentes-research.json'
);

// ==========================================
// CONFIGURACIÓN
// ==========================================

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');

if (
    config.projectId !== PROJECT_ID ||
    usuarios.projectId !== PROJECT_ID
) {

    throw new Error('Proyecto no autorizado.');

}

const presidente = usuarios.presidentes.find(
    p => p.mesaId === 'MESA-01'
);

if (!presidente) {

    throw new Error('Presidente no encontrado.');

}

const app = initializeApp(config);
const auth = getAuth(app);
const db = getFirestore(app);

const base =
    'experimentos_sisvoto/config/instituciones/' +
    presidente.institucionId +
    '/elecciones/' +
    presidente.eleccionId;

// ==========================================
// VERIFICACIÓN DE LECTURAS PERMITIDAS
// ==========================================

async function verificarLectura(nombre, ruta) {

    const snapshot = await getDocFromServer(
        doc(db, ruta)
    );

    if (!snapshot.exists()) {

        throw new Error(
            `Documento inexistente: ${nombre}`
        );

    }

    console.log(
        `PERMITIDO: ${nombre}`
    );

}

// ==========================================
// VERIFICACIÓN DE LECTURAS DENEGADAS
// ==========================================

async function verificarDenegacion(nombre, ruta) {

    try {

        await getDocFromServer(
            doc(db, ruta)
        );

    } catch (error) {

        if (error.code === 'permission-denied') {

            console.log(
                `DENEGADO CORRECTAMENTE: ${nombre}`
            );

            return;

        }

        throw error;

    }

    throw new Error(
        `FALLO DE SEGURIDAD: ${nombre}`
    );

}

// ==========================================
// PROGRAMA PRINCIPAL
// ==========================================

async function main() {

    console.log('================================');
    console.log('SISVOTO RESEARCH');
    console.log('PRUEBA DE PERMISOS');
    console.log('================================');

    try {

        await signInWithEmailAndPassword(

            auth,

            presidente.email,

            presidente.password

        );

        console.log(
            'Autenticación correcta:',
            presidente.uid
        );

        // ----------------------------------
        // LECTURAS PERMITIDAS
        // ----------------------------------

        await verificarLectura(

            'Perfil propio',

            'experimentos_sisvoto/config/usuarios/' +
            presidente.uid

        );

        await verificarLectura(

            'Elección experimental',

            base

        );

        await verificarLectura(

            'Mesa asignada',

            `${base}/mesas/MESA-01`

        );

        await verificarLectura(

            'Cámara asignada',

            `${base}/mesas/MESA-01/camaras/CAM01`

        );

        // ----------------------------------
        // LECTURAS DENEGADAS
        // ----------------------------------

        await verificarDenegacion(

            'Otra mesa',

            `${base}/mesas/MESA-02`

        );

        await verificarDenegacion(

            'Cámara de otra mesa',

            `${base}/mesas/MESA-02/camaras/CAM01`

        );

        await verificarDenegacion(

            'Padrón electoral',

            `${base}/padron/E010001`

        );

        await verificarDenegacion(

            'Conteos electorales',

            `${base}/conteos/LISTA-01`

        );

        await verificarDenegacion(

            'Colecciones ajenas al experimento',

            'instituciones/RESEARCH-IE'

        );

        console.log('\n================================');
        console.log('PRUEBA DE PERMISOS EXITOSA');
        console.log('================================');

    } finally {

        await Promise.allSettled([
            signOut(auth),
            terminate(db)
        ]);

        await deleteApp(app);

    }

}

main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
