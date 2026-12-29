// 自分の AI のモデルと考える強さの一覧（欄の選ぶ箱に並べる物）。値は Claude Code の --model・--effort にそのまま渡す
import type { Effort } from "@/lib/auth/ext";

/** 並べるモデル（Claude のデスクトップと同じ単位＝版まで入ったモデル・2026-09-30 user「モデル単位になっている？」）。
 *  本人のサブスクで使えないものを選ぶと、そこで止まって理由が出る */
export const MODELS: readonly { id: string; label: string }[] = [
  { id: "claude-opus-5-5", label: "Opus 5.5" },
  { id: "claude-fable-5-1", label: "Fable 5.1" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5" },
  { id: "claude-haiku-4-5-20251001", label: "Haiku 4.5" },
];
/** 一覧に無いモデル（PC の設定で使っている物）も、読める名前にする */
export function modelName(id: string | null | undefined): string {
  if (!id) return "";
  const known = MODELS.find((m) => m.id === id);
  if (known) return known.label;
  const m = /^(?:claude-)?([a-z]+)(?:-(\d+))?(?:-(\d{1,2}))?/i.exec(id);
  if (!m) return id;
  const fam = m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1);
  return m[2] ? `${fam} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : fam;
}
/** 考える強さ（Claude Code の --effort の段） */
export const EFFORTS: readonly { id: Effort | null; label: string }[] = [
  { id: null, label: "PC の設定のまま" },
  { id: "low", label: "低" },
  { id: "medium", label: "中" },
  { id: "high", label: "高" },
  { id: "xhigh", label: "最高" },
  { id: "max", label: "最大" },
];
