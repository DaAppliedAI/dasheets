/**
 * Engine conformance cases — PROPOSAL. Framework-agnostic: each case throws on failure.
 * The platform can run these against any extension's EngineAdapter before admitting it.
 */
import type { Anchor, EngineAdapter, Transaction } from './index';

export type ConformanceFixture<Doc, Op> = {
  doc: Doc;
  /** A valid edit of one node. */
  edit: (doc: Doc) => Transaction<Op>;
  /** A valid edit that does not touch `anchor`'s node. */
  unrelatedEdit: (doc: Doc) => Transaction<Op>;
  /** A text anchor inside the document. */
  anchor: (doc: Doc) => Anchor;
  /** An edit that changes the anchored text. */
  anchoredEdit: (doc: Doc) => Transaction<Op>;
  /** A structurally invalid transaction. */
  invalid: (doc: Doc) => Transaction<Op>;
  /** Content equality ignoring revision counters. */
  sameContent: (a: Doc, b: Doc) => boolean;
};

export type ConformanceCase = { name: string; run: () => void };

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Conformance: ${message}`);
}

export function engineConformance<Doc, Op>(
  adapter: EngineAdapter<Doc, Op>,
  fixture: ConformanceFixture<Doc, Op>,
): ConformanceCase[] {
  const doc = () => adapter.parse(adapter.serialize(fixture.doc));
  const commit = (d: Doc, tx: Transaction<Op>) => {
    const result = adapter.apply(d, tx);
    assert(result.ok, `expected ${tx.label ?? 'transaction'} to apply: ${JSON.stringify(result)}`);
    return result;
  };
  return [
    {
      name: 'parse(serialize(doc)) round-trips',
      run: () => {
        const once = adapter.serialize(doc());
        assert(JSON.stringify(adapter.serialize(adapter.parse(once))) === JSON.stringify(once), 'serialization is not stable');
      },
    },
    {
      name: 'capabilities declare the contract version',
      run: () => assert(adapter.capabilities().contractVersion === 1, 'unexpected contract version'),
    },
    {
      name: 'outline is bounded and reports truncation',
      run: () => {
        const full = adapter.outline(doc());
        assert(full.text.length > 0, 'outline text is empty');
        const small = adapter.outline(doc(), { maxItems: 1 });
        assert(small.truncated, 'maxItems: 1 must truncate a multi-node document');
        assert(small.text.length <= full.text.length, 'truncated outline is longer than the full one');
      },
    },
    {
      name: 'read returns revisions for every included node and rejects unknown ids',
      run: () => {
        const d = doc();
        const tx = fixture.edit(d);
        const ids = Object.keys(tx.expect);
        const read = adapter.read(d, { ids, format: 'json' });
        for (const id of ids) assert(read.nodeRevisions[id] !== undefined, `missing revision for ${id}`);
        let threw = false;
        try {
          adapter.read(d, { ids: ['does-not-exist'], format: 'json' });
        } catch {
          threw = true;
        }
        assert(threw, 'reading an unknown id must throw');
      },
    },
    {
      name: 'apply is immutable and bumps the revision once',
      run: () => {
        const d = doc();
        const before = JSON.stringify(adapter.serialize(d));
        const result = commit(d, fixture.edit(d));
        assert(JSON.stringify(adapter.serialize(d)) === before, 'apply mutated its input');
        assert(adapter.revision(result.doc) === adapter.revision(d) + 1, 'revision must increase by exactly one');
        assert(result.changed.length > 0, 'changed ids are empty');
      },
    },
    {
      name: 'inverse restores the original content',
      run: () => {
        const d = doc();
        const tx = fixture.edit(d);
        const result = commit(d, tx);
        const undo: Transaction<Op> = {
          ...tx,
          id: `${tx.id}-undo`,
          baseRevision: adapter.revision(result.doc),
          expect: {},
          ops: result.inverse,
        };
        const undone = commit(result.doc, undo);
        assert(fixture.sameContent(undone.doc, d), 'undo did not restore content');
      },
    },
    {
      name: 'untouched nodes keep identical content',
      run: () => {
        const d = doc();
        const result = commit(d, fixture.edit(d));
        const read = (x: Doc, ids: string[]) => JSON.parse(adapter.read(x, { ids, format: 'json' }).content) as Record<string, unknown>;
        const all = adapter.outline(d, { depth: 99, maxItems: 10_000 });
        const ids: string[] = [];
        const walk = (items: typeof all.items) => items.forEach((i) => (ids.push(i.id), walk(i.children ?? [])));
        walk(all.items);
        const untouched = ids.filter((id) => !result.changed.includes(id));
        const a = read(d, untouched), b = read(result.doc, untouched);
        for (const id of untouched)
          assert(JSON.stringify(a[id]) === JSON.stringify(b[id]), `untouched node ${id} changed`);
      },
    },
    {
      name: 'stale transactions are rejected with the stale ids',
      run: () => {
        const d = doc();
        const first = fixture.edit(d);
        const applied = commit(d, first);
        // Prepared against the old revision; its expected node has moved on.
        const second = { ...fixture.edit(d), id: 'second' };
        const result = adapter.apply(applied.doc, second);
        assert(!result.ok && result.reason === 'stale', 'a transaction prepared before an intervening edit must be stale');
        assert(!result.ok && result.reason === 'stale' && result.staleIds.length > 0, 'stale ids missing');
      },
    },
    {
      name: 'invalid transactions are rejected without changing the document',
      run: () => {
        const d = doc();
        const before = JSON.stringify(adapter.serialize(d));
        const result = adapter.apply(d, fixture.invalid(d));
        assert(!result.ok && result.reason === 'invalid', 'invalid transaction was accepted');
        assert(JSON.stringify(adapter.serialize(d)) === before, 'invalid transaction mutated the document');
      },
    },
    {
      name: 'anchors survive unrelated edits and fail after their text changes',
      run: () => {
        const d = doc();
        const anchor = fixture.anchor(d);
        const unrelated = commit(d, fixture.unrelatedEdit(d)).doc;
        assert(adapter.resolveAnchor(unrelated, anchor) !== null, 'anchor lost after an unrelated edit');
        const changed = commit(d, fixture.anchoredEdit(d)).doc;
        assert(adapter.resolveAnchor(changed, anchor) === null, 'anchor still resolves after its text changed');
      },
    },
  ];
}
