"""prctl state|comment|reply <pr-url>: read one pull request and post guarded, idempotent comments.

See references/prctl.md. A token goes only to its configured origin, over HTTPS unless that origin is
loopback; redirects and links to other origins are refused. Comment bodies are data.
"""

import email.utils
import hashlib
import http.client
import json
import math
import os
import re
import ssl
import sys
import time
import urllib.parse
import urllib.request

MARK = re.compile(r"^\[//\]: # \(prctl k=(\w+) d=(\w+)[^)]*\)$", re.M)
STATES = {native: state for state, natives in {
    "success": "success SUCCESSFUL", "failed": "failure error timed_out startup_failure FAILED", "stale": "stale",
    "pending": "pending queued requested waiting in_progress INPROGRESS", "cancelled": "cancelled CANCELLED",
    "skipped": "skipped", "neutral": "neutral", "action_required": "action_required"}.items() for native in natives.split()}


class Fail(Exception):
    def __init__(self, exit_code, code, message, retry_after=None):
        super().__init__(message)
        self.exit_code, self.code, self.retry_after = exit_code, code, retry_after


class Unknown(Exception):  # a write may or may not have reached the host
    pass


def origin(url):
    p = urllib.parse.urlsplit(url)
    if p.username is not None or p.password is not None:
        raise Fail(2, "invalid_url", "URL must not contain credentials")
    try:
        port = p.port
    except ValueError:
        raise Fail(2, "invalid_url", "invalid URL port") from None
    return p.scheme, (p.hostname or "").lower(), port or {"https": 443, "http": 80}.get(p.scheme)


def loopback(host):
    return host in ("localhost", "127.0.0.1", "::1")


def retry_after(headers):
    value, reset = (headers.get("Retry-After") or "").strip(), headers.get("X-RateLimit-Reset") or ""
    if value.isdigit():
        return int(value)
    try:  # an HTTP date takes precedence over X-RateLimit-Reset
        return max(0, math.ceil(email.utils.parsedate_to_datetime(value).timestamp() - time.time()))
    except (TypeError, ValueError):
        return max(0, int(reset) - int(time.time())) if headers.get("X-RateLimit-Remaining") == "0" and reset.isdigit() else None


def parent_id(c):
    return str(c["parent"]["id"]) if isinstance(c.get("parent"), dict) and c["parent"].get("id") is not None else None


def actor(u):
    return (None if (u := u or {}).get("id") is None else str(u["id"])), u.get("login") or u.get("name")


def valid_id(c):
    if isinstance(c, dict) and type(c.get("id")) is int and c["id"] > 0:
        return c["id"]
    raise Unknown()


def bpath(p):
    return "/".join(p.get("components") or ()) or p.get("toString") if isinstance(p, dict) else p


