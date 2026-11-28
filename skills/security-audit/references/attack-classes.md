# Attack classes

Apply ordinary classes; add each of the eight domains below whose boundary exists to its class rows.

## Ordinary classes

- **Injection.** Input reaching SQL, shell, template, path, redirect or deserializer sinks, through
  values, keys or headers, or stored safely and used later in a dangerous context.
- **Access control.** The right permission on the right resource on every path to the same change,
  including bulk, export, import, admin aliases and body fields that widen scope. On object-ID
  paths, trace two principals against each other's IDs before closing as covered.
- **Files and fetches.** Traversal through encoding or symlinks, archive extraction, temporary
  files, check-then-use races, and server fetches of user-chosen URLs, after redirects too.
- **Crypto and secrets.** Weak token randomness, unchecked signatures, nonce reuse, non-constant-time
  comparison, fallback to no crypto on error, secrets in source, logs or URLs.
- **Logic and feature abuse.** Skipped or replayed steps, non-atomic check-then-act, negative or
  overflowing amounts, missing-config defaults, exports above caller access, error oracles, and a
  guarantee one component gives that the next trusts further than given.
- **Left exposed.** Debug or dev modes reachable in production, unguarded admin, debug, metrics or
  env endpoints, seed or default credentials, security TODOs, and half-finished or hidden features.

## Sweeps before closing a row

- Several reachable call sites of one broken control are several locations of one finding.
- Label the entry wrapper, the broken control and the sink separately; the fix goes at the control.
  A duplicate validator is its own candidate; a rewriting subclass or fallback branch is a location.
- Enumerate the whole family: every codec, parser factory, archive or import operation, outbound
  fetch client, command runner and query builder.

### Web, identity and browser
- **When.** HTTP, proxies, caches, sessions, CSRF, JWT, OAuth, SAML, MFA, recovery, API keys, mTLS,
  and browser DOM, messaging or storage.
- **Invariant.** What uses a request or credential acts on the object the verifier accepted, bound
  to the right origin, audience, session and principal.
- **Check.** Each credential from issue to revoke; parser, proxy, cache and app normalization side
  by side; `Host` and forwarded headers; origin checks on messages, CORS and WebSockets; DOM sinks.
- **Evidence.** The verifier line, the missing binding and an accepted invalid request or token. A
  missing header or cookie flag alone is hardening.

### Data isolation and lifecycle
- **When.** Multi-tenant stores, caches, search, signed links, export, backup, migration, deletion.
- **Invariant.** The original authorization scope holds for every copy and every later state.
- **Check.** The query, key or row policy scoping each read and write; derived copies; jobs and
  migrations without request identity; soft delete and restore.
- **Evidence.** The policy, the path that omits it, and two dummy tenants showing the leak. A tenant
  field on a record is not enforcement.

### Protocols, RPC and queues
- **When.** gRPC, GraphQL transports, custom binary protocols, webhooks, brokers, pub/sub, streams.
- **Invariant.** The peer's authority survives framing, dispatch, retry, replay and ack order.
- **Check.** Peer identity at each hop and how it becomes the app principal; per-item checks in
  streams and batches; reply correlation; duplicate, late and dead-lettered messages.
- **Evidence.** Two parsers disagreeing on one decoded value, or a bounded in-memory replay that
  breaks the invariant. "Internal" is not authentication.

### AI agents and MCP
- **When.** Prompts built from untrusted input, retrieval, agent memory, tools, MCP, model output.
- **Invariant.** Lower-trust content cannot reach another principal's context, authority the
  requester lacks, or an action approved with other arguments or identity.
- **Check.** Who writes each context and memory source; tool handlers re-checking the requester on
  the named resource; approval bound to final arguments; MCP tools tied to the authenticated
  connection; model output reaching HTML, shell or SQL.
- **Evidence.** A code-level boundary failure. Prompt injection alone is not a finding, and a
  guardrail prompt is not a control.

### Cloud, CI and release
- **When.** IAM, infrastructure as code, containers, ingress, dependencies, CI, artifacts, updates.
- **Invariant.** The effective identity and policy are as intended, and artifacts stay bound to inputs.
- **Check.** The active overlay; workload identity against what it reaches; which event starts a
  workflow, whose code it runs and which secrets it holds; unpinned inputs; same-origin checksums.
- **Evidence.** A lower-trust actor influencing a consumed input, and the privileged result. A
  vulnerable dependency without a reachable use is a hardening note, not a finding.

### Desktop, mobile and local IPC
- **When.** Deep links, webview bridges, exported components, privileged helpers, local sockets.
- **Invariant.** Authority comes from the real peer or user presence, never a claimed sender or path.
- **Check.** OS peer credentials or code identity per channel; bridge authorization per operation
  after parsing; the final path a helper writes; state across account switch.
- **Evidence.** The attacker's start, such as another app or OS user, and the operation gained.
  Harm within one account's own authority is not a finding.

### Native code and memory safety
- **When.** C, C++, unsafe Rust, FFI, parsers and decoders, loaders, JITs, kernel interfaces.
- **Invariant.** Bounds, lifetimes, ownership and ABI contracts hold for the worst accepted input.
- **Check.** Each untrusted length and offset through every caller; integer width and sign;
  ownership across FFI; library search order; repeated reads of user memory.
- **Evidence.** A realistic input reaching the fault in a test, fuzz target or sanitizer run. Claim
  only the effect observed; a crash is not code execution.

### Resource exhaustion
- **When.** Untrusted work can use shared CPU, memory, disk, connections, queues or paid spend.
- **Invariant.** Accepted work has a bounded cost and is cleaned up on cancel, retry and failure.
- **Check.** Body and message caps; concurrency and deadlines; superlinear parsing or regex;
  decompression ratios; per-tenant quotas; retries that amplify.
- **Evidence.** An input-to-cost path, the missing bound and a shared consequence, by analysis or a
  small fixture. Never load-test. A missing rate limit alone is hardening.

Adapted and rewritten from usestrix/strix at aa66dc2 under Apache-2.0; see [LICENSE](../LICENSE).
