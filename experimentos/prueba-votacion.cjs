
'use strict';

const { randomUUID } = require('node:crypto');

const { performance } = require('node:perf_hooks');

// ==========================================
// FIREBASE CLIENT SDK
// ==========================================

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

// ==========================================
// FIREBASE ADMIN SDK
// ==========================================

const {
    initializeApp: initializeAdminApp,
    cert,
    deleteApp: deleteAdminApp
} = require('firebase-admin/app');

const {
    getFirestore
} = require('firebase-admin/firestore');

// ==========================================
// CONFIGURACIÓN
// ==========================================

const config = require(
    '../configuracion/firebase.config.cjs'
);

const usuarios = require(
    '../configuracion/presidentes-research.json'
);

const credenciales = require(
    '../key-research.json'
);

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');
const REGION = 'us-central1';

const MESA_ID = 'MESA-01';
const CAMARA_ID = 'CAM01';
const DNI = 'E010001';
const LISTA_ID = 'LISTA-01';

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
    throw new Error(
        'Presidente experimental no encontrado.'
    );
}

// ==========================================
// INICIALIZAR CLIENTE Y ADMIN
// ==========================================

const app = initializeApp(config);

const auth = getAuth(app);

const functions = getFunctions(app, REGION);

const adminApp = initializeAdminApp({
    credential: cert(credenciales),
    projectId: PROJECT_ID
});

const db = getFirestore(adminApp);

const eleccionRef = db.doc(
    'experimentos_sisvoto/config/instituciones/' +
    presidente.institucionId +
    '/elecciones/' +
    presidente.eleccionId
);

const mesaRef = eleccionRef
    .collection('mesas')
    .doc(MESA_ID);

const electorRef = eleccionRef
    .collection('padron')
    .doc(DNI);

const camaraRef = mesaRef
    .collection('camaras')
    .doc(CAMARA_ID);

const contadorGlobalRef = eleccionRef
    .collection('conteos')
    .doc(LISTA_ID);

const contadorMesaRef = mesaRef
    .collection('conteos')
    .doc(LISTA_ID);

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function comprobar(condicion, mensaje) {

    if (!condicion) {
        throw new Error(mensaje);
    }

    console.log('CORRECTO:', mensaje);

}

async function medir(nombre, operacion) {

    const inicio = performance.now();

    const resultado = await operacion();

    const tiempo = performance.now() - inicio;

    console.log(
        `${nombre}: ${tiempo.toFixed(3)} ms`
    );

    return resultado;

}

// ==========================================
// OBTENER CONTEOS ELECTORALES
// ==========================================

async function obtenerConteos() {

    const [
        global,
        mesa,
        electores,
        solicitudes
    ] = await Promise.all([

        contadorGlobalRef.get(),

        contadorMesaRef.get(),

        eleccionRef
            .collection('padron')
            .where('votoEmitido', '==', true)
            .count()
            .get(),

        eleccionRef
            .collection('solicitudesVoto')
            .count()
            .get()

    ]);

    return {

        global: global.data()?.total || 0,

        mesa: mesa.data()?.total || 0,

        electores: electores.data().count,

        solicitudes: solicitudes.data().count

    };

}

// ==========================================
// PRUEBA FUNCIONAL
// ==========================================

