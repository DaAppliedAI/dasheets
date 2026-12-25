/**
 * Truthful saving for optimistic editors. Transactions are sent to the host one at a time, in order.
 * Nothing is reported as saved until the host acknowledges it. A refusal or a failed request pauses
 * saving: later edits are refused (so they cannot be built on a version the host never accepted),
 * the unsaved transactions stay in memory, and the student chooses to retry or reload.
 */
import type { SaveState } from './prefs';

export type SaveSnapshot = {
  state: SaveState;
  /** Plain-language status for the student. */
  detail: string;
  /** Transactions applied on screen but not acknowledged by the host. */
  unsaved: number;
  /** True while saving is paused after a failure; new edits must be refused. */
  blocked: boolean;
  /** Retrying can help (the request failed); it cannot after a refusal such as a stale revision. */
  canRetry: boolean;
};

export type SaveResult = { ok: true } | { ok: false; reason: string; diagnostics?: Array<{ message: string }> };

type Failure = { kind: 'refused' | 'unreachable'; reason: string; message: string };

export class SaveQueue<T> {
  private queue: T[] = [];
  private inflight = false;
  private failure: Failure | null = null;
  private disposed = false;

  constructor(
    private readonly send: (tx: T) => Promise<SaveResult>,
    private readonly onChange: (snapshot: SaveSnapshot) => void,
  ) {}

  /** Queue a transaction that is already applied on screen. Returns false (and queues nothing) while paused. */
  push(tx: T): boolean {
    if (this.failure) return false;
    this.queue.push(tx);
    void this.pump();
    return true;
  }

  get blocked() {
    return !!this.failure;
  }

  get unsaved() {
    return this.queue.length;
  }

  /** Mark the on-screen version as out of date (e.g. another change arrived while edits were unsaved). */
  conflict(message: string) {
    if (this.failure) return;
    this.failure = { kind: 'refused', reason: 'stale', message };
    this.emit();
  }

  retry() {
    if (!this.failure || this.failure.kind !== 'unreachable') return;
    this.failure = null;
    void this.pump();
  }

  /** Forget the unsaved transactions (after reloading the saved version). Returns what was dropped. */
  discard(): T[] {
    const dropped = this.queue;
    this.queue = [];
    this.failure = null;
    this.emit();
    return dropped;
  }

  /** Stop reporting to an unmounted view; queued work keeps its state. `attach` resumes (React may remount). */
  dispose() {
    this.disposed = true;
  }

  attach() {
    this.disposed = false;
    this.emit();
    void this.pump();
  }

  snapshot(): SaveSnapshot {
    const unsaved = this.queue.length;
    if (this.failure) {
      const changes = `${unsaved} change${unsaved === 1 ? '' : 's'}`;
      return {
        state: this.failure.kind === 'unreachable' ? 'offline' : 'error',
        detail: this.failure.kind === 'unreachable'
          ? `Not saved: storage did not answer. ${changes} are still open here; keep this editor open and try again.`
          : `Not saved: ${this.failure.message} ${changes} could not be saved.`,
        unsaved,
        blocked: true,
        canRetry: this.failure.kind === 'unreachable',
      };
    }
    if (this.inflight || unsaved) return { state: 'saving', detail: 'Saving…', unsaved, blocked: false, canRetry: false };
    return { state: 'saved', detail: 'Saved', unsaved: 0, blocked: false, canRetry: false };
  }

  private emit() {
    if (!this.disposed) this.onChange(this.snapshot());
  }

  private async pump(): Promise<void> {
    if (this.inflight || this.failure) return;
    const tx = this.queue[0];
    if (tx === undefined) return this.emit();
    this.inflight = true;
    this.emit();
    try {
      const result = await this.send(tx);
      if (result.ok) this.queue.shift();
      else {
        const message = result.reason === 'stale'
          ? 'this changed somewhere else first. Reload the saved version to continue.'
          : (result.diagnostics?.[0]?.message ?? `the change was refused (${result.reason}).`);
        this.failure = { kind: 'refused', reason: result.reason, message };
      }
    } catch (error) {
      this.failure = { kind: 'unreachable', reason: 'unreachable', message: error instanceof Error ? error.message : String(error) };
    }
    this.inflight = false;
    if (this.failure) return this.emit();
    return this.pump();
  }
}
