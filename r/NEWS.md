# buscarR (development version)

* `irrelevant_run_h0()` computes the gap test, `adjusted_run_h0()` the adjusted criterion,
  and `irrelevant_run_speedup()` and `calculate_h0_speedup()` the speed-up over random screening
  that the gap test and `calculate_h0()` assume, the second provisionally,
  matching buscarpy and the JS package.
  <https://pik-ecs.github.io/buscar/adjusted/> explains them.

# buscarR 0.1.1

* `calculate_h0()` returns p = 0 when too few documents remain unscreened
  to hold the relevant documents the null hypothesis says were missed,
  including when every document has been screened, as buscarpy does.
  Before, it stopped with an error when every document had been screened,
  and otherwise took the minimum over the remaining urns or returned an empty value.
* `recall_frontier()` passes `bias` to `calculate_h0()`
  and takes the argument `plot` that its documentation describes.
* Tests compare `calculate_h0()` with buscarpy's values in the conformance
  specification of the buscar repository.
* The citation lists Finn Müller-Hansen as an author.
* R CMD check passes: the examples use `FALSE`, the imports from stats and
  graphics are declared, and LICENSE is the stub that the MIT licence requires.

# buscarR 0.1.0

* First version in the buscar repository.
