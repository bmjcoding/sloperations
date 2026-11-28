# Decision map

Each ticket holds one question, and its answer is recorded once, in that ticket; the map gives each
answer a one-line gist and a link. The map is done when nothing remains to decide before the work
starts, unless its Notes say the effort carries execution too.

Locally the map is `.scratch/<effort>/map.md` with tickets in the skill's file layout. Work a local
map from one session at a time. On a tracker the map is one issue labeled `decision-map`, tickets
are its child issues, each labeled with its type, blocking uses the native dependency link, a
claim is an assignee, and the answer is a comment on the closed issue.

```markdown
## Destination
<one or two lines: the spec, decision or change this effort ends in>
## Notes
<domain, skills every session should use, standing preferences>
## Decisions so far
- [<resolved ticket title>](<link>): <one-line gist of the answer>
## Not yet specified
<in-scope questions you can't yet state precisely>
## Out of scope
- [<dropped ticket title>](<link>): <gist, and why it is beyond the destination>
```

A ticket body is a `## Question` sized to one session; resolving it adds a `## Answer`. Its type
says how it is resolved:

- **research**: facts outside the repository, found without the user through `research`.
- **prototype**: how something should behave or look, built with the user per
  [prototype](prototype.md) and linked from the ticket.
- **grilling**: the default, settled with the user through `grilling` and `domain-modeling`. Never
  answer the user's side yourself.
- **task**: work that must happen before a decision can be made, such as signing up for a service
  to judge its API. The answer records what was done and the facts later tickets need.

In prose, refer to a ticket by its title with the link inside it, never by a bare number.

## Chart the map

1. Settle the destination with `grilling` and `domain-modeling`. It fixes the scope.
2. Scan breadth-first for open decisions. If there are none and the work fits one session, it
   needs no map; ask the user whether they want a spec or tickets instead.
3. Write the map with Destination and Notes filled in and vague questions under Not yet specified.
4. Make a ticket for each question you can state precisely now, even if it is blocked. On a
   tracker, create them all, then add blocking links and cross-references with the real numbers.
5. If you can run subagents, resolve each research ticket in its own, in parallel. Pass each
   subagent its ticket file and tell it to write the `## Answer` in the ticket, set
   `Status: resolved`, and link any note research creates. Then stop; charting resolves nothing else.

## Work through the map

Resolve one ticket per session, except research tickets.

1. Read the map, not every ticket. Take the ticket the user named, or the first on the frontier:
   open, unclaimed, every blocker resolved or dropped. Locally,
   `<planning-skill-dir>/scripts/frontier.sh .scratch/<effort>/issues` prints it, or exits 1 when
   none is takeable.
2. Claim it before any other work: set `Status: claimed` and save, or assign it on a tracker.
3. Resolve it as its type says, reading related ticket bodies as needed.
4. Add the `## Answer`, set `Status: resolved` or close the issue, and add a line to Decisions so
   far.
5. Make tickets for questions the answer made precise, and remove them from Not yet specified. Set
   `Status: dropped` on, or close, any ticket now beyond the destination, and list it under Out of
   scope. Update or delete tickets the answer invalidates.
