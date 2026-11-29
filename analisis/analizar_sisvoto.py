
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from scipy.stats import wilcoxon, rankdata

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt


# ==========================================
# CONFIGURACIÓN
# ==========================================

BASE = Path(__file__).resolve().parent.parent

DATOS = (
    BASE
    / "datos-experimentales"
    / "campana-definitiva-v2"
)

TABLAS = BASE / "resultados" / "tablas"
FIGURAS = BASE / "resultados" / "figuras"

SEMILLA = 20261129

MODELOS = ["M0", "M1", "M2"]

CONCURRENCIAS = [1, 4, 8, 13, 16]

VARIABLE = "latenciaSincronizacionMs"

UMBRAL_MS = 1000

TABLAS.mkdir(parents=True, exist_ok=True)
FIGURAS.mkdir(parents=True, exist_ok=True)


# ==========================================
# LECTURA DE DATOS
# ==========================================

def leer_jsonl(archivo):

    with open(archivo, encoding="utf-8") as f:

        return pd.DataFrame([
            json.loads(linea)
            for linea in f
            if linea.strip()
        ])


# ==========================================
# CORRECCIÓN DE HOLM
# ==========================================

def correccion_holm(valores_p):

    valores_p = np.asarray(
        valores_p,
        dtype=float
    )

    n = len(valores_p)

    orden = np.argsort(valores_p)

    ordenados = valores_p[orden]

    ajustados = np.maximum.accumulate(
        ordenados * np.arange(n, 0, -1)
    )

    ajustados = np.minimum(ajustados, 1.0)

    resultado = np.empty(n)

    resultado[orden] = ajustados

    return resultado


# ==========================================
# VALIDACIÓN EXPERIMENTAL
# ==========================================

def validar(observaciones, ejecuciones):

    assert len(observaciones) == 3906
    assert len(ejecuciones) == 465

    assert observaciones["solicitudId"].is_unique
    assert observaciones["elector"].is_unique
    assert ejecuciones["ejecucionId"].is_unique

    mediciones = observaciones[
        observaciones.tipo == "MEDICION"
    ].copy()

    calentamiento = observaciones[
        observaciones.tipo == "CALENTAMIENTO"
    ]

    assert len(mediciones) == 3780
    assert len(calentamiento) == 126

    assert (
        ejecuciones.tipo == "MEDICION"
    ).sum() == 450

    assert (
        ejecuciones.tipo == "CALENTAMIENTO"
    ).sum() == 15

    esperados = pd.MultiIndex.from_product(
        [
            MODELOS,
            CONCURRENCIAS,
            range(1, 31)
        ],
        names=[
            "modelo",
            "concurrencia",
            "bloque"
        ]
    )

    grupos = mediciones.groupby([
        "modelo",
        "concurrencia",
        "bloque"
    ]).size().reindex(esperados)

    assert grupos.notna().all()

    assert grupos.eq(
        grupos.index.get_level_values(
            "concurrencia"
        )
    ).all()

    exitosos = mediciones[
        mediciones.estado == "EXITOSO"
    ]

    assert np.isfinite(
        exitosos[VARIABLE]
    ).all()

    assert exitosos[VARIABLE].ge(0).all()

    print("\nVALIDACIÓN EXPERIMENTAL: OK")

    print("Ejecuciones:", len(ejecuciones))

    print("Calentamiento:", len(calentamiento))

    print("Mediciones:", len(mediciones))

    print(
        "Exitosas:",
        len(exitosos)
    )

    print(
        "Fallidas:",
        len(mediciones) - len(exitosos)
    )

    return mediciones


# ==========================================
# ESTADÍSTICA DESCRIPTIVA
# ==========================================

def descriptivos(datos):

    filas = []

    for (modelo, n), grupo in datos.groupby(
        ["modelo", "concurrencia"]
    ):

        x = grupo.loc[
            grupo.estado == "EXITOSO",
            VARIABLE
        ]

        errores = len(grupo) - len(x)

        filas.append({

            "modelo": modelo,
            "mesas": n,
            "intentos": len(grupo),
            "exitos": len(x),
            "errores": errores,

            "error_pct":
                100 * errores / len(grupo),

            "media": x.mean(),
            "mediana": x.median(),
            "sd": x.std(),

            "p90": x.quantile(.90),
            "p95": x.quantile(.95),
            "p99": x.quantile(.99),

            "lecturas_exitosas_media":
                grupo.lecturasExitosas.mean(),

            "notificaciones_servidor_media":
                grupo.notificacionesServidor.mean()

        })

    tabla = pd.DataFrame(filas)

    tabla.to_csv(
        TABLAS / "descriptivos.csv",
        index=False
    )

    print("\nESTADÍSTICOS DESCRIPTIVOS")

    print(
        tabla.round(3).to_string(index=False)
    )

    return tabla


# ==========================================
# WILCOXON PAREADO
# ==========================================

