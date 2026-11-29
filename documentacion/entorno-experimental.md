# Entorno tecnológico experimental

## 1. Descripción

La evaluación experimental de SISVOTO se realizó el 28 de noviembre de 2026, utilizando una infraestructura serverless de Google Cloud y Firebase, independiente del sistema electoral de producción.

Los clientes electorales fueron simulados mediante Node.js desde un mismo equipo físico, mientras que el procesamiento transaccional y la sincronización de datos se realizaron en la infraestructura cloud.

## 2. Hardware del cliente experimental

| Componente | Especificación |
|---|---|
| Procesador | Intel Core Ultra 9 275HX |
| Arquitectura | x86_64 |
| Núcleos físicos | 24 |
| Procesadores lógicos | 24 |
| Sockets | 1 |
| Hilos por núcleo | 1 |
| Memoria RAM reconocida | 30 GiB |
| Memoria de intercambio | 8 GiB |

## 3. Entorno de software

| Componente | Versión |
|---|---|
| Sistema operativo | Fedora Linux 44 |
| Entorno de escritorio | KDE Plasma |
| Node.js | 24.20.0 |
| npm | 12.2.0 |
| Python | 3.14.8 |
| Firebase CLI | 15.36.0 |
| Git | 2.56.0 |

## 4. Infraestructura Cloud Computing

| Componente | Configuración |
|---|---|
| Proveedor | Google Cloud / Firebase |
| Arquitectura | Serverless |
| Base de datos | Cloud Firestore |
| Edición de Firestore | Standard |
| Ubicación de Firestore | nam5 |
| Backend | Cloud Functions de segunda generación |
| Región del backend | us-central1 |
| Runtime | Node.js 24 |
| Memoria por función | 256 MiB |
| Autenticación | Firebase Authentication |
| Consistencia de operaciones | Transacciones atómicas |
| Sincronización | Polling y listeners en tiempo real |

### Funciones experimentales

| Cloud Function | Máximo de instancias |
|---|---:|
| researchHealth | 1 |
| researchHabilitarElector | 20 |
| researchCancelarHabilitacion | 20 |
| researchEmitirVoto | 30 |

## 5. Dependencias JavaScript

| Dependencia | Versión |
|---|---|
| Firebase JavaScript SDK | 13.4.0 |
| Firebase Admin SDK | 14.5.1 |
| Firebase Functions SDK | 7.4.0 |

Las dependencias directas y transitivas se encuentran registradas en los archivos `package-lock.json` del proyecto principal y del backend.

## 6. Dependencias científicas

| Dependencia | Versión |
|---|---|
| NumPy | 2.5.5 |
| Pandas | 3.1.1 |
| SciPy | 1.18.1 |
| Matplotlib | 3.11.2 |

Las versiones completas se encuentran registradas en `analisis/requirements.txt`.

## 7. Modelos experimentales

| Modelo | Mecanismo de sincronización |
|---|---|
| M0 | Polling cada 1000 ms |
| M1 | Polling cada 500 ms |
| M2 | Sincronización en tiempo real mediante onSnapshot() |

## 8. Diseño experimental

| Parámetro | Valor |
|---|---:|
| Modelos experimentales | 3 |
| Niveles de concurrencia | 5 |
| Mesas concurrentes | 1, 4, 8, 13 y 16 |
| Repeticiones por configuración | 30 |
| Configuraciones experimentales | 15 |
| Ejecuciones de calentamiento | 15 |
| Ejecuciones científicas | 450 |
| Ejecuciones totales | 465 |
| Intentos de calentamiento | 126 |
| Intentos científicos | 3780 |
| Intentos totales | 3906 |
| Semilla de aleatorización | 20261129 |

El orden de ejecución de las configuraciones se aleatorizó por bloques experimentales. Los registros de calentamiento fueron excluidos del análisis estadístico principal.

## 9. Resultados de la campaña definitiva

| Indicador | Resultado |
|---|---:|
| Ejecuciones completadas | 465 |
| Intentos totales | 3906 |
| Operaciones exitosas | 3904 |
| Operaciones fallidas | 2 |
| Intentos científicos exitosos | 3778 |
| Intentos científicos fallidos | 2 |
| Votos acumulados en el entorno experimental | 4041 |
| Cámaras ocupadas al finalizar | 0 |
| Integridad final | Correcta |

Los votos acumulados incluyen las pruebas preliminares, las campañas piloto, el calentamiento interrumpido y la campaña definitiva.

## 10. Reproducibilidad estadística

El análisis estadístico fue reproducido satisfactoriamente en Fedora Linux a partir de las observaciones experimentales originales.

Los métodos utilizados fueron:

- Estadística descriptiva.
- Mediana y desviación estándar.
- Percentiles p90, p95 y p99.
- Prueba de Wilcoxon para muestras pareadas.
- Corrección de Holm para comparaciones múltiples.
- Correlación biserial de rangos.
- Intervalos de confianza bootstrap del 95 %.
- 10000 remuestreos para las diferencias pareadas.
- 5000 remuestreos por bloques para el percentil 95.

El análisis puede ejecutarse sin conexión a Firebase y sin repetir las mediciones experimentales.

## 11. Control de integridad y seguridad

La infraestructura experimental se mantuvo separada del sistema electoral de producción.

Se utilizaron electores sintéticos, cuentas experimentales y controles de autorización específicos.

Las credenciales, contraseñas, claves privadas y respaldos de producción se excluyen del repositorio público.

Los archivos originales de las mediciones se conservan para permitir la verificación de los resultados mediante huellas digitales SHA-256.

## 12. Cambios posteriores al experimento

Después de finalizar la campaña definitiva, se inició la centralización de la configuración del motor experimental y del backend para facilitar su portabilidad.

Estos cambios no modificaron las observaciones originales ni los resultados estadísticos.

La versión portable del backend no fue desplegada nuevamente como parte de la campaña definitiva.

## 13. Limitaciones del entorno experimental

- Los clientes concurrentes fueron simulados desde un mismo equipo físico.
- Las condiciones de red pueden influir en las latencias observadas.
- Los resultados corresponden a las regiones y configuraciones cloud evaluadas.
- No se registró continuamente la utilización de CPU, memoria y ancho de banda durante toda la campaña.
- La causa exacta de los dos errores experimentales no pudo determinarse.
- La evaluación de rendimiento e integridad transaccional no constituye una auditoría integral de seguridad electoral.