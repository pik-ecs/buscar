# buscar site

This directory holds the site at https://pik-ecs.github.io/buscar/ and the simulations behind its numbers.
Paths below are relative to `site/`.
The root README describes the development setup and the hooks.

## Calculator

The site in `web/` is static and has no build step.
`web/index.html` is the landing page, which links to the four pages below, to the adjusted criterion's page and to buscarpy and buscarR.
Its link to a screening order of Repke et al. (2026) downloads one of the orders of `web/screenings.json`, chosen at random,
as a CSV file written in the browser.
`web/adjusted/index.html` explains why the original criterion stops below the target too often, how the adjusted criterion corrects it,
and the speed-up over random screening that a stop with the original criterion assumes,
and is linked from the note beside the criterion picker on each page.
The pages share the stylesheet `web/site.css`, with colour tokens for light and dark mode.
`web/state.mjs` keeps a page's inputs in the URL hash and links the pages in the nav bar,
`web/chart.mjs` holds helpers for charts drawn at the width of their container,
and `web/fields.mjs` adds − and + buttons to the number inputs.
The check page uses all three modules.
The plan page uses `fields.mjs` and `state.mjs`, and has its own code for its charts.
The drivers page uses `state.mjs` and `chart.mjs`,
and the game page uses all three modules.
`web/screenings.mjs` decodes the screening orders of Repke et al. (2026) from `web/screenings.json`,
a link to `calibration/screenings.json`, and writes an order as a CSV file.
The game page and the landing page use it, and `tests/js/screenings.test.mjs` tests it.

The check, plan and drivers pages have a picker near the top that chooses the criterion, original or adjusted,
and the game page has the same choice in its settings.
The original criterion is the gap test, on the run of irrelevant records since the last relevant one,
at 1 − the confidence level on the check page,
and the lowest p over every window of the most recently screened records, as buscarpy computes it, on the other pages.
The adjusted criterion applies the gap test
with the adjusted p of `adjustedRunH0` in the buscar package, at 1 − the confidence level.
With the original criterion, each page also gives the speed-up over random screening that a stop assumes,
from `irrelevantRunSpeedup` on the check page and from `calculateH0Speedup` on the others;
the second is provisional.
`state.mjs` keeps the choice in the URL hash as `test` (`original` or `adjusted`),
carries it to the other pages through the nav bar,
and shows the elements marked `data-test` for the chosen criterion.

`web/check/index.html` tests whether a review can stop screening now.
It replaces the buscar web calculator at https://mcallaghan.github.io/buscar-app/
and computes the same test, on the run of irrelevant records since the last relevant one,
with `irrelevantRunH0` from the buscar package,
with p unadjusted for the original criterion and adjusted for the adjusted one,
at 1 − the confidence level.
It reports p for the recall target set before screening,
the number of further irrelevant records that would bring p below 1 − the confidence level,
the speed-up over random screening that the criterion assumes,
a sentence for the methods section of a review,
and a curve of p against recall target with the same counts.
On the published site the methods sentence ends with the site's version
and the versioned address of the page with the inputs, from the copy's `version.json`.
Its logic is in `web/check/check.mjs`, tested by `tests/js/check.test.mjs`.

`web/plan/index.html` is the plan page.
It estimates how many records a review screens before the buscar stopping criterion fires,
given the number of records, prevalence, ranking quality, target recall, confidence level and criterion.
A review can screen a random sample of records first.
The model ranks the records left after the sample with the same ROC curve,
and the criterion is applied to the whole screened sequence from the end of the sample onwards.
It shows an estimate from the expected recall curve as soon as an input changes,
and replaces it with the median and a range of 200 simulated reviews,
between the percentiles set by the confidence level (5th–95th at 95%),
run in a Web Worker and updated as they complete.
The inputs are stored in the URL hash, so a scenario can be shared as a link.
The formulas are in `web/plan/calc.mjs` and the simulation in `web/plan/sim.mjs`,
which mirror `src/stopping_sim/theory.py` and `src/stopping_sim/sim.py`.

`web/drivers/index.html` is the drivers page, titled "What drives work savings?".
It draws `calibration/savings.csv`, written by `mise run savings`, through the link `web/drivers/savings.csv`,
with one panel per prevalence for the share and the number of records saved,
and buttons for the three simulated stopping rules, 90% / 90%, 95% / 95% and 99% / 99%,
under the criterion chosen with the picker.
With the adjusted criterion chosen, the original is drawn faded behind it for comparison.
A switch puts the number of records in the review and the number saved on linear scales, the default,
or on log scales, kept in the URL hash as `scale`.
It reads the number of records, target recall and confidence level from the URL hash,
marks the number of records with a dashed line,
and selects the stopping rule that matches the target recall and confidence level, if one was simulated.
The figure is drawn by `web/drivers/savings.mjs`, tested by `tests/js/savings.test.mjs`.

