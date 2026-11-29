# SISVOTO — Serverless Performance Benchmark

Evaluación experimental del rendimiento de una arquitectura serverless con sincronización en tiempo real para sistemas de voto electrónico escolar.

## Autor

**M.Sc. Carlos Yinmel Castro Buleje**

Universidad Nacional José María Arguedas (UNAJMA)  
Escuela Profesional de Ingeniería de Sistemas  
Perú  
Correo: ccastro@unajma.edu.pe

## Descripción

Este repositorio contiene el instrumento experimental, las observaciones, los scripts de análisis estadístico y los resultados de una investigación sobre el rendimiento de mecanismos de sincronización en una arquitectura serverless aplicada al voto electrónico escolar.

La arquitectura utiliza Firebase Authentication, Cloud Functions y Cloud Firestore, con clientes experimentales desarrollados en Node.js.

## Objetivo

Evaluar experimentalmente el rendimiento de la sincronización en tiempo real frente a mecanismos de consulta periódica, considerando diferentes niveles de concurrencia de mesas electorales, latencia, fiabilidad e integridad transaccional.

## Modelos experimentales

| Modelo | Mecanismo |
|---|---|
| M0 | Polling cada 1000 ms |
| M1 | Polling cada 500 ms |
| M2 | Sincronización en tiempo real mediante onSnapshot() |

## Diseño experimental

- Tres modelos de sincronización.
- Cinco niveles de concurrencia: 1, 4, 8, 13 y 16 mesas.
- Treinta bloques experimentales aleatorizados.
- 450 ejecuciones científicas.
- 15 ejecuciones de calentamiento.
- 3780 intentos científicos.
- 126 intentos de calentamiento.
- Semilla de aleatorización: 20261129.

Los datos de calentamiento se excluyen del análisis estadístico principal.

## Resultados principales

| Indicador | Resultado |
|---|---:|
| Ejecuciones totales | 465 |
| Intentos totales | 3906 |
| Intentos científicos | 3780 |
| Operaciones científicas exitosas | 3778 |
| Operaciones científicas fallidas | 2 |
| Tasa de éxito científico | 99,947 % |
| Integridad final | Correcta |

### Percentil 95 de latencia de sincronización

| Mesas concurrentes | M0 (ms) | M1 (ms) | M2 (ms) |
|---:|---:|---:|---:|
| 1 | 1380,21 | 849,79 | 443,81 |
| 4 | 1467,86 | 970,42 | 555,76 |
| 8 | 1449,40 | 1111,60 | 819,05 |
| 13 | 1565,35 | 1185,74 | 920,48 |
| 16 | 1682,88 | 1231,16 | 938,01 |

En el escenario principal de 13 mesas concurrentes, el modelo M2 alcanzó un p95 de 920,48 ms, con un intervalo de confianza bootstrap del 95 % comprendido entre 805,08 y 976,52 ms.

### Latencia mediana

![Latencia mediana](resultados/figuras/mediana.png)

### Percentil 95

![Percentil 95](resultados/figuras/p95.png)

## Tecnologías

- Node.js 24
- Firebase Authentication
- Cloud Firestore
- Cloud Functions de segunda generación
- Firebase JavaScript SDK
- Firebase Admin SDK
- Python 3.14
- NumPy
- Pandas
- SciPy
- Matplotlib

## Estructura del repositorio

```text
sisvoto-serverless-benchmark/
├── analisis/
├── configuracion/
├── datos-experimentales/
├── documentacion/
├── experimentos/
├── functions/
├── resultados/
│   ├── tablas/
│   └── figuras/
├── .github/workflows/
├── firebase.json
├── firestore.rules
├── package.json
└── README.md
```

## Reproducción del análisis estadístico

El análisis estadístico puede ejecutarse localmente sin conexión a Firebase y sin repetir los experimentos.

Crear un entorno virtual:

```bash
python3 -m venv .venv
source .venv/bin/activate
```

Instalar las dependencias:

```bash
python -m pip install -r analisis/requirements.txt
```

Ejecutar el análisis:

```bash
python analisis/analizar_sisvoto.py
```

Las tablas y figuras se generan automáticamente en:

```text
resultados/tablas/
resultados/figuras/
```

## Métodos estadísticos

- Estadística descriptiva.
- Mediana y desviación estándar.
- Percentiles p90, p95 y p99.
- Prueba de rangos con signo de Wilcoxon para muestras pareadas.
- Corrección de Holm para comparaciones múltiples.
- Correlación biserial de rangos.
- Intervalos de confianza mediante bootstrap por bloques.
- Evaluación de tasas de error.
- Verificación de integridad electoral.

## Datos experimentales

La campaña principal se encuentra en:

```text
datos-experimentales/campana-definitiva-v2/
```

Incluye observaciones individuales, ejecuciones, plan experimental, resumen, recuperaciones e informes de integridad.

Los intentos fallidos se conservan como evidencia experimental y no se sustituyen por operaciones exitosas.

## Validación en condiciones reales

La investigación se complementa con una experiencia de voto electrónico escolar realizada el 27 de noviembre de 2026.

- Electores registrados: 837.
- Votos emitidos: 759.
- Mesas electorales: 13.
- Participación electoral: 90,68 %.
- Mediana del ciclo de votación: 16,324 segundos.

Los tiempos de campo incluyen la interacción humana y no son directamente equivalentes a la latencia informática del experimento controlado.

## Seguridad y privacidad

El repositorio no incluye credenciales de Firebase, contraseñas, claves privadas, respaldos de producción ni datos personales de los estudiantes.

Las pruebas controladas utilizan electores sintéticos y una infraestructura experimental independiente del sistema electoral de producción.

## Limitaciones

- Los clientes experimentales se ejecutaron mediante Node.js.
- Los resultados dependen de las condiciones de red y de la infraestructura cloud evaluada.
- Se registraron dos fallos de emisión en el modelo M2 cuya causa exacta no pudo determinarse.
- Las lecturas explícitas y las notificaciones observadas no representan directamente operaciones facturadas por Firebase.
- La evaluación de rendimiento no constituye una auditoría integral de seguridad electoral.

## Estado de la investigación

Investigación experimental realizada en noviembre de 2026.

Artículo científico en preparación.