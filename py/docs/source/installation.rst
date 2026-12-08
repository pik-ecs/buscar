Installation
============

These pages describe buscarpy |release|, which needs Python 3.11 or later.

Latest release
--------------

The latest release is published on `PyPI <https://pypi.org/project/buscarpy/>`_.
In a project managed with `uv <https://docs.astral.sh/uv/>`_, add it with

.. code-block:: console

   $ uv add buscarpy

and in any other virtual environment, install it with pip:

.. code-block:: console

   (.venv) $ pip install buscarpy

Development version
-------------------

The development version is installed from the main branch of
`pik-ecs/buscar <https://github.com/pik-ecs/buscar>`_ on GitHub:

.. code-block:: console

   $ uv add "buscarpy @ git+https://github.com/pik-ecs/buscar#subdirectory=py"
   (.venv) $ pip install "buscarpy @ git+https://github.com/pik-ecs/buscar#subdirectory=py"

Its version number is the next patch version with the number of commits since the latest release and the commit hash,
as in ``0.0.3.dev164+g41ceec0`` for the 164th commit after 0.0.2.

Plotting
--------

The plotting functions in ``buscarpy.plotting`` need matplotlib,
which the ``plot`` extra installs:

.. code-block:: console

   $ uv add "buscarpy[plot]"
   (.venv) $ pip install "buscarpy[plot]"

The development version takes the extra in the same way,
as in ``"buscarpy[plot] @ git+https://github.com/pik-ecs/buscar#subdirectory=py"``.
The quotes stop shells such as zsh from reading the square brackets as a pattern.
