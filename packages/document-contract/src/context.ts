/**
 * Context management for document agents, engine-agnostic.
 *
 * Two jobs:
 * 1. `checkBrief` — deterministic coverage of assessment requirements by the document's sections
 *    (no model). It is shown to the student and given to the model reviewer as grounding.
 * 2. `buildPacket` — assemble exactly what the model sees for a task tier, ordered stable-first so
 *    prompt caching works, trimmed to a token budget, with every part inspectable.
 */


/* -------------------------------------------------------------- sections */

/** A reading-order slice of a document: a heading and the text under it. */
export type Section = { id: string; heading: string; text: string; nodeIds: string[]; words: number; /** Enclosing title (page or part heading) for context. */ parent?: string };

export type DocumentFacts = {
  pages: number;
  words: number;
  /** Structured citations (citation atoms). */
  citations: number;
  /** Plain-text markers such as "[1]" or "(Apple, 2024)". */
  looseCitations: number;
  hasReferenceList: boolean;
  citeStyle: string;
};

/* ---------------------------------------------------------- brief checks */

export type Requirement = { id: string; text: string };
export type CoverageStatus = 'met' | 'partial' | 'missing' | 'unknown';
export type Coverage = {
  id: string;
  status: CoverageStatus;
  /** Plain-language reason shown under the requirement. */
  note: string;
  /** Where the requirement is (best) addressed. */
  evidence?: { sectionId: string; nodeId: string; quote: string };
  /** Words from the requirement that the best section does not mention yet. */
  missing?: string[];
};

const stop = new Set(
  'a an the and or of to in on for with by at from as is are be this that it its your you their them they least one two three four five six use using used give show discuss include including introduce explain describe write make how what why when which who whom whose least each every any some at about into over under than then there these those such can should must will would may also not no do does did only per via both whether own'.split(' '),
);
const generic = new Set('page pages designed general reader readers cite source sources apa mla format word pdf submit hand words document report essay assignment brief answer question'.split(' '));