def contrastes(exitosos, rng):

    medianas = exitosos.groupby([
        "concurrencia",
        "bloque",
        "modelo"
    ])[VARIABLE].median().unstack()

    pruebas = []

    for n, grupo in medianas.groupby(level=0):

        for base in ["M0", "M1"]:

            delta = (
                grupo[base] - grupo["M2"]
            ).dropna().to_numpy()

            assert len(delta) == 30

            no_ceros = delta[delta != 0]

            if len(no_ceros):

                rangos = rankdata(
                    np.abs(no_ceros)
                )

                efecto = (
                    rangos[no_ceros > 0].sum()
                    - rangos[no_ceros < 0].sum()
                ) / rangos.sum()

                prueba = wilcoxon(delta)

                estadistico = prueba.statistic

                valor_p = prueba.pvalue

            else:

                efecto = 0.0

                estadistico = 0.0

                valor_p = 1.0

            muestras = rng.choice(
                delta,
                (10000, len(delta)),
                replace=True
            )

            bootstrap = np.median(
                muestras,
                axis=1
            )

            pruebas.append({

                "mesas": n,

                "comparacion": base + "-M2",

                "pares": len(delta),

                "mediana_diferencia":
                    np.median(delta),

                "ic95_inf":
                    np.quantile(bootstrap, .025),

                "ic95_sup":
                    np.quantile(bootstrap, .975),

                "W": estadistico,

                "p": valor_p,

                "r_biserial": efecto

            })

    tabla = pd.DataFrame(pruebas)

    tabla["p_holm"] = correccion_holm(
        tabla["p"]
    )

    tabla.to_csv(
        TABLAS / "wilcoxon.csv",
        index=False
    )

    print("\nWILCOXON PAREADO")

    print(tabla.to_string(index=False))

    return tabla


# ==========================================
# BOOTSTRAP DEL PERCENTIL 95
# ==========================================

def intervalos_p95(exitosos, rng):

    filas = []

    for (modelo, n), grupo in exitosos.groupby(
        ["modelo", "concurrencia"]
    ):

        bloques = [
            bloque[VARIABLE].to_numpy()
            for _, bloque in grupo.groupby(
                "bloque"
            )
        ]

        assert len(bloques) == 30

        indices = rng.integers(
            0,
            len(bloques),
            (5000, len(bloques))
        )

        valores = np.array([

            np.quantile(
                np.concatenate([
                    bloques[i]
                    for i in seleccion
                ]),
                .95
            )

            for seleccion in indices

        ])

        filas.append({

            "modelo": modelo,

            "mesas": n,

            "p95":
                grupo[VARIABLE].quantile(.95),

            "ic95_inf":
                np.quantile(valores, .025),

            "ic95_sup":
                np.quantile(valores, .975)

        })

    tabla = pd.DataFrame(filas)

    tabla.to_csv(
        TABLAS / "p95_ic.csv",
        index=False
    )

    print("\nINTERVALOS DE CONFIANZA P95")

    print(
        tabla.round(2).to_string(index=False)
    )

    return tabla


# ==========================================
# GENERACIÓN DE GRÁFICOS
# ==========================================

def guardar_figura(fig, nombre):

    fig.tight_layout()

    fig.savefig(
        FIGURAS / f"{nombre}.png",
        dpi=300
    )

    fig.savefig(
        FIGURAS / f"{nombre}.pdf"
    )

    plt.close(fig)


def graficos_experimentales(tabla):

    for metrica in ["mediana", "p95"]:

        fig, ax = plt.subplots(
            figsize=(6.4, 3.7)
        )

        for modelo, grupo in tabla.groupby(
            "modelo"
        ):

            ax.plot(
                grupo.mesas,
                grupo[metrica],
                marker="o",
                label=modelo
            )

        if metrica == "p95":

            ax.axhline(
                UMBRAL_MS,
                linestyle="--",
                label="Umbral a 13 mesas"
            )

        ax.set(
            xlabel="Mesas concurrentes",
            ylabel=f"{metrica.capitalize()} (ms)",
            xticks=CONCURRENCIAS
        )

        ax.legend()
        ax.grid(alpha=.2)

        guardar_figura(fig, metrica)


# ==========================================
# ANÁLISIS DE CAMPO OPCIONAL
# ==========================================

def analizar_campo():

    archivo = (
        BASE
        / "datos-campo"
        / "tiempos_votacion.csv"
    )

    tiempos = (
        pd.read_csv(archivo)["ciclo_ms"]
        / 1000
    )

    assert len(tiempos) == 759

    assert np.isfinite(tiempos).all()

    assert tiempos.ge(0).all()

    print("\nDATOS DE CAMPO")

    print(
        tiempos.describe(
            percentiles=[.5, .95, .99]
        )
    )

    print(
        "Ciclos <= 60 segundos:",
        sum(tiempos <= 60)
    )

    fig, ax = plt.subplots(
        figsize=(6.4, 3.7)
    )

    ax.step(
        np.sort(tiempos),
        np.arange(1, len(tiempos) + 1)
        / len(tiempos),
        where="post"
    )

    ax.set(
        xlabel="Ciclo habilitación–voto (s)",
        ylabel="Proporción acumulada"
    )

    ax.grid(alpha=.2)

    guardar_figura(fig, "campo_ecdf")


# ==========================================
# PROGRAMA PRINCIPAL
# ==========================================

def main():

    parser = argparse.ArgumentParser(
        description="Análisis científico SISVOTO"
    )

    parser.add_argument(
        "--campo",
        action="store_true",
        help="Incluir datos de la elección real"
    )

    args = parser.parse_args()

    print("=" * 45)
    print("SISVOTO SERVERLESS BENCHMARK")
    print("ANÁLISIS ESTADÍSTICO")
    print("=" * 45)

    observaciones = leer_jsonl(
        DATOS / "observaciones.jsonl"
    )

    ejecuciones = leer_jsonl(
        DATOS / "ejecuciones.jsonl"
    )

    datos = validar(
        observaciones,
        ejecuciones
    )

    exitosos = datos[
        datos.estado == "EXITOSO"
    ]

    rng = np.random.default_rng(SEMILLA)

    tabla = descriptivos(datos)

    contrastes(exitosos, rng)

    intervalos_p95(exitosos, rng)

    graficos_experimentales(tabla)

    if args.campo:

        analizar_campo()

    print("\n" + "=" * 45)

    print("ANÁLISIS FINALIZADO")

    print("Tablas:", TABLAS)
    print("Figuras:", FIGURAS)

    print("=" * 45)


if __name__ == "__main__":

    main()
