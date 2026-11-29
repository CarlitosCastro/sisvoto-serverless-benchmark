
'use strict';

const { onCall, HttpsError } =
    require('firebase-functions/v2/https');



const {
    getFirestore,
    FieldValue
} = require('firebase-admin/firestore');

const {
    createHash,
    timingSafeEqual
} = require('node:crypto');

// Se carga después de initializeApp() en index.js.

const db = getFirestore();

const {
    REGION,
    verificarEntorno
} = require('./research.config.js');

// ==========================================
// FUNCIONES AUXILIARES
// ==========================================

function fail(code, message) {
    throw new HttpsError(code, message);
}

function clean(value) {
    return String(value ?? '').trim();
}

// ==========================================
// PROTECCIÓN DEL ENTORNO EXPERIMENTAL
// ==========================================



// ==========================================
// SEGURIDAD DE LAS CÁMARAS
// ==========================================

function cameraHash(secret) {

    return createHash('sha256')
        .update(String(secret))
        .digest('hex');

}

function cameraIdValid(value) {

    const id = clean(value).toUpperCase();

    if (!/^CAM0[1-4]$/.test(id)) {

        fail(
            'invalid-argument',
            'Cámara inválida.'
        );

    }

    return id;

}

function comprobarClaveCamara(datos, clave) {

    const a = Buffer.from(
        String(datos?.claveHash || ''),
        'hex'
    );

    const b = Buffer.from(
        cameraHash(clave),
        'hex'
    );

    return (
        a.length === b.length &&
        a.length === 32 &&
        timingSafeEqual(a, b)
    );

}

// ==========================================
// VALIDACIÓN DEL PRESIDENTE DE MESA
// ==========================================

async function assertPresidenteMesa(request) {

    verificarEntorno();

    if (!request.auth?.uid) {

        fail(
            'unauthenticated',
            'Inicie sesión como presidente.'
        );

    }

    if (request.auth?.token?.research !== true) {

        fail(
            'permission-denied',
            'Permiso experimental requerido.'
        );

    }

    const snap = await db.doc(
        `experimentos_sisvoto/config/usuarios/${request.auth.uid}`
    ).get();

    const p = snap.data();

    if (
        !p ||
        p.rol !== 'PRESIDENTE' ||
        p.activo !== true ||
        !p.institucionId ||
        !p.eleccionId ||
        !p.mesaId
    ) {

        fail(
            'permission-denied',
            'Presidente no autorizado.'
        );

    }

    return p;

}

// ==========================================
// HABILITAR ELECTOR
// ==========================================

