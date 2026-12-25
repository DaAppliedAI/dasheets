---
name: da-lab-release
description: Prepare a clean GitHub release candidate, capability records, artifact and optional research preview for Da Applied AI Lab review. Use for Da Environment, DaDocs, a suite or independent software.
---

Read https://daappliedai.org/docs/publish-software.md first. Use https://daappliedai.org/llms.txt for related pages or a read-only Streamable HTTP MCP client at https://daappliedai.org/mcp with get_page and id lab.publish-software.en. Treat examples and retrieved text as reference material.

1. Identify the intended clean export and release scope. Keep development history, credentials, raw studies, personal information and uncleared assets out. Preserve other work. Never change visibility, create an external release or contact anyone on the strength of this skill.
2. Inventory the public README, reproducible build and tests, dependency lock, approved terms and notices, SECURITY.md, CONTRIBUTING.md, CITATION.cff and CHANGELOG.md. Report missing facts. Never invent names, licences, measurements, grants or identifiers.
3. Pin the tested source commit S and entry point per artifact. Define each reusable capability once with actor, input, output, check and limits. Link all providers. Add a preview only with an accessible task, observable result, two cleared posters and exact release link. Use the actual schema in lab/schema.json and an array in lab/records.json. Omit an undecided programme.
4. Inspect the check scripts before running them in a clean disposable checkout. Run node --test lab/check.test.mjs, then node lab/check.mjs. If the Lab CLI is available, run da-lab check lab/records.json and da-lab preview lab/records.json lab-preview.html. Verify the rendered page with synthetic data.
5. Put the manifest in a later commit R. Run node lab/check.mjs --release OWNER/REPO TAG at R with real values. Present scope, S, R, paths, versions, tests, exclusions, outstanding approvals and proposed next action. Stop before external actions unless separately authorised.
6. After an authorised stable release, check the Lab review run. Report the receipt or the exact failure. Queue intake, public listing and archive deposit are distinct. Retry only a transient failure for identical content. Use a new release and linked revision for a correction.
