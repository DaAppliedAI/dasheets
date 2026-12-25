/**
 * Portable document contract.
 *
 * Owned by the platform once accepted (see docs/protocol-proposals/0001-documents.md).
 * Everything here is plain data so it can cross postMessage, IPC and the network.
 *
 * Two contracts live here:
 * - `DocumentService`: what the host exposes to apps and agents for one document.
 * - `EngineAdapter`: what an app's headless engine gives the host so the host can
 *   read, validate and commit while no editor is mounted.
 */
import { z } from 'zod';

export const CONTRACT_VERSION = 1;

/* ------------------------------------------------------------------ anchors */

/** A text range inside one text-bearing node, checked by exact quote. */
export const textTargetSchema = z.strictObject({
  kind: z.literal('text'),
  nodeId: z.string().min(1).max(64),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  quote: z.string().max(20_000),
});
/** Whole objects (frames, shapes, images, slides...). */
export const objectsTargetSchema = z.strictObject({
  kind: z.literal('objects'),
  nodeIds: z.array(z.string().min(1).max(64)).min(1).max(200),
});
/** Spreadsheet range (engine-specific notation, e.g. "B2:D9"). */
export const rangeTargetSchema = z.strictObject({
  kind: z.literal('range'),
  sheet: z.string().min(1).max(120),
  range: z.string().min(1).max(40),
});
export const anchorSchema = z.strictObject({
  documentId: z.string().min(1).max(128),
  /** Document revision the anchor was captured at. */
  revision: z.number().int().min(0),
  target: z.discriminatedUnion('kind', [textTargetSchema, objectsTargetSchema, rangeTargetSchema]),
});
export type TextTarget = z.infer<typeof textTargetSchema>;
export type ObjectsTarget = z.infer<typeof objectsTargetSchema>;
export type RangeTarget = z.infer<typeof rangeTargetSchema>;
export type Anchor = z.infer<typeof anchorSchema>;

/* ------------------------------------------------------------- diagnostics */

export type Severity = 'error' | 'warning' | 'info';
export type Diagnostic = {
  code: string;
  severity: Severity;
  message: string;
  nodeId?: string;
};

/* ---------------------------------------------------------------- actors */

export type Actor =
  | { kind: 'person' }
  /** Legacy reader input; normalized to person by readActor. */
  | { kind: 'student' }
  | { kind: 'agent'; taskId: string; runId: string }
  /** Deterministic engine work such as pagination, never model output. */
  | { kind: 'system'; reason: string };

/* ------------------------------------------------------------ transactions */

/**
 * A batch of engine-specific operations committed atomically.
 * `expect` lists the node revisions the author read. If any listed node has
 * changed since, the transaction is stale and must be re-prepared from a fresh
 * read — never silently applied over newer work.
 */
export type Transaction<Op = unknown> = {
  id: string;
  documentId: string;
  baseRevision: number;
  expect: Record<string, number>;
  actor: Actor;
  ops: Op[];
  /** Human label for history ("Shorten paragraph", "Move card"). */
  label?: string;
  /** Transactions sharing a group undo together. */
  group?: string;
};

export type ApplyResult<Doc, Op> =
  | { ok: true; doc: Doc; inverse: Op[]; changed: string[]; warnings: Diagnostic[]; written?: string[] }
  | { ok: false; reason: 'stale'; staleIds: string[]; diagnostics: Diagnostic[] }
  | { ok: false; reason: 'invalid'; diagnostics: Diagnostic[] };

/* ----------------------------------------------------------------- reads */

export type OutlineItem = {
  id: string;
  kind: string;
  /** Role or name, e.g. "page", "card", "title". */
  label?: string;
  /** First words of text content, never the whole body. */
  summary?: string;
  words?: number;
  children?: OutlineItem[];
  /** Number of descendants omitted because of depth or size limits. */
  collapsed?: number;
};
export type Outline = {
  documentId: string;
  revision: number;
  engine: string;
  title: string;
  items: OutlineItem[];
  /** Compact text form for model context (token-efficient). */
  text: string;
  truncated: boolean;
};
export type OutlineRequest = { depth?: number; maxItems?: number };

