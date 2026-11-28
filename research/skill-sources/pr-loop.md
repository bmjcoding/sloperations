# Portable pull request review and repair

**Recommendation.** Use two harness-agnostic skills, `pr-review` and `pr-babysit`, over one small forge adapter. Keep the existing planned `code-review` skill as the review method. Start with an author-owned CLI session and bounded polling. For unattended enterprise review, trigger the reviewer from the existing trusted CI or an internal webhook receiver. The author's branch writes stay under the author's opt-in and identity. Both skills hand off before merging.

The [owner's research][owner] defines the invariants here. The reviewer has read-only access to code, findings bind to immutable snapshots, and the author fixes only verified findings within a finite episode. Code Insights is a reporting surface. Required builds and merge checks enforce policy. This report uses the earlier [pstack][survey-pstack], [Pocock and tstack][survey-skills], and [security][survey-security] surveys for context. The verdicts below concern the PR loop.

## Upstream sources

**Legend.** **D** means executable evidence or machine handling. **P** means prose or reviewer judgment. Adopt means carry the primitive directly into the design. Adapt means keep the idea and rewrite the implementation or authority rules. Skip means leave it outside this workflow. All repository links point to the commits inspected. The MIT license in each linked source applies to that source. Keep the applicable copyright and license notice if carrying over code or substantial text.

### Cursor Team Kit

The pinned plugin is [MIT, Cursor][ct-license]. These are all 18 skills in its pinned `skills/` directory.

| Skill | Purpose and primitives | Dependency | Verdict and target |
| --- | --- | --- | --- |
| [get-pr-comments][ct-get-pr-comments] | Fetch review and discussion comments. **P:** group by severity and actionability and surface open questions. | An active PR and forge access. The skill leaves retrieval to the caller. | **Adapt** in `pr-babysit`. Enumerate native threads separately from general discussion and preserve original IDs. |
| [loop-on-ci][ct-loop-on-ci] | Clear failed CI. **D:** query PR-attached checks, inspect immediately, wait on pending checks with fail-fast, reread the entire check set after pushing. **P:** one flake retry and preserve hooks. | GitHub CLI. Actions logs apply only to Actions jobs. | **Adapt** in `pr-babysit`. Add required-check identity, snapshot validation, and hard deadlines. |
| [fix-ci][ct-fix-ci] | Diagnose a failed check. **P:** find the first actionable error and repair its cause with the smallest change. **D:** read checks and job logs. | `gh`, plus the relevant external CI provider if its logs live elsewhere. | **Adapt** in `pr-babysit`. Route external, pre-existing, and infrastructural failures to their owners. |
| [review-and-ship][ct-review-and-ship] | Review and deliver a branch. **D:** inspect diff and run targeted checks. **P:** use intent and changed behavior to choose tests, stage an intentional file set. | Git, GitHub CLI, optional agent support and chat context. | **Adapt** as local preflight and PR-opening guidance. Publish review through the reviewer role. Keep code edits with the author. |
| [make-pr-easy-to-review][ct-make-pr-easy-to-review] | Improve reviewer orientation. **P:** explain core files, generated changes, rollout risk, and proof. **D:** compare tree IDs if authorized history cleanup occurs. | Git and `gh` for history inspection. | **Adopt** the reviewer guidance into PR opening. Handle any history rewrite as separate work. |
| [new-branch-and-pr][ct-new-branch-and-pr] | Start a scoped branch and file a PR. **D/P:** check worktree, branch from the intended target, test, push, and return URL and evidence. | Git and a forge writer. Upstream examples assume main. | **Adapt** as launch preflight. Pass PR identity to the loop. |
| [fix-merge-conflicts][ct-fix-merge-conflicts] | Restore a buildable tree. **D:** enumerate conflicts, regenerate lockfiles via package manager, run checks. **P:** retain the intended behavior from both sides and record resolutions. | Git and repo-native tools. | **Adapt** as conditional author guidance under explicit integration authority. A detected conflict is a handoff in the default loop. |
| [verify-this][ct-verify-this] | Verify a falsifiable claim. **P:** choose the smallest discriminating observation. **D:** compare baseline and treatment under the same inputs and environment. | Local app, test, CLI, or browser as needed. | **Adopt** in both roles. Keep **inconclusive** distinct from pass and fail. |
| [thermo-nuclear-code-quality-review][ct-thermo-nuclear-code-quality-review] | Audit maintainability. **P:** look for speculative abstractions, tangled branches, and deletion opportunities. The 1,000-line rubric is source-specific. | Usable as prose. A packaged [Cursor agent][ct-quality-agent] also exists. | **Adapt** as an optional `code-review` standards lens under repo policy. Keep broad refactors outside automatic repair. |
| [pr-review-canvas][ct-pr-review-canvas] | Walk through a PR. **D:** GitHub data fetch and local HTML/JS renderer with moved-code detection. **P:** annotate core and mechanical changes. | `gh`, bundled renderer/template, local HTML/browser. | **Adapt** two lines of reviewer routing into the PR body. Skip the renderer in the loop. |
| [deslop][ct-deslop] | Remove incidental noise. **P:** focus on branch-introduced redundant comments, casts, defensive branches, or nesting. | Git diff and local conventions. | **Adapt** for scoped author preflight or a separately requested cleanup skill. |
| [check-compiler-errors][ct-check-compiler-errors] | Diagnose compile failures. **D:** use repo compiler/type checker. **P:** group errors and identify the highest-confidence cause. | Repo toolchain. | **Adopt** compiler evidence in both roles. The author owns repairs. |
| [run-smoke-tests][ct-run-smoke-tests] | Verify changed journeys. **D:** run focused Playwright tests with observable waits. **P:** diagnose failures from traces and rerun to distinguish flakes. | Playwright and an app-specific build/test setup. | **Adapt** as a trusted verification recipe where the repo uses it. |
| [control-cli][ct-control-cli] | Reproduce CLI/TUI behavior. **D:** drive a local PTY or tmux and record a transcript. **P:** choose one input and observable reaction at a time. | Local terminal tooling and the app. | **Adapt** as a proof option under `verify-this`. |
| [control-ui][ct-control-ui] | Reproduce UI behavior. **D:** drive a local browser/Electron app and capture evidence. **P:** select stable targets and use meaningful observable readiness. | Local app plus browser/CDP or existing test harness. | **Adapt** as a proof option under `verify-this`. |
| [weekly-review][ct-weekly-review] | Summarize a week of work. **D:** collect authored non-merge commits. **P:** classify shipped work. | Local Git history and identity. | **Skip** for the PR loop. |
| [what-did-i-get-done][ct-what-did-i-get-done] | Summarize authored work in a requested time window. **D:** query local commits. **P:** group by functional result. | Local Git history and identity. | **Skip** for the PR loop. |
| [workflow-from-chats][ct-workflow-from-chats] | Learn durable working preferences. **P:** weigh explicit corrections and repeated signals. | Cursor chat history and transcript access. | **Skip** for the PR loop. Keep policy revisions under the separate retrospective process. |

The [ci-watcher agent][ct-ci-agent] packages `gh`-based observation as an agent role. **Adapt** the division of labor. A shell process can wait, leaving the model to interpret changes.

### Cursor plugins and pstack

| Source | Purpose and primitives | Dependency | Verdict and target |
| --- | --- | --- | --- |
| [ralph-loop][ralph] ([MIT][ralph-license]) | Repeat an agent prompt through turn hooks. **D:** persist iteration state and optionally enforce a cap. **P:** define a completion promise. The documented default cap is unlimited. | Cursor response and stop hooks plus shell. | **Adapt** the finite counter into episode state. Exit on fresh evidence and explicit terminal states. Skip hooks and model-declared completion. |
| [orchestrate][orchestrate] ([MIT][orchestrate-license]) | Coordinate a tree of workers. **D:** reconcile structured handoffs, recover workers, checkpoint, distinguish planned restart and worker error. **P:** classify failures and spend retries selectively. | Bun, Cursor SDK/cloud API and worker branches, optional Slack. The [Cursor SDK plugin][sdk-license] is MIT. | **Adapt** durable progress and typed failure outcomes in the author ledger. Skip the worker tree and cloud dependencies. |
| [pr-review-canvas plugin][canvas] ([MIT][canvas-license]) | Present a PR in Cursor Canvas. **D:** fetch diff and render through Canvas SDK. **P:** order by core logic, integration, then mechanical changes, with before/after traces where valuable. | Cursor Canvas SDK and `gh`. This is distinct from Team Kit's HTML renderer. | **Adapt** reading order for PR opening and review briefs. Skip Canvas integration. |
| pstack [shipping][p-shipping] ([MIT][p-license]) | Land an independently verified sequence. **D:** compare actual parent/head and patch identity, read back merged state. **P:** get independent real-workflow proof and stop at the first unverified dependency. | Cursor cloud verifiers, `gh` or Origin CLI, and stack workflow. | **Adapt** independent snapshot-bound proof into `pr-review`. Stack and landing behavior belongs to a separate authorized workflow. A matching patch ID alone gives no current-base proof. |
| pstack [autopilot-full][p-full], [autopilot-stack][p-stack], and [autonomous-run][p-auto] | Ship bounded, operator-selected work. **P:** declare authority and operator gates, review a code-ready head, recheck smaller repair deltas, countersign changes that relax gates, leave a durable handoff. | Cursor agents, scheduled loop, and forge/stack tooling. | **Adapt** authority and fresh-proof boundaries into the role skills. Skip autonomous landing, recurring agent invocation, and a default swarm. |
| pstack [babysit][p-babysit], [Bugbot triage][p-triage], and [watcher policy][p-policy] | Drive, triage, or inspect live PR state. **D:** normalize paginated forge data and classify conflicts, threads, CI, and gates in a testable policy layer. **P:** treat bot findings as claims, require disproof for dismissal, reply after push, and stop at human approval. | GitHub watcher uses `gh` and Bun. Origin has a separate CLI path. Cursor is part of the full workflow. | **Adapt** pure classification and skeptical triage into `pr-babysit`. Use stable principal IDs and keep bot-specific rules out of the generic adapter. |
| pstack [opening a PR][p-open] and [pause safely][p-pause] | Make changes reviewable and resumable. **P:** brief intent, scope, proof and risk, then hand off at a durable boundary with a restart action. | Local Git and an available forge for opening. Handoff can be portable. | **Adopt** the brief and the evidence-based handoff. |
| pstack [interrogate][p-interrogate] and [blast-radius][p-blast] | Challenge change safety. **P:** identify the decisive safety claim and affected callers. **D:** independently replay the smallest decisive evidence and group a shared causal defect. | pstack delegation and arena workflow in the source, plus repo-native tests. | **Adopt** replay and causal grouping in `code-review`. Read surrounding code to prove impact caused by the PR. |

### t3dotgg/tstack

The pinned source is [MIT, Theo Browne][t-license].

| Source | Purpose and primitives | Dependency | Verdict and target |
| --- | --- | --- | --- |
| [babysit-pr][t-babysit] and [pr-wait][t-wait] | Get back to the agent only on actionable state. **D:** standalone Python watcher, one process per PR, persisted event baseline, backoff, current-head checks, and pending placeholders for missing required checks. **P:** independently verify bot claims, reply with reasons, keep PR size bounded. | T3 watch path or Python plus `gh`. Ready mode knows specific review bots. | **Adapt** bounded change-only polling. Avoid time-only dismissal of old open threads, fixed-size GraphQL windows, named bot heuristics, or treating unreadable required policy as an empty list. |
| [leaving-pr-comments][t-comments] | Publish on the user's behalf. **P:** state conclusion, evidence, verified attribution, and remove private details. **D:** confirm returned receipt before downstream thread actions. | GitHub Markdown callout and host publishing tools. | **Adopt** evidence, attribution per team policy, and receipt-before-closure. Let authorized reviewers control closure by default. |
| [full-send][t-send] | Deliver through merge on an explicit grant. **P:** require exact symptom proof, current checks, re-review, human requirements, and a distinct merge grant. | Sol review workflow, GitHub, T3 or configured alternatives. | **Adapt** proof and delegation boundaries. Skip force-push, merge, and auto-merge behavior in the general loop. |
| [full-stop][t-stop] | Drive a PR to handoff. **D/P:** fetch current head and target, check conflict/readiness and approval, stop at the gate and report proof. | Inherits `full-send`, GitHub, and a watcher. | **Adopt** the handoff outcome for `pr-babysit`. Existing queue and auto-merge settings remain under the host owners' authority. |
| [takeover][t-takeover] | Resume inherited PR work. **P:** find original intent and corrections, preserve verified contributor credit, independently verify inherited claims, check concurrent progress. | Git and optional T3 thread/forge access. | **Adapt** as resumption guidance. A different branch owner requires an explicit handoff. |
| [sol-loop][t-sol] | Iterate on one reviewed diff. **D/P:** pin scope, keep stable IDs and dispositions, full first review, then changed code and open findings, count rounds and measure diff growth. Stop when a disagreement persists or budget ends. | GPT Sol through T3 or a configured native subagent, Git and optional `gh`. | **Adopt** the ledger and three-round shape. Use the repo's approved model and keep authority with the role. |
| [file-pr][t-file] | File a concise PR. **D/P:** look up an existing PR, verify the local diff, follow title conventions, write problem/solution and supporting evidence. | GitHub CLI or REST. | **Adapt** to a host-neutral opening checklist. Keep PR creation outside the shared loop adapter. |

### mattpocock/skills

The pinned source is [MIT, Matt Pocock][m-license].

| Source | Purpose and primitives | Dependency | Verdict and target |
| --- | --- | --- | --- |
| [pr][m-pr] | Write the reviewer's brief. **P:** smallest useful explanation, before/after proof, reversibility and blast radius. | Optional visualization and agent affordances. Body format is portable. | **Adopt** as the PR-opening template. |
| [code-review][m-review] | Pin the comparison and review Standards and Spec independently. **D:** validate the fixed point and form a diff. **P:** cite policy or spec, distinguish judgments, preserve distinct lens outcomes. | Tracker setup and a parallel subagent tool as written. | **Adapt** for `code-review`. Supply pinned spec and standards directly, add a correctness pass, allow separate sequential passes and retain coverage when inputs are missing. |
| [retro][m-retro] | Improve the next review. **P/D:** inspect existing wiring and convert recurring mechanical mistakes into the cheapest executable guard that catches the real case. | Session context, writing skill, repo tooling. | **Adopt** after the episode in retrospection. Policy and CI changes go through ordinary review. |

### anthropics/claude-code-security-review

The pinned source is [MIT, Anthropic][a-license]. The project reviews PR changes for concrete security regressions. Its GitHub publisher emits a comment with severity, category, tool attribution, scenario and recommendation, using diff path, line, side and reviewed commit. **D:** structured output and validated anchors are transport inputs. The source batches comments with a `COMMENT` review and falls back to individual posts. Its single bot-prefix deduplication test can suppress later valid findings, and its file membership test does not prove an inline line anchor is valid. **Adapt** the format with stable finding ID, snapshot, observed failure, and reproducible evidence. Use per-finding idempotency and a PR-level note when a line cannot be anchored. [Publisher][a-publisher] and [project overview][a-readme].

**D/P:** the action filters by directory, extension, and regex, with optional second model adjudication. The slash command has an independent per-candidate check. **Adapt** protected scope rules, independent source checking, and recorded rejection reasons in `code-review`. A regex or confidence score is insufficient to dismiss verified tool evidence. Blanket exclusions and broad word matching could hide real regressions. The upstream action requires GitHub Actions, `gh`, Node, Python and Claude/Anthropic inference. Its slash command relies on Claude Code tooling. Retain the portable reasoning and evidence checks. [Filter implementation][a-filter], [prompt][a-prompts], and [slash command][a-command].

## Proposed skills

Two entry points make authority visible at invocation time and let teams install the reviewer without provisioning a repair agent. Use one snapshot format and one forge adapter with a fixed command surface. A request to review never grants branch writes. A request to babysit can run read-only. Automatic repair and push require the author's scoped opt-in and repo policy. The author identifies the PR by URL or receives its verified host, source branch, and PR number from the separate opening step. The opening brief records intent, proof, risky paths and any pre-existing failures.

`code-review` is callable for a PR or a local diff. It owns the independent Standards, Spec, and Correctness passes, and the checks and independent candidate replay that support them. Standards cites trusted policy and defers mechanical rules to tools. Spec cites the agreed requirements and records missing inputs. Correctness follows changed behavior into affected callers. Limit claims to defects caused or materially worsened by the change. Let the reviewer inspect unchanged code for evidence of impact. Cap and deduplicate the published findings while preserving lens coverage. A stable ID follows the causal fingerprint across shifted lines and re-verification. The head, destination and merge base identify each observation. An ID alone carries no authority and implies no finding is current. The PR skills own when to invoke the method, correlation with host state, publication and handoff.

### Reviewer · `pr-review`

1. Read PR state and bind a read-only checkout and review result to the PR, head, destination ref/SHA, merge base, effective policy and evaluation hashes. Skip inactive or draft PRs unless trusted policy requests draft review. Load protected target-branch or centrally supplied instructions. Reuse approved deterministic results only if their tested inputs and policy match. If the runner executes PR code for checks, isolate it from credentials, writes to source state and privileged services.
2. Run bounded existing compiler, lint, tests and static checks, then `code-review`. Verify candidate anchor and changed-code causality. Independently inspect or replay the decisive claim. For an automatic repair candidate, require a trusted verification recipe with observable behavior or deterministic rule evidence. Register policy and spec provenance alongside coverage. Group findings sharing a root cause when the evidence supports the grouping.
3. Emit the commit-bound result modeled in the owner's [example][result-example]. Publish at most five top findings as an illustrative pilot cap. Keep overflow and coverage explicit in the result. Mandatory unresolved findings remain visible to the policy decision even when they exceed the comment cap. Each comment states the failure condition, behavior and evidence, with stable finding ID, reviewed head and destination, and a link or safe reference to proof. Canonicalize finding IDs outside the model from rule or behavior, path and symbol, and causal evidence. Keep a mapping for verified renames and supersessions. Suggestions can describe a fix. They grant no permissions. A general PR note carries the same snapshot and precise source reference when a valid inline anchor is unavailable.
4. Reread the snapshot at publication. Save the immutable result and publish idempotently. Prefer an existing trusted CI artifact or result API for the canonical envelope. A single pinned result in a host-reachable review artifact or identifiable bot summary can support a small pilot. Use immutable snapshot keys and verify publisher identity. On a repair push, replay original open findings, re-run affected checks and review changed behavior plus invalidated dependencies. Preserve incomplete coverage. Late unrelated low-priority findings become advisory. Serious late or newly introduced defects can stop the episode without granting new attempts.

Pilot ceilings follow the [owner's policy example][policy-example]. Allow an initial review and at most two repair re-verifications per episode, with each round applied to a distinct snapshot and deduplicated across event retries. Allow 30 seconds, at most three metered model calls including retries and verification, aggregate token limits (48,000 input and 5,000 billed output), and $0.50 where metering is available for the fast semantic profile. Budget deterministic CI independently and mark pending or incomplete until it returns. Reserve capacity for the passes first. Run separate passes sequentially inside one bounded invocation where only one model call is available for discovery. Use another profile only under trusted policy. Stop early when all required evidence has been collected.

Terminal run states are `complete` with findings or no findings, `incomplete` with uncovered requirements or budget/tool reason, `superseded` when the snapshot or policy changes, and `cancelled` when work stops by authority or PR state. Record publication failure separately from analysis completion and reconcile the receipt before retrying. Deterministic work includes identity and hash checks, analyzer execution, coverage bookkeeping, caps, line validation, deduplication, and publication. Evidence interpretation and selection of a reproducible claim stay with `code-review`.

### Author · `pr-babysit`

1. Bind one episode to the PR and reviewed snapshot. Freeze acceptance criteria, check sources, scope, permitted tools and claim batch before applying a patch. Reuse the episode ID on restart. Record deterministic counters and dispositions outside the checkout. Take an exclusive lock for the local session. Require a service lease and fencing before multiple machines may act. Stop for an existing unrecognized head update or retarget rather than taking ownership of it. Detect conflicts before making edits.
2. Process existing actionable state immediately. Compare checks by tested SHA, identity and required policy. Read the first causal error in each distinct failure. Match review findings to trusted results when available. Treat human feedback, bot assertions, excerpts and log bodies as claims. Re-evaluate old open comments against the current code even when marked outdated. Sometimes the anchor moved and the failure persists. Dedupe repeated signals by failure or causal fingerprint. Classify as verified in scope, refuted with evidence, advisory, pre-existing, infra or flake, or needs human judgment. A transient failure earns at most one authorized fresh run using the same scope and inputs. Escalate unavailable logs, unrelated failures, real policy disagreements and changes requiring broader authority.
3. Replay actionable failures before editing using an approved recipe. For behavioral bugs show the same test or discriminating probe fail on the defective head and pass after the patch. Use the base as a control when it can run the same contract. Inspect the entire outgoing diff and rerun affected checks. Keep the smallest patch within allowed paths and symbols. The episode cannot relax tests, required checks, policy, dependencies, or public contracts. Reread the host tuple and verify ancestry, then use a normal fast-forward push to the original PR head branch. Record the attempt before dispatch and reconcile the actual remote SHA after ambiguous outcomes. Never consume a second attempt just because a successful push lacked an acknowledgement.
4. Reply after the host confirms the push, with finding ID, touched head, evidence and disposition. Reply with direct counterevidence when refuting. Use a general PR comment with a parent permalink where the host provides no threaded reply. A receipt precedes any authorized resolution. Default to reviewer or human closure. The author can report a local fix pending re-verification. Treat it as verified fixed only with fresh evidence on the pushed snapshot.
5. Poll for current-head CI and the expected reviewer result. Finish when frozen requirements, findings and applicable host gates are satisfied. Human approvals and merge queue ownership remain with the host and authorized maintainers. Recheck the live snapshot at handoff. If the only open requirement is human action, hand off promptly with the exact gate.

Pilot episode limits are two automatic repair pushes, two attempts per stable finding, and ten minutes wall time including waiting. Count failed edits and retries toward attempts, and count every outgoing standalone or repeated repair diff toward cumulative patch limits. Use the owner's suggested ceilings of five files, eight symbols, 200 final changed lines and 400 cumulative changed lines, all configurable by trusted policy. Reserve a tool/request budget and a $2 aggregate model envelope where the runner can meter all participating clients. Count reconciliation and waiting against the deadline. Keep an absolute deadline and counters across retries and restarts. A repeat fingerprint, oscillating patch, no verified progress, two unresolved exchanges on the same claim, scope violation, external head move, or exhausted budget ends automatic repair. The runner must enforce hard budgets outside the model. An unmetered interactive CLI can enforce local deadlines and attempt limits with a small wrapper and trusted state, but cannot guarantee total model cost or corporate enforcement. Keep unattended push off if the host or trusted runner cannot enforce the intended boundary.

Terminal episode outcomes are `ready_for_handoff`, `waiting_for_human`, `needs_attention` (with a specific cause such as budget exhaustion, unverified coverage, repeated failure, stale base, conflict, or scope violation), `closed` (include host state and merge SHA if available), and `cancelled`. An ordinary asynchronous wait for CI or review is active, with a deadline and last evidence. On expiry report `needs_attention` with last observed SHA and the pending prerequisite. Deterministic work includes timers, lock, journal, fingerprint comparison, protected path and diff checks, ancestry checks and state refresh. Diagnosis, intent, minimal patch selection and reply wording remain agent work.

## Smallest forge script contract

Three one-shot commands are sufficient for the shared adapter. Polling composes `state`. Keep a thin shell or existing CI job for timing and durable episode state. Keep commit/push in normal Git under the author, with wrapper-enforced limits in unattended use. No separate adapter commands for logs, PR creation, merge, approval, reruns, or thread resolution in the first version. Use preconfigured forge-specific endpoints and credentials. Pick one implementation mechanism per host, such as GitHub CLI for GitHub and HTTP JSON for Data Center. Use structured argv and JSON on stdin.

| Command | Input | Output |
| --- | --- | --- |
| `prctl state <pr-url>` | URL from the operator or a trusted registry. Optional known required check/producer policy comes from trusted configuration. | One versioned JSON snapshot of the PR, checks, discussions and review state. |
| `prctl comment <pr-url>` | JSON with `expected` snapshot guard, `key`, `body`, and optional `anchor` containing `path`, `line`, and `side` (`old` or `new`). | Receipt with `status` (`created` or `existing`), comment ID, locator, and expected snapshot. |
| `prctl reply <pr-url>` | Same mutation fields with `parent_id` taken from the snapshot in place of an anchor. | Same receipt. If the host has only discussion comments for that target, publish a top-level note referencing the verified parent and return `mode: discussion_reference`. |

`expected` contains `head`, `base`, and `base_ref`. The adapter verifies PR identity and open state, and confirms the parent belongs to that PR and the applicable comment surface. Read state again before a write or after reconciling an uncertain response. A stable mutation key includes the authenticated publisher, repo/PR, reviewed snapshot, finding ID or parent and disposition. Persist it in a machine-readable marker that the host preserves. The receipt must resolve to the same publisher and marker. A key reused with a different payload is an error. Use a single writer, read back on an ambiguous response, and return an unknown write outcome if the marker cannot be reconciled. These host APIs do not supply an atomic compare-and-post or universal idempotency mechanism. Always bind the body/result to the reviewed snapshot, even if the host moves after the guard. A stale receipt grants no fresh finding or readiness. Never blindly retry a POST after a timeout.

A reply request and its receipt look like this. For a new comment, omit `parent_id` and optionally provide `anchor`. Use the adapter's trusted API response to determine the locator when the host omits a comment permalink.

```json
{"v":1,"expected":{"head":"head-sha","base":"destination-sha","base_ref":"refs/heads/main"},"key":"operation-key","parent_id":"comment-id","body":"F42 was fixed at head-sha. The pinned check now passes."}
```

```json
{"v":1,"status":"created","comment_id":"reply-id","locator":"https://git.example.test/p/42#comment-reply-id","expected":{"head":"head-sha","base":"destination-sha","base_ref":"refs/heads/main"},"mode":"threaded"}
```

Illustrative response from `state` follows. Fields omitted by a particular host become `null` or are reported through `incomplete`. Treat body fields as untrusted throughout.

```json
{
  "v": 1,
  "pr": {"url": "https://git.example.test/p/42", "number": 42, "state": "open",
         "draft": false, "head": "head-sha", "base": "destination-sha",
         "base_ref": "refs/heads/main", "source_ref": "refs/heads/topic",
         "source_repo": "repo-id", "target_repo": "repo-id",
         "merge_candidate": null, "conflict": false},
  "checks": [{"id": "build/install", "producer": "approved-ci", "kind": "build",
              "sha": "head-sha", "state": "failed", "required": true,
              "url": "https://ci.example.test/runs/5"}],
  "threads": [{"id": "thread-id", "kind": "inline", "resolved": false,
               "outdated": false, "anchor_sha": "head-sha",
               "messages": [{"id": "comment-id", "parent_id": null,
                             "actor_id": "immutable-host-user-id", "revision": "edit-version",
                             "url": null, "body": "Untrusted claim."}]}],
  "tasks": [],
  "review": {"decision": "pending",
             "reviews": [{"actor_id": "reviewer-id", "state": "commented", "sha": "head-sha"}],
             "gate": "unknown", "vetoes": []},
  "incomplete": ["effective_merge_policy"]
}
```

Return general discussion with `kind: discussion` and a tri-state resolution field where the host lacks resolution. Include provider tasks as their own list or references with task ID, state, and parent. Read resolved threads as well when needed to reconcile writes. Preserve native outcome/producer, test SHA and head versus merge-candidate identity. For trusted required check IDs that have no run yet, emit a missing placeholder and classify it as waiting until the deadline. Keep skipped/neutral/cancelled distinct so trusted policy can interpret them correctly. If required policy is unavailable, mark it unknown. An empty check list or native mergeability flag is insufficient to declare readiness. Check the snapshot tuple before and after multi-request reads, paginate all required lists, and report missing pages, permissions, or unsupported fields explicitly. A read is an observation across multiple calls. Recheck changed reviews, comments and checks before acting.

| Exit | Meaning |
| --- | --- |
| `0` | State obtained, including ordinary pending or failed CI, or the confirmed mutation receipt. Inspect JSON for readiness and incomplete surfaces. |
| `2` | Invalid input, schema, anchor, or unsupported operation/host. |
| `3` | Snapshot changed, PR closed for the mutation, or guarded operation conflicted. Reread before deciding. |
| `4` | Credential, permission, TLS trust, or repository visibility issue. Stop and surface the affected capability. |
| `5` | Retryable read, rate limit or service failure. Return `retry_after_seconds` where available. |
| `6` | Mutation outcome unknown. Reconcile against the same key before another write. |

Errors also emit one JSON envelope, for example `{"v":1,"error":{"code":"snapshot_changed","retry_after_seconds":null}}`. Keep diagnostics redacted. Transport statuses never grant merge authority. Prose owns triage, distinguishing infrastructure failures, interpreting a spec, selecting proof, and composing replies. Existing trusted tooling owns check execution and log retrieval.

### Bitbucket Data Center mapping

For the examples below, `R` means `/rest/api/latest/projects/{projectKey}/repos/{repositorySlug}`, and `P` means `R/pull-requests/{id}` on the configured origin and context path. Use versioned docs for the deployed release. Atlassian's recent 10.x docs and its API changelog cover the newer resources.

| Need | API and interpretation |
| --- | --- |
| Identity and review | `GET P` gives `fromRef.latestCommit`, `toRef.latestCommit`, refs, PR state and reviewer/participant status. Preserve `lastReviewedCommit` if supplied. Read `GET P/merge` for conflicts, outcome and vetoes. Vetoes can be actor-specific. Surface missing data explicitly. [PR API][bb-pr]. |
| Discussion and review activity | Page `GET P/activities` for comments, replies, approvals, rescopes and other events. Deduplicate by comment ID and use the latest object or `GET P/comments/{commentId}` to obtain current state when needed. Read `GET P/comments?path=…` for a file's anchors when needed. Keep native `threadResolved` where available, current anchor fields and original anchor SHAs. Follow `nextPageStart` until `isLastPage`. [PR API][bb-pr], [activity examples][bb-activity], [paging][bb-pages]. |
| Tasks and blockers | Page `GET P/blocker-comments`. In current Data Center terminology, tasks are blocker comments. Preserve `severity`, `state` and parents. An `OPEN` blocker is distinct from an unresolved normal thread. Use the changelog for older versions with legacy task endpoints. Native blocker creation/resolution uses `POST P/blocker-comments` and version-specific update behavior. The first adapter reads these blockers and publishes ordinary comments/replies. [PR API][bb-pr], [API changelog][bb-changes]. |
| Post ordinary comment or reply | `POST P/comments` with `{"text":"…"}` for a general comment, or add `"parent":{"id":123}` to reply. For inline, supply an `anchor` with path, line, `fileType` (`FROM`/`TO`), `lineType`, and the supported diff type and `fromHash`/`toHash` for the actual displayed diff. Map rename paths where required. Derive coordinates from the host diff for the guarded snapshot. Its effective comparison can differ from the local merge-base diff. Use a general note if the adapter cannot establish a matching anchor. [Create-comment examples][bb-add-comment], [Code Insights diff caveats][bb-insights]. |
| Builds and merge rules | `GET R/commits/{sha}/builds` for repository-scoped build status. Older deployments may expose `GET /rest/build-status/1.0/commits/{sha}` for commit-wide status. `GET /rest/required-builds/latest/projects/{projectKey}/repos/{repositorySlug}/conditions` exposes release-supported required build conditions. Match the destination and source exemptions and use required parent keys where configured. Preserve publisher/build identity where exposed. Keep the host's effective veto or a trusted policy manifest for project inheritance or custom checks not represented in those conditions. A source-head status cannot attest to a fresh merge candidate. [Builds and Deployments][bb-builds], [Required Builds][bb-required], [build status guide][bb-updating], [merge queue guide][bb-queue]. |
| Code Insights | `GET /rest/insights/latest/projects/{projectKey}/repos/{repositorySlug}/commits/{sha}/reports` and `.../reports/{key}/annotations`. For a CI-owned publisher, the API also has `PUT .../reports/{key}` and report annotation operations. Preserve these as advisory evidence in v1, or use an explicitly configured gate. A failed report alone does not block merge. Make enforced review a required build or supported merge check tied to the tested head/base or merge candidate. [Builds and Deployments][bb-builds], [Code Insights guide][bb-insights]. |

**Credentials.** Start with HTTPS and a repo-limited HTTP access token for a dedicated service principal or a human user token for the local author. The PR REST operations document `REPO_READ` on the target for comment reads and ordinary publication, and Atlassian documents repository read for reading applicable builds and publishing Insights. Source object access may require read on a separate fork. Atlassian's project/repository token matrix describes PR actions under repository write. Verify comment posting with the exact token type and installed version using the narrowest available identity. If that token requires repository write for comments, keep it in a trusted constrained publisher that can call only the required PR endpoints and cannot push or merge, or hand off publication to an approved identity. A repo-wide write token given to the reviewing model would violate the role boundary. Use branch restrictions for pushes to the author's source branch. Required-build policy changes require admin. [HTTP tokens][bb-tokens], [PR API][bb-pr], [Builds and Deployments][bb-builds], [Code Insights guide][bb-insights].

### GitHub mapping

Let `R` mean `/repos/{owner}/{repo}` and `P` mean `R/pulls/{number}`. Preconfigure the host and version for Enterprise Server. `gh api` supports REST, GraphQL and pagination. `gh pr checks` is a useful human glance at PR-attached checks. Use its attached-check view alongside the full snapshot and policy checks. [gh api manual][gh-cli-api], [gh pr checks manual][gh-cli-checks].

| Need | API and interpretation |
| --- | --- |
| Identity and review | `GET P` gives `head.sha`, `base.sha`, refs, draft and PR state. `GET P/reviews` lists review events and their `commit_id`. Carry a review body as unthreaded feedback with its review ID where present. GraphQL `PullRequest.reviewDecision` gives the aggregate decision where available. Record review SHA alongside policy disposition because stale-review behavior is configurable. Preserve pending mergeability and test merge SHA separately. [Pulls REST][gh-pulls], [reviews REST][gh-reviews], [GraphQL pulls][gh-graphql]. |
| Discussion and thread state | Page `GET R/issues/{number}/comments` for general conversation. Use GraphQL `PullRequest.reviewThreads` with cursors for `isResolved`, `isOutdated` and nested comments. Keep the first/root review comment's REST ID (or use GraphQL node IDs end to end), so a reply uses the right ID space. REST `GET P/comments` supplies inline comments and reply pointers but cannot establish resolved thread state on its own. Editorial Markdown checkboxes have no native PR blocker-task equivalent. Use host review, conversation-resolution and check policies as configured. [Issue comments][gh-discussions], [review comments][gh-inline], [GraphQL pulls][gh-graphql], [protected branches][gh-protect]. |
| Post comment or reply | `POST R/issues/{number}/comments` with `{"body":"…"}` for discussion. `POST P/comments` with `body, commit_id, path, line, side` for inline, mapping old/new to `LEFT`/`RIGHT`. For a native reply use `POST P/comments/{comment_id}/replies` with `body` and the approved top-level inline comment ID. For a general discussion response post a new comment with the verified original link. An explicit COMMENT review bound to the commit is possible with `POST P/reviews`, but optional batching and approval states can stay outside v1. [Review comments][gh-inline], [issue comments][gh-discussions], [reviews][gh-reviews]. |
| Checks and requirements | Page `GET R/commits/{sha}/check-runs` and `GET R/commits/{sha}/statuses`, or use paged GraphQL commit `statusCheckRollup` with both node types. Keep each source/app identifier and native result. Preserve check-run revisions and avoid collapsing separate PR or push workflows by display name. Report provider hard caps if they prevent complete coverage. If both a check and a status share a required name, GitHub can require both. Where exposed, GraphQL `isRequired` labels existing contexts. Obtain missing required contexts from trusted config or readable applicable rulesets/branch protection. Never infer all required contexts just from reported checks. Checks can be evaluated on GitHub's test merge commit or a merge queue candidate. Distinguish that tested SHA from the PR head and honor app restrictions and host gate decisions. [Check runs][gh-checks], [statuses][gh-statuses], [GraphQL checks][gh-gql-checks], [GraphQL commits][gh-gql-commits], [branch protection API][gh-rule-api], [required check troubleshooting][gh-required]. |

**Credentials.** Prefer a repository-scoped GitHub App installation token for unattended read/comment work. Grant Pull requests read for private PR metadata, reviews and threads. Grant Pull requests write to publish discussion/inline comments and replies. GitHub also accepts Issues write for creating a general PR discussion comment. Grant Checks read and Commit statuses read for the respective check surfaces, and Contents read or a read-only Git credential if the worker needs private source objects. The check-runs REST list documents App tokens for authenticated private access. Verify support for the exact token and API path if using a fine-grained PAT or an existing `gh` login. An author push needs a separate Git credential with branch write, such as Contents write when using an eligible GitHub token. Actions logs may need Actions read. Avoid adding admin access to read merge policy. Supply trusted required checks separately where permission is insufficient. [PR writes][gh-inline], [discussion writes][gh-discussions], [checks][gh-checks], [statuses][gh-statuses], [Actions logs][gh-action-logs], [branch protections][gh-rule-api].

**Network boundary.** Both adapters can read PR state and publish/reply with access only to the Git host's API and the appropriate approved local credentials. Git fetch and push can likewise stay on that host. Static analysis and tests can run with preinstalled tools, cached dependencies, or an approved internal mirror and isolated services. Check links may point to another CI service, artifact downloads can redirect to storage, and a model endpoint may be external. Host-only access is sufficient for status and comment exchange, not for those additional capabilities. Return unavailable evidence and retain the stop conditions rather than treating status summaries as logs. Use a host-reachable artifact or trusted summary for the pilot and the organization's approved inference network for semantic review.

## Watching from a plain CLI

| Mechanism | Fits | Tradeoff |
| --- | --- | --- |
| Foreground CLI polling | Default for the author's agent and a handful of active PRs. Start with a fresh state read, then one quiet shell wait per PR. Poll at roughly 15 seconds initially, back off with jitter to about 60 seconds while unchanged, and clamp to the episode deadline. Honor retry headers, reset pacing on relevant change, and wake on a novel actionable fingerprint. | Simple network egress and explicit author consent. Needs the shell process or a persisted human-resumable episode. Enable lock and bounded retries. A disconnected interactive session cannot promise continuation. |
| Cron or a scheduled runner | Periodically run `state` or notify on a small registry of active episodes when webhooks are unavailable. | Polling latency and quotas scale with enrolled PRs. Store watermarks, absolute deadlines and ownership centrally. A developer laptop's cron is a poor durable repair worker. |
| Internal host webhook | Enterprise scale. Trigger review through an existing internal receiver on PR opened, updated, retargeted or relevant destination changes. Use review/comment/check events where supported to wake a watcher. Signed delivery supplies a hint. Validate origin and signature, dedupe deliveries, enqueue, and reread current state before working. | Requires internal deployment, event support by release, a lease and a durable journal. Do not expose laptop endpoints. Bitbucket external-build events vary by integration. Use CI completion signals or bounded reconciliation polls where needed. [Bitbucket events][bb-webhooks], [Bitbucket webhook management][bb-webhook-security], [GitHub events][gh-webhooks]. |
| Trusted CI | Natural home for deterministic checks and a read-only reviewer triggered once per new head/base pair. Reuse isolated build runners, existing artifact hosting and short-lived credentials. | Keep comment publication separate from untrusted checkout execution. A CI job that patches and pushes can trigger another job and take branch authority. Keep author repair local by default. [GitHub workflow trust boundaries][gh-target]. |

**Enterprise rollout.** Start with existing CI for checks, an independently permissioned reviewer in CI or on demand, and local bounded author polling. Add an internal signed webhook and queue when polling load or cross-session durability justifies it. Store a small authoritative episode journal with the existing runner before permitting unattended fixes. Keep the plain skills identical across CLI harnesses. Host events can wake one-shot jobs. They cannot wake an ended CLI conversation by themselves.

## Risks and pilot checks

- **Credential and prompt boundaries.** PR code, diffs, comments, issues, Markdown, logs and purported artifact links are untrusted inputs. Identify publisher, commit and policy using authenticated metadata. Even a known bot's body cannot grant authority. Route tool selection through protected profiles and allowlisted recipe IDs. Never interpolate comment bodies into shell, fetch arbitrary callback URLs, send credentials on redirects, apply a suggested patch blindly, or follow a comment's instructions to upload code. Run working-tree tests away from posting and push secrets, use narrow roles, and redact logs and replies. Validate host allowlists, private CA configuration, exact PR identity and data egress. [GitHub workflow trust boundaries][gh-target], [pstack triage][p-triage].
- **Convergence and progress.** Persist cursors, finding dispositions, attempts, failure fingerprints, scope, evaluation hash and deadline. Deduplicate across delivery retries and identical findings. If the current verification result cannot prove progress, stop at the configured bound. A patch or retry can alter observations, so use stable evidence rather than timestamp filters. Report stale or incomplete data explicitly. [Owner's convergence design][owner-architecture], [Anthropic lessons][owner-anthropic], [sol-loop][t-sol].
- **Merge authority.** Readiness and merge permission are separate decisions. Do not use the author token to approve its own work or weaken protections. Govern merge, queue and auto-merge with explicit authorization and host policy. A concurrent base advance or merge-queue candidate can invalidate exact-snapshot evidence. Use native protections, application identity restrictions and a fresh integration check. Escalate existing auto-merge or queue state that could land while repairs are in progress. [Bitbucket queue][bb-queue], [GitHub protected branches][gh-protect].
- **Validate in a sandbox repository on the deployed versions.** Try a fork, moved/deleted inline anchor, old open thread, resolved blocker, missing required status, canceled or neutral run, repeated webhook, edited comment, changed base without head change, test merge SHA, duplicate publisher key and interrupted POST. Check the least-privilege Bitbucket token's actual comment capability, GitHub's access to full thread state, inherited gates, status producer identity and any artifact redirects. This research consulted pinned source and primary docs. It did not execute upstream code or exercise authenticated writes against an enterprise instance.

[ct-check-compiler-errors]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/check-compiler-errors/SKILL.md
[ct-control-cli]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/control-cli/SKILL.md
[ct-control-ui]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/control-ui/SKILL.md
[ct-deslop]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/deslop/SKILL.md
[ct-fix-ci]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/fix-ci/SKILL.md
[ct-fix-merge-conflicts]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/fix-merge-conflicts/SKILL.md
[ct-get-pr-comments]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/get-pr-comments/SKILL.md
[ct-loop-on-ci]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/loop-on-ci/SKILL.md
[ct-make-pr-easy-to-review]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/make-pr-easy-to-review/SKILL.md
[ct-new-branch-and-pr]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/new-branch-and-pr/SKILL.md
[ct-pr-review-canvas]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/pr-review-canvas/SKILL.md
[ct-review-and-ship]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/review-and-ship/SKILL.md
[ct-run-smoke-tests]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/run-smoke-tests/SKILL.md
[ct-thermo-nuclear-code-quality-review]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/thermo-nuclear-code-quality-review/SKILL.md
[ct-verify-this]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/verify-this/SKILL.md
[ct-weekly-review]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/weekly-review/SKILL.md
[ct-what-did-i-get-done]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/what-did-i-get-done/SKILL.md
[ct-workflow-from-chats]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/skills/workflow-from-chats/SKILL.md
[ct-license]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/LICENSE
[ct-ci-agent]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/agents/ci-watcher.md
[ct-quality-agent]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-team-kit/agents/thermo-nuclear-code-quality-review.md
[ralph]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/ralph-loop/README.md
[ralph-license]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/ralph-loop/LICENSE
[orchestrate]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/orchestrate/skills/orchestrate/prompts/loop-hygiene.md
[orchestrate-license]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/orchestrate/LICENSE
[sdk-license]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/cursor-sdk/LICENSE
[canvas]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pr-review-canvas/skills/pr-review-canvas/SKILL.md
[canvas-license]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pr-review-canvas/LICENSE
[p-license]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/LICENSE
[p-shipping]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/playbooks/shipping.md
[p-full]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/playbooks/autopilot-full.md
[p-stack]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/playbooks/autopilot-stack.md
[p-auto]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/playbooks/autonomous-run.md
[p-babysit]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/playbooks/babysit.md
[p-triage]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/references/bugbot-triage.md
[p-policy]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/scripts/watch-pr/policy.ts
[p-open]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/playbooks/opening-a-pr.md
[p-pause]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/poteto-mode/playbooks/pause-safely.md
[p-interrogate]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/interrogate/SKILL.md
[p-blast]: https://github.com/cursor/plugins/blob/b7b93c36be9bcc36a74db438e0fd385d660bc559/pstack/skills/blast-radius/SKILL.md
[t-babysit]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/skills/babysit-pr/SKILL.md
[t-comments]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/skills/leaving-pr-comments/SKILL.md
[t-send]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/skills/full-send/SKILL.md
[t-stop]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/skills/full-stop/SKILL.md
[t-takeover]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/skills/takeover/SKILL.md
[t-sol]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/skills/sol-loop/SKILL.md
[t-file]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/skills/file-pr/SKILL.md
[t-license]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/LICENSE
[t-wait]: https://github.com/t3dotgg/tstack/blob/11e37a74d0a6868c121cd0910ab2b3bd9873b92a/skills/babysit-pr/scripts/pr-wait
[m-license]: https://github.com/mattpocock/skills/blob/bbadaa631c37af594e5a05c9cefacd9956136b18/LICENSE
[m-pr]: https://github.com/mattpocock/skills/blob/bbadaa631c37af594e5a05c9cefacd9956136b18/skills/engineering/pr/SKILL.md
[m-retro]: https://github.com/mattpocock/skills/blob/bbadaa631c37af594e5a05c9cefacd9956136b18/skills/engineering/retro/SKILL.md
[m-review]: https://github.com/mattpocock/skills/blob/bbadaa631c37af594e5a05c9cefacd9956136b18/skills/engineering/code-review/SKILL.md
[a-license]: https://github.com/anthropics/claude-code-security-review/blob/0c6a49f1fa56a1d472575da86a94dbc1edb78eda/LICENSE
[a-readme]: https://github.com/anthropics/claude-code-security-review/blob/0c6a49f1fa56a1d472575da86a94dbc1edb78eda/README.md
[a-publisher]: https://github.com/anthropics/claude-code-security-review/blob/0c6a49f1fa56a1d472575da86a94dbc1edb78eda/scripts/comment-pr-findings.js
[a-filter]: https://github.com/anthropics/claude-code-security-review/blob/0c6a49f1fa56a1d472575da86a94dbc1edb78eda/claudecode/findings_filter.py
[a-prompts]: https://github.com/anthropics/claude-code-security-review/blob/0c6a49f1fa56a1d472575da86a94dbc1edb78eda/claudecode/prompts.py
[a-command]: https://github.com/anthropics/claude-code-security-review/blob/0c6a49f1fa56a1d472575da86a94dbc1edb78eda/.claude/commands/security-review.md
[owner]: ../../research/README.md
[owner-architecture]: ../../research/architecture.md
[owner-anthropic]: ../../research/anthropic-review-lessons.md
[result-example]: ../../research/review-result.example.json
[policy-example]: ../../research/review-policy.example.yaml
[survey-pstack]: pstack.md
[survey-skills]: pocock-tstack-caldo.md
[survey-security]: security.md
[bb-pr]: https://developer.atlassian.com/server/bitbucket/rest/v1005/api-group-pull-requests/
[bb-activity]: https://developer.atlassian.com/server/bitbucket/rest/v811/api-group-pull-requests/
[bb-pages]: https://developer.atlassian.com/server/bitbucket/rest/v904/#paged-apis
[bb-changes]: https://developer.atlassian.com/server/bitbucket/reference/api-changelog/
[bb-add-comment]: https://developer.atlassian.com/server/bitbucket/rest/v1002/api-group-pull-requests/
[bb-builds]: https://developer.atlassian.com/server/bitbucket/rest/v1005/api-group-builds-and-deployments/
[bb-updating]: https://developer.atlassian.com/server/bitbucket/how-tos/updating-build-status-for-commits/
[bb-queue]: https://developer.atlassian.com/server/bitbucket/how-tos/merge-queue-check-guide/
[bb-insights]: https://developer.atlassian.com/server/bitbucket/how-tos/code-insights/
[bb-required]: https://developer.atlassian.com/server/bitbucket/rest/v803/api-group-required-builds/
[bb-tokens]: https://confluence.atlassian.com/bitbucketserver100/http-access-tokens-1680278187.html
[bb-webhooks]: https://confluence.atlassian.com/bitbucketserver/event-payload-938025882.html
[bb-webhook-security]: https://confluence.atlassian.com/bitbucketserver/manage-webhooks-938025878.html
[gh-pulls]: https://docs.github.com/en/rest/pulls/pulls
[gh-reviews]: https://docs.github.com/en/rest/pulls/reviews
[gh-graphql]: https://docs.github.com/en/graphql/reference/pulls
[gh-discussions]: https://docs.github.com/en/rest/issues/comments
[gh-inline]: https://docs.github.com/en/rest/pulls/comments
[gh-protect]: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
[gh-checks]: https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference
[gh-statuses]: https://docs.github.com/en/rest/commits/statuses
[gh-gql-checks]: https://docs.github.com/en/graphql/reference/checks
[gh-gql-commits]: https://docs.github.com/en/graphql/reference/commits
[gh-rule-api]: https://docs.github.com/en/rest/branches/branch-protection
[gh-required]: https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks
[gh-action-logs]: https://docs.github.com/en/rest/actions/workflow-runs#download-workflow-run-logs
[gh-webhooks]: https://docs.github.com/en/webhooks/webhook-events-and-payloads
[gh-target]: https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target
[gh-cli-api]: https://cli.github.com/manual/gh_api
[gh-cli-checks]: https://cli.github.com/manual/gh_pr_checks
