
'use strict';

const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');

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
    terminate
} = require('firebase/firestore');

const {
    crearSincronizador
} = require('./sincronizacion.cjs');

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
const REGION = 'us-central1';
const TIMEOUT_MS = 20000;

if (
    config.projectId !== PROJECT_ID ||
    usuarios.projectId !== PROJECT_ID
) {
    throw new Error('Proyecto experimental no autorizado.');
}

function dormir(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function numero(n, longitud = 2) {
    return String(n).padStart(longitud, '0');
}

function comprobar(condicion, mensaje) {
    if (!condicion) {
        throw new Error(mensaje);
    }
}

// ==========================================
// CREAR CLIENTES DE UNA MESA
// ==========================================

async function crearMesa(indice) {

    const mesaId = `MESA-${numero(indice)}`;

    const presidente = usuarios.presidentes.find(
        p => p.mesaId === mesaId
    );

    comprobar(
        presidente,
        `No existe presidente para ${mesaId}`
    );

    const appPresidente = initializeApp(
        config,
        `presidente-${mesaId}-${randomUUID()}`
    );

    const appCamara = initializeApp(
        config,
        `camara-${mesaId}-${randomUUID()}`
    );

    const authPresidente = getAuth(appPresidente);
    const authCamara = getAuth(appCamara);

    const dbCamara = getFirestore(appCamara);

    const funcionesPresidente = getFunctions(
        appPresidente,
        REGION
    );

    const funcionesCamara = getFunctions(
        appCamara,
        REGION
    );

    const base =
        'experimentos_sisvoto/config/instituciones/' +
        presidente.institucionId +
        '/elecciones/' +
        presidente.eleccionId;

    const referencias = {

        eleccion: doc(dbCamara, base),

        mesa: doc(
            dbCamara,
            `${base}/mesas/${mesaId}`
        ),

        camara: doc(
            dbCamara,
            `${base}/mesas/${mesaId}/camaras/CAM01`
        )

    };

    const contexto = {

        indice,
        mesaId,
        presidente,
        appPresidente,
        appCamara,
        authPresidente,
        authCamara,
        dbCamara,
        referencias,

        habilitar: httpsCallable(
            funcionesPresidente,
            'researchHabilitarElector',
            { timeout: TIMEOUT_MS }
        ),

        emitir: httpsCallable(
            funcionesCamara,
            'researchEmitirVoto',
            { timeout: TIMEOUT_MS }
        )

    };

    try {

        await Promise.all([

            signInWithEmailAndPassword(
                authPresidente,
                presidente.email,
                presidente.password
            ),

            signInWithEmailAndPassword(
                authCamara,
                presidente.email,
                presidente.password
            )

        ]);

        return contexto;

    } catch (error) {

        await cerrarMesa(contexto);

        throw error;

    }

}

// ==========================================
// CERRAR CLIENTES
// ==========================================

async function cerrarMesa(mesa) {

    await Promise.allSettled([

        terminate(mesa.dbCamara),

        signOut(mesa.authPresidente),

        signOut(mesa.authCamara)

    ]);

    await Promise.allSettled([

        deleteApp(mesa.appPresidente),

        deleteApp(mesa.appCamara)

    ]);

}

// ==========================================
// EJECUTAR UN VOTO EXPERIMENTAL
// ==========================================

async function ejecutarVoto(
    mesa,
    sincronizador,
    parametros
) {

    const {
        modelo,
        concurrencia,
        bloque,
        indiceElector,
        tipo,
        ejecucionId
    } = parametros;

    const dni =
        `E${numero(mesa.indice)}${numero(indiceElector, 4)}`;

    const resultado = {

        ejecucionId,
        fecha: new Date().toISOString(),
        tipo,
        modelo,
        concurrencia,
        bloque,

        mesaId: mesa.mesaId,

        elector: dni,

        solicitudId: randomUUID(),

        estado: 'PENDIENTE',

        fase: 'HABILITACION',

        latenciaSincronizacionMs: null,

        latenciaHabilitacionMs: null,

        latenciaEmisionMs: null,

        latenciaLiberacionMs: null,

        diferenciaNotificacionRespuestaMs: null,

        error: null

    };

    const inicial = sincronizador.obtenerMetricas();

    const inicioEjecucion = performance.now();

    try {

        // ==================================
        // HABILITACIÓN
        // ==================================

        const inicio = performance.now();

        const deteccion = sincronizador.esperar(

            evento =>

                evento.nombre === 'camara' &&

                evento.datos.electorHabilitadoDni === dni &&

                evento.tiempo >= inicio,

            TIMEOUT_MS

        );

        const invocacion = mesa.habilitar({ dni })

            .then(respuesta => ({

                respuesta,

                tiempo: performance.now()

            }));

        const [d, h] = await Promise.allSettled([

            deteccion,

            invocacion

        ]);

        if (h.status === 'fulfilled') {

            resultado.latenciaHabilitacionMs =
                h.value.tiempo - inicio;

        }

        if (d.status === 'fulfilled') {

            resultado.latenciaSincronizacionMs =
                d.value.tiempo - inicio;

        }

        if (d.status === 'rejected') {
            throw d.reason;
        }

        if (h.status === 'rejected') {
            throw h.reason;
        }

        comprobar(

            h.value.respuesta.data.ok === true &&

            h.value.respuesta.data.camaraId === 'CAM01',

            'Habilitación incorrecta.'

        );

        resultado.diferenciaNotificacionRespuestaMs =

            d.value.tiempo - h.value.tiempo;

        // ==================================
        // EMISIÓN DEL VOTO
        // ==================================

        resultado.fase = 'EMISION';

        const inicioVoto = performance.now();

        const liberacion = sincronizador.esperar(

            evento =>

                evento.nombre === 'camara' &&

                evento.datos.electorHabilitadoDni === '' &&

                evento.tiempo >= inicioVoto,

            TIMEOUT_MS

        );

        const emision = mesa.emitir({

            eleccionId: mesa.presidente.eleccionId,

            mesaId: mesa.mesaId,

            camaraId: 'CAM01',

            claveCamara: mesa.presidente.claveCamara,

            listaId: 'LISTA-01',

            solicitudId: resultado.solicitudId

        }).then(respuesta => ({

            respuesta,

            tiempo: performance.now()

        }));

        const [l, v] = await Promise.allSettled([

            liberacion,

            emision

        ]);

        if (v.status === 'fulfilled') {

            resultado.latenciaEmisionMs =
                v.value.tiempo - inicioVoto;

        }

        if (l.status === 'fulfilled') {

            resultado.latenciaLiberacionMs =
                l.value.tiempo - inicioVoto;

        }

        if (v.status === 'rejected') {
            throw v.reason;
        }

        if (l.status === 'rejected') {
            throw l.reason;
        }

        comprobar(

            v.value.respuesta.data.ok === true,

            'Emisión incorrecta.'

        );

        resultado.estado = 'EXITOSO';

        resultado.fase = 'FINALIZADO';

    } catch (error) {

        resultado.estado = 'ERROR';

        resultado.error = String(
            error.code || error.message
        );

        resultado.errorMensaje =
            error.message || null;

        resultado.errorNombre =
            error.name || null;

        resultado.errorStack =
            error.stack || null;

    } finally {

        resultado.duracionEventoMs =

            performance.now() - inicioEjecucion;

        const final = sincronizador.obtenerMetricas();

        for (const clave of Object.keys(final)) {

            resultado[clave] =
                final[clave] - inicial[clave];

        }

    }

    return resultado;

}

// ==========================================
// EJECUTAR MESAS CONCURRENTES
// ==========================================

async function ejecutarExperimento(
    mesas,
    parametros
) {

    const sincronizadores = mesas.map(

        mesa => crearSincronizador(
            parametros.modelo,
            mesa.referencias
        )

    );

    const ejecucionId = randomUUID();

    try {

        // Todos los clientes deben estar listos.

        const arranques = await Promise.allSettled(

            sincronizadores.map(s => s.iniciar())

        );

        comprobar(

            arranques.every(
                a => a.status === 'fulfilled'
            ),

            'Error al iniciar la sincronización.'

        );

        // Verificar estado inicial de cada mesa.

        for (const s of sincronizadores) {

            const eleccion =
                s.obtenerEstado('eleccion').datos;

            const mesa =
                s.obtenerEstado('mesa').datos;

            const camara =
                s.obtenerEstado('camara').datos;

            comprobar(

                eleccion.estadoVotacion === 'EN_CURSO',

                'Elección detenida.'

            );

            comprobar(

                mesa.estadoMesa === 'ABIERTA',

                'Mesa cerrada.'

            );

            comprobar(

                camara.activa === true &&

                !camara.electorHabilitadoDni,

                'Cámara ocupada o inactiva.'

            );

        }

        // Desfase controlado del inicio de la carga.
        // Evita alinear siempre el evento con el polling.

        await dormir(parametros.desfaseMs);

        // Barrera de inicio: todas las mesas
        // empiezan desde el mismo proceso.

        const inicio = performance.now();

        const resultados = await Promise.all(

            mesas.map((mesa, i) =>

                ejecutarVoto(

                    mesa,

                    sincronizadores[i],

                    {
                        ...parametros,
                        ejecucionId
                    }

                )

            )

        );

        const duracionMs = performance.now() - inicio;

        return {

            ejecucionId,

            ...parametros,

            duracionMs,

            exitosos: resultados.filter(
                r => r.estado === 'EXITOSO'
            ).length,

            errores: resultados.filter(
                r => r.estado === 'ERROR'
            ).length,

            resultados

        };

    } finally {

        await Promise.allSettled(

            sincronizadores.map(s => s.detener())

        );

    }

}

module.exports = {

    crearMesa,

    cerrarMesa,

    ejecutarExperimento

};
