# Contribute to DaSheets

Start with a task you can repeat. Describe the browser, build, starting sample, action, expected result and actual result. Use invented data and remove account details. Keep confidential information out of public issues.

For a code change, run the commands in the README. Add a small test that fails on the original behaviour. Show the result after a reload. Include desktop and narrow captures for changes to the preview. Shared package snapshots are listed in shared.json. When a shared file changes, identify the other consumers and include a compatibility check before propagating it.

For a guide change, edit docs/content. Keep stable section anchors and page IDs. Check reader search, the first task and the return path. For a Lab change, follow [the record process](lab/README.md). Include evidence for each new claim and separate sample limitations from measured results.

## Review a patch

Open a focused pull request against main. Include the task ID, environment, reproduction steps, before and after results and any changes to permissions or stored data. Run the tests in the README and the [Lab checks](lab/README.md). Reviewers check the task, a failure case, notices and backwards compatibility before merging. Use the [private reporting route](SECURITY.md) for vulnerabilities.