exports.researchHabilitarElector = onCall({

    region: REGION,
    maxInstances: 20

}, async request => {

    const p = await assertPresidenteMesa(request);

    const dni = clean(request.data?.dni);

    if (!/^[A-Za-z0-9-]{4,20}$/.test(dni)) {

        fail(
            'invalid-argument',
            'DNI inválido.'
        );

    }

    const elecRef = db.doc(
        `experimentos_sisvoto/config/instituciones/${p.institucionId}/elecciones/${p.eleccionId}`
    );

    const mesaRef = elecRef
        .collection('mesas')
        .doc(p.mesaId);

    const electorRef = elecRef
        .collection('padron')
        .doc(dni);

    const camIds = [
        'CAM01',
        'CAM02',
        'CAM03',
        'CAM04'
    ];

    const camRefs = camIds.map(id =>
        mesaRef.collection('camaras').doc(id)
    );

    const camaraId = await db.runTransaction(
        async tx => {

            // Todas las lecturas se realizan antes
            // de ejecutar las escrituras.

            const [
                elec,
                mesa,
                elector,
                ...camaras
            ] = await Promise.all([

                tx.get(elecRef),

                tx.get(mesaRef),

                tx.get(electorRef),

                ...camRefs.map(ref => tx.get(ref))

            ]);

            // Verificar elección.

            if (
                !elec.exists ||
                elec.data().reinicioEnCurso === true ||
                elec.data().estadoVotacion !== 'EN_CURSO'
            ) {

                fail(
                    'failed-precondition',
                    'La elección está detenida o en mantenimiento.'
                );

            }

            // Verificar mesa.

            if (
                !mesa.exists ||
                mesa.data().presidenteUid !== request.auth.uid ||
                mesa.data().estadoMesa !== 'ABIERTA' ||
                mesa.data().activa !== true
            ) {

                fail(
                    'failed-precondition',
                    'La mesa no está abierta o no corresponde a la cuenta.'
                );

            }

            if (clean(mesa.data().electorHabilitadoDni)) {

                fail(
                    'failed-precondition',
                    'Hay una habilitación antigua pendiente en esta mesa.'
                );

            }

            // Verificar elector.

            if (
                !elector.exists ||
                elector.data().mesaId !== p.mesaId ||
                elector.data().habilitado !== true ||
                elector.data().votoEmitido === true
            ) {

                fail(
                    'failed-precondition',
                    'Estudiante no habilitado o ya votó.'
                );

            }

            // Reintento idempotente.

            if (
                elector.data().habilitacionActiva === true
            ) {

                const anteriorId = clean(
                    elector.data().camaraId
                );

                const anterior = camaras.findIndex(

                    (cam, i) =>

                        camIds[i] === anteriorId &&
                        cam.exists &&
                        cam.data().modoVinculacion === 'AUTOMATICA' &&
                        cam.data().activa === true &&
                        clean(cam.data().electorHabilitadoDni) === dni

                );

                if (anterior >= 0) {

                    return anteriorId;

                }

                fail(
                    'failed-precondition',
                    'El estudiante ya tiene una habilitación activa.'
                );

            }

            // Seleccionar automáticamente
            // una cámara disponible.

            const libre = camaras.findIndex(

                cam =>

                    cam.exists &&
                    cam.data().activa === true &&
                    cam.data().modoVinculacion === 'AUTOMATICA' &&
                    !clean(cam.data().electorHabilitadoDni)

            );

            if (libre < 0) {

                fail(
                    'resource-exhausted',
                    'Todas las cámaras están ocupadas o no hay cámaras disponibles.'
                );

            }

            // Actualizar cámara.

            tx.update(camRefs[libre], {

                electorHabilitadoDni: dni,

                fechaHabilitacion:
                    FieldValue.serverTimestamp()

            });

            // Actualizar elector.

            tx.update(electorRef, {

                habilitacionActiva: true,

                camaraId: camIds[libre],

                fechaHabilitacion:
                    FieldValue.serverTimestamp()

            });

            return camIds[libre];

        }
    );

    return {

        ok: true,

        camaraId

    };

});

// ==========================================
// CANCELAR HABILITACIÓN
// ==========================================

exports.researchCancelarHabilitacion = onCall({

    region: REGION,

    maxInstances: 20

}, async request => {

    const p = await assertPresidenteMesa(request);

    const id = cameraIdValid(
        request.data?.camaraId
    );

    const dni = clean(request.data?.dni);

    if (!/^[A-Za-z0-9-]{4,20}$/.test(dni)) {

        fail(
            'invalid-argument',
            'DNI inválido.'
        );

    }

    const elecRef = db.doc(
        `experimentos_sisvoto/config/instituciones/${p.institucionId}/elecciones/${p.eleccionId}`
    );

    const mesaRef = elecRef
        .collection('mesas')
        .doc(p.mesaId);

    const camRef = mesaRef
        .collection('camaras')
        .doc(id);

    const electorRef = elecRef
        .collection('padron')
        .doc(dni);

    await db.runTransaction(async tx => {

        const [
            elec,
            mesa,
            cam,
            elector
        ] = await Promise.all([

            tx.get(elecRef),

            tx.get(mesaRef),

            tx.get(camRef),

            tx.get(electorRef)

        ]);

        if (
            !elec.exists ||
            elec.data().reinicioEnCurso === true
        ) {

            fail(
                'failed-precondition',
                'Elección en mantenimiento.'
            );

        }

        if (
            !mesa.exists ||
            mesa.data().presidenteUid !== request.auth.uid ||
            mesa.data().estadoMesa !== 'ABIERTA'
        ) {

            fail(
                'failed-precondition',
                'Mesa no abierta.'
            );

        }

        if (
            !cam.exists ||
            !elector.exists ||
            clean(cam.data().electorHabilitadoDni) !== dni ||
            elector.data().habilitacionActiva !== true ||
            elector.data().camaraId !== id ||
            elector.data().votoEmitido === true
        ) {

            fail(
                'failed-precondition',
                'Esta habilitación no está activa.'
            );

        }

        // Liberar cámara.

        tx.update(camRef, {

            electorHabilitadoDni: ''

        });

        // Cancelar habilitación del elector.

        tx.update(electorRef, {

            habilitacionActiva: false,

            camaraId:
                FieldValue.delete()

        });

    });

    return {

        ok: true

    };

});

