
'use strict';

const {
    initializeApp,
    cert,
    deleteApp
} = require('firebase-admin/app');

const {
    getFirestore
} = require('firebase-admin/firestore');

const {
    getFunctions,
    httpsCallable
} = require('firebase/functions');

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');
const REGION = 'us-central1';

const credenciales = require('../key-research.json');

if (credenciales.project_id !== PROJECT_ID) {
    throw new Error('Proyecto experimental no autorizado.');
}

const app = initializeApp({
    credential: cert(credenciales),
    projectId: PROJECT_ID
}, 'recuperacion-automatica');

const db = getFirestore(app);

// ==========================================
// RECUPERACIÓN DE UN EVENTO FALLIDO
// ==========================================

async function recuperarEvento(mesa, resultado) {

    if (
        mesa.presidente.institucionId !== 'RESEARCH-IE' ||
        mesa.presidente.eleccionId !== 'ELECCION-001'
    ) {
        throw new Error('Escenario no autorizado.');
    }

    const base =
        'experimentos_sisvoto/config/instituciones/' +
        'RESEARCH-IE/elecciones/ELECCION-001';

    const electorRef = db.doc(
        `${base}/padron/${resultado.elector}`
    );

    const camaraRef = db.doc(
        `${base}/mesas/${mesa.mesaId}/camaras/CAM01`
    );

    const solicitudRef = db.doc(
        `${base}/solicitudesVoto/${resultado.solicitudId}`
    );

    async function consultar() {

        return db.runTransaction(async tx => {

            const [elector, camara, solicitud] =
                await Promise.all([
                    tx.get(electorRef),
                    tx.get(camaraRef),
                    tx.get(solicitudRef)
                ]);

            if (!elector.exists || !camara.exists) {
                throw new Error(
                    'Elector o cámara inexistente.'
                );
            }

            const e = elector.data();
            const c = camara.data();

            if (e.mesaId !== mesa.mesaId) {
                throw new Error('Mesa incorrecta.');
            }

            return {
                votoEmitido: e.votoEmitido === true,
                habilitacionActiva:
                    e.habilitacionActiva === true,
                camaraId: e.camaraId || '',
                electorEnCamara:
                    c.electorHabilitadoDni || '',
                solicitudProcesada: solicitud.exists
            };

        }, {
            readOnly: true
        });

    }

    function clasificar(estado) {

        if (
            estado.votoEmitido &&
            estado.solicitudProcesada &&
            !estado.habilitacionActiva &&
            !estado.electorEnCamara
        ) {
            return 'VOTO_CONFIRMADO';
        }

        if (
            !estado.votoEmitido &&
            !estado.solicitudProcesada &&
            !estado.habilitacionActiva &&
            !estado.electorEnCamara
        ) {
            return 'CAMARA_LIBRE';
        }

        if (
            !estado.votoEmitido &&
            !estado.solicitudProcesada &&
            estado.habilitacionActiva &&
            estado.camaraId === 'CAM01' &&
            estado.electorEnCamara === resultado.elector
        ) {
            return 'REQUIERE_CANCELACION';
        }

        return 'INCONSISTENTE';

    }

    // ======================================
    // CONSULTAR ESTADO REAL
    // ======================================

    const antes = await consultar();

    const estadoInicial = clasificar(antes);

    const recuperacion = {
        fecha: new Date().toISOString(),
        ejecucionId: resultado.ejecucionId,
        modelo: resultado.modelo,
        bloque: resultado.bloque,
        mesaId: mesa.mesaId,
        elector: resultado.elector,
        solicitudId: resultado.solicitudId,
        errorOriginal: resultado.error,
        antes,
        accion: estadoInicial,
        votoConfirmado: false,
        recuperado: false
    };

    console.log(
        '[RECUPERACIÓN]',
        mesa.mesaId,
        estadoInicial
    );

    // ======================================
    // CANCELAR HABILITACIÓN PENDIENTE
    // ======================================

    if (estadoInicial === 'REQUIERE_CANCELACION') {

        const functions = getFunctions(
            mesa.appPresidente,
            REGION
        );

        const cancelar = httpsCallable(
            functions,
            'researchCancelarHabilitacion',
            { timeout: 30000 }
        );

        try {

            await cancelar({
                camaraId: 'CAM01',
                dni: resultado.elector
            });

        } catch (error) {

            recuperacion.errorCancelacion = {
                codigo: error.code || null,
                mensaje: error.message || null
            };

        }

    }

    // ======================================
    // VERIFICACIÓN POSTERIOR
    // ======================================

    const despues = await consultar();

    const estadoFinal = clasificar(despues);

    recuperacion.despues = despues;

    recuperacion.estadoFinal = estadoFinal;

    recuperacion.votoConfirmado =
        estadoFinal === 'VOTO_CONFIRMADO';

    recuperacion.recuperado = [
        'VOTO_CONFIRMADO',
        'CAMARA_LIBRE'
    ].includes(estadoFinal);

    // Una habilitación con resultado ambiguo
    // podría seguir ejecutándose en el servidor.
    // En ese caso no continuamos automáticamente.

    if (
        resultado.fase === 'HABILITACION' &&
        estadoInicial === 'CAMARA_LIBRE' &&
        resultado.latenciaHabilitacionMs === null
    ) {

        recuperacion.recuperado = false;

        recuperacion.estadoFinal =
            'HABILITACION_INCIERTA';

    }

    return recuperacion;

}

async function cerrarRecuperacion() {

    await db.terminate();

    await deleteApp(app);

}

module.exports = {
    recuperarEvento,
    cerrarRecuperacion
};
