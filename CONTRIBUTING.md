# Contribute to DaSheets

Start with a task you can repeat. Describe the browser, build, starting sample, action, expected result and actual result. Use invented data and remove account details. Keep confidential information out of public issues.

For a code change, run the commands in the README. Add a small test that fails on the original behaviour. Show the result after a reload. Include desktop and narrow captures for changes to the preview. Shared package snapshots are listed in shared.json. When a shared file changes, identify the other consumers and include a compatibility check before propagating it.

For a guide change, edit docs/content. Keep stable section anchors and page IDs. Check reader search, the first task and the return path. For a Lab change, follow [the record process](lab/README.md). Include evidence for each new claim and separate sample limitations from measured results.

## Review a patch

Open a focused pull request against main. Include the task ID, environment, reproduction steps, before and after results and any changes to permissions or stored data. Run the tests in the README and the [Lab checks](lab/README.md). Reviewers check the task, a failure case, notices and backwards compatibility before merging. Use the [private reporting route](SECURITY.md) for vulnerabilities.

## Automated checks

Each push and pull request runs two checks. **Application checks** installs the locked dependencies with scripts disabled, runs the type checks and tests, builds the application and verifies its browser entry. **Lab preflight** checks the release files and source references. Run both sets locally before requesting review.

A passing build covers the standalone app. Follow the [capability procedure](docs/capability.md) for the browser task and the failure case. Report the exact commit, platform and outcome. A change to a shared package also needs a check in each affected editor.
