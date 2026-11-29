
'use strict';

const { performance } = require('node:perf_hooks');

const {
    getDocFromServer,
    onSnapshot
} = require('firebase/firestore');

// ==========================================
// CONFIGURACIÓN DE LOS MODELOS
// ==========================================

const MODELOS = {

    M0: {
        nombre: 'Polling 1000 ms',
        intervalo: 1000
    },

    M1: {
        nombre: 'Polling 500 ms',
        intervalo: 500
    },

    M2: {
        nombre: 'Tiempo real',
        intervalo: null
    }

};

// ==========================================
// MOTOR DE SINCRONIZACIÓN
// ==========================================

function crearSincronizador(modelo, referencias) {

    if (!MODELOS[modelo]) {
        throw new Error('Modelo experimental inválido.');
    }

    const estado = new Map();
    const observadores = new Set();
    const cancelar = [];

    const metricas = {

        solicitudesLectura: 0,
        lecturasExitosas: 0,
        notificacionesServidor: 0,
        notificacionesCache: 0,
        erroresLectura: 0,
        ciclosOmitidos: 0

    };

    let activo = true;
    let consultando = false;
    let temporizador = null;
    let consultaActual = null;
    let errorFatal = null;

    // ======================================
    // PROCESAR DOCUMENTO RECIBIDO
    // ======================================

    function recibir(nombre, snapshot) {

        if (!activo) return;

        if (snapshot.metadata.fromCache) {

            metricas.notificacionesCache++;

            return;

        }

        if (snapshot.metadata.hasPendingWrites) {
            return;
        }

        if (!snapshot.exists()) {

            registrarError(
                new Error(`Documento inexistente: ${nombre}`)
            );

            return;

        }

        const evento = {

            nombre,

            datos: snapshot.data(),

            tiempo: performance.now()

        };

        estado.set(nombre, evento);

        for (const observador of observadores) {
            observador(evento);
        }

    }

    function registrarError(error) {

        metricas.erroresLectura++;

        errorFatal = error;

        for (const observador of observadores) {
            observador(null, error);
        }

    }

    // ======================================
    // M0 Y M1: POLLING
    // ======================================

    async function consultar() {

        if (!activo) return;

        if (consultando) {

            metricas.ciclosOmitidos++;

            return;

        }

        consultando = true;

        try {

            await Promise.all(

                Object.entries(referencias).map(
                    async ([nombre, referencia]) => {

                        metricas.solicitudesLectura++;

                        try {

                            const snapshot =
                                await getDocFromServer(
                                    referencia
                                );

                            metricas.lecturasExitosas++;

                            recibir(nombre, snapshot);

                        } catch (error) {

                            registrarError(error);

                        }

                    }
                )

            );

        } finally {

            consultando = false;

        }

    }

    function iniciarConsulta() {

        if (consultando) {

            metricas.ciclosOmitidos++;

            return;

        }

        consultaActual = consultar();

    }

    // ======================================
    // M2: SINCRONIZACIÓN EN TIEMPO REAL
    // ======================================

    function iniciarTiempoReal() {

        for (const [nombre, referencia]
            of Object.entries(referencias)) {

            const unsubscribe = onSnapshot(

                referencia,

                {
                    includeMetadataChanges: true
                },

                snapshot => {

                    if (!snapshot.metadata.fromCache) {

                        metricas.notificacionesServidor++;

                    }

                    recibir(nombre, snapshot);

                },

                error => registrarError(error)

            );

            cancelar.push(unsubscribe);

        }

    }

    // ======================================
    // ESPERAR UN ESTADO DETERMINADO
    // ======================================

    function esperar(condicion, timeoutMs = 20000) {

        return new Promise((resolve, reject) => {

            let timer;

            function finalizar(error, evento) {

                clearTimeout(timer);

                observadores.delete(observador);

                if (error) {

                    reject(error);

                } else {

                    resolve(evento);

                }

            }

            function observador(evento, error) {

                if (error) {

                    finalizar(error);

                    return;

                }

                if (condicion(evento, estado)) {

                    finalizar(null, evento);

                }

            }

            if (errorFatal) {

                reject(errorFatal);

                return;

            }

            timer = setTimeout(() => {

                finalizar(
                    new Error('TIMEOUT_SINCRONIZACION')
                );

            }, timeoutMs);

            observadores.add(observador);

            for (const evento of estado.values()) {

                if (condicion(evento, estado)) {

                    finalizar(null, evento);

                    break;

                }

            }

        });

    }

    // ======================================
    // INICIAR MODELO
    // ======================================

    async function iniciar() {

        const listo = esperar(

            (_, documentos) =>

                Object.keys(referencias).every(
                    nombre => documentos.has(nombre)
                )

        );

        if (modelo === 'M2') {

            iniciarTiempoReal();

        } else {

            iniciarConsulta();

            temporizador = setInterval(

                iniciarConsulta,

                MODELOS[modelo].intervalo

            );

        }

        await listo;

    }

    // ======================================
    // DETENER MODELO
    // ======================================

    async function detener() {

        activo = false;

        if (temporizador) {

            clearInterval(temporizador);

        }

        for (const unsubscribe of cancelar) {

            unsubscribe();

        }

        for (const observador of observadores) {

            observador(
                null,
                new Error('Sincronizador detenido.')
            );

        }

        observadores.clear();

        if (consultaActual) {

            await consultaActual;

        }

    }

    // ======================================
    // INTERFAZ DEL MOTOR
    // ======================================

    return {

        iniciar,

        detener,

        esperar,

        obtenerMetricas: () => ({ ...metricas }),

        obtenerEstado: nombre => estado.get(nombre)

    };

}

module.exports = {

    MODELOS,

    crearSincronizador

};
