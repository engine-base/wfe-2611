// 運営：プラン の下絵（K-2011）の、頁どうしで同じ物（頁の種類・行き先・入れ物が各頁に渡す値）。
import { useEffect } from "react";
import type { PlansHrefs } from "@/features/F12/ops2/views-plans";
import type { PlanDef } from "@/features/V2/plans-sample";
import { mockHref } from "@/features/V2/soon";
import type { V2FrameIo } from "@/features/V2/types";
import type { OpsPlansState } from "./shape";

/** 頁の種類（本体の道と同じ分け方）：
 *  now＝いまのプラン（/ops/plans）・add＝その上に［プランを足す］の小窓・recommend＝その上に「おすすめにする」の確かめ・
 *  edit＝変える案を作る（…/new）・review＝案を決める（…/proposals/<id>）・review-self＝自分の案（決められない）・return＝差し戻す理由の小窓・
 *  add-review＝新しいプランの案を決める・log＝記録（…/history）・mcp＝Claude から使う（…/mcp）・
 *  shape＝案を作る頁で小窓「上限と知らせ」を開いた形・shape-none＝同じ小窓で上限を持たない形・shape-review＝上限の行と知らせを変える案を決める・
 *  add-none＝［プランを足す］の小窓でチェック 2 つを付けた形（K-2029） */
export type OpsPlansView =
  | "now"
  | "add"
  | "recommend"
  | "edit"
  | "review"
  | "review-self"
  | "return"
  | "add-review"
  | "log"
  | "mcp"
  | "shape"
  | "shape-none"
  | "shape-review"
  | "add-none";

/** 頁の道（下絵の状態の入口）。いまのプランは最初の状態 */
export const viewHref = (view: OpsPlansView): string => mockHref("ops-plans", view === "now" ? undefined : view);

/** 置き場に書けなかった時の知らせ（頁を移ると値が消えるので、移らずに知らせる） */
export const WRITE_FAILED =
  "この端末の置き場に書けないため、下見では次の頁へ進めません（ブラウザの設定で、頁の値の保存を止めていないか見てください）";

/** 入れ物が各頁に渡す値と口 */
export interface OpsPlansCtx {
  /** いまのプランの並び（支払いの画面の下絵と同じ置き場） */
  plans: readonly PlanDef[];
  /** プランの並びを替える。書けなかった時は false */
  savePlans: (next: readonly PlanDef[]) => boolean;
  /** 案と記録 */
  state: OpsPlansState;
  /** 案と記録を替える。書けなかった時は false */
  save: (next: OpsPlansState) => boolean;
  /** 案と記録を替えてから、別の頁へ移る。移れなかった時は知らせの文（移れたら null） */
  go: (next: OpsPlansState, view: OpsPlansView) => string | null;
  /** 本体の部品に渡す行き先（プランの見方の札。配るものの中の行き先は出さない） */
  hrefs: PlansHrefs;
  /** 開いている案の数（札の数） */
  open: number;
  /** 下見の枠への口（中の頁のパンくず）。無ければ何もしない */
  io: V2FrameIo | undefined;
}

/** 中の頁（案を作る・案を決める・記録・Claude から使える物）のパンくず：「プラン › その頁の題」。
 *  title は、その頁の題（h1）と同じ字を渡す（題とパンくずの終わりを同じ名前にする・決める人 2026-12-27）。
 *  親の「プラン」を押すと、いまのプランの頁へ戻る。いまのプランの頁（題「プラン」）は呼ばない＝パンくずは「プラン」だけ */
export function usePlanCrumb(io: V2FrameIo | undefined, title: string): void {
  useEffect(() => {
    if (!io) return undefined;
    io.onCrumb(title, () => window.location.assign(viewHref("now")));
    return () => io.onCrumb(null);
  }, [io, title]);
}
