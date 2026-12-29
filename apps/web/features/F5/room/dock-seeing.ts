// 右のパネルで話す時に添える「見ている物」（K-2062）。いまの道と、上の帯のいまの場所から決める。
//   渡すのは名前と id だけ。中身はサーバーが、話した人の見る権限の中で組む（ここで中身を送らない）
import { isUuid } from "@kaname/contracts";
import type { Seeing } from "./use-talk";

/** 口が受ける名前の長さの上限 */
const LABEL_MAX = 200;
const TALK_PATHS: ReadonlySet<string> = new Set(["/ai/talk", "/ai/thread"]);

/** 本文が会話そのものの画面か（パネルは出さず、引き金は書く欄へ移るだけ） */
export const isTalkPath = (path: string): boolean => TALK_PATHS.has(path.replace(/\/$/, ""));

/** 道の :id（形の正しい物だけ） */
export function idIn(path: string, head: "tickets" | "knowledge"): string | null {
  const [, first, id] = path.split("/");
  return first === head && id && isUuid(id) ? id : null;
}

export function seeingOf(path: string, crumbs: readonly { label: string }[], ticketTitle?: string): Seeing | null {
  if (isTalkPath(path)) return null;
  const names = crumbs.map((c) => c.label.trim()).filter(Boolean);
  const last = names.at(-1) ?? "";
  const ticket = idIn(path, "tickets");
  const page = idIn(path, "knowledge");
  // チケットの中の画面（版と差分・くり返し）でも、見ているのはそのチケット：番号から後ろを名前にする
  const label = ticket
    ? [names.slice(1).join(" › ") || last, ticketTitle].filter(Boolean).join(" ")
    : page
      ? `ナレッジ「${last}」`
      : names.join(" › ");
  if (!label) return null;
  return {
    label: label.slice(0, LABEL_MAX),
    ...(ticket ? { ticket_id: ticket } : {}),
    ...(page ? { page_id: page } : {}),
  };
}