export type ReadFormat = 'json' | 'html' | 'text';
export type ReadRequest = { ids: string[]; format: ReadFormat; maxChars?: number; textCoordinates?: 'node_utf16' };
export type ReadResult = {
  documentId: string;
  revision: number;
  format: ReadFormat;
  content: string;
  textCoordinates?: 'node_utf16';
  /** Revisions of every node included, to put into a later Transaction.expect. */
  nodeRevisions: Record<string, number>;
  truncated: boolean;
};

/* ------------------------------------------------------------- proposals */

export type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'stale';
export type Proposal<Op = unknown> = {
  id: string;
  documentId: string;
  createdAt: number;
  tx: Transaction<Op>;
  explanation: string;
  anchors: Anchor[];
  status: ProposalStatus;
};

export type CommitResult<Op = unknown> =
  | { ok: true; revision: number; inverse: Op[]; changed: string[]; warnings: Diagnostic[] }
  | { ok: false; reason: 'stale' | 'invalid' | 'forbidden'; diagnostics: Diagnostic[]; staleIds?: string[] };

export type DocumentChange = {
  documentId: string;
  revision: number;
  txId: string;
  actor: Actor;
  changed: string[];
};

/* ---------------------------------------------------------- capabilities */

export type Capabilities = {
  engine: string;
  engineVersion: string;
  contractVersion: number;
  ops: string[];
  reads: ReadFormat[];
  anchors: Array<'text' | 'objects' | 'range'>;
  /** HTML authoring subset version, when the engine compiles HTML into its model. */
  htmlSubset?: string;
  /** Public protocol v1: semantic writes exclude ancestor/cache invalidations. */
  mutationFootprintVersion?: 1;
  /** Public protocol v1: schema for one supported agent authoring operation. Discovery is not a grant. */
  operationSchema?: Record<string, unknown>;
};

/* --------------------------------------------------- host-facing service */

/** What the host exposes for one document. Apps and agents only see this. */
export interface DocumentService<Op = unknown> {
  capabilities(): Promise<Capabilities>;
  outline(request?: OutlineRequest): Promise<Outline>;
  read(request: ReadRequest): Promise<ReadResult>;
  validate(tx: Transaction<Op>): Promise<{ ok: boolean; diagnostics: Diagnostic[] }>;
  propose(tx: Transaction<Op>, explanation: string, anchors?: Anchor[]): Promise<Proposal<Op>>;
  decide(proposalId: string, accept: boolean): Promise<CommitResult<Op>>;
  /** Direct commit; the host decides per actor whether review is required. */
  commit(tx: Transaction<Op>): Promise<CommitResult<Op>>;
  subscribe(listener: (change: DocumentChange) => void): () => void;
}

/* ------------------------------------------------- engine-facing adapter */

/**
 * The headless half of an app. Pure and synchronous: no DOM, no network,
 * no storage. The host owns persistence, permissions and history.
 */
export interface EngineAdapter<Doc, Op> {
  readonly engine: string;
  readonly engineVersion: string;
  capabilities(): Capabilities;
  /** Parse and validate a stored document (throws on invalid input). */
  parse(json: unknown): Doc;
  serialize(doc: Doc): unknown;
  documentId(doc: Doc): string;
  revision(doc: Doc): number;
  nodeRevision(doc: Doc, id: string): number | undefined;
  outline(doc: Doc, request?: OutlineRequest): Outline;
  read(doc: Doc, request: ReadRequest): ReadResult;
  validate(doc: Doc, tx: Transaction<Op>): { ok: boolean; diagnostics: Diagnostic[] };
  apply(doc: Doc, tx: Transaction<Op>): ApplyResult<Doc, Op>;
  /** Resolve an anchor against the current document; null when it no longer matches. */
  resolveAnchor(doc: Doc, anchor: Anchor): Anchor | null;
}

export const newId = (prefix = 'n') =>
  `${prefix}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

/** Read persisted actors, including the legacy student kind. */
export function readActor(actor: Actor): Actor { return actor.kind === 'student' ? { kind: 'person' } : actor; }