`web/game/index.html` is the game page, titled "Stopping by judgement", for teaching.
Each round replays one screening order from Repke et al. (2026),
drawing the relevant records found against the records screened in 25 seconds,
with the y-axis scaled to the records found so far, so the total stays hidden.
The player presses Stop once the target recall seems reached.
The page then shows the recall at that point, the point where the target was reached
and the stop of the full buscar criterion on the same order,
applied after the random sample and then every `defaultStep(N)` records as in `mise run validate`,
under the criterion chosen in the settings, original or adjusted.
After the last round, a summary dialog compares the stops below the target
with the number expected at the confidence level and with buscar's,
marking each count with a cross where it exceeds the expected number,
and gives the median share of records left unscreened.
One strip per round marks the stop by judgement, the point where the target was reached and buscar's stop,
as shares of the records screened.
It has buttons to copy the results and a link to the sequence, and to start a new game with a new sequence,
which the main button of the page never does.
The target recall, confidence level, criterion, number of rounds and a sequence name are kept in the URL hash,
and the criterion is carried to the other pages through the nav bar.
The sequence name seeds the choice of orders, one per dataset,
so players who open the same link play the same orders in the same rounds.
The page reads the orders with `web/screenings.mjs`.
Its logic is in `web/game/game.mjs`, tested by `tests/js/game.test.mjs`,
which also checks that buscar's stops on every order match `calibration/stops.csv`.
It is a static version of the SvelteKit app in destiny-evidence/stopping-game,
which needed a server and a local database of runs.

The workflow in `.github/workflows/ci.yml` at the repository root runs the tests on every push and pull request,
and publishes the versioned site to GitHub Pages when they pass on a push to `main` or of a `site-v*` tag.

## Versions

The site is versioned by tags `site-v<version>`, from which hatch-vcs also reads the version of this Python project.
`mise run pages` runs `stopping_sim.pages`, which builds the published site in `_site/` from git.
The `web/` directory of each tag is copied to `_site/<version>/` and that of the working tree to `_site/dev/`.
Each page of the newest release that is not a pre-release, or of `dev/` while there is no such release,
gets a page at its unversioned address that redirects to it, keeping the query and the hash with the page's inputs,
so every address in the browser names a version.
Each copy holds a `version.json` with its version, its directory and the path from the copy up to the site root,
where `versions.json` lists the newest release, the version of `dev/` and every release.
Every page loads `web/versions.mjs`, which reads these files to add a version picker to the end of the nav bar.
The picker opens the same page with the same inputs in the chosen version, or that version's landing page if it lacks the page.
On `dev/`, on pre-releases and on earlier releases, a banner below the nav bar links to the same page in the newest release.
Without `version.json`, as under `mise run serve`, the pages show neither.
The version of `dev/` is the one hatch-vcs gives the working tree, such as `0.1.1.dev3+g7d81266`.
The build reads `web/` from every tag, so the directory stays in place once tagged.
A release is published by pushing its tag, and the deploy job checks out `main` for `dev/` on every trigger.
The `github-pages` environment allows deploys from `main` and from `site-v*` tags.

## buscar package

`js/` at the repository root holds the buscar stopping criterion as a JavaScript package with no dependencies.
Its functions `calculateH0`, `recallFrontier` and `retrospectiveH0` follow buscarpy for bias 1,
and `irrelevantRunH0` computes the test of the buscar web calculator
from the counts of records screened, relevant records found
and irrelevant records since the last relevant one.
`adjustedRunH0` gives the adjusted p of the adjusted criterion,
which keeps the chance of stopping below the target over all the runs of a screening within 1 − the confidence level.
`irrelevantRunSpeedup` and `calculateH0Speedup` give the speed-up over random screening
that the gap test and the full criterion at 1 − the confidence level assume, the second provisionally.
The calculator pages import the package through `web/buscar`, a link to `../js/src`,
and the Pages build copies the linked files.
The package is marked private, so npm refuses to publish it.
Its README describes the functions.

## Tasks

Node and uv versions are pinned in `mise.toml` at the repository root, which also defines the tasks below.
They run from any directory of the repository, and the site's tasks run in `site/`.

