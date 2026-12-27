// 台帳とグループのひも付けの型と、小さい札（K-2004・下絵）。台帳・台帳の 1 件・台帳の形の 3 画面が同じ物を使う（写しを作らない）。
//   台帳はグループ（左のメニューの グループ：営業・受託開発・経理）ごとに持てる。段階の名前と並びは台帳ごとに違う。
//   グループにひも付けない台帳（会社の全部で使う台帳）も持てる（group を渡さない）。
//   グループの札は色のタグ（本番の ColorTag・左のメニューのグループの色と同じ鍵）。見た目だけ（口を呼ばない）。
import { ChevronRight } from "lucide-react";
import { Badge, ColorTag, type ColorKey, type ColorTagSize } from "@/components/k";
import "./records.css";

/** グループ（部署）。色の鍵は左のメニューのグループの印と同じ */
export interface LedgerGroup {
  id: string;
  name: string;
  color: ColorKey;
}
/** 台帳の形の段階 1 つ（名前・色の鍵・終わりの段か）。カンバンの列と、表の色のタグになる */
export interface RecordsStage {
  name: string;
  color: ColorKey;
  done?: boolean;
}
/** 台帳 1 つ（名前・入っている件数・段階の並び） */
export interface LedgerEntry {
  id: string;
  name: string;
  count: number;
  stages: readonly RecordsStage[];
}
/** グループ 1 つが持つ台帳の組。group が無い組＝会社の全部で使う台帳 */
export interface LedgerSet {
  group?: LedgerGroup;
  ledgers: readonly LedgerEntry[];
}

/** グループにひも付けない台帳の呼び名 */
export const COMPANY_WIDE = "会社の全部";
/** 組の鍵（選ぶ欄の値・行の鍵）。会社の全部は "all" */
export const setKey = (s: LedgerSet): string => s.group?.id ?? "all";
/** 組の名前（グループの名前か「会社の全部」） */
export const setName = (group: LedgerGroup | undefined): string => group?.name ?? COMPANY_WIDE;

/** グループの札：グループは色のタグ・会社の全部で使う台帳は灰の札 */
export function GroupTag({ group, size }: { group?: LedgerGroup | undefined; size?: ColorTagSize }) {
  if (!group) return <Badge>{COMPANY_WIDE}</Badge>;
  return (
    <ColorTag color={group.color} {...(size ? { size } : {})}>
      {group.name}
    </ColorTag>
  );
}

/** いま見ている台帳（グループの札 › 台帳の名前）。題の帯・選ぶ箱・1 件の頭が同じ形で出す */
export function LedgerNow({ group, name }: { group?: LedgerGroup | undefined; name: string }) {
  return (
    <span className="k-v2rec-now">
      <GroupTag group={group} />
      <ChevronRight size={14} aria-hidden="true" />
      <span className="k-v2rec-now-name">{name}</span>
    </span>
  );
}