export function stem(word: string) {
  let w = word.toLowerCase().replace(/[’']s?$/, '');
  if (w.length > 6 && w.endsWith('ations')) w = w.slice(0, -6) + 'at';
  else if (w.length > 5 && w.endsWith('ation')) w = w.slice(0, -5) + 'at';
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 5 && /(er|or)$/.test(w)) w = w.slice(0, -2);
  if (w.length > 5 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}
const words = (text: string) => text.toLowerCase().match(/[a-z][a-z’']*/g) ?? [];
export function keyTerms(text: string) {
  return [...new Set(words(text).filter((w) => w.length > 2 && !stop.has(w) && !generic.has(w)).map(stem))];
}

const numberWords: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const num = (s: string) => numberWords[s.toLowerCase()] ?? Number(s.replace(/,/g, ''));

function bestSentence(text: string, terms: string[]) {
  const sentences = text.match(/[^.!?\n]+[.!?]?/g) ?? [text];
  let best = '', score = -1;
  for (const s of sentences) {
    const set = new Set(words(s).map(stem));
    const hit = terms.filter((t) => set.has(t)).length;
    if (hit > score) {
      score = hit;
      best = s.trim();
    }
  }
  return best.length > 140 ? `${best.slice(0, 139)}…` : best;
}

type Rule = { status: CoverageStatus; note: string } | null;

function lengthRule(text: string, facts: DocumentFacts): Rule {
  const pages = text.match(/\b(\w+)\s*(?:to|-|–)\s*(\w+)\s+pages?\b/i) ?? text.match(/\b(?:up to|max(?:imum)?|no more than)\s+(\w+)\s+pages?\b/i);
  if (pages) {
    const lo = pages.length > 2 && pages[2] ? num(pages[1]!) : 1, hi = num(pages[pages.length > 2 && pages[2] ? 2 : 1]!);
    if (!Number.isNaN(lo) && !Number.isNaN(hi)) {
      const ok = facts.pages >= lo && facts.pages <= hi;
      return { status: ok ? 'met' : 'missing', note: `${facts.pages} page${facts.pages === 1 ? '' : 's'} (asked for ${lo === hi || lo === 1 ? `up to ${hi}` : `${lo}–${hi}`})` };
    }
  }
  const wc = text.match(/\b([\d,]+)\s*(?:to|-|–)\s*([\d,]+)\s+words\b/i) ?? text.match(/\b(?:up to|max(?:imum)?|no more than)\s+([\d,]+)\s+words\b/i);
  if (wc) {
    const lo = wc[2] ? num(wc[1]!) : 0, hi = num(wc[2] ?? wc[1]!);
    const ok = facts.words >= lo && facts.words <= hi;
    return { status: ok ? 'met' : 'partial', note: `${facts.words.toLocaleString()} words (asked for ${lo ? `${lo.toLocaleString()}–` : 'up to '}${hi.toLocaleString()})` };
  }
  return null;
}

function citationRule(text: string, facts: DocumentFacts): Rule {
  if (!/\b(cite|citation|reference|apa|mla|chicago|bibliograph)/i.test(text)) return null;
  const wanted = /\bmla\b/i.test(text) ? 'mla' : /\bapa\b/i.test(text) ? 'apa' : null;
  if (facts.citations > 0 && facts.hasReferenceList) {
    const styleOk = !wanted || facts.citeStyle === wanted;
    return { status: styleOk ? 'met' : 'partial', note: styleOk ? `${facts.citations} citation${facts.citations === 1 ? '' : 's'} and a reference list` : `Citations are in ${facts.citeStyle.toUpperCase()}; the brief asks for ${wanted!.toUpperCase()}` };
  }
  if (facts.citations > 0) return { status: 'partial', note: `${facts.citations} citation${facts.citations === 1 ? '' : 's'}, but no reference list yet` };
  if (facts.looseCitations > 0) return { status: 'partial', note: `${facts.looseCitations} typed reference marker${facts.looseCitations === 1 ? '' : 's'} like “[1]” — not linked to sources, no reference list` };
  return { status: 'missing', note: 'No citations or reference list found' };
}

function formatRule(text: string): Rule {
  if (/\b(hand in|submit|upload)\b.*\b(word|pdf|docx)\b/i.test(text)) return { status: 'unknown', note: 'Checked when you hand in' };
  return null;
}

/**
 * Deterministic coverage of each requirement. Content requirements are matched to the section that
 * shares the most key terms (headings count double); length and citation requirements are measured.
 */
export function checkBrief(requirements: Requirement[], sections: Section[], facts: DocumentFacts): Coverage[] {
  const indexed = sections.map((s) => ({ s, head: new Set(words(`${s.parent ?? ''} ${s.heading}`).map(stem)), body: new Set(words(`${s.parent ?? ''} ${s.heading} ${s.text}`).map(stem)) }));
  return requirements.map((req) => {
    const rules = [lengthRule(req.text, facts), citationRule(req.text, facts), formatRule(req.text)].filter((r): r is NonNullable<Rule> => !!r);
    const terms = keyTerms(req.text);
    // Whatever follows "including", "such as"… is explicitly asked for, so it must be present.
    const explicit = req.text.match(/\b(?:including|such as|especially|in particular|e\.g\.)\s+([^.;]+)/i);
    const mandatory = new Set(explicit ? keyTerms(explicit[1]!) : []);
    let content: Coverage | null = null;
    if (terms.length >= 2 || !rules.length) {
      // Rank by coverage, with headings as a tie-breaker; status comes from coverage alone.
      let best: { s: Section; covered: number; rank: number } | null = null;
      for (const { s, head, body } of indexed) {
        const covered = terms.length ? terms.filter((t) => body.has(t)).length / terms.length : 0;
        const rank = covered + (terms.length ? (terms.filter((t) => head.has(t)).length / terms.length) * 0.25 : 0);
        if (!best || rank > best.rank) best = { s, covered, rank };
      }
      if (best && terms.length) {
        const present = new Set(words(`${best.s.parent ?? ''} ${best.s.heading} ${best.s.text}`).map(stem));
        const missing = terms.filter((t) => !present.has(t));
        // Wording differs from briefs, so one general term may be missing; explicit ones may not.
        const allowance = terms.length >= 3 ? 1 + Math.floor((terms.length - 3) / 4) : 0;
        const explicitMissing = missing.some((t) => mandatory.has(t));
        const status: CoverageStatus = !explicitMissing && missing.length <= allowance ? 'met' : best.covered >= 0.34 ? 'partial' : 'missing';
        const where = best.s.heading ? `“${best.s.heading.length > 48 ? `${best.s.heading.slice(0, 47)}…` : best.s.heading}”` : 'the opening';
        const shown = [...missing].sort((a, b) => Number(mandatory.has(b)) - Number(mandatory.has(a))).map((t) => words(req.text).find((w) => stem(w) === t) ?? t);
        const note = status === 'met' ? `In ${where}` : status === 'partial' ? `In ${where}; not found: ${shown.slice(0, 3).join(', ')}` : 'Not found in the document yet';
        content = {
          id: req.id, status, note,
          ...(status !== 'missing' ? { evidence: { sectionId: best.s.id, nodeId: best.s.nodeIds[0] ?? best.s.id, quote: bestSentence(best.s.text, terms) } } : {}),
          ...(status === 'partial' ? { missing: shown.slice(0, 3) } : {}),
        };
      }
    }
    const all = [...(content ? [content] : []), ...rules.map((r) => ({ id: req.id, ...r }))];
    if (!all.length) return { id: req.id, status: 'unknown', note: 'the assistant’s reviewer reads this one for meaning' };
    const known = all.filter((c) => c.status !== 'unknown');
    if (!known.length) return { id: req.id, status: 'unknown', note: all.map((c) => c.note).join(' · ') };
    const status: CoverageStatus = known.every((c) => c.status === 'met') ? 'met' : known.every((c) => c.status === 'missing') ? 'missing' : 'partial';
    const evidence = content?.evidence;
    return { id: req.id, status, note: all.map((c) => c.note).join(' · '), ...(evidence ? { evidence } : {}), ...(content?.missing && status !== 'met' ? { missing: content.missing } : {}) };
  });
}

/* ---------------------------------------------------------- context packets */

export type Tier = 'quick' | 'instruct' | 'task';
export type PartKind = 'skill' | 'brief' | 'decisions' | 'outline' | 'selection' | 'nearby' | 'sources' | 'references' | 'coverage';
export type Part = {
  kind: PartKind;
  label: string;
  content: string;
  /** Required parts are never dropped. */
  required?: boolean;
  /** Lower is more important. */
  priority: number;
  /** Stable across turns for this document, so the provider can cache it. */
  stable?: boolean;
};
export type PacketPart = Part & { tokens: number; kept: boolean; trimmed: boolean };
export type Packet = {
  tier: Tier;
  /** Budget and counts are estimates (≈4 characters per token); the host re-counts with the provider's tokenizer and its limit wins. */
  unit: 'estimated_tokens';
  budget: number;
  tokens: number;
  parts: PacketPart[];
  dropped: string[];
  /**
   * `needs_input`: the required parts alone exceed the budget. Nothing is sendable: required context such as an
   * exact selection is never truncated or sent over budget. Ask the student to narrow it or use a larger tier.
   */
  status: 'ok' | 'needs_input';
  /** Present when status is `needs_input`. */
  problem?: { requiredTokens: number; overBy: number; message: string } | undefined;
};

/** Conservative estimate (≈4 characters per token for English prose). */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

export const budgets: Record<Tier, number> = { quick: 1_600, instruct: 8_000, task: 24_000 };

/**
 * Keep required parts, then add parts by priority until the budget is spent. Large optional parts
 * are trimmed rather than dropped when at least a quarter fits. Kept parts are ordered stable-first
 * so the unchanging prefix (skill, brief) is cacheable across turns.
 */
export function buildPacket(tier: Tier, parts: Part[], budget = budgets[tier]): Packet {
  const required = parts.filter((p) => p.required);
  const requiredTokens = required.reduce((n, p) => n + estimateTokens(p.content), 0);
  if (requiredTokens > budget) {
    const overBy = requiredTokens - budget;
    return {
      tier, unit: 'estimated_tokens', budget, tokens: 0, status: 'needs_input',
      parts: parts.map((p) => ({ ...p, tokens: estimateTokens(p.content), kept: false, trimmed: false })),
      dropped: parts.map((p) => p.label),
      problem: { requiredTokens, overBy, message: `The required context is about ${requiredTokens.toLocaleString()} tokens, over this request's limit of ${budget.toLocaleString()}. Select less text, or give DaFellow a task instead.` },
    };
  }
  let used = 0;
  const out: PacketPart[] = [];
  const dropped: string[] = [];
  const ordered = [...parts].sort((a, b) => (a.required === b.required ? a.priority - b.priority : a.required ? -1 : 1));
  for (const part of ordered) {
    const tokens = estimateTokens(part.content);
    if (part.required || used + tokens <= budget) {
      out.push({ ...part, tokens, kept: true, trimmed: false });
      used += tokens;
      continue;
    }
    const room = budget - used;
    if (room >= 120) {
      const content = `${part.content.slice(0, room * 4 - 40)}\n… [trimmed; fetch more with read tools]`;
      const t = estimateTokens(content);
      out.push({ ...part, content, tokens: t, kept: true, trimmed: true });
      used += t;
    } else {
      out.push({ ...part, tokens, kept: false, trimmed: false });
      dropped.push(part.label);
    }
  }
  const kept = out.filter((p) => p.kept).sort((a, b) => Number(!!b.stable) - Number(!!a.stable) || a.priority - b.priority);
  return { tier, unit: 'estimated_tokens', budget, tokens: used, parts: [...kept, ...out.filter((p) => !p.kept)], dropped, status: 'ok' };
}

/** Render a packet as the text block a model receives (one section per part). */
export function packetText(packet: Packet) {
  if (packet.status !== 'ok') throw new Error(packet.problem?.message ?? 'This context packet cannot be sent.');
  return packet.parts.filter((p) => p.kept).map((p) => `## ${p.label}\n${p.content}`).join('\n\n');
}

/** Skill text per tier. Short on purpose: procedures, not knowledge. */
export const skills: Record<Tier, string> = {
  quick: 'Edit only the selected text. Keep the student’s meaning, voice and facts. Do not add claims or citations. Return the replacement text only.',
  instruct: 'Work inside this document. Read regions by id before changing them. Return small edits against stable ids, never the whole document. Keep the student’s voice. Cite only from the listed course sources, with a quote. Anything uncertain becomes a question, not an edit.',
  task: 'Plan, then work in steps. Use outline and region reads instead of reading everything. Prefer proposals the student reviews. Ground every claim in a course source with a quote. Stop and ask when the brief is ambiguous.',
};
