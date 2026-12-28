// 会話（スレッド）/ai/thread の字（K-2015）：スレッドの行・始まりの知らせ・書く欄の案内・稼働状況の読み。純粋な関数だけ
import type { ConvItem, Entry } from "../../F5/room/talk";
import { convGroup, convSub } from "../../F5/room/talk-words";

export interface ThreadTicket {
  number: string;
  title: string;
}

/** 左の一覧のスレッドの行：題はチケットが読めれば「番号 題」・読めなければ会話の題 */
export function threadRow(
  conv: { id: string; title: string; updated_at: string },
  ticket: ThreadTicket | null,
  today: string,
): ConvItem {
  return {
    id: conv.id,
    title: ticket ? `${ticket.number} ${ticket.title}` : conv.title,
    sub: `スレッド ・ ${convSub(conv.updated_at, today)}`,
    group: convGroup(conv.updated_at, today),
  };
}

/** 一覧にスレッドの行を入れる：同じ id の行が在ればその場で置き換え・無ければ先頭に足す */
export function withThreadRow(items: readonly ConvItem[], row: ConvItem): ConvItem[] {
  return items.some((it) => it.id === row.id) ? items.map((it) => (it.id === row.id ? row : it)) : [row, ...items];
}

/** 会話の頭に出す知らせ */
export function startLine(ticket: ThreadTicket | null): string {
  return ticket ? `チケット ${ticket.number}「${ticket.title}」から始まったスレッド` : "チケットから始まったスレッド";
}

/** 始まりの知らせを足す：古い行が残っている間は足さない／頭が日の見出しならその次／ほかは先頭 */
export function withStart(entries: readonly Entry[], text: string, hasMore: boolean): Entry[] {
  if (hasMore) return [...entries];
  const sys: Entry = { kind: "sys", text };
  const [head, ...rest] = entries;
  return head?.kind === "day" ? [head, sys, ...rest] : [sys, ...entries];
}

export const threadPlaceholder = (name: string): string => `このスレッドで${name} に伝える`;

/** AI があなたの答えを待っている時の帯と、書く欄の案内（K-2031） */
export const waitingNotice = (name: string) =>
  ({
    title: `${name} があなたの答えを待っています`,
    text: "下の欄に答えを書いて送ると、続きを進めます。",
    placeholder: "答えを書いて送る",
  }) as const;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
/** 稼働状況：分身の実行（runs）が down の時だけ真（形が違う物は偽） */
export function runsDown(status: unknown): boolean {
  if (!isObj(status) || !Array.isArray(status["components"])) return false;
  return (status["components"] as unknown[]).some((c) => isObj(c) && c["key"] === "runs" && c["state"] === "down");
}

export const STOPPED = {
  title: "AI は止まっています",
  text: "会話とスレッドは読めますが、返事は進みません。運営が直しています。",
  off: "AI が動き出すと話せます",
} as const;
