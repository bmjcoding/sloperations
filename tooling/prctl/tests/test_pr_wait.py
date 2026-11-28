"""Tests for skills/watch/scripts/pr-wait, which polls prctl state against the fake hosts."""

import json
import os
import subprocess
import threading
import time
import unittest

from test_prctl import ROOT, Base

PR_WAIT = os.path.join(ROOT, "skills", "watch", "scripts", "pr-wait")


class PrWait(Base):
    def wait(self, deadline_in, state_file):
        env = {**self.env, "PR_WAIT_SECONDS": "1"}
        if os.environ.get("PRCTL_UNDER_TEST"):
            self.skipTest("pr-wait runs the real launcher")
        started = time.monotonic()
        p = subprocess.run([PR_WAIT, self.url, str(int(time.time()) + deadline_in), state_file],
                           capture_output=True, text=True, env=env, timeout=60)
        return p.returncode, p.stdout, time.monotonic() - started

    def state_file(self, content=None):
        path = os.path.join(self.home, "state.json")
        if content is not None:
            with open(path, "w") as f:
                f.write(content)
        return path

    def test_new_snapshot_returns_at_once_and_is_saved(self):
        path = self.state_file()
        code, out, _ = self.wait(30, path)
        self.assertEqual(code, 0, out)
        with open(path) as f:
            self.assertEqual(f.read(), out)
        self.assertEqual(json.loads(out)["pr"]["number"], 1)

    def test_waits_for_a_change(self):
        path = self.snapshot_file()
        comment = {"id": 777, "user": {"login": "reviewer", "id": 200}, "body": "New finding.",
                   "html_url": "https://github.com/octo/widgets/pull/1#issuecomment-777"}
        threading.Timer(2.0, lambda: self.host.lists["issue-comments"].append(comment)).start()
        code, out, took = self.wait(30, path)
        self.assertEqual(code, 0, out)
        self.assertGreater(took, 1.5)
        self.assertIn("New finding.", out)

    def test_deadline_without_change_is_exit_1(self):
        path = self.snapshot_file()
        code, out, took = self.wait(3, path)
        self.assertEqual((code, out), (1, ""))
        self.assertLess(took, 15)

    def test_prctl_failure_is_passed_through(self):
        self.env["PRCTL_GITHUB_TOKEN"] = "tok-SECRET-wrong"
        code, out, _ = self.wait(30, self.state_file())
        self.assertEqual((code, json.loads(out)["error"]["code"]), (4, "unauthorized"))
        self.assertNotIn("tok-SECRET-wrong", out)

    def snapshot_file(self):
        return self.state_file(json.dumps(self.run_prctl("state", self.url)[1]) + "\n")

    def test_expired_deadline_reads_nothing(self):
        code, out, _ = self.wait(-1, self.state_file())
        self.assertEqual((code, out, self.host.requests), (1, "", []))

    def test_slow_read_is_cut_at_the_deadline(self):
        stub = os.path.join(self.home, "slow-prctl")
        with open(stub, "w") as f:
            f.write("#!/bin/sh\nexec sleep 5\n")
        os.chmod(stub, 0o755)
        self.env["PRCTL"] = stub
        code, out, took = self.wait(1, self.state_file())
        self.assertEqual((code, out), (1, ""))
        self.assertLess(took, 2.5)

    def test_failed_save_is_exit_2_and_keeps_the_old_file(self):
        code, out, _ = self.wait(30, self.home)  # a folder where the file should be
        self.assertEqual((code, out), (2, ""))
        locked = os.path.join(self.home, "locked")
        os.mkdir(locked)
        path = os.path.join(locked, "state.json")
        with open(path, "w") as f:
            f.write('{"old": true}\n')
        os.chmod(locked, 0o500)
        self.addCleanup(os.chmod, locked, 0o700)
        code, out, _ = self.wait(30, path)
        self.assertEqual((code, out), (2, ""))
        with open(path) as f:
            self.assertEqual(f.read(), '{"old": true}\n')

    def test_pending_churn_does_not_wake(self):
        lint = self.host.lists["check-runs"][2]
        lint["status"] = "queued"
        path = self.snapshot_file()
        threading.Timer(1.0, lambda: lint.update(status="in_progress")).start()
        code, out, took = self.wait(4, path)
        self.assertEqual((code, out), (1, ""))
        self.assertGreater(took, 3)

    def test_edited_comment_wakes_and_saves(self):
        path = self.snapshot_file()
        comment = self.host.lists["issue-comments"][0]
        threading.Timer(1.0, lambda: comment.update(body="Edited claim.", updated_at="2026-11-28T09:00:00Z")).start()
        code, out, _ = self.wait(30, path)
        self.assertEqual(code, 0, out)
        self.assertIn("Edited claim.", out)
        with open(path) as f:
            self.assertEqual(f.read(), out)

    def all_green(self, runs):
        self.host.lists["check-runs"][:] = [{"id": i, "head_sha": self.expected["head"], "name": n, "status": st,
                                             "conclusion": con, "app": {"slug": "ci"}} for i, (n, st, con) in enumerate(runs)]
        self.host.lists["statuses"][:] = []

    def test_new_queued_check_does_not_wake(self):
        self.all_green([("build", "completed", "success")])
        path = self.snapshot_file()
        queued = {"id": 9, "head_sha": self.expected["head"], "name": "late", "status": "queued", "conclusion": None}
        threading.Timer(1.0, lambda: self.host.lists["check-runs"].append(queued)).start()
        self.assertEqual(self.wait(4, path)[:2], (1, ""))

    def test_partial_pass_waits_for_the_whole_set(self):
        self.all_green([("a", "in_progress", None), ("b", "in_progress", None)])
        path = self.snapshot_file()
        runs = self.host.lists["check-runs"]
        threading.Timer(1.0, lambda: runs[0].update(status="completed", conclusion="success")).start()
        threading.Timer(4.0, lambda: runs[1].update(status="completed", conclusion="success")).start()
        code, out, took = self.wait(30, path)
        self.assertEqual(code, 0, out)
        self.assertGreater(took, 3.5)

    def test_bare_gate_or_base_change_does_not_wake(self):
        path = self.snapshot_file()
        threading.Timer(1.0, lambda: self.host.pr.update(mergeable_state="blocked")).start()
        threading.Timer(1.5, lambda: self.host.pr["base"].update(sha="1" * 40)).start()
        self.assertEqual(self.wait(4, path)[:2], (1, ""))

    def test_source_repo_change_wakes(self):
        path = self.snapshot_file()
        threading.Timer(1.0, lambda: self.host.pr["head"].update(repo=None)).start()
        code, out, _ = self.wait(30, path)
        self.assertEqual((code, json.loads(out)["pr"]["source_repo"]), (0, None))

    def test_set_finishing_after_a_failure_wakes_once(self):
        self.all_green([("lint", "completed", "failure"), ("unit", "in_progress", None)])
        path, runs = self.snapshot_file(), self.host.lists["check-runs"]
        threading.Timer(1.0, lambda: runs[1].update(status="completed", conclusion="success")).start()
        self.assertEqual(self.wait(30, path)[0], 0)
        self.assertEqual(self.wait(3, path)[:2], (1, ""))

    def test_rerun_failing_again_wakes(self):
        self.all_green([("lint", "completed", "failure")])
        path, run = self.snapshot_file(), self.host.lists["check-runs"][0]
        threading.Timer(0.5, lambda: run.update(status="in_progress", conclusion=None)).start()
        threading.Timer(8.0, lambda: run.update(status="completed", conclusion="failure")).start()
        self.assertEqual(self.wait(30, path)[0], 0)

if __name__ == "__main__":
    unittest.main()
