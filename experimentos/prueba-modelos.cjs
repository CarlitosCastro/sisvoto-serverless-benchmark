
'use strict';

const fs = require('node:fs');

const path = require('node:path');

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

const {

    getFirestore,

    doc,

    terminate

} = require('firebase/firestore');

// ==========================================
// MOTOR EXPERIMENTAL
// ==========================================

const {

    MODELOS,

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

if (

    config.projectId !== PROJECT_ID ||

    usuarios.projectId !== PROJECT_ID

) {

    throw new Error(
        'Proyecto experimental no autorizado.'
    );

}

const modelo = process.argv[2];

const dni = process.argv[3];

if (!MODELOS[modelo] || !/^E01\d{4}$/.test(dni || '')) {

    console.error(
        'Uso: node experimentos/prueba-modelos.cjs M0 E010002'
    );

    process.exit(1);

}

const presidente = usuarios.presidentes.find(

    p => p.mesaId === 'MESA-01'

);

if (!presidente) {

    throw new Error('Presidente no encontrado.');

}

// ==========================================
// CLIENTES INDEPENDIENTES
// ==========================================

const appPresidente = initializeApp(

    config,

    'presidente-' + randomUUID()

);

const appCamara = initializeApp(

    config,

    'camara-' + randomUUID()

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

        `${base}/mesas/${presidente.mesaId}`

    ),

    camara: doc(

        dbCamara,

        `${base}/mesas/${presidente.mesaId}/camaras/CAM01`

    )

};

const sincronizador = crearSincronizador(

    modelo,

    referencias

);

// ==========================================
// FUNCIONES CLOUD
// ==========================================

const habilitar = httpsCallable(

    funcionesPresidente,

    'researchHabilitarElector'

);

const emitir = httpsCallable(

    funcionesCamara,

    'researchEmitirVoto'

);

// ==========================================
// GUARDAR RESULTADOS PILOTO
// ==========================================

function guardar(resultado) {

    const carpeta = path.join(

        __dirname,

        '../datos-experimentales/piloto'

    );

    fs.mkdirSync(carpeta, {

        recursive: true

    });

    const archivo = path.join(

        carpeta,

        `${modelo}-${resultado.id}.json`

    );

    fs.writeFileSync(

        archivo,

        JSON.stringify(resultado, null, 2)

    );

    console.log('Resultado guardado:', archivo);

}

// ==========================================
// PRUEBA EXPERIMENTAL
// ==========================================

async function main() {

    const resultado = {

        id: randomUUID(),

        fecha: new Date().toISOString(),

        proyecto: PROJECT_ID,

        tipo: 'PILOTO',

        modelo,

        descripcion: MODELOS[modelo].nombre,

        mesas: 1,

        mesaId: presidente.mesaId,

        elector: dni,

        estado: 'PENDIENTE'

    };

    console.log('================================');

    console.log('SISVOTO RESEARCH');

    console.log('PRUEBA PILOTO:', modelo);

    console.log(MODELOS[modelo].nombre);

    console.log('================================');

    try {

        // ----------------------------------
        // AUTENTICACIÓN DE LOS DOS CLIENTES
        // ----------------------------------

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

        console.log('Presidente autenticado.');

        console.log('Cámara autenticada.');

        // ----------------------------------
        // INICIAR SINCRONIZACIÓN
        // ----------------------------------

        await sincronizador.iniciar();

        console.log(
            'Documentos iniciales sincronizados.'
        );

        const inicial = sincronizador
            .obtenerEstado('camara');

        if (inicial.datos.electorHabilitadoDni) {

            throw new Error(
                'La cámara no está disponible.'
            );

        }

        const metricasIniciales =
            sincronizador.obtenerMetricas();

        // ----------------------------------
        // PREPARAR DETECCIÓN
        // ----------------------------------

        let inicio;

        const deteccion = sincronizador.esperar(

            evento =>

                evento.nombre === 'camara' &&

                evento.datos.electorHabilitadoDni === dni &&

                evento.tiempo >= inicio,

            20000

        );

        // ----------------------------------
        // HABILITAR ELECTOR
        // ----------------------------------

        inicio = performance.now();

        const invocacion = habilitar({ dni })

            .then(respuesta => ({

                respuesta,

                tiempo: performance.now()

            }));

        const [notificacion, llamada] =
            await Promise.all([deteccion, invocacion]);

        if (

            llamada.respuesta.data.ok !== true ||

            llamada.respuesta.data.camaraId !== 'CAM01'

        ) {

            throw new Error(
                'Respuesta de habilitación incorrecta.'
            );

        }

        resultado.latenciaSincronizacionMs =

            notificacion.tiempo - inicio;

        resultado.latenciaHabilitacionMs =

            llamada.tiempo - inicio;

        resultado.diferenciaNotificacionRespuestaMs =

            notificacion.tiempo - llamada.tiempo;

        console.log(

            'Latencia de sincronización:',

            resultado.latenciaSincronizacionMs.toFixed(3),

            'ms'

        );

        console.log(

            'Latencia de habilitación:',

            resultado.latenciaHabilitacionMs.toFixed(3),

            'ms'

        );

        // ----------------------------------
        // EMITIR VOTO
        // ----------------------------------

        const solicitudId = randomUUID();

        resultado.solicitudId = solicitudId;

        const inicioVoto = performance.now();

        const voto = await emitir({

            eleccionId: presidente.eleccionId,

            mesaId: presidente.mesaId,

            camaraId: 'CAM01',

            claveCamara: presidente.claveCamara,

            listaId: 'LISTA-01',

            solicitudId

        });

        if (voto.data.ok !== true) {

            throw new Error(
                'No se pudo registrar el voto.'
            );

        }

        resultado.latenciaEmisionMs =

            performance.now() - inicioVoto;

        // ----------------------------------
        // CONFIRMAR LIBERACIÓN DE CÁMARA
        // ----------------------------------

        const liberacion = await sincronizador.esperar(

            evento =>

                evento.nombre === 'camara' &&

                evento.datos.electorHabilitadoDni === '' &&

                evento.tiempo >= inicioVoto

        );

        resultado.latenciaLiberacionMs =

            liberacion.tiempo - inicioVoto;

        // ----------------------------------
        // RECUPERAR MÉTRICAS
        // ----------------------------------

        const metricasFinales =

            sincronizador.obtenerMetricas();

        resultado.metricas = {};

        for (const clave of Object.keys(metricasFinales)) {

            resultado.metricas[clave] =

                metricasFinales[clave] -

                metricasIniciales[clave];

        }

        resultado.estado = 'EXITOSO';

        console.log(

            'Latencia de emisión:',

            resultado.latenciaEmisionMs.toFixed(3),

            'ms'

        );

        console.log(

            'Latencia de liberación:',

            resultado.latenciaLiberacionMs.toFixed(3),

            'ms'

        );

        console.log('\nMÉTRICAS DEL CLIENTE');

        console.table(resultado.metricas);

        console.log('\nPRUEBA PILOTO EXITOSA');

    } catch (error) {

        resultado.estado = 'ERROR';

        resultado.error = String(error.code || error.message);

        console.error(error);

        process.exitCode = 1;

    } finally {

        await sincronizador.detener();

        guardar(resultado);

        await Promise.allSettled([

            signOut(authPresidente),

            signOut(authCamara),

            terminate(dbCamara)

        ]);

        await Promise.allSettled([

            deleteApp(appPresidente),

            deleteApp(appCamara)

        ]);

    }

}

main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
