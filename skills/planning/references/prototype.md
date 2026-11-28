# Prototype

A prototype is throwaway code that answers one question; write the question at the top, where the
user sees it. A question about logic or state gets a logic prototype, and one about how a page
should look gets UI variants. If it is ambiguous and the user is away, pick by the surrounding
code, a module for logic and a page for UI, and state the assumption at the top.

- Put it beside the code it is for, with `prototype` in the file or route name, following the
  project's routing conventions. It starts with one command or opens by double-click.
- Keep state in memory. If persistence is the question, use a scratch database or file whose name
  says to wipe it. Skip tests, abstractions and error handling it doesn't need to run.
- Show the full relevant state after every action or variant switch.

## Logic

- Write the logic as a pure module with no DOM access, so it can move into the real code: a
  reducer `(state, action) => state`, a state machine when which actions are legal is the
  question, or pure functions over a plain type.
- Wrap it in one HTML file with inline CSS and JavaScript and no framework, bundler or server,
  labeled in the domain's language for a non-developer. Show the question, the current state as
  labeled fields, one button per action, and one tab per scenario: the happy path, a tricky edge
  case and an attempt at something that should be illegal. Each scenario resets to a known state
  and steps through the real buttons.

## UI

- Build three variants, at most five, that differ in layout, information hierarchy or primary
  action, not only in color or copy. Variants read real data; point any writes at stubs.
- Render them on the page that would host them, selected by a `?variant=` URL parameter, keeping
  that page's data loading. Add a throwaway route only when no host page exists.
- Add one switcher fixed at the bottom center: previous and next arrows that wrap around, the
  current variant's name, and the left and right arrow keys except while an input, textarea or
  editable element has focus. It updates the URL parameter and is hidden in production builds.

## When it has answered

Record which option won, why, and the question it settled in the ticket or spec. Keep the
prototype out of the main branch; if the user wants it kept, commit it to a throwaway branch and
link that branch from the ticket.
