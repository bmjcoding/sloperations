---
name: debugging
description: Diagnose a bug, failure, flaky behavior or slowdown from a reproduction, test ranked hypotheses, trace bad state to the code that produced it, and confirm a fix on the same inputs. Use when something is broken, throwing, failing, flaky or slow, when the user says debug or diagnose, or when a fix or a performance claim needs checking. Not for writing tests, for the recorded history behind a change, or for reviewing a change for defects (diff-review).
license: MIT. LICENSE has complete terms
---

# Debugging

Find the cause from runtime evidence before changing code; a change that "might help" is a
hypothesis, not a fix. Replace every secret in commands and output you show with `<REDACTED>`, keep
credentials in environment variables, and quote only the lines of a capture that carry the signal.
For a slowdown or a performance claim, read [references/performance.md](references/performance.md)
before changing code. Its measurement and report rules replace step 4 confirmation for a slowdown.

## 1. Reproduce

Before reading code to build a theory, get one command that you have run and that fails on the
user's exact symptom, such as the error text, wrong value or timing they reported, not a nearby
failure. Reproduce it yourself where the user saw it, in the UI, CLI or API. Ask the user to
reproduce it only when you can name what you cannot reach. Ways to build the command, roughly in
this order:

- a failing test at a seam that reaches the bug, using `test-audit` when writing it;
- an HTTP request, CLI call or headless browser script with a fixture input, checked against
  known-good output, using `test-audit`'s real-app recipe when the symptom shows only in the
  running app;
- a replay of a captured request, payload or event log through the code path;
- a throwaway script that runs the smallest part of the system that shows the bug;
- a seeded fuzz or stress loop, for output that is only sometimes wrong;
- `git bisect start <bad> <good>`, then `git bisect run <command>` (exit 0 good, 1 to 124 or 126 to
  127 bad, 125 skip) and `git bisect reset`, in a scratch checkout; or the same input through two
  versions or configurations with the outputs diffed;
- when a person must act, a script that prints each step, waits for Enter and records what they saw.

Make it fast, ideally seconds, and deterministic: pin time, seed random numbers, isolate the
filesystem and network. For a flaky bug, raise the failure rate by looping the trigger, adding load
or narrowing the timing window, and record the rate.

If you cannot build one, stop. List what you tried and ask for access to an environment that
reproduces it, a redacted artifact such as a HAR file, log or recording, or permission to add
temporary instrumentation. Do not hypothesize without a reproduction.

Then shrink it. Cut inputs, data, configuration, callers and steps one at a time, rerunning after
each cut, until removing any remaining element makes it pass.

## 2. Hypothesize and probe

- List three to five ranked hypotheses before testing any. Each states a prediction that tells it
  apart: "if X is the cause, changing Y makes it pass and changing Z makes it worse." Drop or
  sharpen one that predicts nothing. If the user is present, show them the list and keep going.
- Each probe tests one prediction and varies one thing. Pick the observation that rules out the
  most remaining hypotheses.
- Prefer a debugger or REPL, then logs at the points that separate hypotheses; never log
  everything and search. Tag every temporary log with one session-specific prefix, such as
  `[DEBUG-` plus four random hex digits.
- Revert whatever a refuted hypothesis motivated. Confirm the surviving mechanism with runtime
  evidence before you plan the fix.

## 3. Find the root cause

Ask whether the state that triggered the symptom is legitimate. If it is valid input, handle it
where the code broke. If it should never exist, a check at the symptom hides the bug, so trace the
state back to the code that produced it and fix it there. Guards, retries, swallowed errors,
clamped values and discarded state are the usual ways a bug gets hidden. Fix every instance of the
same fault. If the deciding fact took long to find, propose a cheap, always-on signal that would have
shown it, such as a log line or an assertion.

After two fixes that share one assumption, or three fixes in total, fail the same check, stop
patching. Write the assumption down in one sentence. Make an observation that would come out
differently if it were false, and look at how the failures are distributed, not only how large they
are. If the evidence contradicts it, look for what the failures share that it did not predict.

## 4. Fix and confirm

1. Write the failing regression test first, using `test-audit`, before editing production code,
   then make the smallest change the evidence supports. If no seam reaches the real bug pattern,
   report that as a finding rather than adding a shallow test.
2. With the same inputs, environment and freshly reset state before each run, reproduce the symptom
   twice on the baseline, then see the expected state twice on the patched build; step 1's runs
   count as the baseline only when inputs, environment and reset state match. The result must come
   from running code, not a compile or a passing unit test; when the symptom shows only in the
   running app, drive it with `test-audit`'s real-app recipe. Rerun the original, unshrunk
   reproduction. For a flaky bug, run the patched build enough times that the recorded failure rate
   would almost surely have shown a failure, and report both counts.
3. Report **confirmed** only when both halves hold, **not fixed** when the symptom survives the
   patch, and **inconclusive** when the baseline does not reproduce twice, the patch cannot run or
   the evidence does not show the deciding state.
4. Remove temporary logs and scripts until `git grep -n --untracked -F '<prefix>'` prints nothing.

To check one named fix or performance claim in someone else's pull request or commit, pin both
revisions and shared inputs, run each in its own checkout without touching the user's working tree,
and use the base branch or parent commit as the baseline for items 2 and 3. Do not edit or patch it.

Report what was broken, the root cause, the fix and the confirmation, with the failing and passing
output.
