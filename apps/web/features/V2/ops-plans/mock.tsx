import type { V2FrameIo, V2Screen } from "@/features/V2/types";
import type { OpsPlansView } from "./ctx";
import { OpsPlansFlow } from "./flow";
import { OPS_PLANS, OPS_PLANS_ADDED, OPS_PLANS_DRAFT, OPS_PLANS_SHAPE } from "./sample";
import type { OpsPlansState } from "./shape";

/** 状態 key ごとの入口は、入れ物（flow.tsx）の頁の種類と、置き場が空の時の見本の値を変えた物 */
const state = (key: string, label: string, view: OpsPlansView, seed: OpsPlansState = OPS_PLANS) => ({
  key,
  label,
  render: (io?: V2FrameIo) => <OpsPlansFlow view={view} seed={seed} io={io} />,
});

export const SCREEN: V2Screen = {
  id: "ops-plans",
  frame: "ops",
  // 一覧の頁（いまのプラン）は「プラン」。中の頁（案を作る・案を決める・記録・Claude から使える物）は、入れ物が「プラン › その頁の題」にする（ctx.ts の usePlanCrumb）
  crumbs: [{ label: "プラン" }],
  states: [
    state("default", "いまのプラン：3 つの箱（チームに札「おすすめ」・変える案が 1 つ待っている）", "now"),
    state("add", "［プランを足す］の小窓（名前・月の値段・人数の上限・お試しの日数・元にするプラン・理由）", "add"),
    state("added", "案として出した後：箱「新しいプランの案」に 1 件", "now", OPS_PLANS_ADDED),
    state("add-review", "新しいプランの案を決める（決めると一覧に増える）", "add-review", OPS_PLANS_ADDED),
    state("edit", "変える案を作る（値段・人数・無料期間・名前・上限と知らせ）", "edit"),
    state("draft", "下書きにした後（影響が出ている）", "edit", OPS_PLANS_DRAFT),
    state("review", "案を決める（決める人の役：影響を見て決める・差し戻す）", "review"),
    state("review-self", "自分の案は自分で決められない（押せない形）", "review-self"),
    state("return", "差し戻す理由の小窓", "return"),
    state("recommend", "「おすすめにする」の確かめの小窓（おすすめは 1 つだけ）", "recommend"),
    state("log", "プランの記録（プランと種類で絞れる）", "log"),
    state("mcp", "Claude から使える物（見るだけ・まとまりごとに中の操作が開く）", "mcp"),
    state(
      "shape",
      "小窓「上限と知らせ」：運営が用意する API の上限・上限の行 2 つ（数の行・数を持たない行）・知らせる %",
      "shape",
    ),
    state(
      "shape-none",
      "同じ小窓：運営が用意する API も上限なし・上限の行 0・人数の上限を決めない・知らせる % は空",
      "shape-none",
    ),
    state(
      "shape-review",
      "上限の行と知らせを変える案を決める（「変わること」に 上限の行・知らせ）",
      "shape-review",
      OPS_PLANS_SHAPE,
    ),
    state("add-none", "［プランを足す］の小窓：人数の上限を決めない・上限の行を写さない", "add-none"),
    {
      key: "reset",
      label: "見本の値に戻す（この下絵で足した・変えたプランと案を消す）",
      render: () => <OpsPlansFlow view="now" seed={OPS_PLANS} reset />,
    },
  ],
};
