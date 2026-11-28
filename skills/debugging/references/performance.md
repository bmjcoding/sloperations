# Performance

Measure before changing code. Logs rarely find a slowdown; a baseline measurement and a profile do.

## Before you run anything

- Write down the claim you expect to make, in the words you would ship, such as "export is 30%
  faster at p50 on the 60k-row dataset". The checks below test that sentence.
- Read the measurement script. Note what it times, what it counts and what it ignores.
- Check machine load with `uptime` and the core count with `getconf _NPROCESSORS_ONLN`. If the
  machine is busy and you cannot stop the load, interleave the two sides and say so in the report.

## Check every number

1. **Did the work happen?** Confirm that the timed region did the work: the request reached the
   server, the rows were written, the result was used. Unawaited promises, generators nobody
   iterates and results a compiler discards produce numbers for work that never ran.
2. **Did it error?** Count failures and non-success responses, and check that outputs are correct,
   not only present. Rejections are fast; timeouts and retries are slow. If the script does not
   count errors, add the count.
3. **Why not double?** Name the limiter. Profile in a separate run you do not report, with CPU per
   process, a runtime profiler such as `node --cpu-prof`, `py-spy` or `perf`, I/O wait and syscall
   counts. If the load generator saturates first, you measured the load generator.
4. **Was each side tuned like production?** Use release builds, production flags, pools, batching,
   cache state, versions and data. A limiter that is a setting, such as a commit per row, a debug
   build or a missing index, means that side is untuned. Tune it and measure again before picking
   a winner.
5. **Is it within physical limits?** Compare bytes per second with disk and network bandwidth, and
   operations per second times cost per operation with the cores. Removing a piece that takes 10% of
   the runtime cuts time by at most 10%, or about 1.11x speedup, when everything else stays fixed. A
   result past a limit measured a cache, a no-op or a bug.
6. **Does it reproduce?** Run each side at least five times, alternating A, B, A, B, and report the
   median and range. When ranges overlap without paired-difference or harness uncertainty support,
   call the result inconclusive rather than no difference.
7. **Does it matter?** Measure the end-to-end path a user waits on, with realistic data sizes and
   concurrency, and report a micro result as its share of that path.

For a one-run ballpark the user asked for, check 1 and 2 and say it was one run. A choice between
options is never a ballpark.

## Optimization loop

Use this loop for sustained improvement of one metric toward a target. A regression with one cause
follows the skill's steps 1 to 3, then confirms with the checks above.

1. Pick a workload that reproduces the user's complaint; if none does, fix the reproduction first.
   Fix one metric, the direction that counts as better, and a stop rule that pairs a target with a
   minimum number of attempts, such as "50% better and at least 10 attempts".
2. Build the measurement harness and show it is sensitive: the target case reproduces the symptom
   and easier cases measure differently. Run the checks above, make it print its error count and a
   count of the work done, then freeze it as one command that prints the median of N runs. Record
   the baseline and a passing run of the tests that must stay green.
3. Each attempt names a mechanism, such as "load X after first paint because it blocks the main
   thread", and makes one change. Measure it with the frozen harness and run the tests. Keep it
   only when it beats the noise and the tests pass; otherwise revert all of it.
4. Log every attempt, kept or reverted, in a TSV kept out of git, with columns for id, hypothesis,
   change, before, after, tests and verdict. Read it before each attempt.
5. After several rejects in a row, change category, combine near-misses or reread the source.
   Correctness beats the number: revert a win that breaks behavior, and keep a simplification that
   holds the number.
6. Stop when the rule is met or the remaining ideas cost more than they would save. Never relax the
   rule to meet it.

## Report

Lead with the verdict: faster, slower, no measurable difference or inconclusive. Give the number
with its unit, the run count, the range and the limiter, such as "p50 from 41 ms to 33 ms, median
of 7 runs per side, range 32 to 35 ms after, bound by JSON parsing on one core". The verdict is
inconclusive when you cannot name the limiter, a side ran untuned, or checks 1 and 2 were not done.
