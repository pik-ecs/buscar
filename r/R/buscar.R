#' Calculate K for H0
#'
#' `k_h0` calculates the smallest number of relevant documents there would
#' have to be in our urn, for us to have missed a given recall target
#'
#' @export
#' @param r_al The number of relevant documents seen before drawing from the urn began
#' @param r_seen The total number of relevant documents seen.
#' @param recall_target The recall target.
#' @return k The smallest integer compatible with our null hypothesis
k_h0 <- function(r_al, r_seen, recall_target) {
  return(floor(r_seen / recall_target - r_al + 1))
}

#' Calculate h0
#'
#' Calculates a p-score for our null hypothesis h0, that we have
#' missed our recall target `recall_target`.
#'
#' @export
#' @importFrom stats phyper
#' @param df A data.frame that contains the columns `relevant` and `seen`
#' The dataframe should have as many rows as there are documents, and be
#' ordered in the order dictated by the ML prioritisation algorithm.
#' relevant should contain 1s and 0s for relevant and irrelevant documents,
#' and NAs for documents that have not yet been screened. Seen should contain
#' 1s where documents have been screened by a human, and 0s where documents
#' have not yet been screened
#' @param recall_target The recall target (default=0.95). Must be between 0 and 1
#' @param bias a number which represents our estimate of how much more likely we
#' were to select a random relevant document than a random irrelevant
#' document. The higher this is, the better we think the machine learning went.
#' @param seen_docs an integer which overrides the seen column, telling us
#' how many of the first documents have been screened
#' @return p, a p-score for our null hypothesis. We can reject the null
#' hypothesis (and stop screening) if p is below 1 - our confidence level.
#' p is 0 when too few documents remain unscreened to hold the relevant
#' documents the null hypothesis says were missed.
#' @examples
#' N <- 60000 # number of documents
#' prevalence <- 0.01 # prevalence of relevant documents
#' r <- N*0.01 # number of relevant documents
#' bias <- 10
#' docs <- rep(0,N)
#' docs[1:r] <- 1
#' weights = rep(1,N)
#' weights[1:r] <- bias
#' set.seed(2023)
#' docs <- sample(
#'   docs, prob=weights, replace=FALSE
#' )
#' df <- data.frame(relevant=docs)
#' df$seen <- 0
#' df$seen[1:1000] <- 1
#' calculate_h0(df)
calculate_h0 <- function(
  df,
  recall_target = 0.95,
  bias = 1,
  seen_docs = NULL
) {
  # Check dataframe in structured properly
  if (!"relevant" %in% colnames(df)) {
    stop("Dataframe must contain a column named 'relevant'")
  }
  if (!"seen" %in% colnames(df)) {
    stop("Dataframe must contain a column named 'seen'")
  }

  N <- nrow(df)
  if (is.null(seen_docs)) {
    docs <- df[df$seen == 1, "relevant"]
  } else {
    docs <- df$relevant[1:seen_docs]
  }

  if (length(docs) == 0) {
    stop("Dataframe must contain more than zero screened documents")
  }

  for (val in unique(docs)) {
    if (!val %in% c(1, 0)) {
      stop(paste0("screened docs can only contain values 1 and 0, found ", val))
    }
  }

  r_seen <- sum(docs)
  n_vec <- seq_along(docs)
  k_vec <- cumsum(rev(docs))
  r_al_vec <- r_seen - k_vec
  k_hat_vec <- vapply(
    r_al_vec,
    k_h0,
    numeric(1),
    recall_target = recall_target,
    r_seen = r_seen
  )
  red_ball_vec <- N - (length(docs) - n_vec) - k_hat_vec
  if (any(red_ball_vec < 0)) {
    return(0)
  }
  if (bias == 1) {
    p_vec <- phyper(k_vec, k_hat_vec, red_ball_vec, n_vec)
  } else {
    odds <- rep(bias, length(docs))
    p_vec <- mapply(
      BiasedUrn::pWNCHypergeo,
      k_vec,
      k_hat_vec,
      red_ball_vec,
      n_vec,
      odds
    )
  }
  n <- which.min(p_vec)
  return(p_vec[n])
}

