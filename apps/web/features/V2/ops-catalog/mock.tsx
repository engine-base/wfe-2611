import type { V2Screen } from "@/features/V2/types";
import { OPS_CATALOG, OPS_CATALOG_ABILITY_OPEN, OPS_CATALOG_ABILITY_RELEASE } from "./sample";
import { OPS_CATALOG_ABILITY_BROKEN, OPS_CATALOG_EMPTY, OPS_CATALOG_RELEASE } from "./sample";
import { OPS_CATALOG_HOOK_NEW, OPS_CATALOG_HOOKS_ON } from "./sample";
import { OpsCatalogView } from "./views";

export const SCREEN: V2Screen = {
  id: "ops-catalog",
  frame: "ops",
  crumbs: [{ label: "配るもの" }],
  states: [
    {
      key: "default",
      label:
        "スキル：8 つ（版・状態・配るプランの印・外に出るか・使う外部サービス・使っているワークスペースの数。止まっている 1 行つき）",
      render: () => <OpsCatalogView {...OPS_CATALOG} />,
    },
    {
      key: "duties",
      label: "くり返すチケットのひな形：4 行",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="duties" />,
    },
    {
      key: "rules",
      label: "フック（前の「ルール」のタブを作り替えた）：効いているフックだけに絞った 4 行",
      render: () => <OpsCatalogView {...OPS_CATALOG_HOOKS_ON} />,
    },
    {
      key: "hooks",
      label:
        "フック：5 行（何をするか＝実行させない・実行の前に人の承認が要る・決まった時間は外に出さない／かける先＝スキルごと・ワークスペースごと・全部／効いている 4・止めた 1）",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="hooks" />,
    },
    {
      key: "hook-new",
      label: "「フックを足す」の小窓（かける先 → 何をするか → 止まった時にユーザーに出す文）",
      render: () => <OpsCatalogView {...OPS_CATALOG_HOOK_NEW} />,
    },
    {
      key: "templates",
      label: "テンプレ：3 行",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="templates" />,
    },
    {
      key: "skills",
      label: "目標スキル：3 行",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="skills" />,
    },
    {
      key: "plans",
      label: "プランの定義：3 つ（値段・上限・配るもの。変えるのは「プランを変える案を作る」から）",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="plans" />,
    },
    {
      key: "release",
      label: "新しい版を配る確かめの小窓（スキル「メールを送る」 v6 → v7・効く先 41 か所）",
      render: () => <OpsCatalogView {...OPS_CATALOG_RELEASE} />,
    },
    {
      key: "empty",
      label: "まだ何も配っていない（スキルが 0 個）",
      render: () => <OpsCatalogView {...OPS_CATALOG_EMPTY} />,
    },
    {
      key: "abilities",
      label: "スキルのタブ：配っている 5・止まっている 1・下書き 1・止めた 1（運営がスキルを管理する所）",
      render: () => <OpsCatalogView {...OPS_CATALOG} tab="abilities" />,
    },
    {
      key: "ability-open",
      label: "スキルの 1 行を開いた（メールを送る：何をするか・手順の決まり・版の履歴・配った先）",
      render: () => <OpsCatalogView {...OPS_CATALOG_ABILITY_OPEN} />,
    },
    {
      key: "ability-broken",
      label: "止まっているスキルの 1 行を開いた（台帳に入れる：止まった訳・直して版を出す）",
      render: () => <OpsCatalogView {...OPS_CATALOG_ABILITY_BROKEN} />,
    },
    {
      key: "ability-release",
      label: "スキルの新しい版を配る確かめ（請求書を作る v4 → v5・外に出るので承認を挟む注意つき）",
      render: () => <OpsCatalogView {...OPS_CATALOG_ABILITY_RELEASE} />,
    },
    {
      key: "empty-duties",
      label: "まだ何も配っていない（くり返すチケットのひな形が 0 件）",
      render: () => <OpsCatalogView {...OPS_CATALOG_EMPTY} tab="duties" />,
    },
  ],
};
