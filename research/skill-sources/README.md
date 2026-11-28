# Skill source surveys

Read-only surveys of the public skill repositories this set draws from, written on 2026-11-28
against pinned commits. Each records every upstream skill's primitives, license and an adopt, adapt
or skip verdict, which `upstream/watch.json` and the skills' `LICENSE` files follow.

- [pstack.md](pstack.md): Cursor's pstack, all 62 skills, agents and playbooks.
- [pocock-tstack-caldo.md](pocock-tstack-caldo.md): mattpocock/skills, t3dotgg/tstack and
  caldoai/skills.
- [security.md](security.md): Cloudflare's security-audit skill, Anthropic's security review,
  NVIDIA SkillSpector, Strix and the offline scanners.
- [pr-loop.md](pr-loop.md): the pull request review and repair loop, with the `prctl` contract.
- [t3-pr-watch.md](t3-pr-watch.md): how T3 Code watches pull requests, and what `watch` copies.

The surveys use working names: `code-review` is now `diff-review`, and `pr-babysit` is `watch`.