#' Calculate recall frontier
#'
#' Calculates p scores across different recall targets
#' @export
#' @inheritParams calculate_h0
#' @importFrom graphics plot
#' @param plot Boolean describing whether to plot a graph (default=TRUE).
#' @returns A dataframe with a column `p` showing the p score for h0 calculated
#' given each recall target `target`
#' @examples
#' N <- 60000 # number of documents
#' prevalence <- 0.01 # prevalence of relevant documents
#' r <- N*0.01 # number of relevant documents
#' bias <- 10
#' docs <- rep(0,N)
#' docs[1:r] <- 1
#' weights = rep(1,N)
#' weights[1:r] <- bias
#' set.seed(2023)
#' docs <- sample(
#'   docs, prob=weights, replace=FALSE
#' )
#' df <- data.frame(relevant=docs)
#' df$seen <- 0
#' df$seen[1:20000] <- 1
#' recall_df <- recall_frontier(df)
recall_frontier <- function(df, bias = 1, plot = TRUE) {
  recall_targets <- seq(0.01, 0.99, 0.005)
  p <- sapply(recall_targets, calculate_h0, df = df, bias = bias)
  recall_df <- data.frame(target = recall_targets, p = p)
  if (plot) {
    plot_recall_df <- recall_df[recall_df$p > 0.001, ]
    plot(
      plot_recall_df$target,
      plot_recall_df$p,
      type = 'b',
      main = 'p score for H0 across recall targets',
      xlab = 'Recall target',
      ylab = 'p score',
      pch = 21
    )
  }
  return(recall_df)
}

#' Calculate retrospective H0
#'
#' Calculates p scores for our null hypothesis H0, every `batch_size` documents
#' of the documents we have already screened, and plot a graph these p scores,
#' alongside the curve showing the number of relevant documents identified.
#' @export
#' @inheritParams calculate_h0
#' @param batch_size The p score will calculated every `batch_size` documents.
#' Smaller batches will result in greater granularity but larger computation
#' time (default=1000).
#' @importFrom graphics mtext par plot
#' @param plot Boolean describing whether to plot a graph (default=TRUE).
#' @returns A dataframe with a column `p` showing the p score for h0 calculated
#' at number of screened documents in column `seen`
#' @examples
#' N <- 60000 # number of documents
#' prevalence <- 0.01 # prevalence of relevant documents
#' r <- N*0.01 # number of relevant documents
#' bias <- 10
#' docs <- rep(0,N)
#' docs[1:r] <- 1
#' weights = rep(1,N)
#' weights[1:r] <- bias
#' set.seed(2023)
#' docs <- sample(
#'   docs, prob=weights, replace=FALSE
#' )
#' df <- data.frame(relevant=docs)
#' df$seen <- 0
#' df$seen[1:30000] <- 1
#' h0_df <- retrospective_h0(df)
retrospective_h0 <- function(
  df,
  recall_target = 0.95,
  bias = 1,
  batch_size = 1000,
  plot = TRUE
) {
  n_seen <- nrow(df[df$seen == 1, ])
  batches <- seq(batch_size, n_seen, batch_size)
  p <- sapply(
    batches,
    calculate_h0,
    df = df,
    recall_target = recall_target,
    bias = bias
  )
  h0_df <- data.frame(seen = batches, p = p)
  if (plot) {
    par(mfrow = c(2, 1))
    par(oma = c(4, 0, 0, 0))
    par(mar = c(2, 2, 1, 1))
    par(
      tck = -0.02 # Reduce tick length
    )
    plot(
      cumsum(df[df$seen == 1, "relevant"]),
      type = 'l',
      main = "Relevant documents identified",
      xlab = "",
      ylab = "Relevant  documents seen",
      xlim = c(0, nrow(df))
    )
    plot(
      h0_df$seen,
      h0_df$p,
      main = 'p score for H0',
      type = 'b',
      ylab = 'p H0',
      xlab = 'Documents seen',
      xlim = c(0, nrow(df))
    )
    mtext('Documents screened', side = 1, outer = TRUE, line = 2)
  }
  return(h0_df)
}

#' Multiplier for the full criterion's speed-up
#'
#' The multiplier on `irrelevant_run_speedup()` that gives the speed-up over
#' random screening that `calculate_h0()` assumes. Provisional: the largest
#' value computed for target recalls and confidence levels of 90\%, 95\% and 99\%,
#' in reviews with up to 300 relevant records.
#' @export
CALCULATE_H0_MULTIPLIER <- 1.14

# Fewest relevant documents left unfound that would put recall below the target
missed_under_h0 <- function(relevant, recall_target) {
  floor(relevant / recall_target + 1 - relevant)
}

check_share <- function(name, value, upper_included) {
  if (!(value > 0 && (value < 1 || (upper_included && value == 1)))) {
    stop(
      name,
      " must be in (0, 1",
      if (upper_included) "]" else ")",
      "; got ",
      value
    )
  }
}

check_count <- function(name, value, low, high) {
  if (value != round(value) || value < low || value > high) {
    stop(name, " must be an integer from ", low, " to ", high, "; got ", value)
  }
}

