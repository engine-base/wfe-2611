// 退会する（/settings/close・K-2027）の形：口 getWorkspaceClosure の答え → 画面の段と字。口は呼ばない（単体の試験 test/k2027-close-shape.test.ts）。
//   日数の字は持たない（消す日は答えの erase_at の月日で出す）
import { jstText } from "@/features/F10/ws/use-deletion";

export interface ClosureState {
  status: "none" | "pending" | "overdue";
  requested_at: string | null;
  erase_at: string | null;
  days_left: number | null;
  grace_days: number;
  requested_by: { id: string; name: string } | null;
}
/** 口 getWorkspaceClosure の答え（WorkspaceClosureView） */
export interface ClosureAnswer {
  workspace: { id: string; name: string };
  closure: ClosureState;
  legacy_deletion: boolean;
  erased: { key: string; label: string; when: "now" | "after_grace" }[];
  kept: { key: string; label: string; reason: string }[];
  holds: { record_type: string; retain_until: string; legal_basis: string }[];
}

/** 開いた時の形：1 段目・退会の手続き中・取り消せる期間を過ぎた・前からの消す手続き中 */
export type CloseStage = "check" | "pending" | "overdue" | "legacy";

export const OVERDUE_TEXT = "取り消せる期間を過ぎました。まもなく削除されます。";
export const CANCELLED_TEXT = "退会の手続きを取り消しました";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 答えの形か（画面が読む欄だけを見る） */
export function isClosureAnswer(v: unknown): v is ClosureAnswer {
  if (!isObj(v) || !isObj(v["workspace"]) || !isObj(v["closure"])) return false;
  const status = v["closure"]["status"];
  return (
    typeof v["workspace"]["name"] === "string" &&
    (status === "none" || status === "pending" || status === "overdue") &&
    typeof v["legacy_deletion"] === "boolean"
  );
}

/** 退会の手続き（pending・overdue）を先に出す。次に前からの消す手続き。どちらも無ければ 1 段目 */
export function stageOf(a: Pick<ClosureAnswer, "closure" | "legacy_deletion">): CloseStage {
  if (a.closure.status === "pending") return "pending";
  if (a.closure.status === "overdue") return "overdue";
  return a.legacy_deletion ? "legacy" : "check";
}

/** 消す日の字：日本時間の MM/DD */
export const eraseOnText = (iso: string): string => jstText(iso).slice(0, 5);

export const pendingText = (name: string, eraseAt: string): string =>
  `${name} は ${eraseOnText(eraseAt)} に削除されます。それまでは取り消せます。`;

/** 始めた人の行。時刻が無ければ出さない */
export function startedText(by: string | null, at: string | null): string | null {
  if (at === null) return null;
  return `${by === null ? "" : `${by} が `}${jstText(at)} に始めました`;
}
