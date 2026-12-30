// 分身の部屋「話す」の字（K-762）：口の答え（K-757 の「画面が使う答えの形」）を部品（talk.tsx）の値に直す。
//   時刻と日付は日本時間。会話の字は書かれたとおり（HTML を作らない）。「見たもの」（took）は読まない（D-153.34）。
//   K-764・K-767 も toEntries を使う（同じ形で読む）
import { fileRefs, type AttachmentView } from "@/lib/attachments";
import type { ConvItem, Entry } from "./talk";

export type Who = "me" | "ai" | "stopped" | "note";
export interface MessageView {
  id: string;
  who: Who;
  text: string;
  at: string;
  job_id: string | null;
  passed: string[];
  proposal: Record<string, unknown> | null;
  took: string | null;
  /** 言葉に付いたファイル（K-2066。前の答えには無い） */
  attachments?: AttachmentView[];
}
export interface WorkView {
  job_id: string;
  state: string;
  status: string | null;
  partial: string | null;
  elapsed_ms: number;
  stopping: boolean;
  last_at: string | null;
}
export interface StoppedView {
  job_id: string;
  reason: string;
}
export interface ConversationView {
  conversation: {
    id: string;
    title: string;
    talk_kind: string;
    ticket_id: string | null;
    updated_at: string;
    /** 星の有無（K-2057） */
    starred?: boolean;
  };
  messages: MessageView[];
  has_more: boolean;
  running_job_id: string | null;
  work: WorkView | null;
  stopped: StoppedView | null;
}
/** スレッドの今の様子の印（口 listConversations が kinds つきの時だけ返す・K-2031） */
export type ThreadMark = "approval" | "waiting_answer" | "working" | "done";
export interface ThreadRef {
  ticket_id: string;
  number: string | null;
  title: string | null;
  mark: ThreadMark | null;
}
export interface ConversationRow {
  id: string;
  title: string | null;
  updated_at: string;
  last_text: string | null;
  /** 星の有無（K-2057） */
  starred?: boolean;
  /** 探した時だけ：話した中身の当たった所の 1 行（題だけに当たれば null） */
  hit?: string | null;
  talk_kind?: string;
  /** チケットから始まった会話（スレッド）の時だけ。ふつうの会話・kinds 無しの答えには無い */
  thread?: ThreadRef | null;
}

const JST_MS = 9 * 3600_000;
const WEEK = ["日", "月", "火", "水", "木", "金", "土"] as const;
const WORKING = "考えています…";
const CUT = "ここまでの返事です";
const NEW_TITLE = "新しい会話";

const jst = (at: string): Date => new Date(new Date(at).getTime() + JST_MS);
/** 日本時間の YYYY-MM-DD */
export const jstDay = (at: string): string => jst(at).toISOString().slice(0, 10);
const pad = (n: number): string => String(n).padStart(2, "0");