#' Gap test
#'
#' Calculates p for h0 with the gap test, from the run of irrelevant documents
#' screened since the last relevant one, as the buscar web calculator does.
#' It is the term of `calculate_h0()` for the urn holding the run, so its p is
#' never below that of `calculate_h0()`.
#'
#' @export
#' @importFrom stats phyper
#' @param N The total number of documents, including those not yet screened.
#' @param screened The number of documents screened so far.
#' @param relevant The number of relevant documents found so far.
#' @param run The number of irrelevant documents screened since the last
#' relevant one.
#' @param recall_target The recall target (default=0.95).
#' @return p, which is 0 when too few documents are unscreened or in the run
#' to hold the relevant documents h0 says were missed.
#' @examples
#' irrelevant_run_h0(2000, 1400, 60, 1017)
irrelevant_run_h0 <- function(
  N,
  screened,
  relevant,
  run,
  recall_target = 0.95
) {
  check_share("recall_target", recall_target, upper_included = TRUE)
  check_count("N", N, 1, Inf)
  check_count("screened", screened, 0, N)
  check_count("relevant", relevant, 0, screened)
  check_count("run", run, 0, screened - relevant)
  k_hat <- missed_under_h0(relevant, recall_target)
  population <- N - screened + run
  if (k_hat > population) {
    return(0)
  }
  phyper(0, k_hat, population - k_hat, run)
}

#' Adjusted criterion
#'
#' Calculates the adjusted criterion's p, p / (1 - p^(1/K)) capped at 1, with
#' p from `irrelevant_run_h0()` and K the relevant documents missed under h0.
#' Screening can stop once it is below 1 - the confidence level;
#' \url{https://pik-ecs.github.io/buscar/adjusted/} explains the adjustment and the
#' condition it needs.
#'
#' @export
#' @inheritParams irrelevant_run_h0
#' @return The adjusted p.
#' @examples
#' adjusted_run_h0(2000, 1400, 60, 1017)
adjusted_run_h0 <- function(N, screened, relevant, run, recall_target = 0.95) {
  p <- irrelevant_run_h0(N, screened, relevant, run, recall_target)
  if (p == 0 || p == 1) {
    return(p)
  }
  k_hat <- missed_under_h0(relevant, recall_target)
  min(1, p / -expm1(log(p) / k_hat))
}

# The p at which adjusted_run_h0 is alpha: a in a = alpha (1 - a^(1/K))
adjusted_threshold <- function(k_hat, alpha) {
  # Bisection on x = log a, where e^x - alpha (1 - e^(x/K)) rises from -alpha
  # to above 0 at log alpha.
  lo <- log(alpha) - 745
  hi <- log(alpha)
  for (i in seq_len(200)) {
    mid <- (lo + hi) / 2
    if (exp(mid) + alpha * expm1(mid / k_hat) < 0) {
      lo <- mid
    } else {
      hi <- mid
    }
  }
  exp((lo + hi) / 2)
}

#' Speed-up assumed by the gap test
#'
#' Calculates the speed-up over random screening that `irrelevant_run_h0()`,
#' tested at 1 - `confidence_level`, assumes after `relevant` relevant
#' documents have been found. The test keeps its confidence level if, until
#' the target is reached, each document screened is at least this many times
#' as likely to be relevant as a document drawn at random from those not yet
#' screened. \url{https://pik-ecs.github.io/buscar/adjusted/} explains the
#' speed-up.
#'
#' @export
#' @param relevant The number of relevant documents found so far.
#' @param recall_target The recall target (default=0.95).
#' @param confidence_level The confidence level of the test (default=0.95).
#' @return The speed-up, at least 1.
#' @examples
#' irrelevant_run_speedup(100)
irrelevant_run_speedup <- function(
  relevant,
  recall_target = 0.95,
  confidence_level = 0.95
) {
  check_share("recall_target", recall_target, upper_included = TRUE)
  check_share("confidence_level", confidence_level, upper_included = FALSE)
  check_count("relevant", relevant, 0, Inf)
  alpha <- round(1 - confidence_level, 10)
  a <- adjusted_threshold(missed_under_h0(relevant, recall_target), alpha)
  max(1, log(a) / log(alpha))
}

#' Speed-up assumed by the full criterion
#'
#' Calculates the speed-up over random screening that `calculate_h0()`
#' assumes, provisionally `irrelevant_run_speedup()` times
#' `CALCULATE_H0_MULTIPLIER`.
#'
#' @export
#' @inheritParams irrelevant_run_speedup
#' @return The speed-up.
#' @examples
#' calculate_h0_speedup(100)
calculate_h0_speedup <- function(
  relevant,
  recall_target = 0.95,
  confidence_level = 0.95
) {
  CALCULATE_H0_MULTIPLIER *
    irrelevant_run_speedup(relevant, recall_target, confidence_level)
}
