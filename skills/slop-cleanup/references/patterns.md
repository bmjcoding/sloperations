# Patterns that pass

The shapes the template rules and type checkers accept for findings that builders hit again and
again. Fix the code this way; never hide it from the rule (a cast, a spread, a `# type: ignore`).

## An optional value from a library (`str | None`)

A field typed `str | None` (a workflow SDK's `workflow_id`, an environment variable) narrows only
through a check the type checker can see. Raise when it is missing; do not `assert` (stripped under
`-O`) or `cast`.

```python
workflow_id = info.workflow_id
if workflow_id is None:
    raise RuntimeError("expected to run inside a workflow")
```

## `.get` after an `isinstance` test

A type checker narrows names and attribute chains, not call results, so
`(d.get("meta") if isinstance(d.get("meta"), dict) else {}).get("name")` still reads as optional.
Bind the value to a name first, then test the name.

```python
raw = payload.get("meta")
meta = raw if isinstance(raw, dict) else {}
name = meta.get("name")
```

## FastAPI dependencies (`B008`)

A call in a default (`db=Depends(get_db)`) fails `B008`. Put the dependency in the annotation:

```python
from typing import Annotated
from fastapi import Depends

def route(db: Annotated[Session, Depends(get_db)]) -> Item: ...
```

Under `from __future__ import annotations`, FastAPI resolves the annotation at run time from the
module's globals, so the names in it (`Session`, `get_db`) must be real imports, never under
`if TYPE_CHECKING:`.

## A broad `except` (`BLE001`)

`except Exception` passes when the handler re-raises or records the error with its traceback;
otherwise catch the specific exceptions the call raises.

```python
try:
    store.save(item)
except Exception as exc:
    raise StoreError("save failed") from exc      # chained: passes
# or: except Exception: logger.exception("save failed")   (logged with its traceback: passes)
```

## `role` on an SVG component (`jsx-a11y/prefer-tag-over-role`)

A decorative icon takes `aria-hidden="true"` and no role. A meaningful inline SVG keeps
`role="img"` with its `aria-label`; that is correct markup the rule cannot tell apart, so it gets an
inline suppression with its reason (a baseline row), or the owner turns the rule off for icon
components in the cleanup config with the reason. Spreading the attributes from an object to slip
past the rule hides the finding without changing the markup.
