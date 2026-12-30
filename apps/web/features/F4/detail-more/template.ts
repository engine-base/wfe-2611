// 「…」の「ひな形にする」（K-2064・D-128.83：この本文の形を、その種別のひな形にする。権限のある人だけ）の、押せるかと送る物を決める純粋な関数。
//   読み込みは相対の道だけ（単体の試験 test/k2064-detail-more.test.ts が読む）
import { isEmptyDoc, type TemplateDoc } from "../../F9/settings/kinds-shape";

export const TEMPLATE_OFF = {
  empty: "本文がまだ空なので、ひな形にできません",
  noKind: "種別が決まっていないので、ひな形にできません",
  notAdmin: "種別のひな形を直せるのは管理者です",
} as const;

export interface TemplateSource {
  kindId: string;
  kindName: string;
  doc: TemplateDoc;
}
export type TemplateState = { ok: true; source: TemplateSource } | { ok: false; reason: string };

const obj = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** getTicket の答えと、見ている人が管理者か → ひな形にできるか。できなければ訳 */
export function templateState(detail: Record<string, unknown>, isAdmin: boolean): TemplateState {
  if (!isAdmin) return { ok: false, reason: TEMPLATE_OFF.notAdmin };
  const kind = obj(detail["kind"]);
  const kindId = str(obj(detail["ticket"])["kind_id"]) || str(kind["id"]);
  if (!kindId) return { ok: false, reason: TEMPLATE_OFF.noKind };
  const doc = obj(obj(detail["body"])["doc"]);
  const content = doc["content"];
  if (doc["type"] !== "doc" || !Array.isArray(content) || isEmptyDoc(doc))
    return { ok: false, reason: TEMPLATE_OFF.empty };
  // 口は根の節に type と content だけを受ける
  return { ok: true, source: { kindId, kindName: str(kind["name"]), doc: { type: "doc", content } } };
}
