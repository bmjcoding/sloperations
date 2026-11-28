# prctl tests

Behavior tests for `skills/diff-review/scripts/prctl` and `skills/watch/scripts/pr-wait`.
Each test starts two local fake hosts on `127.0.0.1` (`tests/fakehost.py`, built on
`http.server`): the configured host and an unconfigured one that must never receive a request or a
token. The fakes serve the fixtures in `tests/fixtures/`, shaped from GitHub's REST reference and
the Bitbucket Data Center 10.5 REST specification, and force small pages so pagination always runs.
Nothing contacts a real Git host. Standard library `unittest` only.

```sh
sh tooling/prctl/run-tests.sh   # every Python >= 3.14 found
cd tooling/prctl/tests && python3.14 -B -m unittest test_prctl   # one module
```

- `test_prctl.py` covers every exit code, the snapshot guard, `existing` receipts, markers forged
  by another user, lost and ambiguous writes, pagination on both hosts, untrusted bodies, redirects
  and foreign pagination links. Every run fails if a configured token appears in the output.
- `test_faults.py` first runs the named tests on the real `prctl.py`, then breaks one guarded line
  at a time in a temporary copy and checks that those tests fail by assertion.
- `test_pr_wait.py` covers waking on change and on edited comments, ignoring pending CI churn, the
  deadline before and during a read, atomic saves that fail loudly, and passing errors through.
