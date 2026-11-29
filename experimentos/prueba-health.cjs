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
    performance
} = require('node:perf_hooks');

const config = require(
    '../configuracion/firebase.config.cjs'
);

const usuario = require(
    '../configuracion/usuarios-research.json'
);

// ==========================================
// CONFIGURACIÓN EXPERIMENTAL
// ==========================================

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');
const REGION = 'us-central1';

if (
    config.projectId !== PROJECT_ID ||
    usuario.projectId !== PROJECT_ID
) {
    throw new Error(
        'Proyecto experimental no autorizado.'
    );
}

const app = initializeApp(config);

const auth = getAuth(app);

const functions = getFunctions(app, REGION);

// ==========================================
// PRUEBA DE COMUNICACIÓN
// ==========================================

async function main() {

    console.log('================================');
    console.log('SISVOTO RESEARCH');
    console.log('PRUEBA DE CONECTIVIDAD');
    console.log('================================');

    try {

        const inicioAuth = performance.now();

        const credencial =
            await signInWithEmailAndPassword(
                auth,
                usuario.email,
                usuario.password
            );

        const tiempoAuth =
            performance.now() - inicioAuth;

        const token =
            await credencial.user.getIdTokenResult();

        if (token.claims.research !== true) {
            throw new Error(
                'El usuario no tiene permisos experimentales.'
            );
        }

        console.log('Autenticación: CORRECTA');
        console.log('UID:', credencial.user.uid);

        console.log(
            'Tiempo autenticación:',
            tiempoAuth.toFixed(3),
            'ms'
        );

        const researchHealth = httpsCallable(
            functions,
            'researchHealth'
        );

        console.log('\nInvocando Cloud Function...');

        const inicio = performance.now();

        const respuesta = await researchHealth({});

        const tiempoTotal =
            performance.now() - inicio;

        if (
            respuesta.data.ok !== true ||
            respuesta.data.proyecto !== PROJECT_ID
        ) {
            throw new Error(
                'Respuesta experimental no válida.'
            );
        }

        console.log('\nRESPUESTA DEL SERVIDOR');

        console.log(
            JSON.stringify(respuesta.data, null, 2)
        );

        console.log('\n================================');

        console.log(
            'Latencia extremo a extremo:',
            tiempoTotal.toFixed(3),
            'ms'
        );

        console.log(
            'Latencia lectura Firestore:',
            respuesta.data.tiempoLecturaMs.toFixed(3),
            'ms'
        );

        console.log('PRUEBA FINALIZADA CORRECTAMENTE');
        console.log('================================');

    } finally {

        try {
            await signOut(auth);
        } finally {
            await deleteApp(app);
        }

    }

}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});