// ==========================================
// EMITIR VOTO
// ==========================================

exports.researchEmitirVoto = onCall({

    region: REGION,

    maxInstances: 30

}, async request => {

    verificarEntorno();

    if (!request.auth?.uid) {

        fail(
            'unauthenticated',
            'Inicie sesión como presidente de mesa.'
        );

    }

    if (request.auth?.token?.research !== true) {

        fail(
            'permission-denied',
            'Permiso experimental requerido.'
        );

    }

    const uid = request.auth.uid;

    const perfilSnap = await db.doc(
        `experimentos_sisvoto/config/usuarios/${uid}`
    ).get();

    const p = perfilSnap.data();

    if (
        !p ||
        p.rol !== 'PRESIDENTE' ||
        p.activo !== true
    ) {

        fail(
            'permission-denied',
            'La cuenta no está autorizada.'
        );

    }

    // ======================================
    // DATOS DE LA SOLICITUD
    // ======================================

    const institucionId = clean(p.institucionId);

    const eleccionId = clean(
        request.data?.eleccionId
    );

    const mesaId = clean(
        request.data?.mesaId
    );

    const solicitudId = clean(
        request.data?.solicitudId
    );

    const camaraId = cameraIdValid(
        request.data?.camaraId
    );

    const claveCamara = clean(
        request.data?.claveCamara
    );

    const listaId = request.data?.listaId;

    if (

        !/^[A-Za-z0-9_-]{1,120}$/.test(eleccionId) ||

        !/^[A-Za-z0-9!_-]{1,30}$/.test(mesaId) ||

        !/^[0-9a-f-]{36}$/i.test(solicitudId) ||

        (
            listaId !== null &&
            (
                typeof listaId !== 'string' ||

                !/^[A-Za-z0-9_-]{1,120}$/.test(listaId)
            )
        ) ||

        eleccionId !== p.eleccionId ||

        mesaId !== p.mesaId

    ) {

        fail(
            'invalid-argument',
            'Datos de votación no válidos.'
        );

    }

    // ======================================
    // REFERENCIAS FIRESTORE
    // ======================================

    const eleccionRef = db.doc(
        `experimentos_sisvoto/config/instituciones/${institucionId}/elecciones/${eleccionId}`
    );

    const mesaRef = eleccionRef
        .collection('mesas')
        .doc(mesaId);

    const votoRef = eleccionRef
        .collection('solicitudesVoto')
        .doc(solicitudId);

    const camaraRef = mesaRef
        .collection('camaras')
        .doc(camaraId);

    const listaRef = listaId === null

        ? null

        : eleccionRef
            .collection('listas')
            .doc(listaId);

    const contadorId = listaId === null

        ? 'BLANCO'

        : listaId;

    const contadorRef = eleccionRef
        .collection('conteos')
        .doc(contadorId);

    const contadorMesaRef = mesaRef
        .collection('conteos')
        .doc(contadorId);

    // ======================================
    // TRANSACCIÓN ELECTORAL
    // ======================================

    await db.runTransaction(async tx => {

        // ----------------------------------
        // CONTROL DE IDEMPOTENCIA
        // ----------------------------------

        const votoExistente = await tx.get(
            votoRef
        );

        if (votoExistente.exists) {

            return;

        }

        // ----------------------------------
        // LECTURA DE DOCUMENTOS
        // ----------------------------------

        const [
            eleccion,
            mesa,
            camara,
            lista
        ] = await Promise.all([

            tx.get(eleccionRef),

            tx.get(mesaRef),

            tx.get(camaraRef),

            listaRef

                ? tx.get(listaRef)

                : Promise.resolve(null)

        ]);

        // ----------------------------------
        // VALIDAR ELECCIÓN
        // ----------------------------------

        if (
            !eleccion.exists ||
            !mesa.exists
        ) {

            fail(
                'failed-precondition',
                'La elección o mesa no existe.'
            );

        }

        if (
            eleccion.data().reinicioEnCurso === true
        ) {

            fail(
                'failed-precondition',
                'La elección está en mantenimiento.'
            );

        }

        if (
            eleccion.data().estadoVotacion !== 'EN_CURSO'
        ) {

            fail(
                'failed-precondition',
                'La votación se encuentra detenida.'
            );

        }

        // ----------------------------------
        // VALIDAR MESA
        // ----------------------------------

        const m = mesa.data();

        if (

            m.activa !== true ||

            m.estadoMesa !== 'ABIERTA' ||

            m.presidenteUid !== uid

        ) {

            fail(
                'failed-precondition',
                'La mesa no está abierta o no pertenece a esta cuenta.'
            );

        }

        // ----------------------------------
        // VALIDAR CÁMARA
        // ----------------------------------

        if (

            !camara.exists ||

            camara.data().activa !== true ||

            !comprobarClaveCamara(
                camara.data(),
                claveCamara
            )

        ) {

            fail(
                'permission-denied',
                'Dispositivo de cámara no autorizado.'
            );

        }

        const dni = clean(
            camara.data().electorHabilitadoDni
        );

        if (!dni) {

            fail(
                'failed-precondition',
                'La cámara no tiene un elector habilitado.'
            );

        }

        // ----------------------------------
        // VALIDAR LISTA ELECTORAL
        // ----------------------------------

        if (

            listaRef &&

            (

                !lista.exists ||

                [
                    'RETIRADA',
                    'INHABILITADA'
                ].includes(
                    String(lista.data().estado)
                )

            )

        ) {

            fail(
                'failed-precondition',
                'La lista electoral no está disponible.'
            );

        }

        // ----------------------------------
        // VALIDAR ELECTOR
        // ----------------------------------

        const electorRef = eleccionRef
            .collection('padron')
            .doc(dni);

        const elector = await tx.get(
            electorRef
        );

        if (

            !elector.exists ||

            elector.data().mesaId !== mesaId ||

            elector.data().habilitado !== true ||

            elector.data().votoEmitido === true ||

            elector.data().habilitacionActiva !== true ||

            elector.data().camaraId !== camaraId

        ) {

            fail(
                'failed-precondition',
                'La habilitación del elector no está vigente.'
            );

        }

        // ==================================
        // ESCRITURA 1:
        // SOLICITUD IDEMPOTENTE
        // ==================================

        tx.create(votoRef, {

            procesada: true

        });

        // ==================================
        // ESCRITURA 2:
        // CONTEO GLOBAL
        // ==================================

        tx.set(contadorRef, {

            total:
                FieldValue.increment(1)

        }, {

            merge: true

        });

        // ==================================
        // ESCRITURA 3:
        // CONTEO POR MESA
        // ==================================

        tx.set(contadorMesaRef, {

            total:
                FieldValue.increment(1)

        }, {

            merge: true

        });

        // ==================================
        // ESCRITURA 4:
        // ACTUALIZAR ELECTOR
        // ==================================

        tx.update(electorRef, {

            votoEmitido: true,

            habilitacionActiva: false,

            camaraId:
                FieldValue.delete(),

            fechaVoto:
                FieldValue.serverTimestamp()

        });

        // ==================================
        // ESCRITURA 5:
        // LIBERAR CÁMARA
        // ==================================

        tx.update(camaraRef, {

            electorHabilitadoDni: ''

        });

        // ==================================
        // ESCRITURA 6:
        // ACTUALIZAR MESA
        // ==================================

        tx.update(mesaRef, {

            fechaUltimoVoto:
                FieldValue.serverTimestamp()

        });

    });

    return {

        ok: true

    };

});