```
mise run test         # Python and JS tests
mise run fixtures     # regenerate tests/fixtures/theory.json after changing theory.py or sim.py
mise run conformance  # regenerate ../spec/conformance.json from buscarpy in ../py
mise run fetch        # download the Zenodo stopping-evaluation results to data/
mise run calibrate    # fit ROC curves to the downloaded rankings, writing calibration/
mise run validate     # compare buscar stops on the rankings with simulations from the fits
mise run screenings   # write the screening orders for the game to calibration/screenings.json
mise run savings      # simulate the records saved by number of records and prevalence
mise run savings:figure  # plot the records saved to figures/
mise run serve        # serve the calculator at http://localhost:8000, revalidating every file on each load
mise run pages        # build the versioned site in _site/ from the site-v* tags and the working tree
mise run pages:serve  # build the versioned site and serve it at http://localhost:8000
mise run lint         # pre-commit hooks on all files
```

## Data

`mise run fetch` downloads the stopping-method evaluation results of Repke et al. (2026)
from Zenodo record [18303280](https://doi.org/10.5281/zenodo.18303280) (CC-BY-4.0)
to `data/zenodo-18303280`, which git ignores.
The record holds one JSON file per screening dataset,
with the screening order of each simulated review and the decisions of each stopping method.
Files whose MD5 checksum matches the record are skipped,
so rerunning the task completes or repairs a partial download.

`mise run calibrate` fits the Lehmann, binormal and binormal-mixture ROC curves of `theory.py`
to each screening order after its 500-record random start,
with one hard-to-find AUC shared by all rankings.
It writes the fits per ranking to `calibration/fits.csv`
and the summed log-likelihood for each shared hard-to-find AUC to `calibration/hard_auc_profile.csv`.
The `own_` columns of `fits.csv` refit the mixture with each ranking's best hard-to-find AUC,
and `below_random_ll` is the best log-likelihood with a hard-to-find AUC below 0.5.
`calibration/reviews.json` holds the ranking settings per ranking, each dataset weighted equally,
and the calculator reads it through the link `web/plan/reviews.json` to show how each setting compares with the evaluation.
Rankings without a significant hard-to-find group take the binormal fit,
with no hard-to-find records and a hard-to-find AUC equal to the main AUC.

`mise run validate` screens each whole order with the buscar criterion,
applied from the end of its 500-record random start,
and compares the stopping point and the point of reaching the target recall
with 200 simulated reviews per fitted curve that screen a random sample of the same size first,
at target recalls of 80–99% and 95% confidence.
It writes the comparison per ranking to `calibration/stops.csv`
and its summary per curve and target recall to `calibration/stops_summary.csv`.

`mise run screenings` writes the 219 whole screening orders to `calibration/screenings.json` for the game page and the landing page's CSV download,
with the dataset name, number of records, size of the random sample
and the positions of the relevant records as gaps between them.
The file is derived from the Zenodo record and shared under the same licence, CC-BY-4.0, with the citation below.

`mise run savings` simulates 200 reviews for each combination of 1,000 to 50,000 records
and 1%, 3% or 10% relevant records.
Each review screens a random sample of 500 records first
and ranks the rest with a ranking drawn from `calibration/reviews.json` with its weight,
so the results also vary with ranking quality as it varied in the evaluation.
The same reviews are stopped with the original and the adjusted criterion
at recall targets and confidence levels of 90% / 90%, 95% / 95% and 99% / 99%.
The records saved are the records left unscreened, with the random sample counted as screened.
The task writes the 5th, 50th and 95th percentiles of the records saved, as a number and as a share of all records,
the 5th and 50th percentiles of the recall at the stopping point,
and the share of reviews that stopped below the target to `calibration/savings.csv`,
with the criterion in its `test` column.
`mise run savings:figure` plots the median and the 5th–95th percentile range of the records saved
at a 95% recall target and 95% confidence under the original criterion
to `figures/savings.svg` and `figures/savings.png`.
The drivers page draws the same results for each of the three stopping rules.

Repke, T., Tinsdeall, F., Danilenko, D., Graziosi, S., Müller-Hansen, F., Schmidt, L., Thomas, J. and van Valkenhoef, G. (2026).
Don't stop me now, 'cause I'm having a good time screening:
Evaluation of stopping methods for safe use of priority screening in systematic reviews.
*Cochrane Evidence Synthesis and Methods*.
https://doi.org/10.1002/cesm.70068

The JS tests check the logic of the check page and the game page,
and compare `web/plan/calc.mjs` and `web/plan/sim.mjs` with reference values
in `tests/fixtures/theory.json`, written by the Python implementation.
The site uses buscarpy from `../py` through a path source in `pyproject.toml`.
