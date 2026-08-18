---
name: show-tasks
description: Use when the user asks to see the task list, the TODO, what is left, what is outstanding, or what still needs doing on this project.
---

# Show the task list

## Overview

The list lives in `docs/TODO.md`. Companion to `add-task`, which writes to it.

## The output

The response **is** the full contents of `docs/TODO.md`, reproduced verbatim:
every section, every numbered item, every checkbox and table, in file order,
with its markdown intact.

Read the file, then output what it says. The user asked to read their list, not
to hear about it — they will scan it themselves.

Nothing else belongs in the response: no summary, no counts, no "here are the
highlights", no reordering by your judgement of priority, no commentary on
which items you think matter. If the file is long, it is still shown in full.

## After showing it

Stop. Wait for what they want to do next.

The one exception: if `docs/TODO.md` does not exist, say so in a sentence and
offer to create it — do not invent a list.
