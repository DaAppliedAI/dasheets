import type { EngineAdapter, Transaction, CommitResult } from '@da-editor/contract';

// Local browser preview only. The native host supplies its own object and preference ports.
export function localHost<D, Op>(engine: EngineAdapter<D, Op>, initial: D, storage: Storage) {
  const id = engine.documentId(initial);
  const key = 'da-preview/1/' + id;
  const load = () => {
    const json = storage.getItem(key);
    const doc = json === null ? initial : engine.parse(JSON.parse(json));
    if (engine.documentId(doc) !== id) throw new Error('Saved document identity mismatch');
    return doc;
  };
  return {
    load: async () => load(),
    async commit(tx: Transaction<Op>): Promise<CommitResult<Op>> {
      const write = (): CommitResult<Op> => {
        const current = load();
        if (tx.documentId !== id) return {ok:false, reason:'forbidden', diagnostics:[]};
        if (tx.baseRevision !== engine.revision(current))
          return {ok:false, reason:'stale', diagnostics:[], staleIds:[id]};
        const update = engine.apply(current, tx);
        if (!update.ok) return update;
        storage.setItem(key, JSON.stringify(engine.serialize(update.doc)));
        return {ok:true, revision:engine.revision(update.doc), inverse:update.inverse,
          changed:update.changed, warnings:update.warnings};
      };
      return globalThis.navigator?.locks ? navigator.locks.request(key, write) : write();
    },
    preferences: {
      get: (name: string) => storage.getItem(key + '/prefs/' + name),
      set(name: string, value: string | null) {
        const k = key + '/prefs/' + name;
        if (value === null) storage.removeItem(k);
        else storage.setItem(k, value);
      }
    }
  };
}
