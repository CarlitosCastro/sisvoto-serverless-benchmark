'use strict';

const PROJECT_ID = process.env.SISVOTO_RESEARCH_PROJECT;

const REGION = 'us-central1';

const PROYECTOS_PROHIBIDOS = [
    'rag-home-3c95a'
];

if (!PROJECT_ID) {
    throw new Error(
        'Debe definir SISVOTO_RESEARCH_PROJECT.'
    );
}

if (PROYECTOS_PROHIBIDOS.includes(PROJECT_ID)) {
    throw new Error(
        'PROHIBIDO: proyecto de producción.'
    );
}

module.exports = Object.freeze({

    PROJECT_ID,

    REGION,

    INSTITUCION_ID: 'RESEARCH-IE',

    ELECCION_ID: 'ELECCION-001'

});