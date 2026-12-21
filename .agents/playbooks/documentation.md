# Playbook: writing documentation

For user docs, API documentation, READMEs and onboarding guides that live in the repo
and outlive the task. Reports to the user follow `reports.md` instead.

## 1. Audience

Name the reader before writing: end user, developer using the API, operator deploying
it, or contributor changing it. One document, one main audience; split the file when
two audiences need different things.

## 2. Task

One sentence: what can the reader do after reading? If you can't write it, the document
has no purpose yet; settle that first.

## 3. Structure

- Answer first, then detail. A long document starts with a short summary.
- Headings state the point ("Migrate an existing database"), not the topic
  ("Migration").
- Short paragraphs; lists for steps and options.

## 4. Write

- Active voice, present tense, second person for instructions ("Run the server").
- Every code example is tested and runs as pasted, with real values; a placeholder only
  where the placeholder is the point.
- Define or link each term on first use.

## 5. API docs

For every endpoint or public function: what it does, parameters (type, required,
default), response shape, errors and one worked example. Generate from the contract
(OpenAPI, docstrings) where possible; write by hand only what generation can't say.

## 6. README

What it is, why it exists, a quick start that works as pasted, a commands table, links
to deeper docs. Under 100 lines; the rest belongs in `docs/`.

## 7. Maintain

- Update docs in the same commit as the behavior they describe.
- Each doc names the version it describes, and that version matches the code.
- Check links before committing (`markdown-link-check` or a quick `curl`).

## 8. Check

Give the doc to a fresh reader (or a fresh-context agent) and have them do the task
without asking questions. Where they get stuck, fix the doc.
