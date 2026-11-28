"""Fault probes: break one guarded line of prctl.py and prove the tests that cover it fail.

Each probe copies prctl.py into a temporary folder, replaces one exact snippet, and runs the named
tests against the copy through PRCTL_UNDER_TEST. The named tests must first pass on the real file,
and on the copy they must fail by assertion, not by an import or discovery error.
"""

import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "..", "..", "..", "skills", "diff-review", "scripts", "prctl.py")
GW, GS, BW, BS, TB = "GitHubWrites", "GitHubState", "BitbucketWrites", "BitbucketState", "TokenBoundary"

PROBES = {  # name: (exact snippet, replacement, tests that must fail)
    "snapshot guard": ("    if snapshot_of(pr) != snapshot_of(exp):\n", "    if False:\n",
                       [f"{GW}.test_guard_refuses_stale_snapshot", f"{BW}.test_guard_refuses_stale_snapshot"]),
    "open-state guard": ('    if pr["state"] != "open":\n', "    if False:\n", [f"{GW}.test_closed_pr_refuses_writes"]),
    "same-origin check": ("        if origin(url) != self.origin:\n", "        if False:\n",
                          [f"{TB}.test_foreign_link_never_followed"]),
    "no redirect handler": ("urllib.request.OpenerDirector()", "urllib.request.build_opener()",
                            [f"{TB}.test_redirect_refused"]),
    "https only": ('        if not (scheme == "https" or (scheme == "http" and loopback(host))):\n', "        if False:\n",
                   [f"{TB}.test_plain_http_to_a_remote_host_is_refused"]),
    "publisher check on markers": ('c["actor_id"] is not None and c["actor_id"] == me and m and m[1] == k', "m and m[1] == k",
                                   [f"{GW}.test_forged_marker_from_other_actor_is_ignored",
                                    f"{BW}.test_forged_marker_from_other_actor_is_ignored"]),
    "existing receipt": ('    if found:\n        return {"status": "existing"', '    if False:\n        return {"status": "existing"',
                         [f"{GW}.test_repost_returns_existing", f"{BW}.test_comment_then_existing"]),
    "reconcile instead of re-post": ("            found = find(host.comments())\n",
                                     "            found = (host.post(parent, text, mode, anchor), None)[1]\n",
                                     [f"{GW}.test_lost_post_is_exit_6_without_retry",
                                      f"{GW}.test_ambiguous_post_reconciles_to_created"]),
    "payload digest check": ("                if m[2] != d:\n", "                if False:\n",
                             [f"{GW}.test_key_reused_with_new_body_is_exit_2"]),
    "canonical digest": ("json.dumps(parts, sort_keys=True)", "json.dumps(parts)",
                         ["GitHubShapes.test_reordered_anchor_is_the_same_write"]),
    "GitHub pagination": ("            url = m[1]\n", "            return\n", [f"{GS}.test_pagination_reads_every_page"]),
    "Bitbucket pagination": ('            if data["isLastPage"]:\n', "            if True:\n",
                             [f"{BS}.test_pagination_reads_every_page"]),
    "read snapshot re-check": ('        raise Fail(3, "snapshot_changed", "the PR moved while it was read; read it again")\n',
                               "        pass\n", [f"{GS}.test_head_moving_during_the_read_is_exit_3"]),
    "marker refused in bodies": ("len(body) <= 60000 or MARK.search(body):", "len(body) <= 60000:",
                                 [f"{GW}.test_body_carrying_a_marker_is_refused"]),
    "token stays out of output": ('.get(status, "not_found"), f"HTTP {status} on {what}")',
                                  '.get(status, "not_found"), f"HTTP {status} on {what} {self.token}")',
                                  [f"{GS}.test_bad_token_is_exit_4"]),
    "token syntax check": ('        if not self.token.isascii() or any(c <= " " or c == "\\x7f" for c in self.token):\n',
                           "        if False:\n", ["CredentialHygiene.test_bad_tokens_and_urls_never_reach_the_wire"]),
    "URL userinfo refused": ("    if p.username is not None or p.password is not None:\n", "    if False:\n",
                             ["CredentialHygiene.test_bad_tokens_and_urls_never_reach_the_wire"]),
    "token refused in bodies": ('    if host.c.token in req["body"]:\n', "    if False:\n",
                                ["CredentialHygiene.test_body_holding_the_token_is_refused"]),
    "anchor bound before the guard": (
        '    anchor = host.anchor(req["anchor"], exp) if mode == "inline" else None\n    pr = host.pr()\n',
        '    pr = host.pr()\n    anchor = host.anchor(req["anchor"], exp) if mode == "inline" else None\n',
        ["BitbucketShapes.test_inline_anchor_is_bound_before_the_guard"]),
    "stale diff refused": ('        if d.get("toHash") and d["toHash"] != exp["head"]:\n', "        if False:\n",
                           ["BitbucketShapes.test_inline_anchor_is_bound_before_the_guard"]),
    "receipt id validation": ('    if isinstance(c, dict) and type(c.get("id")) is int and c["id"] > 0:\n', "    if True:\n",
                              ["ReceiptIds.test_github", "ReceiptIds.test_bitbucket"]),
    "snapshot metadata re-check": ('    if (host.pr(), getattr(host, "gate", None)) != before:\n',
                                   "    if snapshot_of(host.pr()) != snapshot_of(pr):\n",
                                   ["GitHubShapes.test_snapshot_rechecks_pr_metadata"]),
    "bitbucket foreign build filter": ('b.get("projectKey") in (None, tp) and b.get("repositorySlug") in (None, tr)', "True",
                                       ["BitbucketShapes.test_required_builds_come_from_the_repository"]),
    "replies of an older copy": ('            for reply in c.get("comments") or []:', '            for reply in best.get("comments") or []:',
                                 ["BitbucketShapes.test_newer_parent_keeps_replies_from_older_copies"]),
    "HTTP date before reset": ("    try:  # an HTTP date takes precedence over X-RateLimit-Reset\n",
                               '    if headers.get("X-RateLimit-Remaining") == "0" and reset.isdigit():\n'
                               "        return max(0, int(reset) - int(time.time()))\n    try:\n",
                               ["GitHubShapes.test_secondary_and_dated_rate_limits"]),
    "rename refetch": ('            if not src and (s := bpath(diff.get("source"))) and s != a["path"]:', "            if False:",
                       ["BitbucketShapes.test_renamed_file_and_rejected_anchor"]),
}


