---
name: add-task
description: Use when the user wants something recorded as a task rather than done now - "add this to tasks", "note this down", "put it on the list", or when they describe a bug, idea, or follow-up they are clearly parking for later.
---

# Add a task to docs/TODO.md

## Overview

`docs/TODO.md` is this project's single worklist. It holds *what is left*; the
specs and follow-up docs hold *why*. A task entry points at the detail rather
than restating it.

## Verify before writing

**Check the claim against the code first.** This is the step that earns the
task its keep, and the one most easily skipped.

Every task added so far changed shape once checked:

- "keep the area on by default" — it already defaulted to on, so the work was
  only removing the button.
- "put the setting in settings" — there was no settings screen, and the
  drawer's Settings item was commented out with a no-op `onPress`. The task was
  three times the size it looked.

Read the file, grep the symbol, confirm the line number. Write what is
*actually* true, and say so when it differs from what was assumed.

## Structure

Sections, in file order:

| Section | For |
|---|---|
| `Needs a person, not a test` | Manual verification, decisions, anything an agent cannot do |
| `Bugs` | Broken behaviour |
| `Changes requested` | Working, but should behave differently |
| `Test gaps` | Missing coverage |
| `Deferred by decision` | Deliberately postponed, with the reason |
| `Features not started` | Whole pieces of work |
| `Recently fixed — for context` | Done; never add new work here |

**Item numbers run continuously across sections**, so inserting anywhere but
the end means renumbering everything after it. Renumber descending or the
replacements collide:

```python
for old, new in [(10,11),(9,10),(8,9),(7,8),(6,7),(5,6),(4,5)]:
    s = s.replace(f"### {old}. ", f"### {new}. ")
```

**Renumbering breaks cross-references.** Items refer to each other by number
("see item 7", "gated on item 2 above"). Those are plain text and do not move
with the renumber. After inserting, grep and fix them:

```bash
grep -nE "item [0-9]+" docs/TODO.md
```

## Item shape

```markdown
### 4. Short imperative title

One or two sentences: what it is and why it matters.

- Concrete step, with `path/to/file.ts` and a line number where useful.
- Another step.

Detail: `docs/wherever-the-reasoning-lives.md`.
```

Include what a future reader cannot reconstruct: the file to touch, the
surprise found while verifying, the decision still open. Leave out anything
already written down elsewhere — link instead.

## Finish

- Update the `Last updated` line at the top.
- Commit and push. Message says what the task is and any surprise found while
  verifying it.

## Common mistakes

| Mistake | Instead |
|---|---|
| Restating the user's words as the task | Verify first; write what is actually true |
| Appending at the end of the file | Pick the section that matches the kind of work |
| Inserting without renumbering | Renumber descending |
| Duplicating a spec's reasoning | One line, then link to it |
| Adding to `Recently fixed` | That section is history only |