/** HH:mm（日本時間） */
export function timeOf(at: string): string {
  const d = jst(at);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** 日の見出し：今日なら「今日 M/D（曜）」・それ以外「M/D（曜）」 */
export function dayLabel(at: string, today: string): string {
  const d = jst(at);
  const md = `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${WEEK[d.getUTCDay()]}）`;
  return jstDay(at) === today ? `今日 ${md}` : md;
}

/** 一覧の下の字：今日なら「今日 HH:mm」・それ以外「MM/DD」 */
export function convSub(updatedAt: string, today: string): string {
  if (jstDay(updatedAt) === today) return `今日 ${timeOf(updatedAt)}`;
  const d = jst(updatedAt);
  return `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
}

/** 一覧の見出し：「今日」「それ以前」 */
export const convGroup = (updatedAt: string, today: string): string =>
  jstDay(updatedAt) === today ? "今日" : "それ以前";

/** スレッドの印の字（name は「高本のAI」の形） */
export const threadMark = (mark: ThreadMark, name: string): string =>
  ({
    approval: "承認待ちへ",
    waiting_answer: "あなたの答え待ち",
    working: `${name}が直している`,
    done: "終わり",
  })[mark];

/** 一覧の行。スレッド（thread が在る行）は題「番号 題」・下の字「スレッド ・ 〈印〉 ・ 〈いつ〉」（印が無ければ「スレッド ・ 〈いつ〉」） */
export function toConvItems(rows: readonly ConversationRow[], today: string, name = ""): ConvItem[] {
  return rows.map((r) => {
    const when = convSub(r.updated_at, today);
    const t = r.thread ?? null;
    const head = t && t.number !== null && t.title !== null ? `${t.number} ${t.title}` : null;
    return {
      id: r.id,
      title: head ?? r.title ?? NEW_TITLE,
      sub: t ? ["スレッド", ...(t.mark ? [threadMark(t.mark, name)] : []), when].join(" ・ ") : when,
      group: convGroup(r.updated_at, today),
    };
  });
}

/** 止まった・やめた仕事の、届いていた最後の返事の id（「止まった」の行と同じ仕事の、その前の返事） */
function cutReplies(messages: readonly MessageView[]): ReadonlySet<string> {
  const cut = messages.flatMap((m, i) => {
    if (m.who !== "stopped" || !m.job_id) return [];
    const reply = messages.slice(0, i).findLast((x) => x.who === "ai" && x.job_id === m.job_id && x.proposal === null);
    return reply ? [reply.id] : [];
  });
  return new Set(cut);
}

/** 送れた後の書く欄の字：送った字の分だけ取り、送っている間に書き足した字は残す */
export const leftAfter = (cur: string, sent: string): string =>
  cur.startsWith(sent) ? cur.slice(sent.length).trimStart() : cur;

/** 会話の行（古い順）と作業中の様子 → 部品の並び。日本時間の日付が変わるところに日の見出し */
export function toEntries(messages: readonly MessageView[], work: WorkView | null, today: string): Entry[] {
  const out: Entry[] = [];
  const cut = cutReplies(messages);
  let day = "";
  for (const m of messages) {
    if (m.proposal !== null) continue; // 作る画面の会話だけの行（この画面には来ない）
    const d = jstDay(m.at);
    if (d !== day) {
      out.push({ kind: "day", label: dayLabel(m.at, today) });
      day = d;
    }
    if (m.who === "note" || m.who === "stopped") out.push({ kind: "sys", text: m.text });
    else {
      const files = fileRefs(m.attachments);
      const msg = { id: m.id, who: m.who, time: timeOf(m.at), body: m.text, ...(files.length ? { files } : {}) };
      out.push({ kind: "msg", msg: cut.has(m.id) ? { ...msg, cut: CUT } : msg });
    }
  }
  if (work) {
    if (work.partial) out.push({ kind: "stream", text: work.partial });
    else out.push({ kind: "work", text: work.status || WORKING, ms: work.elapsed_ms });
  }
  return out;
}

/** 古い行の続きの鍵：base64url(<いちばん古い行の at>|<その行の id>)（K-757 の「行の続きの鍵」） */
export function olderCursor(oldest: Pick<MessageView, "at" | "id">): string {
  const raw = new TextEncoder().encode(`${oldest.at}|${oldest.id}`);
  let bin = "";
  for (const b of raw) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export interface StopNotice {
  tone: "danger" | "info";
  title: string;
  text: string;
  /** 書く欄は書けない（PC が閉じている） */
  off: boolean;
}

/** 自分のサブスクの枠を使い切って止まった理由の文（Bridge の limitReason・サーバー側の ChatGPT が書く・K-2042） */
const QUOTA_STOP = /の枠を使い切ったので止まりました/;

/** 止まった理由の帯。自分の枠切れは「〇〇 の枠を使い切ったので止まりました」と戻る時刻だけを出す（K-2042）。PC が閉じていれば赤（書けない）・そうでなければ知らせ */
export function stopNotice(
  stopped: StoppedView | null,
  pc: { state: string; label: string | null } | undefined,
): StopNotice | null {
  if (!stopped) return null;
  if (pc?.state === "asleep")
    return {
      tone: "danger",
      title: "AI が止まりました",
      text: `止まった理由：${stopped.reason}。${pc.label ?? "PC"} を開くと、続きから話せます。送った言葉は残っています`,
      off: true,
    };
  if (QUOTA_STOP.test(stopped.reason)) {
    const [title = "", ...rest] = stopped.reason.split("。");
    return { tone: "info", title, text: rest.join("。"), off: false };
  }
  return {
    tone: "info",
    title: "止まりました",
    text: `止まった理由：${stopped.reason}。続けるには、言葉を書いて送ってください`,
    off: false,
  };
}
