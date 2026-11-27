# NET Architect (NCI Edition)

A fork of CPR NET Architect 0.6.1 (MIT, NET Architect contributors) for Foundry v12 and Cyberpunk RED Core. The first commit is upstream 0.6.1 unchanged; diff against it to see what this edition changes. Never edit the original `cpr-net-architect` module or any other author's module; this one only reads the original's data. Tests: `npm test` and `npm run check`.

## Agent skills

### Issue tracker

Issues and specs are local markdown files under `.scratch/<feature>/`, kept out of git. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix), as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the root. See `docs/agents/domain.md`.
