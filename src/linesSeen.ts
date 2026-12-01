/**
 * "Seen" (2026-10-06; BRIEF_WEB_DEBRIEF_DRAFTS_20261006 §1): a line is reported as seen the first time it has been on
 * screen for a second (`POST /myu/lines/seen {line_ids}`). A drafted interview debrief sends a few minutes after its
 * hiring manager has seen its line, so every surface says when a line was seen. What comes into view together goes in
 * one report; each line is reported once per session; a report that fails leaves its lines to be reported again the
 * next time they are in view. A push notification is not seeing it. Obsidian mirrors this file (its test holds the
 * copy); the terminal reports what it prints, with no wait.
 *
 * One exception to "once": the server makes a line unseen again when it is put off ("Not now"), under the same id
 * (`LineStore.markSeen`), so a line put off must be reported again when it comes back, or its draft would never send by
 * itself. A line answered here is forgotten (`forget`), and a line reported long ago (`LINE_SEEN_AGAIN_AFTER_MS`, for a
 * line put off on another device) is reported again the next time it is in view. The server ignores a repeat.
 *
 * Myu's replies too (WHEN-1, 29 Nov): a reply of Myu's in a conversation (a `journal_chats` row whose `chatter_id` is
 * `agent`) is reported by its own id through the same door (`chat_ids` beside `line_ids`), by the same rule: a second
 * in view, what became seen together in one report with the lines, once per session, a failed report puts it back. A
 * reply is never made unseen again, so it has no "again". Its id is the server's: `reply_chat_id` on a typed turn's
 * answer, or the row's own `journal_chat_id`; never her own turn's, never a guess. A veiled answer
 * (`response_type: "pointer"`) showed no reply and has no id. The report says how they were shown (`shown`): ids and
 * these words only, never anyone's words.
 */

/** How long a line is in view before it counts as seen. */
export const LINE_SEEN_AFTER_MS = 1000;
/** How long the lines that became seen wait for others, to go in one report. */
export const LINE_SEEN_BATCH_MS = 250;
/** How long a report stands: after this, a line in view again is reported again (it may have been put off elsewhere). */
export const LINE_SEEN_AGAIN_AFTER_MS = 6 * 60 * 60 * 1000;

/** `POST /myu/lines/seen` → the ids recorded now (the server ignores the ones already seen). */
export interface LinesSeenResponse {
  success?: boolean;
  seen?: string[];
  /** The replies this call marked (WHEN-1); always there on a server that reads `chat_ids`, absent on one that does not. */
  seen_chats?: string[];
}

/** What a report carries: one of Myu's lines, or one of Myu's replies in a conversation. */
export type SeenKind = 'line' | 'reply';

/** How what a report carries was before her (`shown`; the server keeps it beside each line and reply it marks). */
export interface SeenShown {
  /** A second in view (the web, the phone, Obsidian, the extension's panel), or printed (the terminal). */
  how: 'in_view' | 'printed';
  /** In a terminal: a coding session's, or at the keyboard. */
  in?: 'session' | 'keyboard';
  /** The client's name and version (`seenClient`). */
  client?: string;
  /** The computer and the place, by the ids the client holds; only when it knows them. */
  where?: { machine_id?: string | null; place_id?: string | null };
}

/**
 * The body of `POST /myu/lines/seen`: `line_ids` always, an empty array when there are none (today's server reads only
 * `line_ids`, refuses a call without it, and with `line_ids: []` answers success and ignores the rest); `chat_ids` beside
 * it when replies are reported; `shown` when the client says how.
 */
export function seenRequest(lineIds: readonly string[], chatIds: readonly string[] = [], shown?: SeenShown | null): { line_ids: string[]; chat_ids?: string[]; shown?: SeenShown } {
  return { line_ids: [...lineIds], ...(chatIds.length ? { chat_ids: [...chatIds] } : {}), ...(shown ? { shown } : {}) };
}

/** `shown.client`: the client's name and its version ("askmyu-web/0.1.0"), in the characters the server keeps; the name alone otherwise. */
export function seenClient(name: string, version?: string | null): string {
  const v = (version ?? '').trim();
  const both = v ? `${name}/${v}` : name;
  return /^[A-Za-z0-9][A-Za-z0-9._@+/-]{0,63}$/.test(both) ? both : name;
}

const isId = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const veiled = (r: Record<string, unknown> | null | undefined): boolean => r?.response_type === 'pointer';
const recordOf = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' ? (v as Record<string, unknown>) : null);

/**
 * The id a row of a conversation (`GET /journal_chats/*` `chats[]`) is reported under: its `journal_chat_id` when the row
 * is Myu's (`chatter_id: "agent"`) and not veiled; '' otherwise (her own turns among them). The caller draws its words.
 */
export function replyIdOfRow(row: unknown): string {
  const r = recordOf(row);
  if (!r || r.chatter_id !== 'agent' || veiled(r) || !isId(r.journal_chat_id)) return '';
  return r.journal_chat_id;
}

/**
 * The id of the reply a typed turn's answer wrote (`reply_chat_id` on `POST /journal_chats/add` and `POST /myu/chat`, at
 * the top or beside the reply under `journal`); '' when the answer has none (today's server, a shortcut answer: the
 * conversation's rows carry it on the next read), when it is veiled (`response_type: "pointer"`: no reply was shown), or
 * when it names her own turn (`journal_chat_id`).
 */
