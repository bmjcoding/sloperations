# Real-app proof

Use when a contract shows only in the running app, such as a UI, CLI or TUI
session, or service, or when no CI-safe seam reaches a regression. A compile or
a bare pass status without observed actions and end state is not real-app proof.

## Recipe

Build from the repo's own dev command and harness such as Playwright or Cypress
specs, PTY or tmux scripts, or HTTP calls before a generic one. Keep a reusable
harness with test scripts; for a one-off fix check, reuse an existing recipe, or
script only the reported journey in scratch. The recipe has five parts:

- **Launch:** before launching or dry-running, point every write target such as
  data directories, databases, throwaway homes, sandbox credentials, providers
  or sinks at run-owned state or an authorized test destination; if any cannot
  be isolated, stop before launch and report that effect unverified. Give the
  command reaching a usable state from an empty data directory, migrations and
  seed included, plus its usable signal, not a health check passing mid-init.
- **Identity check:** one read-only check, run first and whenever a result looks
  wrong, verifying the responding endpoint belongs to the process this run
  launched, and that its build ID or digest, or a revision only when that tells
  the builds apart, matches the build under test. Never drive an instance this
  run did not start; for an app that allows one instance, run builds one after
  another with teardown, reset and this check between them.
- **Journey:** one entry per driven journey, growing the map as features are
  proved rather than mapping unrelated features up front. Record entry points,
  preconditions, driver commands on stable handles such as ARIA labels, data
  attributes, prompt strings or routes, and observable end state. Missing seed
  preconditions fail and record the reason; never weaken a journey to pass.
- **Evidence:** record the action and produced state, not only the final screen.
  Check visible effects and persisted ones such as files, rows or sent messages,
  reading persisted state back through a second view or read-only query. Drive
  the real user path, never internal setters or test-only endpoints; mock only
  existing external boundaries. Verify what dry-run or test modes skip by
  watching isolated files, network and git refs, not by name. Redact secrets.
- **Cleanup:** stop only what this run started, by process ID or handle, never
  by name, and remove all scratch state and run-owned targets after passing and
  failed runs alike. Evidence survives cleanup at a location the recipe names.

Prove a new recipe once: launch, identity check, one journey, evidence, cleanup,
then confirm the evidence remains. In a stand-in such as a container for a fresh
machine or local stack for a remote one, list every setup step the stand-in did
that the target will not; those stay unverified until run on the target.
