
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
    getFunctions,
    httpsCallable
} = require('firebase/functions');

const {
    getFirestore,
    doc,
    getDocFromServer,
    terminate
} = require('firebase/firestore');

const {
    initializeApp: initializeAdmin,
    cert,
    deleteApp: deleteAdmin
} = require('firebase-admin/app');

const {
    getFirestore: getAdminFirestore
} = require('firebase-admin/firestore');

// ==========================================
// CONFIGURACIÓN
// ==========================================

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');

const REGION = 'us-central1';

const MESA_ID = 'MESA-16';

const CAMARA_ID = 'CAM01';

const DNI = 'E160114';

const SOLICITUD_ID =
    '123d6c96-7615-44ee-b82a-51af6f0f286b';

const config = require(
    '../configuracion/firebase.config.cjs'
);

const usuarios = require(
    '../configuracion/presidentes-research.json'
);

const credenciales = require(
    '../key-research.json'
);

// ==========================================
// PROTECCIÓN DEL ENTORNO
// ==========================================

if (
    config.projectId !== PROJECT_ID ||
    usuarios.projectId !== PROJECT_ID ||
    credenciales.project_id !== PROJECT_ID
) {

    throw new Error(
        'Proyecto experimental no autorizado.'
    );

}

const presidente = usuarios.presidentes.find(
    p => p.mesaId === MESA_ID
);

if (!presidente) {
    throw new Error('Presidente no encontrado.');
}

if (
    presidente.institucionId !== 'RESEARCH-IE' ||
    presidente.eleccionId !== 'ELECCION-001'
) {
    throw new Error('Escenario no autorizado.');
}

// ==========================================
// INICIALIZACIÓN
// ==========================================

const app = initializeApp(config);

const auth = getAuth(app);

const functions = getFunctions(app, REGION);

const db = getFirestore(app);

const adminApp = initializeAdmin({

    credential: cert(credenciales),

    projectId: PROJECT_ID

}, 'recuperacion-research');

const adminDb = getAdminFirestore(adminApp);

const base =
    'experimentos_sisvoto/config/instituciones/' +
    presidente.institucionId +
    '/elecciones/' +
    presidente.eleccionId;

const rutaCamara =
    `${base}/mesas/${MESA_ID}/camaras/${CAMARA_ID}`;

const camaraRef = doc(db, rutaCamara);

const electorRef = adminDb.doc(
    `${base}/padron/${DNI}`
);

const solicitudRef = adminDb.doc(
    `${base}/solicitudesVoto/${SOLICITUD_ID}`
);

// ==========================================
// RECUPERACIÓN CONTROLADA
// ==========================================

async function main() {

    console.log('================================');
    console.log('SISVOTO RESEARCH');
    console.log('RECUPERACIÓN DE CÁMARA');
    console.log('================================');

    try {

        await signInWithEmailAndPassword(

            auth,

            presidente.email,

            presidente.password

        );

        console.log('Presidente autenticado.');
        console.log('Mesa:', MESA_ID);

        // Verificar si la solicitud de voto
        // llegó a registrarse.

        const [solicitud, elector, antes] =
            await Promise.all([

                solicitudRef.get(),

                electorRef.get(),

                getDocFromServer(camaraRef)

            ]);

        if (!elector.exists || !antes.exists()) {

            throw new Error(
                'Elector o cámara inexistente.'
            );

        }

        if (
            solicitud.exists ||
            elector.data().votoEmitido !== false
        ) {

            throw new Error(
                'El voto podría estar registrado. ' +
                'Se requiere revisión manual.'
            );

        }

        const dniActual =
            antes.data().electorHabilitadoDni;

        console.log('Cámara:', CAMARA_ID);

        console.log(
            'Elector actualmente habilitado:',
            dniActual || 'NINGUNO'
        );

        if (
            !dniActual &&
            elector.data().habilitacionActiva === false
        ) {

            console.log('La cámara ya está libre.');

            return;

        }

        if (
            dniActual !== DNI ||
            elector.data().habilitacionActiva !== true ||
            elector.data().camaraId !== CAMARA_ID ||
            elector.data().mesaId !== MESA_ID
        ) {

            throw new Error(
                'Estado inesperado. Recuperación cancelada.'
            );

        }

        // Invocar la función original de cancelación.

        const cancelar = httpsCallable(

            functions,

            'researchCancelarHabilitacion',

            {
                timeout: 30000
            }

        );

        const respuesta = await cancelar({

            camaraId: CAMARA_ID,

            dni: DNI

        });

        if (respuesta.data.ok !== true) {

            throw new Error(
                'No se pudo cancelar la habilitación.'
            );

        }

        console.log(
            'Habilitación cancelada correctamente.'
        );

        // ==================================
        // VERIFICACIÓN FINAL
        // ==================================

        const [
            despues,
            electorFinal,
            solicitudFinal
        ] = await Promise.all([

            getDocFromServer(camaraRef),

            electorRef.get(),

            solicitudRef.get()

        ]);

        if (
            !despues.exists() ||
            despues.data().electorHabilitadoDni ||
            !electorFinal.exists ||
            electorFinal.data().habilitacionActiva !== false ||
            electorFinal.data().votoEmitido !== false ||
            solicitudFinal.exists
        ) {

            throw new Error(
                'La recuperación no pudo verificarse.'
            );

        }

        console.log('\n================================');
        console.log('RECUPERACIÓN EXITOSA');
        console.log('Cámara liberada:', CAMARA_ID);
        console.log('Mesa:', MESA_ID);
        console.log('Elector recuperado:', DNI);
        console.log('Voto registrado: NO');
        console.log('================================');

    } finally {

        await Promise.allSettled([

            signOut(auth),

            terminate(db),

            adminDb.terminate()

        ]);

        await Promise.allSettled([

            deleteApp(app),

            deleteAdmin(adminApp)

        ]);

    }

}

main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