export function replyIdOfAnswer(answer: unknown): string {
  const top = recordOf(answer);
  if (!top || veiled(top)) return '';
  const inner = recordOf(top.journal);
  if (veiled(inner)) return '';
  const nested = inner?.reply_chat_id;
  const id = isId(top.reply_chat_id) ? top.reply_chat_id : isId(nested) ? nested : '';
  if (!id || id === top.journal_chat_id || (inner && id === inner.journal_chat_id)) return '';
  return id;
}

/**
 * The id a turn of a subject's conversation (`history[]`, `turn_id` = the row's `journal_chat_id`) is reported under:
 * Myu's turn's own id; '' for her turns and for a turn this surface made to show at once (`local-…`) until it has the
 * server's id. The caller draws its words (a locked turn's are not, and has no id).
 */
export function replyIdOfTurn(turn: { turn_id?: unknown; from?: unknown } | null | undefined): string {
  if (!turn || turn.from !== 'myu' || !isId(turn.turn_id) || turn.turn_id.startsWith('local-')) return '';
  return turn.turn_id;
}

export interface SeenReporterDeps {
  /**
   * Sends the report: the lines and the replies that became seen together, in one call. A rejection puts them back, to
   * be reported the next time they are in view.
   */
  send: (lineIds: string[], replyIds: string[]) => Promise<unknown>;
  afterMs?: number;
  batchMs?: number;
  againAfterMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  now?: () => number;
}

export interface SeenReporter {
  /** The line (or the reply) came into view: after a second there, it is seen. */
  inView(id: string, kind?: SeenKind): void;
  /** It left the view (scrolled away, its page closed, the window hidden): the second starts again next time. */
  outOfView(id: string, kind?: SeenKind): void;
  /** Everything in view left it (the window hidden, the surface closed). */
  allOutOfView(): void;
  /** The line was answered here (it may have been put off): if it shows again, it is reported again. */
  forget(lineId: string): void;
  /** Another account, or signed out: nothing is remembered. */
  reset(): void;
}

// The host's own timers, for a surface that hands none in (Obsidian hands in its window's).
const hostSetTimer: (fn: () => void, ms: number) => unknown = setTimeout;
const hostClearTimer = clearTimeout as (timer: unknown) => void;

export function createSeenReporter(deps: SeenReporterDeps): SeenReporter {
  const afterMs = deps.afterMs ?? LINE_SEEN_AFTER_MS;
  const batchMs = deps.batchMs ?? LINE_SEEN_BATCH_MS;
  const setTimer = deps.setTimer ?? hostSetTimer;
  const clearTimer = deps.clearTimer ?? hostClearTimer;
  const againAfterMs = deps.againAfterMs ?? LINE_SEEN_AGAIN_AFTER_MS;
  const now = deps.now ?? (() => Date.now());
  /** Reported, or on its way: each line and each reply, and when. */
  const done: Record<SeenKind, Map<string, number>> = { line: new Map(), reply: new Map() };
  /** In view, its second not up yet. */
  const waiting: Record<SeenKind, Map<string, unknown>> = { line: new Map(), reply: new Map() };
  let queue: Array<[SeenKind, string]> = [];
  let flushTimer: unknown = null;

  const flush = () => {
    flushTimer = null;
    const items = queue;
    queue = [];
    if (!items.length) return;
    const lineIds = items.filter(([kind]) => kind === 'line').map(([, id]) => id);
    const replyIds = items.filter(([kind]) => kind === 'reply').map(([, id]) => id);
    Promise.resolve()
      .then(() => deps.send(lineIds, replyIds))
      .catch(() => {
        for (const [kind, id] of items) done[kind].delete(id);
      });
  };

  const stopWaiting = () => {
    for (const kind of ['line', 'reply'] as const) {
      for (const timer of waiting[kind].values()) clearTimer(timer);
      waiting[kind].clear();
    }
  };

  return {
    inView(id, kind = 'line') {
      if (!id || waiting[kind].has(id)) return;
      const reported = done[kind].get(id);
      // A reply is reported once per session; a line again after a while (it may have been put off elsewhere).
      if (reported !== undefined && (kind === 'reply' || now() - reported < againAfterMs)) return;
      waiting[kind].set(
        id,
        setTimer(() => {
          waiting[kind].delete(id);
          done[kind].set(id, now());
          queue.push([kind, id]);
          if (flushTimer === null) flushTimer = setTimer(flush, batchMs);
        }, afterMs),
      );
    },
    outOfView(id, kind = 'line') {
      const timer = waiting[kind].get(id);
      if (timer === undefined) return;
      clearTimer(timer);
      waiting[kind].delete(id);
    },
    allOutOfView() {
      stopWaiting();
    },
    forget(lineId) {
      done.line.delete(lineId);
    },
    reset() {
      stopWaiting();
      if (flushTimer !== null) clearTimer(flushTimer);
      flushTimer = null;
      queue = [];
      done.line.clear();
      done.reply.clear();
    },
  };
}
