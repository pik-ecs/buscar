"""
Calculate stopping criteria
===========================

"""

# %%
# Introduction
# ------------------------
#
# When we do machine learning-prioritised screening in a systematic review, we
# can only save work if we have a method for deciding when to stop.
# Several methods have been suggested, but those which rely on rules of thumb
# (like stopping after N consecutive irrelevant records) are not supported by either
# theory or empirical evaluations. A particular value of N may work well in one
# review, but do badly in another. The right value depends on the size of the dataset,
# the prevalence of relevant documents, the effectiveness of the machine learning
# algorithm, and a bit of luck. Moreover, using such a criterion does not allow
# us to say anything about our expected recall, nor our confidence in achieving it.
# In `Callaghan and Müller-Hansen, 2020 <https://doi.org/10.1186/s13643-020-01521-4>`_
# we offered a theoretically well motivated stopping
# criteria, which we demonstrated was safe to use. It allows you to communicate
# your confidence in achieving any arbitrary recall target. This package aims to
# make this stopping criteria easy to use for python users.

# %%
# Data
# ------------------------
#
# Lets initialise some test data. The `generate_dataset` function takes a number
# of documents, as well as the  the prevalence of relevant documents, or uses
# default values, and simulates a prioritised screening-like
# process, where we sample documents,
# where we are `bias` times more likely to select a random
# relevant document than a random irrelevant document.
# It returns a sequence of 1s (relevant) and 0s (irrelevant)
# in the order in which they were screened.
#
# The plots in this example need matplotlib,
# which ``pip install "buscarpy[plot]"`` or ``uv add "buscarpy[plot]"`` installs.

import matplotlib.pyplot as plt

from buscarpy import generate_dataset

labels = generate_dataset(random_seed=12345)
N = len(labels)

fig, ax = plt.subplots()
ax.plot(labels.cumsum())

# %%
# When is it safe to stop?
# ------------------------
#
# Let's imagine we've seen just the first 10,000 documents.
# We can use our stopping criteria to calculate a p score
# for a null hypothesis that we have missed so many documents
# that we have not achieved our recall target.
#
# If the p score is low, then we can reject that null hypothesis and stop safely.
# The lower the score, the more confident we can be about doing this. The p score
# is given by calculating the probability of observing the previous sequence
# of relevant and irrelevant documents, if there were enough remaining relevant
# documents to mean that our recall target had not been achieved.
#
# For example, if we have seen 95 relevant documents,
# and our recall target is 95%,
# then there would have to be at least 6 relevant documents
# remaining for us to have missed our target.
# If we have just observed a sequence of 100 irrelevant
# document in a row, we ask how likely it would be to observe that by random sampling,
# if there were 6 relevant documents remaining.
#
# We can calculate this using the buscarpy package, by passing a list of 1s and 0s
# to our `calculate_h0` function, along with the total number of documents in
# in the dataset. The list of 1s and 0s represents INCLUDE and EXCLUDE decisions
# by human screeners, and should be in the order in which the documents were
# screened


from buscarpy import calculate_h0

seen_documents = labels[:10000]

fig, ax = plt.subplots()
ax.plot(seen_documents.cumsum())
ax.set_xlim(xmax=N)

calculate_h0(seen_documents, N)

# %%
# Our p score indicates that we are not yet confident enough to stop screening.
# If we "see" an additional 2,000 documents, this will change

seen_documents = labels[:12000]

fig, ax = plt.subplots()
ax.plot(seen_documents.cumsum())
ax.set_xlim(xmax=N)

calculate_h0(seen_documents, N)

# %%
# We can now be **very confident** that we have **not missed** our recall target

# %%
# Adjusted criterion and the speed-up a stop assumes
# --------------------------------------------------
#
# A review applies the test many times,
# and each run of irrelevant documents is a further chance to stop below the target.
# With a ranking no better than random, `calculate_h0` can therefore stop
# below the target more often than the confidence level allows.
# The `adjusted criterion page <https://pik-ecs.github.io/buscar/adjusted/>`_
# explains why and how the adjusted criterion corrects it.
# `calculate_h0_speedup` gives the speed-up over random screening
# that a stop with `calculate_h0` assumes, provisionally.
# `adjusted_run_h0` tests the run of irrelevant documents since the last relevant one,
# and keeps its confidence level for any ranking at least as good as random.

from buscarpy import adjusted_run_h0, calculate_h0_speedup

relevant = int(seen_documents.sum())
run = len(seen_documents) - 1 - int(seen_documents.nonzero()[0].max())
print(calculate_h0_speedup(relevant))
print(adjusted_run_h0(N, len(seen_documents), relevant, run))

# %%
# The adjusted p is below 0.05,
# so the adjusted criterion stops at a 95% confidence level as well.

# %%
# Changing recall targets
# ------------------------
#
# We can calculate the same stopping criteria for a different **recall target**,
# simply by using the `recall_target` argument in `calculate_h0`.

calculate_h0(seen_documents, N, recall_target=0.99)

# %%
# If we increase the recall target, we become **less** confident that we
# have **not missed** our target.
#
# In many practical cases, we may not be very confident in one target, but much
# more confident in a target that is only a little smaller. The `recall_frontier`
# function calculates the p score for several different recall targets,
# helping to inform and transparently communicate our decision about the safety
# of stopping screening at any given point.

from buscarpy import recall_frontier
from buscarpy.plotting import plot_recall_frontier

frontier = recall_frontier(seen_documents, N)
plot_recall_frontier(frontier)

# %%
# Retrospective stopping criteria
# -------------------------------
#
# The package also includes a helper function to calculate the stopping criteria
# at each point on a curve that has already been seen. By default we calculate
# this after each batch of 1,000 documents. Change the `batch_size` to alter this,
# though be warned that reducing it will increase the number of calculations that
# needs to be made.

from buscarpy import retrospective_h0
from buscarpy.plotting import plot_retrospective_h0

h0 = retrospective_h0(seen_documents, N)
plot_retrospective_h0(seen_documents, h0)

# %%
# Biased urns
# ------------------------
#
# The stopping criterion of
# `Callaghan and Müller-Hansen, 2020 <https://doi.org/10.1186/s13643-020-01521-4>`_
# treats the documents screened as a random draw from those remaining;
# the section on the adjusted criterion describes what a stop assumes about the ranking.
#
# Biased urn theory offers us a more realistic set of assumptions, as it
# describes the probability distribution given a situation where we are more
# likely to select one type of item than another. We can implement this in
# buscarpy, by setting the `bias` parameter of our functions. `bias` describes
# how much more likely it is to select a relevant than a non-relevant document.
#
# However, estimating this parameter is non-trivial, and work
# on how to do this safely is currently ongoing.

h0_1 = retrospective_h0(seen_documents, N, bias=1)
h0_5 = retrospective_h0(seen_documents, N, bias=5)

fig, ax = plt.subplots()

ax.plot(seen_documents.cumsum())
ax2 = ax.twinx()
ax2.scatter(h0_1["batch_sizes"], h0_1["p"], label="Unbiased")
ax2.scatter(h0_5["batch_sizes"], h0_5["p"], label="Bias==5")
ax.set_xlabel("Documents screened")
ax.set_ylabel("Relevant documents identified")
ax2.set_ylabel("p score for H0 that recall target missed")

ax2.legend()
