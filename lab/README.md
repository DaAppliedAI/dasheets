# DaSheets in the Lab

[Records](records.json) · [Capability tests](../docs/capability.md) · [Publisher handbook](https://daappliedai.org/docs/publish-software)

This source release describes one software artifact and its capabilities. The separate research preview record is reserved for a future visitor-facing trial. Da Environment is the host. This artifact makes no native integration claim.

Run the following from a clean checkout of the tag with full history.

~~~sh
node --test lab/check.test.mjs
node lab/check.mjs --example
node lab/check.mjs
node lab/check.mjs --release DaAppliedAI/dasheets v0.1.0-dev.1
~~~

The release manifest points to an earlier source commit and its tracked entry file. The next source change requires a new pin and a subsequent manifest commit. Keep all capability definitions in the release array.

The official preflight runs on pushes and pull requests. Prereleases skip automatic intake. An authorised regular public release requests private editorial review. Only the Lab can approve a listing. The [template example](example/records.json) is a fictional test fixture.