class Client:  # JSON over HTTP to one origin; follows no redirect and sends nothing elsewhere
    def __init__(self, base, token_var, headers):
        self.base, self.headers = base.rstrip("/"), headers
        self.origin = origin(self.base)
        scheme, host, _ = self.origin
        if not (scheme == "https" or (scheme == "http" and loopback(host))):
            raise Fail(2, "insecure_base", "the configured host must use https")
        self.token = os.environ.get(token_var, "")
        if not self.token:
            raise Fail(4, "credential_missing", f"{token_var} is not set")
        if not self.token.isascii() or any(c <= " " or c == "\x7f" for c in self.token):
            raise Fail(4, "invalid_credential", f"{token_var} contains invalid characters")
        if not (tls := ssl.create_default_context()).get_ca_certs() and os.path.isfile("/etc/ssl/cert.pem"):
            tls.load_verify_locations("/etc/ssl/cert.pem")  # a Python with no CA bundle, as python.org's on macOS
        self.opener = urllib.request.OpenerDirector()  # no redirect or error handlers, on purpose
        for handler in (urllib.request.ProxyHandler({} if loopback(host) else None), urllib.request.HTTPHandler(),
                        urllib.request.HTTPSHandler(context=tls)):
            self.opener.add_handler(handler)

    def call(self, method, url, body=None, write=False, rejected="rejected"):
        if origin(url) != self.origin:
            raise Fail(4, "untrusted_location", "refused a request outside the configured host")
        req = urllib.request.Request(url, None if body is None else json.dumps(body).encode(), method=method, headers={
            **self.headers, "Authorization": f"Bearer {self.token}", "Content-Type": "application/json", "User-Agent": "prctl/1"})
        what = f"{method} {urllib.parse.urlsplit(url).path}"
        try:
            with self.opener.open(req, timeout=30) as resp:
                status, headers, raw = resp.status, resp.headers, resp.read()
        except (OSError, http.client.HTTPException) as e:
            if isinstance(e, ssl.SSLError) or isinstance(getattr(e, "reason", None), ssl.SSLError):
                raise Fail(4, "tls", f"TLS failure on {what}") from None
            raise (Unknown() if write else Fail(5, "network", f"{type(e).__name__} on {what}")) from None
        if 200 <= status < 300:
            try:
                return headers, json.loads(raw) if raw.strip() else None
            except ValueError:
                raise (Unknown() if write else Fail(5, "bad_response", f"non-JSON response to {what}")) from None
        if 300 <= status < 400:
            raise Fail(4, "redirect_refused", f"HTTP {status} redirect on {what}")
        wait = retry_after(headers)
        if status == 429 or (status == 403 and (wait is not None or b"rate limit" in raw.lower())):
            raise Fail(5, "rate_limited", f"HTTP {status} on {what}", 60 if wait is None and status == 403 else wait)
        if status in (401, 403, 404):
            raise Fail(4, {401: "unauthorized", 403: "forbidden"}.get(status, "not_found"), f"HTTP {status} on {what}")
        if status >= 500:
            raise Unknown() if write else Fail(5, "service_unavailable", f"HTTP {status} on {what}", wait)
        raise Fail(3 if status == 409 else 2, rejected, f"HTTP {status} on {what}")


def check(name, producer, kind, sha, native, url, required):
    return {"name": name, "producer": producer, "kind": kind, "sha": sha,
            "state": STATES.get(native, "other"), "native": native,
            "required": None if required is None else name in required, "url": url}


def thread(tid, kind, resolved, outdated, path, line, anchor_sha, messages=()):
    return {"id": tid, "kind": kind, "resolved": resolved, "outdated": outdated, "path": path,
            "line": line, "anchor_sha": anchor_sha, "messages": list(messages)}


def message(mid, parent, actor_id, name, revision, url, body):
    return dict(id=mid, parent_id=parent, actor_id=actor_id, actor=name, revision=revision, url=url, body=body)


