# conformance.json is a copy of spec/conformance.json, buscarpy's values;
# CI fails when the two differ.
spec <- jsonlite::fromJSON(
  test_path("conformance.json"),
  simplifyVector = FALSE
)

# A data.frame of the first n labels screened out of N documents
screened_df <- function(labels, N) {
  n <- length(labels)
  data.frame(
    relevant = c(labels, rep(NA, N - n)),
    seen = c(rep(1, n), rep(0, N - n))
  )
}

test_that("calculate_h0 matches buscarpy on the label sequences", {
  for (s in spec$sequences) {
    labels <- as.integer(strsplit(s$labels, "")[[1]])
    for (h in s$h0) {
      df <- screened_df(labels[seq_len(h$n)], s$N)
      expect_equal(
        calculate_h0(df, recall_target = h$recall_target),
        h$p,
        tolerance = 1e-9,
        label = paste(s$name, h$n, h$recall_target)
      )
    }
  }
})

test_that("calculate_h0 matches buscarpy on runs of irrelevant records", {
  for (r in spec$irrelevant_run) {
    labels <- c(rep(1, r$relevant), rep(0, r$run))
    N <- r$N - r$screened + r$relevant + r$run
    expect_equal(
      calculate_h0(screened_df(labels, N), recall_target = r$recall_target),
      r$p,
      tolerance = 1e-9,
      label = paste(r$N, r$screened, r$relevant, r$run, r$recall_target)
    )
  }
})

test_that("irrelevant_run_h0 and adjusted_run_h0 match buscarpy", {
  for (r in spec$irrelevant_run) {
    label <- paste(r$N, r$screened, r$relevant, r$run, r$recall_target)
    args <- list(r$N, r$screened, r$relevant, r$run, r$recall_target)
    expect_equal(
      do.call(irrelevant_run_h0, args),
      r$p,
      tolerance = 1e-9,
      label = label
    )
    expect_equal(
      do.call(adjusted_run_h0, args),
      r$p_adjusted,
      tolerance = 1e-9,
      label = label
    )
  }
})

test_that("the speed-ups match buscarpy", {
  for (s in spec$speedup) {
    label <- paste(s$relevant, s$recall_target, s$confidence_level)
    args <- list(s$relevant, s$recall_target, s$confidence_level)
    expect_equal(
      do.call(irrelevant_run_speedup, args),
      s$irrelevant_run,
      tolerance = 1e-9,
      label = label
    )
    expect_equal(
      do.call(calculate_h0_speedup, args),
      s$calculate_h0,
      tolerance = 1e-9,
      label = label
    )
  }
})

test_that("the run functions handle edge cases and reject invalid arguments", {
  expect_equal(irrelevant_run_h0(500, 100, 10, 0), 1)
  expect_equal(adjusted_run_h0(100, 99, 10, 0, 0.5), 0)
  expect_error(irrelevant_run_h0(100, 50, 10, 41))
  expect_error(irrelevant_run_h0(100, 101, 10, 5))
  expect_error(adjusted_run_h0(100, 50, 10, 5, 0))
  expect_error(irrelevant_run_speedup(-1))
  expect_error(irrelevant_run_speedup(10, 0.95, 1))
})
