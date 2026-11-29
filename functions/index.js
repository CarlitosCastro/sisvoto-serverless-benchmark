'use strict';

const { onCall, HttpsError } =
    require('firebase-functions/v2/https');

const { initializeApp } =
    require('firebase-admin/app');

const { getFirestore } =
    require('firebase-admin/firestore');

const { performance } =
    require('node:perf_hooks');

// ==========================================
// CONFIGURACIÓN EXPERIMENTAL
// ==========================================

const {
    REGION,
    verificarEntorno
} = require('./research.config.js');

const app = initializeApp();

const db = getFirestore(app);

// ==========================================
// PROTECCIÓN DEL ENTORNO
// ==========================================



// ==========================================
// VERIFICACIÓN DEL BACKEND EXPERIMENTAL
// ==========================================

exports.researchHealth = onCall({

    region: REGION,
    memory: '256MiB',
    timeoutSeconds: 30,
    minInstances: 0,
    maxInstances: 1

}, async (request) => {

    const proyecto = verificarEntorno();

    if (!request.auth) {

        throw new HttpsError(
            'unauthenticated',
            'Autenticación requerida.'
        );

    }

    if (request.auth.token.research !== true) {

        throw new HttpsError(
            'permission-denied',
            'Usuario experimental no autorizado.'
        );

    }

    const inicio = performance.now();

    const snapshot = await db
        .collection('experimentos_sisvoto')
        .doc('health')
        .get();

    const tiempo = performance.now() - inicio;

    return {

        ok: true,
        sistema: 'SISVOTO Research',
        proyecto,
        region: REGION,
        runtime: process.version,
        firestoreDisponible: true,
        documentoExiste: snapshot.exists,
        tiempoLecturaMs: tiempo,
        fecha: new Date().toISOString()

    };

});


// ==========================================
// FUNCIONES ELECTORALES EXPERIMENTALES
// ==========================================

Object.assign(
    exports,
    require('./research-votacion.js')
);