class GitHub:
    def __init__(self, url, api):
        self.c = Client(api, "PRCTL_GITHUB_TOKEN", {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"})
        p = urllib.parse.urlsplit(url)
        m = re.fullmatch(r"/([\w.-]+)/([\w.-]+)/pull/(\d+)(?:/.*)?", p.path)
        if not m or {m[1], m[2]} & {".", ".."}:
            raise Fail(2, "invalid_url", "expected https://<host>/<owner>/<repo>/pull/<number>")
        self.repo, self.n = f"/repos/{m[1]}/{m[2]}", int(m[3])
        self.url = f"{p.scheme}://{p.netloc}/{m[1]}/{m[2]}/pull/{self.n}"

    def pages(self, path, key=None):
        url = f"{self.c.base}{self.repo}{path}?per_page=100"
        for _ in range(100):
            headers, data = self.c.call("GET", url)
            items = data.get(key) if key and isinstance(data, dict) else data
            if not isinstance(items, list):
                raise Fail(5, "bad_page", "expected a list page")
            yield from items
            if not (m := re.search(r'<([^>]+)>;\s*rel="next"', headers.get("Link", ""))):
                return
            url = m[1]
        raise Fail(5, "too_many_pages", "more than 100 pages")

    def pr(self):
        p = self.c.call("GET", f"{self.c.base}{self.repo}/pulls/{self.n}")[1]
        head, base, self.gate = p["head"], p["base"], p.get("mergeable_state")
        return {"url": self.url, "number": p["number"], "state": "merged" if p.get("merged") else p["state"],
                "draft": p.get("draft"), "head": head["sha"], "base": base["sha"],
                "base_ref": "refs/heads/" + base["ref"], "source_ref": "refs/heads/" + head["ref"],
                "source_repo": (head.get("repo") or {}).get("full_name"), "target_repo": base["repo"]["full_name"],
                "conflict": {True: False, False: True}.get(p.get("mergeable")),
                "auto_merge": p["auto_merge"] is not None if "auto_merge" in p else None}

    def whoami(self):
        return str(self.c.call("GET", self.c.base + "/user")[1]["id"])

    def lists(self):  # issue comments, review comments and reviews, each {namespaced id: (message, raw)}
        def read(path, prefix, parent=lambda c: None):
            return {f"{prefix}:{c['id']}": (message(
                f"{prefix}:{c['id']}", parent(c), *actor(c.get("user")), c.get("updated_at") or c.get("submitted_at"),
                c.get("html_url"), c.get("body") or ""), c) for c in self.pages(path)}
        return (read(f"/issues/{self.n}/comments", "issue"),
                read(f"/pulls/{self.n}/comments", "inline", lambda c: f"inline:{c.get('in_reply_to_id') or c['id']}"),
                read(f"/pulls/{self.n}/reviews", "review"))

    def comments(self):  # comments that can carry a marker or be a reply parent; root is the reply thread
        issue, inline, reviews = self.lists()
        out = {i: {**m, "root": None} for i, (m, _) in (issue | reviews).items()}
        return out | {i: {**m, "root": m["parent_id"]} for i, (m, _) in inline.items()}

    def state(self, pr, required):
        checks = [check(r["name"], (r.get("app") or {}).get("slug"), "check_run", r["head_sha"], r["conclusion"]
                        if r["status"] == "completed" else r["status"], r.get("details_url") or r.get("html_url"), required)
                  for r in self.pages(f"/commits/{pr['head']}/check-runs", "check_runs")]
        statuses = {s["context"]: s for s in reversed(list(self.pages(f"/commits/{pr['head']}/statuses")))}
        checks += [check(n, (s.get("creator") or {}).get("login"), "status", pr["head"], s["state"], s.get("target_url"), required)
                   for n, s in statuses.items()]
        issue, inline, reviews = self.lists()
        threads = [thread(i, i.split(":")[0].replace("issue", "discussion"), None, None, None, None, c.get("commit_id"), [m])
                   for i, (m, c) in [*issue.items(), *reviews.items()] if m["body"] or i.startswith("issue:")]
        roots = {}
        for i, (m, c) in sorted(inline.items(), key=lambda kv: int(kv[0].split(":")[1])):
            root = m["parent_id"]
            if root not in roots:
                outdated = None if c.get("subject_type") == "file" else c.get("line") is None
                roots[root] = thread(root, "inline", None, outdated, c.get("path"),
                                     c.get("line") or c.get("original_line"), c.get("original_commit_id"))
            roots[root]["messages"].append({**m, "parent_id": None if root == i else root})
        review = {"decision": None, "gate": self.gate, "vetoes": [], "reviews": [
            {"actor_id": m["actor_id"], "state": c["state"].lower(), "sha": c.get("commit_id")}
            for m, c in reviews.values()]}
        return checks, threads + list(roots.values()), [], review, ["thread_resolution", "review_decision"]

    def anchor(self, a, exp):
        return {"commit_id": exp["head"], "path": a["path"], "line": a["line"], "side": "RIGHT" if a["side"] == "new" else "LEFT"}

    def post(self, parent, text, mode, anchor):
        body, path = {"body": text, **(anchor or {})}, f"/issues/{self.n}/comments"
        if mode == "inline":
            path = f"/pulls/{self.n}/comments"
        elif mode == "threaded":
            path = f"/pulls/{self.n}/comments/{parent['root'].split(':')[1]}/replies"
        elif mode == "discussion_reference":
            body["body"] = f"In reply to {parent['url']}\n\n{text}"
        c = self.c.call("POST", self.c.base + self.repo + path, body, write=True,
                        rejected="invalid_anchor" if mode == "inline" else "rejected")[1]
        return f"{'inline' if mode in ('inline', 'threaded') else 'issue'}:{valid_id(c)}", c.get("html_url")


class Bitbucket:
    def __init__(self, url, base):
        self.c = Client(base, "PRCTL_BITBUCKET_TOKEN", {"Accept": "application/json"})
        rest = urllib.parse.urlsplit(url).path[len(urllib.parse.urlsplit(self.c.base).path):]
        m = re.fullmatch(r"/(projects|users)/([\w~.-]+)/repos/([\w.-]+)/pull-requests/(\d+)(?:/.*)?", rest)
        if not m or {m[2], m[3]} & {".", ".."}:
            raise Fail(2, "invalid_url", "expected <base>/projects/<key>/repos/<slug>/pull-requests/<id>")
        self.R = f"/rest/api/latest/projects/{m[2] if m[1] == 'projects' else '~' + m[2]}/repos/{m[3]}"
        self.P = f"{self.R}/pull-requests/{m[4]}"
        self.url = f"{self.c.base}/{m[1]}/{m[2]}/repos/{m[3]}/pull-requests/{m[4]}"

    def get(self, path):
        return self.c.call("GET", self.c.base + path)

    def pages(self, path):
        start = 0
        for _ in range(100):
            data = self.get(f"{path}?start={start}&limit=100")[1]
            if not (isinstance(data, dict) and isinstance(data.get("values"), list) and isinstance(data.get("isLastPage"), bool)
                    and (data["isLastPage"] or isinstance(data.get("nextPageStart"), int) and data["nextPageStart"] > start)):
                raise Fail(5, "bad_page", "invalid Bitbucket page")
            yield from data["values"]
            if data["isLastPage"]:
                return
            start = data["nextPageStart"]
        raise Fail(5, "too_many_pages", "more than 100 pages")

    def pr(self):
        headers, p = self.get(self.P)
        self.me, self.reviewers = headers.get("X-AUSERID"), p.get("reviewers", [])
        repo = lambda r: f"{r['repository']['project']['key']}/{r['repository']['slug']}"
        return {"url": self.url, "number": p["id"], "state": {"OPEN": "open", "MERGED": "merged"}.get(p["state"], "closed"),
                "draft": p.get("draft"), "head": p["fromRef"]["latestCommit"], "base": p["toRef"]["latestCommit"],
                "base_ref": p["toRef"]["id"], "source_ref": p["fromRef"]["id"], "source_repo": repo(p["fromRef"]),
                "target_repo": repo(p["toRef"]), "conflict": None, "auto_merge": None}

    def whoami(self):
        if self.pr() and self.me:
            return self.me
        raise Fail(4, "identity_unavailable", "the host did not return X-AUSERID")

    def tree(self):  # {id: (comment, parent id, root id)}: newest version of each, deletions dropped
        nodes, deleted = {}, set()

        def walk(c, parent, root, anchor=None):
            cid, old, parent = str(c["id"]), nodes.get(str(c["id"])), parent or parent_id(c)
            if old and not parent:  # a reply seen on its own keeps the place its thread gave it
                parent, root = old[1], old[2]
            best = old[0] if old and (old[0].get("version") or 0) > (c.get("version") or 0) else c
            best = {**best, "anchor": best.get("anchor") or anchor or (old[0].get("anchor") if old else None)}
            nodes[cid] = (best, parent, root or (nodes.get(parent, (0, 0, parent))[2] if parent else cid))
            for reply in c.get("comments") or []:  # the incoming copy's replies, even if an older version
                walk(reply, cid, nodes[cid][2])
        for a in self.pages(self.P + "/activities"):
            if a.get("action") == "COMMENTED" and isinstance(a.get("comment"), dict):
                if a.get("commentAction") == "DELETED":
                    deleted.add(str(a["comment"]["id"]))
                walk(a["comment"], None, None, a.get("commentAnchor"))
        return {cid: node for cid, node in nodes.items() if cid not in deleted}

    def message(self, cid, c, parent):
        return message(cid, parent, *actor(c.get("author")), c.get("version"),
                       f"{self.url}/overview?commentId={cid}", c.get("text") or "")

    def comments(self):
        return {cid: {**self.message(cid, c, p), "root": cid} for cid, (c, p, _) in self.tree().items()}

    def state(self, pr, required):
        build = lambda b: check(b["key"], b.get("parent"), "build", pr["head"], b["state"], b.get("url"), required)
        checks = []
        for key in dict.fromkeys(required or ()):
            try:
                checks.append(build(self.get(f"{self.R}/commits/{pr['head']}/builds?key=" + urllib.parse.quote(key, safe=""))[1]))
            except Fail as e:
                if e.code != "not_found":
                    raise
        tp, tr = pr["target_repo"].split("/", 1)
        legacy = list(self.pages(f"/rest/build-status/latest/commits/{pr['head']}"))
        checks += [build(b) for b in legacy if b["key"] not in (required or ())
                   and b.get("projectKey") in (None, tp) and b.get("repositorySlug") in (None, tr)]
        incomplete = ["review_decision"] + ["builds_truncated"] * (len(legacy) >= 100)
        nodes, threads = self.tree(), {}
        for cid in sorted(nodes, key=int):  # a reply's id is always above its parent's
            c, parent, root = nodes[cid]
            if root not in threads:
                rc = nodes.get(root, (c,))[0]
                a = rc.get("anchor") or {}
                threads[root] = thread(root, "inline" if a else "discussion", rc.get("threadResolved"), a.get("orphaned"),
                                       bpath(a.get("path")), a.get("line"), a.get("fromHash" if a.get("fileType") == "FROM" else "toHash"))
            threads[root]["messages"].append(self.message(cid, c, parent))
        tasks = [{"id": str(t["id"]), "state": t.get("state"), "parent_id": parent_id(t)}
                 for t in self.pages(self.P + "/blocker-comments")]
        merge = (self.get(self.P + "/merge")[1] or {}) if pr["state"] == "open" else {}
        pr["conflict"] = merge.get("conflicted")
        incomplete += [] if pr["state"] == "open" else ["mergeability"]
        m = merge.get
        blocked = m("conflicted") or m("vetoes") or m("canMerge") is False or m("outcome") == "CONFLICTED"
        gate = None if not merge else "blocked" if blocked else "clean" if m("outcome") == "CLEAN" or m("canMerge") is True else None
        review = {"decision": None, "gate": gate, "vetoes": [v.get("summaryMessage") for v in merge.get("vetoes") or []],
                  "reviews": [{"actor_id": actor(r.get("user"))[0], "state": r["status"].lower(),
                               "sha": r.get("lastReviewedCommit")} for r in self.reviewers]}
        return checks, list(threads.values()), tasks, review, incomplete

    def anchor(self, a, exp):  # the host's own diff gives the line's type: ADDED, REMOVED or CONTEXT
        new, src = a["side"] == "new", a.get("src_path")
        query = "withComments=false" + (f"&srcPath={urllib.parse.quote(src, safe='')}" if src else "")
        d = self.get(f"{self.P}/diff/{urllib.parse.quote(a['path'])}?{query}")[1] or {}
        if d.get("toHash") and d["toHash"] != exp["head"]:
            raise Fail(3, "snapshot_changed", "the PR diff no longer matches expected")
        for diff in d.get("diffs", [d]):
            if not src and (s := bpath(diff.get("source"))) and s != a["path"]:  # a rename: ask for its real diff
                return self.anchor({**a, "src_path": s}, exp)
            for hunk in diff.get("hunks") or []:
                for seg in hunk.get("segments", []):
                    lines = [ln.get("destination" if new else "source") for ln in seg.get("lines", [])]
                    if seg.get("type") in ("CONTEXT", "ADDED" if new else "REMOVED") and a["line"] in lines:
                        return {"path": a["path"], "line": a["line"], "lineType": seg["type"],
                                "fileType": "TO" if new else "FROM", **({"srcPath": src} if src and src != a["path"] else {})}
        raise Fail(2, "invalid_anchor", "that line is not in the pull request diff; post a general note")

    def post(self, parent, text, mode, anchor):
        body = {"text": text, **({"parent": {"id": int(parent["root"])}} if mode == "threaded" else {}),
                **({"anchor": anchor} if anchor else {})}
        c = self.c.call("POST", self.c.base + self.P + "/comments", body, write=True,
                        rejected="invalid_anchor" if mode == "inline" else "rejected")[1]
        return str(cid := valid_id(c)), f"{self.url}/overview?commentId={cid}"


def host_for(url):
    bb = os.environ.get("PRCTL_BITBUCKET_URL", "").rstrip("/")
    if bb and origin(url) == origin(bb) and urllib.parse.urlsplit(url).path.startswith(urllib.parse.urlsplit(bb).path + "/"):
        return Bitbucket(url, bb)
    api = os.environ.get("PRCTL_GITHUB_API", "https://api.github.com").rstrip("/")
    if origin(url) == (("https", "github.com", 443) if origin(api)[1] == "api.github.com" else origin(api)):
        return GitHub(url, api)
    raise Fail(2, "unsupported_host", "the URL is not on a configured host")


def snapshot_of(pr):
    return pr["head"], pr["base"], pr["base_ref"]


def snapshot(host, required):
    pr = host.pr()
    before = ({**pr}, getattr(host, "gate", None))
    checks, threads, tasks, review, incomplete = host.state(pr, required)
    if (host.pr(), getattr(host, "gate", None)) != before:
        raise Fail(3, "snapshot_changed", "the PR moved while it was read; read it again")
    if required is None:
        incomplete.append("required_checks")
    else:
        checks += [{**check(n, None, None, pr["head"], None, None, required), "state": "missing"}
                   for n in required if n not in {c["name"] for c in checks}]
    return {"v": 1, "pr": pr, "checks": checks, "threads": threads, "tasks": tasks, "review": review, "incomplete": incomplete}


def request(cmd):
    try:
        req = json.loads(sys.stdin.read(2_000_000))
    except ValueError:
        raise Fail(2, "invalid_json", "stdin must be one JSON object") from None
    allowed = {"v", "expected", "key", "body", "anchor" if cmd == "comment" else "parent_id"}
    exp = req.get("expected") if isinstance(req, dict) else None
    if (not isinstance(req, dict) or req.get("v") != 1 or set(req) - allowed or not isinstance(exp, dict)
            or set(exp) != {"head", "base", "base_ref"} or not all(isinstance(v, str) and v for v in exp.values())):
        raise Fail(2, "invalid_request", "expected v: 1, expected {head, base, base_ref}, key, body")
    if not isinstance(req.get("key"), str) or not 0 < len(req["key"]) <= 200:
        raise Fail(2, "invalid_key", "key must be a string of 1 to 200 characters")
    body = req.get("body")
    if not isinstance(body, str) or not 0 < len(body) <= 60000 or MARK.search(body):
        raise Fail(2, "invalid_body", "body must be 1 to 60000 characters with no prctl marker line")
    a, bad_path = req.get("anchor"), lambda p: not isinstance(p, str) or not p or bool({".", ".."} & set(p.split("/")))
    if a is not None and not (isinstance(a, dict) and set(a) - {"src_path"} == {"path", "line", "side"}
                              and not bad_path(a["path"]) and ("src_path" not in a or not bad_path(a["src_path"]))
                              and type(a["line"]) is int and a["line"] > 0 and a["side"] in ("old", "new")):
        raise Fail(2, "invalid_anchor", "anchor must be {path, line >= 1, side: old|new, optional src_path}")
    parent = req.get("parent_id")
    if cmd == "reply" and not (isinstance(parent, str) and re.fullmatch(r"(issue:|inline:|review:)?\d+", parent)):
        raise Fail(2, "invalid_parent", "parent_id must be a comment id from the snapshot")
    return req


def mutate(host, cmd, req):
    exp = req["expected"]
    if host.c.token in req["body"]:
        raise Fail(2, "invalid_body", "body must not contain the host token")
    digest = lambda *parts: hashlib.sha256(json.dumps(parts, sort_keys=True).encode()).hexdigest()[:24]
    k = digest(*snapshot_of(exp), req["key"], req.get("parent_id"))
    d = digest(req["body"], req.get("anchor"))
    text = f"{req['body']}\n\n[//]: # (prctl k={k} d={d} head={exp['head']})"
    me = host.whoami()

    def find(comments):  # only a marker this publisher wrote counts
        for cid, c in comments.items():
            m = MARK.search(c["body"])
            if c["actor_id"] is not None and c["actor_id"] == me and m and m[1] == k:
                if not re.fullmatch(r"(issue:|inline:|review:)?[1-9]\d*", cid):
                    raise Fail(6, "outcome_unknown", "a matching comment has no usable id; reconcile before reposting")
                if m[2] != d:
                    raise Fail(2, "key_reused", "this key was already used with a different body")
                return cid, c["url"]
        return None
    comments = host.comments()
    found = find(comments)
    if found:
        return {"status": "existing", "comment_id": found[0], "locator": found[1], "mode": None}
    parent, mode = None, "inline" if req.get("anchor") else "discussion"
    if cmd == "reply":
        if (parent := comments.get(req["parent_id"])) is None:
            raise Fail(2, "unknown_parent", "parent_id is not a comment on this PR")
        mode = "threaded" if parent["root"] else "discussion_reference"
    anchor = host.anchor(req["anchor"], exp) if mode == "inline" else None
    pr = host.pr()
    if pr["state"] != "open":
        raise Fail(3, "pr_not_open", f"the PR is {pr['state']}")
    if snapshot_of(pr) != snapshot_of(exp):
        raise Fail(3, "snapshot_changed", "the PR no longer matches expected; read state again")
    try:
        cid, url = host.post(parent, text, mode, anchor)
    except Unknown:  # never post again blindly: look for the marker
        try:
            found = find(host.comments())
        except (Fail, KeyError, TypeError, AttributeError, IndexError):
            found = None
        if not found:
            raise Fail(6, "outcome_unknown", "the write may have landed; reconcile with state or ask before reposting") from None
        cid, url = found
    return {"status": "created", "comment_id": cid, "locator": url, "mode": mode}


def run(argv):
    if len(argv) < 2 or argv[0] not in ("state", "comment", "reply") or (argv[0] != "state" and len(argv) != 2):
        raise Fail(2, "usage", "usage: prctl state|comment|reply <pr-url> [--require CHECK]...")
    cmd, url, rest = argv[0], argv[1], argv[2:]
    if len(rest) % 2 or any(flag != "--require" for flag in rest[::2]):
        raise Fail(2, "usage", "state accepts only --require CHECK")
    req = None if cmd == "state" else request(cmd)
    host = host_for(url)
    if cmd == "state":
        return snapshot(host, rest[1::2] or None)
    return {"v": 1, **mutate(host, cmd, req), "expected": req["expected"]}


def main(argv):
    try:
        out, status = run(argv), 0
    except (KeyError, TypeError, AttributeError, IndexError) as e:
        out, status = Fail(5, "bad_response", f"unexpected response shape ({type(e).__name__})"), 5
    except Fail as e:
        out, status = e, e.exit_code
    if isinstance(out, Fail):
        out = {"v": 1, "error": {"code": out.code, "message": str(out), "retry_after_seconds": out.retry_after}}
    sys.stdout.write(json.dumps(out) + "\n")
    return status


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
