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

// ==========================================
// CONFIGURACIÓN
// ==========================================

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');

const credenciales = require('../key-research.json');

const ARCHIVO_USUARIO = path.join(
    __dirname,
    '../configuracion/usuarios-research.json'
);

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

const auth = getAuth(app);

// ==========================================
// CREAR USUARIO EXPERIMENTAL
// ==========================================

async function main() {

    const uid = 'research-cliente-001';
    const email = 'research-cliente-001@example.com';

    const password =
        crypto.randomBytes(24).toString('hex');

    let usuario;

    try {

        usuario = await auth.getUser(uid);

        if (usuario.email !== email) {
            throw new Error(
                'UID ocupado por otro usuario.'
            );
        }

        if (usuario.customClaims?.research !== true) {
            throw new Error(
                'El usuario existente no pertenece al experimento.'
            );
        }

        usuario = await auth.updateUser(uid, {
            password,
            disabled: false
        });

        console.log('Usuario experimental actualizado.');

    } catch (error) {

        if (error.code !== 'auth/user-not-found') {
            throw error;
        }

        usuario = await auth.createUser({
            uid,
            email,
            password,
            displayName: 'Cliente experimental 001',
            disabled: false
        });

        console.log('Usuario experimental creado.');

    }

    await auth.setCustomUserClaims(uid, {
        research: true
    });

    const datos = {
        projectId: PROJECT_ID,
        uid: usuario.uid,
        email,
        password
    };

    fs.writeFileSync(
        ARCHIVO_USUARIO,
        JSON.stringify(datos, null, 2),
        { mode: 0o600 }
    );

    fs.chmodSync(ARCHIVO_USUARIO, 0o600);

    console.log('================================');
    console.log('CONFIGURACIÓN COMPLETADA');
    console.log('Proyecto:', PROJECT_ID);
    console.log('UID:', usuario.uid);
    console.log('Correo:', email);
    console.log('Permiso research: true');
    console.log('Credenciales guardadas localmente.');
    console.log('================================');

}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});