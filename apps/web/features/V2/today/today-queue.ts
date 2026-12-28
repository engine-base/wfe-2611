// 「今日やること」の例外の見え方（K-2037）：詰まっている・引き継げる仕事・目標が決まっていないチケット・昨日の会話のまとめ。
//   口の答え（listMyTaskQueue・getMyTaskNotes の digest）を表と一覧の形に直す。口を呼ばない・React を描かない
import { stageOf, type TodayRow, type TodayTag } from "./today-data";
import { dueText, hmText, mdText, minutesText, sinceText } from "./today-text";
import type { DigestBody, QueueCounts, QueueKey, QueueRow, TodayQueue } from "./today-types";

/** 例外の見え方の名前（0 件の物へのリンクは出さない） */
export const QUEUE_TITLE: Readonly<Record<QueueKey, string>> = {
  blocked: "詰まっている",
  pool: "引き継げる仕事",
  orphan: "目標が決まっていないチケット",
};
const QUEUE_KEYS: readonly QueueKey[] = ["blocked", "pool", "orphan"];
const SUB: Readonly<Record<QueueKey, string>> = {
  blocked: "止まっている理由と、いつから止まっているかを見ます",
  pool: "同じグループで、ほかの人が担当している仕事です。引き継ぐと申し出られます",
  orphan: "どの目標のためのチケットかを選びます",
};
export const isQueueKey = (v: string | null): v is QueueKey => v === "blocked" || v === "pool" || v === "orphan";

export const queueLinks = (c: QueueCounts | null): { key: QueueKey; label: string }[] =>
  c ? QUEUE_KEYS.filter((k) => c[k] > 0).map((key) => ({ key, label: `${QUEUE_TITLE[key]} ${c[key]}` })) : [];

/** 行の右の押す物：approvals＝承認待ちを開く／take＝引き継ぐ／goal＝目標を選ぶ */
export type QueueAct = "approvals" | "take" | "goal";
export interface QueueLine extends TodayRow {
  owner: string;
  since: string;
  /** 詰まっている理由の札と補足 */
  why?: { tag: TodayTag; text?: string };
  act?: QueueAct;
}
export interface QueueData {
  key: QueueKey;
  title: string;
  sub: string;
  rows: readonly QueueLine[];
  /** 多くて全部は出していない時の知らせ */
  more?: string;
  /** AI の一言（在る時だけ） */
  aside?: string;
}
type Why = NonNullable<QueueLine["why"]>;
const WHY: Readonly<Record<string, (text: string | null) => Why>> = {
  hold: (text) => ({ tag: { label: "保留", tone: "warning" }, ...(text ? { text } : {}) }),
  approval: () => ({ tag: { label: "承認待ち", tone: "warning" }, text: "あなたの承認で止まっている" }),
  stopped: () => ({ tag: { label: "スキルが止まった", tone: "danger" }, text: "運営が直しています" }),
  pc: () => ({ tag: { label: "PC が閉じている", tone: "neutral" }, text: "あなたの PC が起きたら続きから" }),
};
const MORE_NOTE = "多いので、先の 50 件だけ出しています。";

function actOf(key: QueueKey, r: QueueRow): QueueAct | undefined {
  if (key === "orphan") return "goal";
  if (key === "pool") return r.owner.ai ? undefined : "take";
  return r.reason?.kind === "approval" ? "approvals" : undefined;
}
function lineOf(key: QueueKey, r: QueueRow, x: { today: string; now: string }): QueueLine {
  const due = dueText(r.due_on, x.today);
  const why = key === "blocked" ? WHY[r.reason?.kind ?? ""]?.(r.reason?.text ?? null) : undefined;
  const act = actOf(key, r);
  return {
    id: r.id,
    number: r.number,
    title: r.title,
    level: "single",
    done: false,
    ai: r.owner.ai,
    stage: stageOf(r.stage),
    tags: [],
    late: r.overdue,
    owner: r.owner.name,
    since: sinceText(r.since, x.now),
    ...(due ? { due } : {}),
    ...(r.estimate_minutes !== null ? { time: minutesText(r.estimate_minutes) } : {}),
    ...(r.next_move ? { note: `次の一手：${r.next_move}` } : {}),
    ...(why ? { why } : {}),
    ...(act ? { act } : {}),
  };
}
export function queueOf(
  key: QueueKey,
  q: TodayQueue,
  x: { today: string; now: string; aside: string | null },
): QueueData {
  return {
    key,
    title: QUEUE_TITLE[key],
    sub: SUB[key],
    rows: q.rows.map((r) => lineOf(key, r, x)),
    ...(q.more ? { more: MORE_NOTE } : {}),
    ...(x.aside ? { aside: x.aside } : {}),
  };
}

// ---- 昨日の会話のまとめ ----
export type DigestAct = "fix" | "remove" | "restore" | "raise" | "send" | "keep";
export const DIGEST_ACT_LABEL: Readonly<Record<DigestAct, string>> = {
  fix: "直す",
  remove: "消す",
  restore: "戻す",
  raise: "上げ先を変える",
  send: "送る",
  keep: "拾い直す",
};
interface DigestRule {
  key: string;
  title: string;
  /** 出す行の state（消した・戻した・送った行は出さない。捨てた行は消した形で持つ） */
  shown: readonly string[];
  acts: readonly DigestAct[];
}
const DIGEST_RULES: readonly DigestRule[] = [
  { key: "learned", title: "覚えた（あなたの記憶）", shown: ["kept"], acts: ["fix", "remove"] },
  { key: "merged", title: "まとめた（前と後を残しています）", shown: ["kept"], acts: ["restore"] },
  {
    key: "raise",
    title: "上のグループに上げる候補（送るまで上がりません）",
    shown: ["kept"],
    acts: ["raise", "send"],
  },
  { key: "dropped", title: "捨てた（今回だけの話）", shown: ["removed"], acts: ["keep"] },
  { key: "upper", title: "上のグループで変わったこと", shown: ["kept", "removed", "sent"], acts: [] },
];
export interface DigestGroup {
  key: string;
  title: string;
  items: readonly { id: string; title: string; note: string }[];
  acts: readonly DigestAct[];
}
export interface DigestData {
  /** まとめた範囲（いつからいつ・会話の数・まとめた時刻） */
  range: string;
  groups: readonly DigestGroup[];
}
/** 会話のまとめ：範囲の 1 行と、区画ごとの行（行の無い区画は出さない） */
export function digestOf(body: DigestBody, doneAt: string | null): DigestData {
  const at = doneAt ? ` · ${hmText(doneAt)} にまとめた（あなたの PC で読みました）` : "";
  return {
    range: `${mdText(body.from_on)}〜${mdText(body.to_on)} · 会話 ${body.conversations} · 承認・差し戻し ${body.decisions}${at}`,
    groups: DIGEST_RULES.map((g) => ({
      key: g.key,
      title: g.title,
      acts: g.acts,
      items: body.items
        .filter((i) => i.group === g.key && g.shown.includes(i.state))
        .map((i) => ({ id: i.id, title: i.title, note: i.note })),
    })).filter((g) => g.items.length > 0),
  };
}
