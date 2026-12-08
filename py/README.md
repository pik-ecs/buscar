# BuscarPy

Buscarpy is a python library for implementing reliable stopping criteria
to decide when to stop screening during machine learning prioritised screening.
It is a python implementation of the 2020 paper
[Statistical stopping criteria for automated screening in systematic reviews](https://doi.org/10.1186/s13643-020-01521-4>), written by Max Callaghan and Finn Müller-Hansen. Please cite this paper when using this package.

buscarpy needs Python 3.11 or later.
Add the latest release to a [uv](https://docs.astral.sh/uv/) project, or install it into a virtual environment with pip:

```sh
uv add buscarpy
pip install buscarpy
```

The development version is installed from the main branch on GitHub:

```sh
uv add "buscarpy @ git+https://github.com/pik-ecs/buscar#subdirectory=py"
pip install "buscarpy @ git+https://github.com/pik-ecs/buscar#subdirectory=py"
```

The plotting functions in `buscarpy.plotting` need matplotlib, which the `plot` extra installs:

```sh
uv add "buscarpy[plot]"
pip install "buscarpy[plot]"
```

Read the full documentation [here](https://buscarpy.readthedocs.io/en/latest/).

`adjusted_run_h0` computes the adjusted criterion,
and `irrelevant_run_speedup` and `calculate_h0_speedup` give the speed-up over random screening
that the gap test (`irrelevant_run_h0`) and `calculate_h0` assume, the second provisionally.
https://pik-ecs.github.io/buscar/adjusted/ explains both.

An R package is available [here](https://buscarr.readthedocs.io/en/latest/)