def run(tests, source):
    return subprocess.run([sys.executable, "-B", "-m", "unittest", *[f"test_prctl.{t}" for t in tests]], cwd=HERE,
                          capture_output=True, text=True, timeout=600, env={**os.environ, "PRCTL_UNDER_TEST": source})


class FaultProbes(unittest.TestCase):
    def test_probe_tests_pass_unmodified(self):
        p = run(sorted({t for _, _, tests in PROBES.values() for t in tests}), os.path.abspath(SOURCE))
        self.assertEqual(p.returncode, 0, p.stderr[-800:])
        self.assertIn("Ran ", p.stderr)
        self.assertIn("\nOK", p.stderr)

    def test_each_probe_breaks_its_tests(self):
        with open(SOURCE) as f:
            original = f.read()
        for name, (old, new, tests) in PROBES.items():
            with self.subTest(probe=name), tempfile.TemporaryDirectory(prefix="prctl-probe-") as folder:
                self.assertEqual(original.count(old), 1, f"probe snippet must match once: {old!r}")
                mutant = os.path.join(folder, "prctl.py")
                with open(mutant, "w") as f:
                    f.write(original.replace(old, new))
                for test in tests:
                    p = run([test], mutant)
                    self.assertNotEqual(p.returncode, 0, f"{name}: {test} still passed")
                    self.assertNotIn("Ran 0 tests", p.stderr)
                    self.assertIn("FAILED (failures=", p.stderr, f"{name}: {test} failed without an assertion\n"
                                  f"{p.stderr[-600:]}")


if __name__ == "__main__":
    unittest.main()
