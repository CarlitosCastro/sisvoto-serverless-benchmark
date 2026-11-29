'use strict';

const {
    defineString
} = require('firebase-functions/params');

const {
    HttpsError
} = require('firebase-functions/v2/https');

const {
    getApp
} = require('firebase-admin/app');

const proyectoExperimental = defineString(
    'SISVOTO_RESEARCH_PROJECT',
    {
        description:
            'Identificador del proyecto Firebase experimental'
    }
);

const REGION = 'us-central1';

const PROYECTOS_PROHIBIDOS = [
    'rag-home-3c95a'
];

function verificarEntorno() {

    const esperado = String(
        proyectoExperimental.value() || ''
    ).trim();

    const actual =
        process.env.GCLOUD_PROJECT ||
        process.env.GOOGLE_CLOUD_PROJECT ||
        getApp().options.projectId;

    if (
        !esperado ||
        !actual ||
        esperado !== actual ||
        PROYECTOS_PROHIBIDOS.includes(esperado) ||
        PROYECTOS_PROHIBIDOS.includes(actual)
    ) {

        throw new HttpsError(
            'failed-precondition',
            'Proyecto experimental no autorizado.'
        );

    }

    return actual;

}

module.exports = {
    REGION,
    proyectoExperimental,
    verificarEntorno
};