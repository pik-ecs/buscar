# buscar

This repository holds implementations of the buscar stopping criterion for prioritised screening in systematic reviews
(Callaghan & Müller-Hansen 2020) in Python, R and JavaScript, and the site built on them.

| Directory | Contents |
|---|---|
| [`site/`](site/) | The site at https://pik-ecs.github.io/buscar/ and the simulations behind its numbers |
| [`py/`](py/) | buscarpy, the Python package, on [PyPI](https://pypi.org/project/buscarpy/) with [documentation](https://buscarpy.readthedocs.io/) |
| [`r/`](r/) | buscarR, the R package, with [documentation](https://buscarr.readthedocs.io/) |
| [`js/`](js/) | The criterion as a JavaScript package with no dependencies, used by the site |
| [`spec/`](spec/) | buscarpy's values for shared cases, which the other implementations are tested against |

## Development

Node, uv, Biome, TypeScript, Air and Jarl are pinned in `mise.toml`, with checksums in `mise.lock`.
`mise.toml` also defines the tasks, which `mise tasks` lists and the site's README describes.
`mise run test` runs the tests of every project,
and `mise run lint` runs the pre-commit hooks on all files.

Each Python project has a `pyproject.toml`, a `uv.lock` and a `.pre-commit-config.yaml`,
with prek, ruff and ty as dev dependencies.
buscarR in `r/` has a `.pre-commit-config.yaml` as well.
prek runs the root `.pre-commit-config.yaml` on the whole repository,
and each project's config from the project's directory on that directory's files.
The hooks check Python with ruff and ty,
R with the formatter Air and the linter Jarl,
JavaScript and JSON with Biome, configured in `biome.json`,
and the JSDoc types of the JavaScript package with tsc, against `js/tsconfig.json`.
`no-commit-to-branch` stops commits to `main`, which changes through pull requests.
`uv run --project site prek install` installs the hooks in git.
prek caches the list of project configs,
so `uv run --project site prek run --refresh` is needed once after a project config is added.

`.github/workflows/ci.yml` runs the hooks and the tests on every push and pull request,
installing its tools only from `mise.lock` and failing on a `uv.lock` that does not match its `pyproject.toml`.
It runs buscarpy's check when `py/` or `spec/` changes,
and buscarR's check when `r/` or `spec/` changes.
Its `gate` job passes when every job that ran passed,
so a ruleset can require that one check while the others are skipped.
When the gate passes on a push to `main` or of a `site-v*` tag, the workflow publishes the versioned site to GitHub Pages,
built by `mise run pages` from every `site-v*` tag and from `main`, as `site/README.md` describes.

## Package checks, releases and documentation

Each package is released separately, by tags with the package name as prefix:
`buscarpy-v*`, `buscarR-v*`, `js-v*` and `site-v*`.
The packages share their minor version, which names the criteria they compute
and the values in `spec/conformance.json` that they match.
When a criterion or those values change, every package moves to the next minor version,
and each package releases patch versions on its own.

| Minor version | Criteria |
| --- | --- |
| 0.1 | The original criterion (Callaghan and Müller-Hansen 2020). The JS package and the site also offer the adjusted criterion and the speed-up over random screening that the original assumes, as early work. |
| 0.2 | The original and the adjusted criterion in every package (planned). |

`spec/conformance.json` holds buscarpy's values for a set of label sequences, runs of irrelevant records and speed-ups.
`mise run conformance` writes it with `py/tests/make_conformance.py`,
buscarpy's tests check that it is current, and the JS package's tests compare their values with it.
buscarR's tests read a copy in `r/tests/testthat/`, which the conformance task writes and CI compares with the original,
since R CMD check runs on the built package.
`.github/workflows/buscarpy-check.yml` tests buscarpy on Python 3.11 to 3.14
and with the lowest dependency versions its `pyproject.toml` allows.
A tag `buscarpy-v<version>` runs `.github/workflows/buscarpy-release.yml`,
which checks that the built version matches the tag, publishes to PyPI and creates a GitHub release.
hatch-vcs reads the version from the latest `buscarpy-v` tag and ignores the other packages' tags.
`.github/workflows/buscarR-check.yml` runs R CMD check on buscarR
and fails when roxygen2 would change `man/` or `NAMESPACE`.
The installation section of `r/README.Rmd` names the latest `buscarR-v` tag,
so the pull request of a buscarR release changes it and knits `r/README.md` again.
`.git-blame-ignore-revs` lists formatting-only commits for `git blame` and GitHub.

Read the Docs builds the documentation of buscarpy with `py/.readthedocs.yaml`
and of buscarR with `r/.readthedocs.yaml`, which installs R and pkgdown from conda-forge.
Each project builds pull requests that change its directory and cancels the others.
