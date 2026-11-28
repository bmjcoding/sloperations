"""Local fake GitHub and Bitbucket Data Center REST hosts for the prctl suite.

Each Fake serves one host kind on 127.0.0.1 from the JSON fixtures, which follow the hosts'
documented response shapes. Pages are forced small so pagination always runs. Every request is
recorded with its Authorization header, so tests can prove where a token went.
"""

import copy
import http.server
import json
import os
import re
import threading
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
USERS = {"tok-SECRET-author-9f3e": {"id": 100, "login": "pr-author"},
         "tok-SECRET-attacker-77aa": {"id": 666, "login": "intruder"}}


def fixture(kind, name):
    with open(os.path.join(HERE, "fixtures", kind, name + ".json")) as f:
        return json.load(f)


class Fake:
    def __init__(self, kind):
        self.kind, self.page_size, self.requests, self.hooks = kind, 2, [], {}
        self.next_id, self.pr_reads = 9000, 0
        if kind == "github":
            self.pr = fixture("github", "pull")
            self.lists = {n: fixture("github", n) for n in
                          ("check-runs", "statuses", "issue-comments", "review-comments", "reviews")}
        else:
            self.pr = fixture("bitbucket", "pull-request")
            self.activities = fixture("bitbucket", "activities")
            self.builds = fixture("bitbucket", "builds")
            self.repo_builds = {b["key"]: b for b in self.builds}
            self.blockers = [{"id": 24, "state": "OPEN", "severity": "BLOCKER", "text": "Add a regression test first.",
                              "parent": {"id": 21}}, {"id": 25, "state": "RESOLVED", "severity": "BLOCKER", "text": "Done."}]
            self.merge = fixture("bitbucket", "merge")
            self.diff = fixture("bitbucket", "diff")
        fake = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                fake.handle(self, "GET")

            def do_POST(self):
                fake.handle(self, "POST")

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.handle_error = lambda *args: None  # dropped connections are deliberate
        self.origin = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, args=(0.05,), daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()

    def posts(self):
        return [r for r in self.requests if r[0] == "POST"]

    # -- plumbing ---------------------------------------------------------

    def handle(self, h, method):
        url = urllib.parse.urlsplit(h.path)
        query = dict(urllib.parse.parse_qsl(url.query))
        length = int(h.headers.get("Content-Length") or 0)
        body = json.loads(h.rfile.read(length)) if length else None
        auth = h.headers.get("Authorization")
        self.requests.append((method, url.path, auth, query))
        for (m, prefix), (status, headers, *data) in self.hooks.get("status", {}).items():
            if m == method and url.path.startswith(prefix):
                return self.send(h, status, data[0] if data else {"message": "injected"}, headers)
        token = (auth or "").removeprefix("Bearer ")
        if token not in USERS:
            return self.send(h, 401, {"message": "Bad credentials"})
        user = USERS[token]
        try:
            route = self.github if self.kind == "github" else self.bitbucket
            route(h, method, url.path, query, body, user)
        except LookupError:
            self.send(h, 404, {"message": "Not Found"})

    def send(self, h, status, data, headers=None):
        raw = data if isinstance(data, bytes) else json.dumps(data).encode()
        h.send_response(status)
        for k, v in {"Content-Type": "application/json", **(headers or {})}.items():
            h.send_header(k, v)
        h.send_header("Content-Length", str(len(raw)))
        h.end_headers()
        h.wfile.write(raw)

    def drop(self, h):
        h.close_connection = True
        h.connection.shutdown(2)

    def write(self, h, store, created):
        """Store a created comment unless the POST is dropped first, then answer it.

        drop_post closes the connection with no answer; post_reply answers 201 with raw bytes instead of
        the comment. Either one set to "before" skips storing it."""
        mode, raw = self.hooks.get("drop_post"), self.hooks.get("post_reply")
        if "before" not in (mode, raw and raw[0]):
            store()
        if fn := self.hooks.get("on_post"):
            fn()
        if mode:
            return self.drop(h)
        self.send(h, 201, raw[1] if raw else created)

    def new_id(self):
        self.next_id += 1
        return self.next_id

    def read_pr(self):
        self.pr_reads += 1
        move = self.hooks.get("move_head_after")
        if move and self.pr_reads > move:
            key = ("head", "sha") if self.kind == "github" else ("fromRef", "latestCommit")
            self.pr[key[0]][key[1]] = "0000000000000000000000000000000000000bad"
        if fn := self.hooks.get("on_pr_read"):
            fn(self.pr_reads, self.pr)
        return copy.deepcopy(self.pr)

    # -- GitHub -----------------------------------------------------------

    def gh_page(self, h, path, items, query, wrap=None):
        page = int(query.get("page", "1"))
        chunk = items[(page - 1) * self.page_size: page * self.page_size]
        headers = {}
        if page * self.page_size < len(items):
            headers["Link"] = f'<{self.origin}{path}?per_page=100&page={page + 1}>; rel="next"'
        if "link_override" in self.hooks:
            headers["Link"] = f'<{self.hooks["link_override"]}>; rel="next"'
        self.send(h, 200, {"total_count": len(items), wrap: chunk} if wrap else chunk, headers)

    def github(self, h, method, path, query, body, user):
        m = re.fullmatch(r"/api/v3(/.*)", path)
        if not m:
            raise LookupError
        p, R = m[1], "/repos/octo/widgets"
        if "redirect" in self.hooks and p == self.hooks["redirect"][0]:
            return self.send(h, 302, {}, {"Location": self.hooks["redirect"][1]})
        if method == "GET" and p == "/user":
            return self.send(h, 200, {"login": user["login"], "id": user["id"], "type": "User"})
        if method == "GET" and p == f"{R}/pulls/1":
            return self.send(h, 200, self.read_pr())
        lists = {f"{R}/issues/1/comments": "issue-comments", f"{R}/pulls/1/comments": "review-comments",
                 f"{R}/pulls/1/reviews": "reviews"}
        head = self.pr["head"]["sha"]
        if method == "GET" and p in lists:
            return self.gh_page(h, path, self.lists[lists[p]], query)
        if method == "GET" and p == f"{R}/commits/{head}/check-runs":
            return self.gh_page(h, path, self.lists["check-runs"], query, "check_runs")
        if method == "GET" and p == f"{R}/commits/{head}/statuses":
            return self.gh_page(h, path, self.lists["statuses"], query)
        if method == "POST" and p == f"{R}/issues/1/comments":
            return self.gh_create(h, "issue-comments", body, user, {})
        if method == "POST" and p == f"{R}/pulls/1/comments":
            if body.get("commit_id") != head or (body.get("path"), body.get("line")) != ("src/submit.ts", 12):
                return self.send(h, 422, {"message": "Validation Failed"})
            return self.gh_create(h, "review-comments", body, user, {"path": body["path"], "line": body["line"]})
        r = re.fullmatch(rf"{R}/pulls/1/comments/(\d+)/replies", p)
        if method == "POST" and r:
            parent = [c for c in self.lists["review-comments"] if c["id"] == int(r[1])]
            if not parent or parent[0].get("in_reply_to_id"):
                return self.send(h, 404, {"message": "Not Found"})
            return self.gh_create(h, "review-comments", body, user, {"in_reply_to_id": int(r[1])})
        raise LookupError

    def gh_create(self, h, name, body, user, extra):
        cid = self.new_id()
        c = {"id": cid, "user": {"login": user["login"], "id": user["id"], "type": "User"},
             "body": body["body"], "html_url": f"{self.origin}/octo/widgets/pull/1#c{cid}",
             "created_at": "2026-11-28T00:00:00Z", "updated_at": "2026-11-28T00:00:00Z", **extra}
        self.write(h, lambda: self.lists[name].append(c), c)

    # -- Bitbucket Data Center --------------------------------------------

    def bb_page(self, h, items, query):
        start, limit = int(query.get("start", "0")), min(int(query.get("limit", "25")), self.page_size)
        chunk = items[start:start + limit]
        last = start + limit >= len(items)
        page = {"size": len(chunk), "limit": limit, "start": start, "isLastPage": last, "values": chunk}
        if not last:
            page["nextPageStart"] = start + limit
        self.send(h, 200, page)

    def bitbucket(self, h, method, path, query, body, user):
        P = "/bb/rest/api/latest/projects/DEMO/repos/job-runner/pull-requests/7"
        head = self.pr["fromRef"]["latestCommit"]
        if method == "GET" and path == P:
            return self.send(h, 200, self.read_pr(), {"X-AUSERID": str(user["id"]),
                                                     "X-AUSERNAME": user["login"]})
        if method == "GET" and path == P + "/activities":
            return self.bb_page(h, self.activities, query)
        if method == "GET" and path == f"/bb/rest/build-status/latest/commits/{head}":
            return self.bb_page(h, self.builds, query)
        if method == "GET" and path == f"/bb/rest/api/latest/projects/DEMO/repos/job-runner/commits/{head}/builds":
            return self.send(h, 200, self.repo_builds[query["key"]])
        if method == "GET" and path == P + "/blocker-comments":
            return self.bb_page(h, self.blockers, query)
        if method == "GET" and path == P + "/merge":
            return self.send(h, 200, self.merge)
        if method == "GET" and path == P + "/diff/src/submit.ts":
            if self.hooks.get("move_head_on_diff"):  # the head moves while the diff is read
                self.pr["fromRef"]["latestCommit"] = "0000000000000000000000000000000000000bad"
            if fn := self.hooks.get("diff_fn"):
                return self.send(h, 200, fn(query))
            return self.send(h, 200, {**self.diff, **self.hooks.get("diff_override", {})})
        if method == "POST" and path == P + "/comments":
            return self.bb_create(h, body, user)
        raise LookupError

    def bb_create(self, h, body, user):
        cid = self.new_id()
        c = {"id": cid, "version": 0, "text": body["text"], "author": {"id": user["id"], "name": user["login"]},
             "severity": "NORMAL", "state": "OPEN", "comments": []}
        if "anchor" in body:
            a = body["anchor"]
            if a.get("lineType") not in ("ADDED", "CONTEXT", "REMOVED") or a.get("fileType") not in ("FROM", "TO") \
                    or self.hooks.get("reject_anchor"):
                return self.send(h, 400, {"errors": [{"message": "invalid anchor"}]})
            c["anchor"] = {**a, "diffType": "EFFECTIVE", "orphaned": False}
        parent = None
        if "parent" in body:
            found = [c2 for c2 in self.all_comments() if c2["id"] == body["parent"]["id"]]
            if not found:
                return self.send(h, 404, {"errors": [{"message": "no such comment"}]})
            parent = found[0]

        def store():
            if parent is not None:
                parent["comments"].append(c)
            self.activities.insert(0, {"id": self.new_id(), "action": "COMMENTED", "commentAction": "ADDED",
                                       "user": c["author"], "comment": c})
        self.write(h, store, c)

    def all_comments(self):
        out = []

        def walk(c):
            out.append(c)
            for r in c.get("comments", []):
                walk(r)
        for a in self.activities:
            if a.get("comment"):
                walk(a["comment"])
        return out
