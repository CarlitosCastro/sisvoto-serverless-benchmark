
'use strict';

const fs = require('node:fs');

const {
    initializeApp,
    cert
} = require('firebase-admin/app');

const {
    getSecurityRules
} = require('firebase-admin/security-rules');

const {
    PROJECT_ID
} = require('../configuracion/research.config.cjs');

const credenciales = require('../key-research.json');

// Protección del proyecto experimental.

if (credenciales.project_id !== PROJECT_ID) {

    throw new Error(
        'Proyecto no autorizado.'
    );

}

const app = initializeApp({

    credential: cert(credenciales),

    projectId: PROJECT_ID

});

async function main() {

    const ruleset = await getSecurityRules(app)
        .getFirestoreRuleset();

    for (const archivo of ruleset.source) {

        console.log('\n================================');
        console.log('REGLAS ACTUALES DE FIRESTORE');
        console.log('================================\n');

        console.log(archivo.content);

        fs.writeFileSync(
            'firestore-original.rules',
            archivo.content
        );

    }

    console.log('\nReglas respaldadas correctamente.');

}

main().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
