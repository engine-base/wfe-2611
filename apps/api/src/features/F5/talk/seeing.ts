// 右のパネルで「いま見ている物」（sendConversationMessage の体の seeing・K-2062）の形を確かめる。
//   label は画面が出している札の字（空白だけは断る・200 字まで・改行と制御文字は空白 1 つに直して使う）。ticket_id と page_id はどちらか 1 つまで。
//   中身を見られるかはここで見ない（DB の関数 app.clone_talk_say_seeing が、話した人の権限の中で決める。見られない物は札だけで続ける）
import { idOf } from "../../../auth/ids.js";

export interface Seeing {
  label: string;
  ticketId: string | null;
  pageId: string | null;
}
type Issue = { field: string; message: string };

const KNOWN = new Set(["label", "ticket_id", "page_id"]);
/** 札の長さの上限（文字の数。契約の maxLength と同じ） */
export const SEEING_LABEL_MAX = 200;

/** 通れば使う形、違えば欄の名前（seeing.<鍵>）つきの訳 */
export function checkSeeing(v: unknown): { ok: true; seeing: Seeing } | { ok: false; details: Issue[] } {
  if (!v || typeof v !== "object" || Array.isArray(v))
    return { ok: false, details: [{ field: "seeing", message: "見ている物の形が違います" }] };
  const o = v as Record<string, unknown>;
  const details: Issue[] = Object.keys(o)
    .filter((k) => !KNOWN.has(k))
    .map((k) => ({ field: `seeing.${k}`, message: "受け付けない項目" }));
  const raw = o["label"];
  const label = typeof raw === "string" ? raw.replace(/[\s\p{Cc}]+/gu, " ").trim() : "";
  if (!label) details.push({ field: "seeing.label", message: "見ている物の名前を書いてください" });
  else if ([...(raw as string)].length > SEEING_LABEL_MAX)
    details.push({ field: "seeing.label", message: `${SEEING_LABEL_MAX} 字まで` });
  /** 送らなければ null。送って形が違えば欄の誤り（null も誤り） */
  const id = (key: "ticket_id" | "page_id"): string | null => {
    if (o[key] === undefined) return null;
    const got = idOf(o[key]);
    if (!got) details.push({ field: `seeing.${key}`, message: "uuid" });
    return got;
  };
  const ticketId = id("ticket_id");
  const pageId = id("page_id");
  if (ticketId && pageId) details.push({ field: "seeing.page_id", message: "ticket_id と同時に渡せません" });
  return details.length ? { ok: false, details } : { ok: true, seeing: { label, ticketId, pageId } };
}