async function main() {

    console.log('================================');
    console.log('SISVOTO RESEARCH');
    console.log('PRUEBA FUNCIONAL DE VOTACIÓN');
    console.log('================================');

    try {

        // ----------------------------------
        // ESTADO INICIAL
        // ----------------------------------

        const electorInicial = await electorRef.get();

        comprobar(
            electorInicial.exists,
            'Elector experimental existente'
        );

        comprobar(
            electorInicial.data().votoEmitido === false,
            'El elector todavía no ha votado'
        );

        comprobar(
            electorInicial.data().habilitacionActiva === false,
            'El elector no tiene habilitación previa'
        );

        const camaraInicial = await camaraRef.get();

        comprobar(
            camaraInicial.exists &&
            camaraInicial.data().activa === true &&
            !camaraInicial.data().electorHabilitadoDni,
            'Cámara activa y disponible'
        );

        const inicial = await obtenerConteos();

        console.log('\nCONTEOS INICIALES');

        console.table(inicial);

        // ----------------------------------
        // AUTENTICACIÓN
        // ----------------------------------

        await medir(
            'Autenticación',
            () => signInWithEmailAndPassword(
                auth,
                presidente.email,
                presidente.password
            )
        );

        comprobar(
            auth.currentUser.uid === presidente.uid,
            'Presidente autenticado correctamente'
        );

        // ----------------------------------
        // HABILITAR ELECTOR
        // ----------------------------------

        const habilitar = httpsCallable(
            functions,
            'researchHabilitarElector'
        );

        const emitir = httpsCallable(
            functions,
            'researchEmitirVoto'
        );

        console.log('\nHABILITACIÓN DEL ELECTOR');

        const habilitacion = await medir(
            'Tiempo de habilitación',
            () => habilitar({
                dni: DNI
            })
        );

        console.log(habilitacion.data);

        comprobar(
            habilitacion.data.ok === true,
            'Elector habilitado'
        );

        comprobar(
            habilitacion.data.camaraId === CAMARA_ID,
            'Cámara asignada correctamente'
        );

        const camaraHabilitada = await camaraRef.get();

        comprobar(
            camaraHabilitada.data().electorHabilitadoDni === DNI,
            'Habilitación registrada en Firestore'
        );

        // ----------------------------------
        // EMITIR VOTO
        // ----------------------------------

        console.log('\nEMISIÓN DEL VOTO');

        const solicitudId = randomUUID();

        const solicitud = {

            eleccionId: presidente.eleccionId,

            mesaId: MESA_ID,

            camaraId: CAMARA_ID,

            claveCamara: presidente.claveCamara,

            listaId: LISTA_ID,

            solicitudId

        };

        const voto = await medir(
            'Tiempo de emisión del voto',
            () => emitir(solicitud)
        );

        comprobar(
            voto.data.ok === true,
            'Voto registrado correctamente'
        );

        const despuesVoto = await obtenerConteos();

        // ----------------------------------
        // VERIFICAR ELECTOR
        // ----------------------------------

        const elector = await electorRef.get();

        comprobar(
            elector.data().votoEmitido === true,
            'Elector marcado como votante'
        );

        comprobar(
            elector.data().habilitacionActiva === false,
            'Habilitación finalizada'
        );

        // ----------------------------------
        // VERIFICAR LIBERACIÓN DE CÁMARA
        // ----------------------------------

        const camara = await camaraRef.get();

        comprobar(
            !camara.data().electorHabilitadoDni,
            'Cámara liberada correctamente'
        );

        // ----------------------------------
        // PRUEBA DE IDEMPOTENCIA
        // ----------------------------------

        console.log('\nPRUEBA DE IDEMPOTENCIA');

        await medir(
            'Reintento de solicitud',
            () => emitir(solicitud)
        );

        const final = await obtenerConteos();

        comprobar(
            final.global === despuesVoto.global,
            'El reintento no duplicó el conteo global'
        );

        comprobar(
            final.mesa === despuesVoto.mesa,
            'El reintento no duplicó el conteo de mesa'
        );

        comprobar(
            final.electores === despuesVoto.electores,
            'El reintento no duplicó los electores'
        );

        comprobar(
            final.solicitudes === despuesVoto.solicitudes,
            'El reintento no duplicó las solicitudes'
        );

        // ----------------------------------
        // VERIFICAR CONSISTENCIA
        // ----------------------------------

        console.log('\nCONTEOS FINALES');

        console.table(final);

        comprobar(
            final.global === inicial.global + 1,
            'Incremento global correcto'
        );

        comprobar(
            final.mesa === inicial.mesa + 1,
            'Incremento por mesa correcto'
        );

        comprobar(
            final.electores === inicial.electores + 1,
            'Registro del elector correcto'
        );

        comprobar(
            final.solicitudes === inicial.solicitudes + 1,
            'Solicitud idempotente registrada'
        );

        console.log('\n================================');
        console.log('PRUEBA FUNCIONAL EXITOSA');
        console.log('INTEGRIDAD: CORRECTA');
        console.log('IDEMPOTENCIA: CORRECTA');
        console.log('================================');

    } finally {

        await Promise.allSettled([
            signOut(auth),
            db.terminate()
        ]);

        await Promise.allSettled([
            deleteApp(app),
            deleteAdminApp(adminApp)
        ]);

    }

}

main().catch(error => {

    console.error('\nERROR EN LA PRUEBA');

    console.error(error);

    process.exitCode = 1;

});
