# Playbook: reports and written output

## Task report to the user (end of a task)
Use this shape, and leave out empty parts:
```
Outcome:      one or two sentences: what now works or what was found
Changed:      files or areas, one line each
Verified:     each check that ran, with its result and its evidence: a test name,
              the command with its output, or the file a `verify-<app>` run saved
              (screenshot, recording, transcript, response body)
Not verified: what you could not check, and why
Risks / open: decisions needed, known limits
Next:         the one next step, if there is one
```
- Lead with the outcome. No narration of steps, no restated code or passing output.
- Numbers carry units, the comparison point and where they came from.
- Say "I don't know" or "not checked" plainly; never imply something was verified. A
  check with no evidence to point at goes under "Not verified".

## Documents for people (findings, proposals, docs)
- Know the reader and the decision they must make; put the answer or recommendation first
  (a 3-line TL;DR), then the evidence.
- One idea per paragraph; headings that say the point ("Caching cuts cost 40%"), not the
  topic ("Caching").
- Separate facts, estimates and opinions. Link every external claim to its source.
- Tables for comparisons, diagrams (Mermaid) for flows and structure, prose for reasoning.
- Cut anything the reader won't act on. If a section has no reader, delete it.
