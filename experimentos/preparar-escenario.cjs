
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const {
    initializeApp,
    cert
} = require('firebase-admin/app');

const {
    getAuth
} = require('firebase-admin/auth');

const {
    getFirestore,
    FieldValue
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
const ELECTORES_POR_MESA = 100;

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
const auth = getAuth(app);

const raiz = db
    .collection('experimentos_sisvoto')
    .doc('config');

const institucionRef = raiz
    .collection('instituciones')
    .doc(INSTITUCION_ID);

const eleccionRef = institucionRef
    .collection('elecciones')
    .doc(ELECCION_ID);

const ARCHIVO_USUARIOS = path.join(
    __dirname,
    '../configuracion/presidentes-research.json'
);

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function hash(texto) {

    return crypto
        .createHash('sha256')
        .update(texto)
        .digest('hex');

}

function secreto() {

    return crypto
        .randomBytes(24)
        .toString('hex');

}

function numero(valor, longitud = 2) {

    return String(valor).padStart(longitud, '0');

}

// ==========================================
// CREAR PRESIDENTE EXPERIMENTAL
// ==========================================

async function crearPresidente(i) {

    const mesaId = `MESA-${numero(i)}`;
    const uid = `research-presidente-${numero(i)}`;
    const email = `${uid}@example.com`;

    const password = secreto();
    const claveCamara = secreto();

    try {

        const anterior = await auth.getUser(uid);

        if (
            anterior.email !== email ||
            anterior.customClaims?.research !== true
        ) {

            throw new Error(
                `Usuario existente no autorizado: ${uid}`
            );

        }

        await auth.updateUser(uid, {
            password,
            disabled: false
        });

    } catch (error) {

        if (error.code !== 'auth/user-not-found') {
            throw error;
        }

        await auth.createUser({
            uid,
            email,
            password,
            displayName: `Presidente experimental ${numero(i)}`,
            disabled: false
        });

    }

    await auth.setCustomUserClaims(uid, {
        research: true
    });

    return {
        uid,
        email,
        password,
        mesaId,
        camaraId: 'CAM01',
        claveCamara,
        institucionId: INSTITUCION_ID,
        eleccionId: ELECCION_ID
    };

}

// ==========================================
// PROGRAMA PRINCIPAL
// ==========================================

async function main() {

    console.log('================================');
    console.log('SISVOTO RESEARCH');
    console.log('GENERADOR DE ESCENARIOS');
    console.log('================================');

    // Evitar sobrescribir un escenario existente.

    const anterior = await eleccionRef.get();

    if (anterior.exists) {

        throw new Error(
            'El escenario ya existe. No será sobrescrito.'
        );

    }

    const presidentes = [];

    // ======================================
    // INSTITUCIÓN
    // ======================================

    await institucionRef.set({
        nombre: 'Institución Educativa Experimental',
        activo: true,
        experimental: true
    });

    // ======================================
    // ELECCIÓN
    // ======================================

    await eleccionRef.create({

        nombre: 'Elección Experimental SISVOTO',

        estadoVotacion: 'DETENIDA',

        reinicioEnCurso: false,

        experimental: true,

        cantidadMesas: NUM_MESAS,

        cantidadElectores:
            NUM_MESAS * ELECTORES_POR_MESA,

        fechaCreacion:
            FieldValue.serverTimestamp()

    });

    // ======================================
    // LISTAS ELECTORALES
    // ======================================

    const listas = [
        'LISTA-01',
        'LISTA-02',
        'LISTA-03'
    ];

    const contadores = [
        ...listas,
        'BLANCO'
    ];

    const batchInicial = db.batch();

    for (const listaId of listas) {

        batchInicial.set(

            eleccionRef.collection('listas').doc(listaId),

            {
                nombre: listaId,
                estado: 'ACTIVA',
                experimental: true
            }

        );

    }

    for (const contadorId of contadores) {

        batchInicial.set(

            eleccionRef
                .collection('conteos')
                .doc(contadorId),

            {
                total: 0
            }

        );

    }

    await batchInicial.commit();

    // ======================================
    // GENERAR MESAS
    // ======================================

    for (let i = 1; i <= NUM_MESAS; i++) {

        const presidente = await crearPresidente(i);

        presidentes.push(presidente);

        const mesaId = presidente.mesaId;

        const mesaRef = eleccionRef
            .collection('mesas')
            .doc(mesaId);

        const batch = db.batch();

        // ----------------------------------
        // PERFIL DEL PRESIDENTE
        // ----------------------------------

        batch.set(

            raiz
                .collection('usuarios')
                .doc(presidente.uid),

            {
                uid: presidente.uid,
                correo: presidente.email,
                rol: 'PRESIDENTE',
                activo: true,
                habilitado: true,
                institucionId: INSTITUCION_ID,
                eleccionId: ELECCION_ID,
                mesaId
            }

        );

        // ----------------------------------
        // MESA
        // ----------------------------------

        batch.set(mesaRef, {

            nombre: mesaId,

            presidenteUid: presidente.uid,

            estadoMesa: 'ABIERTA',

            activa: true,

            electorHabilitadoDni: '',

            cantidadElectores:
                ELECTORES_POR_MESA,

            experimental: true

        });

        // ----------------------------------
        // CÁMARA
        // ----------------------------------

        batch.set(

            mesaRef
                .collection('camaras')
                .doc('CAM01'),

            {
                activa: true,

                modoVinculacion: 'AUTOMATICA',

                electorHabilitadoDni: '',

                claveHash:
                    hash(presidente.claveCamara),

                experimental: true
            }

        );

        // ----------------------------------
        // CONTADORES POR MESA
        // ----------------------------------

        for (const contadorId of contadores) {

            batch.set(

                mesaRef
                    .collection('conteos')
                    .doc(contadorId),

                {
                    total: 0
                }

            );

        }

        // ----------------------------------
        // ELECTORES FICTICIOS
        // ----------------------------------

        for (
            let j = 1;
            j <= ELECTORES_POR_MESA;
            j++
        ) {

            const dni =
                `E${numero(i)}${numero(j, 4)}`;

            batch.set(

                eleccionRef
                    .collection('padron')
                    .doc(dni),

                {
                    dni,

                    nombres: `Elector ${numero(j, 4)}`,

                    apellidos: `Experimental ${numero(i)}`,

                    mesaId,

                    habilitado: true,

                    votoEmitido: false,

                    habilitacionActiva: false,

                    experimental: true
                }

            );

        }

        await batch.commit();

        // Guardar credenciales progresivamente.

        fs.writeFileSync(

            ARCHIVO_USUARIOS,

            JSON.stringify({
                projectId: PROJECT_ID,
                presidentes
            }, null, 2),

            {
                mode: 0o600
            }

        );

        fs.chmodSync(
            ARCHIVO_USUARIOS,
            0o600
        );

        console.log(
            `${mesaId}: ${ELECTORES_POR_MESA} electores creados`
        );

    }

    // ======================================
    // HABILITAR ELECCIÓN
    // ======================================

    await eleccionRef.update({

        estadoVotacion: 'EN_CURSO',

        fechaInicio:
            FieldValue.serverTimestamp()

    });

    // ======================================
    // VERIFICACIÓN
    // ======================================

    const [
        mesas,
        electores,
        listasCreadas
    ] = await Promise.all([

        eleccionRef.collection('mesas').count().get(),

        eleccionRef.collection('padron').count().get(),

        eleccionRef.collection('listas').count().get()

    ]);

    console.log('\n================================');
    console.log('ESCENARIO EXPERIMENTAL CREADO');
    console.log('================================');

    console.log('Proyecto:', PROJECT_ID);

    console.log('Institución:', INSTITUCION_ID);

    console.log('Elección:', ELECCION_ID);

    console.log('Mesas:', mesas.data().count);

    console.log('Electores:', electores.data().count);

    console.log('Listas:', listasCreadas.data().count);

    console.log('Presidentes:', presidentes.length);

    console.log('Estado: EN_CURSO');

    console.log('================================');

}

main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
