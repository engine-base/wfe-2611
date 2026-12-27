import type { V2Screen } from "@/features/V2/types";
import { OPS_CATALOG, OPS_CATALOG_ABILITY_OPEN, OPS_CATALOG_ABILITY_RELEASE } from "./sample";
import { OPS_CATALOG_ABILITY_BROKEN, OPS_CATALOG_EMPTY, OPS_CATALOG_RELEASE } from "./sample";
import { OPS_CATALOG_HOOK_NEW, OPS_CATALOG_HOOKS_ON, OPS_CATALOG_PLAN_RECOMMEND } from "./sample";
import { OPS_CATALOG_ABILITY_NEW, OPS_CATALOG_ABILITY_STOP, OPS_CATALOG_SAMPLES } from "./sample";
import { OPS_CATALOG_PLAN_EDIT, OPS_CATALOG_PLAN_NEW, OPS_CATALOG_UPLOAD } from "./sample";
import { OPS_CATALOG_UPLOAD_BAD, OPS_CATALOG_UPLOAD_DONE, OPS_CATALOG_UPLOAD_READING } from "./sample";
import { OPS_CATALOG_UPLOAD_SAME } from "./sample";
import { OpsCatalogHost } from "./host";
import type { OpsCatalogViewProps } from "./views";

/** 状態 1 つ：どの入口も入れ物 host.tsx の最初の値を変えた物（開いた所から先は、押して進める）。
 *  key を入れ物の key にも渡す（状態を切り替えたら、持っている値を最初の値に戻す） */
const state = (key: string, label: string, init: OpsCatalogViewProps) => ({
  key,
  label,
  render: () => <OpsCatalogHost key={key} init={init} samples={OPS_CATALOG_SAMPLES} />,
});

export const SCREEN: V2Screen = {
  id: "ops-catalog",
  frame: "ops",
  crumbs: [{ label: "配るもの" }],
  states: [
    state(
      "default",
      "スキル：8 つ（版・状態・配るプランの印・外に出るか・札「ログイン情報が要る」・使っているワークスペースの数。止まっている 1 行つき）",
      OPS_CATALOG,
    ),
    state("duties", "くり返すチケットのひな形：4 行", { ...OPS_CATALOG, tab: "duties" }),
    state(
      "rules",
      "フック（前の「ルール」のタブを作り替えた）：効いているフックだけに絞った 4 行",
      OPS_CATALOG_HOOKS_ON,
    ),
    state(
      "hooks",
      "フック：5 行（何をするか＝実行させない・実行の前に人の承認が要る・決まった時間は外に出さない／かける先＝スキルごと・ワークスペースごと・全部／効いている 4・止めた 1）",
      { ...OPS_CATALOG, tab: "hooks" },
    ),
    state(
      "hook-new",
      "「フックを足す」の小窓（フックの名前 → かける先 → 何をするか → 止まった時にユーザーに出す文）",
      OPS_CATALOG_HOOK_NEW,
    ),
    state("templates", "テンプレ：3 行", { ...OPS_CATALOG, tab: "templates" }),
    state("skills", "目標スキル：3 行", { ...OPS_CATALOG, tab: "skills" }),
    state(
      "plans",
      "プランの定義：3 つ（値段・上限・配るもの・おすすめの札 1 つ。頭の「プランを足す」・行の「直す」「おすすめにする」）",
      { ...OPS_CATALOG, tab: "plans" },
    ),
    state(
      "plan-recommend",
      "プランをおすすめにする確かめの小窓（ビジネスをおすすめに・いまのおすすめ チーム は外れる）",
      OPS_CATALOG_PLAN_RECOMMEND,
    ),
    state(
      "release",
      "新しい版を配る確かめの小窓（スキル「メールを送る」 v6 → v7・効く先 41 か所）",
      OPS_CATALOG_RELEASE,
    ),
    state("empty", "まだ何も配っていない（スキルが 0 個）", OPS_CATALOG_EMPTY),
    state("abilities", "スキルのタブ：配っている 5・止まっている 1・下書き 1・止めた 1（運営がスキルを管理する所）", {
      ...OPS_CATALOG,
      tab: "abilities",
    }),
    state(
      "ability-open",
      "スキルの 1 行を開いた（メールを送る：何をするか・手順の決まり・版の履歴・配った先）",
      OPS_CATALOG_ABILITY_OPEN,
    ),
    state(
      "ability-broken",
      "止まっているスキルの 1 行を開いた（台帳に入れる：止まった訳・直して版を出す）",
      OPS_CATALOG_ABILITY_BROKEN,
    ),
    state(
      "ability-release",
      "スキルの新しい版を配る確かめ（請求書を作る v4 → v5・外に出るので承認を挟む注意つき）",
      OPS_CATALOG_ABILITY_RELEASE,
    ),
    state("empty-duties", "まだ何も配っていない（くり返すチケットのひな形が 0 件）", {
      ...OPS_CATALOG_EMPTY,
      tab: "duties",
    }),
    state("upload", "「スキルをアップロード」の小窓：入れる前（受ける形式の説明・ファイルを選ぶ）", OPS_CATALOG_UPLOAD),
    state(
      "upload-reading",
      "アップロード：読み込み中（この入口は読み込み中のまま止めてある）",
      OPS_CATALOG_UPLOAD_READING,
    ),
    state("upload-bad", "アップロード：形式が合わない（別のファイルを選び直せる）", OPS_CATALOG_UPLOAD_BAD),
    state(
      "upload-same",
      "アップロード：同じ名前がある（新しい版として入れるか・別の名前で入れるか）",
      OPS_CATALOG_UPLOAD_SAME,
    ),
    state(
      "upload-done",
      "アップロード：入った（下書きの行が 1 つ増え、その中身が開いている。ここから版を出して配る）",
      OPS_CATALOG_UPLOAD_DONE,
    ),
    state("ability-new", "「スキルを作る」の小窓（何も入れていない）", OPS_CATALOG_ABILITY_NEW),
    state("ability-stop", "スキルを止める確かめの小窓（メールを送る）", OPS_CATALOG_ABILITY_STOP),
    state("plan-new", "「プランを足す」の小窓（名前・月の値段・上限・配るもの）", OPS_CATALOG_PLAN_NEW),
    state("plan-edit", "プランの行の「直す」の小窓（チームの名前と月の値段）", OPS_CATALOG_PLAN_EDIT),
  ],
};
