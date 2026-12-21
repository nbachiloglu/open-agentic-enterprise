# Module: machine learning and data science
Checklists behind it: REFORMS (ML-based science), Google's Rules of ML.

## Reproducibility
- Set and log seeds (Python, NumPy, framework, data loaders); note nondeterministic GPU ops.
- Pin the environment (lockfile, conda export or container). Each run logs package
  versions, hardware and the git commit.
- Version data (DVC, hashes or snapshot IDs); every result names its data version.
- Hyperparameters in config files (YAML/Hydra), not code; each run logs its config.

## Data
- Split before preprocessing, feature selection or EDA-driven decisions. Fit transforms on
  the training split only (pipelines).
- Time series: split by time; no feature may use future information. Grouped data
  (users, patients): split by group. Check for duplicates across splits.
- Tune on validation; touch the test set once, at the end.
- No datasets or weights in git. Document each source: origin, license, collection date,
  known biases. Check the license of every dataset and pretrained model you use.

## Experiments
- Before a run, log hypothesis, change, metric and expected effect (MLflow, W&B or
  `EXPERIMENTS.md`); after it, the result, failures included. Never overwrite or delete past runs.
- Estimate compute cost before long runs; going over the PROJECT.md budget is a gate.

## Metrics
- Fix the primary metric and success threshold before running, fitted to the problem
  (imbalanced classes: PR-AUC or F1, not accuracy).
- Always compare against a simple baseline (majority class, linear model, last value).
- Report variance across seeds or folds; no single-run claims, no cherry-picked seeds.
- Evaluate on slices (subgroups, rare classes) to find failure modes.

## Code and deployment
- Notebooks are for exploration; reusable logic goes in tested modules. Notebooks run top
  to bottom after a restart before commit; strip outputs (nbstripout).
- Assert shapes and dtypes at function boundaries.
- Training and serving share the same feature code (no training-serving skew).
- Save artifacts with metadata (metrics, data version, commit); write a model card for
  anything that ships. In production, monitor input drift and live performance, with a
  defined retraining or rollback trigger.
