import type { V2FrameIo, V2Screen } from "@/features/V2/types";
import { OPS_CATALOG, OPS_CATALOG_ABILITY_OPEN, OPS_CATALOG_ABILITY_RELEASE } from "./sample";
import { OPS_CATALOG_ABILITY_CENTER, OPS_CATALOG_ABILITY_EDITED, OPS_CATALOG_ABILITY_PAGE } from "./sample";
import { OPS_CATALOG_ABILITY_BROKEN, OPS_CATALOG_EMPTY, OPS_CATALOG_RELEASE } from "./sample";
import { OPS_CATALOG_HOOK_NEW, OPS_CATALOG_HOOKS_ON } from "./sample";
import { OPS_CATALOG_HOOK_OPEN, OPS_CATALOG_TEMPLATE_PAGE } from "./sample";
import { OPS_CATALOG_HOOK_DRAFT, OPS_CATALOG_HOOK_EDITED, OPS_CATALOG_HOOK_PAGE } from "./sample";
import { OPS_CATALOG_ABILITY_NEW, OPS_CATALOG_ABILITY_STOP, OPS_CATALOG_SAMPLES } from "./sample";
import { OPS_CATALOG_UPLOAD, OPS_CATALOG_UPLOAD_NO_SKILL } from "./sample";
import { OPS_CATALOG_ABILITY_ASSET, OPS_CATALOG_ABILITY_FILE } from "./sample";
import { OPS_CATALOG_ABILITY_NEW_DRAFTED, OPS_CATALOG_ABILITY_NEW_TRIED } from "./sample";
import { OPS_CATALOG_TAGS, OPS_CATALOG_TAG_BAD, OPS_CATALOG_TAG_DELETE, OPS_CATALOG_TAG_EDIT } from "./sample";
import { OPS_CATALOG_GOALS, OPS_CATALOG_GOAL_OLD, OPS_CATALOG_GOAL_OPEN, OPS_CATALOG_GROUPED } from "./sample";
import { OPS_CATALOG_GOAL_PICK, OPS_CATALOG_GOAL_PICKED, OPS_CATALOG_TAG_QUICK_BAD } from "./sample";
import { OPS_CATALOG_UPLOAD_BAD, OPS_CATALOG_UPLOAD_DONE, OPS_CATALOG_UPLOAD_READING } from "./sample";
import { OPS_CATALOG_HOOKS_NONE, OPS_CATALOG_HOOKS_PLACE, OPS_CATALOG_UPLOAD_SAME } from "./sample";
import { OPS_CATALOG_TEMPLATE_EDIT, OPS_CATALOG_TEMPLATE_FORMAT, OPS_CATALOG_TEMPLATE_MAIL } from "./sample";
import { OPS_CATALOG_TEMPLATE_MODEL, OPS_CATALOG_TEMPLATE_NEW, OPS_CATALOG_TEMPLATE_OLD } from "./sample";
import { OPS_CATALOG_TEMPLATE_OPEN, OPS_CATALOG_TEMPLATE_RELEASE } from "./sample";
import { OPS_CATALOG_TEMPLATE_STOP, OPS_CATALOG_TEMPLATE_STOP_USED } from "./sample";
import { OPS_CATALOG_TEMPLATE_EDIT_FILE, OPS_CATALOG_TEMPLATE_NEW_BAD } from "./sample";
import { OPS_CATALOG_TEMPLATE_NEW_FILE, OPS_CATALOG_TEMPLATE_NEW_MAIL } from "./sample";
import { OpsCatalogHost } from "./host";
import type { OpsCatalogViewProps } from "./views";

/** 状態 1 つ：どの入口も入れ物 host.tsx の最初の値を変えた物（開いた所から先は、押して進める）。
 *  key を入れ物の key にも渡す（状態を切り替えたら、持っている値を最初の値に戻す） */
const state = (key: string, label: string, init: OpsCatalogViewProps) => ({
  key,
  label,
  // io＝下見の枠への口：1 件を頁で開いている間、パンくずを「配るもの › 名前」にする
  render: (io?: V2FrameIo) => (
    <OpsCatalogHost key={key} init={init} samples={OPS_CATALOG_SAMPLES} onCrumb={io?.onCrumb} />
  ),
});

export const SCREEN: V2Screen = {
  id: "ops-catalog",
  frame: "ops",
  crumbs: [{ label: "配るもの" }],
  states: [
    state(
      "default",
      "スキル：11（タグ・版・状態・配るプラン・外に出るか・札「ログイン情報が要る」・使っているワークスペースの数。止まっている 1 行つき。うち 3 つは目標の立て方の型で、タグ「目標」が付く。状態とタグの札で絞れる）",
      OPS_CATALOG,
    ),
    state(
      "rules",
      "フック（前の「ルール」のタブを作り替えた）：状態の札で、効いているフックだけに絞った 8 行",
      OPS_CATALOG_HOOKS_ON,
    ),
    state(
      "hooks",
      "フック：10 行（絞り込み＝状態・かける先・何をするか の札と、ワークスペース・スキルの選ぶ欄と、文字で探す欄。全部 2・スキルごと 4・ワークスペースごと 4／効いている 8・止めた 2）",
      { ...OPS_CATALOG, tab: "hooks" },
    ),
    state(
      "hooks-place",
      "フック：ワークスペース（山田工務店）を選んだ所（その会社にかかる 7 行・うち止めた 2。全部にかかる・スキルごとにかかる・この会社だけ の印つき）",
      OPS_CATALOG_HOOKS_PLACE,
    ),
    state(
      "hooks-none",
      "フック：絞り込みを重ねて 0 件（あおば設計 × かける先＝ワークスペースごと。「絞り込みを外す」で戻る）",
      OPS_CATALOG_HOOKS_NONE,
    ),
    state(
      "hook-open",
      "フックの 1 行を開いた（「メールを送る」は実行の前に人の承認：本体のチケットの詳細と同じ形の右の窓。項目の行＝状態・かける先・何をするか・版、本文＝止める訳・条件・止まった時にユーザーに出す文、版の履歴・かかっている先。直すと次の版の下書きになり、版をかけるまでは効かない）",
      OPS_CATALOG_HOOK_OPEN,
    ),
    state(
      "hook-page",
      "フックの中身を頁で開いた（上の帯のパンくずが「配るもの › フックの名前」。「一覧へ戻る」か、パンくずの「配るもの」で戻る）",
      OPS_CATALOG_HOOK_PAGE,
    ),
    state(
      "hook-edited",
      "フックの中身を直した後（何をするかを「実行させない」に替えた。札「v3 の下書き」が付き、押す物が「v3 をかける」になる。かけるまでは v2 がかかったまま）",
      OPS_CATALOG_HOOK_EDITED,
    ),
    state(
      "hook-new",
      "「フックを足す」の小窓（フックの名前 → かける先 → 何をするか → 止まった時にユーザーに出す文。押す物は「下書きを作る」）",
      OPS_CATALOG_HOOK_NEW,
    ),
    state(
      "hook-draft",
      "「フックを足す」で下書きを作った後（状態「下書き」の行が増え、中身が開いている。まだ効いていない・かかっているワークスペース 0。「v1 をかける」で効く。入り切りの「止める」は出ない）",
      OPS_CATALOG_HOOK_DRAFT,
    ),
    state(
      "templates",
      "テンプレ：3 行（どれも実物のファイルを持つ。形式の列＝PDF・メールの文・会社モデルの定義。列「使っているスキル」＝スキルの側で選ばれた結果：請求書を作る・メールを送る・会社モデルは「—」。配るプランと形式の札で絞れる。行を押すと、チケットの詳細と同じ形で中身が開く）",
      { ...OPS_CATALOG, tab: "templates" },
    ),
    state("templates-format", "テンプレ：形式の札で絞った（メールの文だけ 1 行）", OPS_CATALOG_TEMPLATE_FORMAT),
    state(
      "template-open",
      "テンプレの 1 行を開いた（請求書：本体のチケットの詳細と同じ形の右の窓。項目の行＝形式・使っているスキル（見せるだけ：請求書を作る）・版・配るプラン・使っているワークスペース・元のファイル＝名前と大きさと「取り出す」、本文の所に請求書の PDF の実物、その下に版の履歴）",
      OPS_CATALOG_TEMPLATE_OPEN,
    ),
    state(
      "template-page",
      "テンプレの中身を頁で開いた（請求書：左に項目の行と請求書の PDF の実物、右のパネルに 版の履歴＝前の版と今の版の切り替え。上の帯のパンくずは「配るもの › 請求書」）",
      OPS_CATALOG_TEMPLATE_PAGE,
    ),
    state(
      "template-old",
      "テンプレの前の版に切り替えた（請求書の v2：その版の実物とファイルに替わる）",
      OPS_CATALOG_TEMPLATE_OLD,
    ),
    state(
      "template-mail",
      "メールの文のテンプレを開いた（アプローチ文：元のファイル approach-v2.txt から読んだ件名と文面）",
      OPS_CATALOG_TEMPLATE_MAIL,
    ),
    state(
      "template-model",
      "会社モデルの定義のテンプレを開いた（受託開発（一人社長）：元のファイル company-model-dev-v4.json から読んだ 目標・台帳の形・スキル・組織。使っているスキルは「—」と、スキルの書式ではない訳）",
      OPS_CATALOG_TEMPLATE_MODEL,
    ),
    state(
      "template-new",
      "「テンプレを作る」の小窓（名前・ファイルを上げる所・配るプラン＝打って探す欄の付いた選ぶ窓と札。「中身」の文字の欄は無い。どのスキルで使うかの欄も無い：スキルの側で選ぶ）",
      OPS_CATALOG_TEMPLATE_NEW,
    ),
    state(
      "template-new-file",
      "テンプレを作る：ファイルを上げた後（請求書の PDF：形式が自動で入り、上げた実物が紙の形のまま見える。名前はファイルの名前から入る）",
      OPS_CATALOG_TEMPLATE_NEW_FILE,
    ),
    state(
      "template-new-mail",
      "テンプレを作る：「ファイルなしで、メールの文をここで書く」（できあがりの形の上で、件名と文面を押して書く）",
      OPS_CATALOG_TEMPLATE_NEW_MAIL,
    ),
    state(
      "template-new-bad",
      "テンプレを作る：受けない形式のファイルを選んだ（欄の下に訳）",
      OPS_CATALOG_TEMPLATE_NEW_BAD,
    ),
    state(
      "template-edit",
      "開いた所から「中身を直す」の小窓（アプローチ文：メールの文は、できあがりの形の上で件名と文面を直す）",
      OPS_CATALOG_TEMPLATE_EDIT,
    ),
    state(
      "template-edit-file",
      "開いた所から「中身を直す」の小窓（請求書：いまの実物が見え、ファイルを差し替える）",
      OPS_CATALOG_TEMPLATE_EDIT_FILE,
    ),
    state("template-release", "開いた所から「版を出す」の確かめ（請求書 v3 → v4）", OPS_CATALOG_TEMPLATE_RELEASE),
    state(
      "template-stop-used",
      "テンプレの「止める」：スキルが使っているので止められない（請求書：使っているスキル「請求書を作る」の名前と、先にスキルの側で外す事を出す。押せる物は「やめる」だけ）",
      OPS_CATALOG_TEMPLATE_STOP_USED,
    ),
    state(
      "template-stop",
      "テンプレの「止める」の確かめ（会社モデルのたたき台：どのスキルも使っていないので止められる）",
      OPS_CATALOG_TEMPLATE_STOP,
    ),
    state(
      "skills",
      "目標の立て方の型（前の「目標スキル」のタブはなくした）：スキルの一覧を、タグ「目標」の札で絞った 3 行（業種もタグ）",
      OPS_CATALOG_GOALS,
    ),
    state(
      "release",
      "新しい版を配る確かめの小窓（スキル「メールを送る」 v6 → v7・効く先 41 か所）",
      OPS_CATALOG_RELEASE,
    ),
    state("empty", "まだ何も配っていない（スキルが 0 個）", OPS_CATALOG_EMPTY),
    state("abilities", "スキルのタブ：配っている 8・止まっている 1・下書き 1・止めた 1（運営がスキルを管理する所）", {
      ...OPS_CATALOG,
      tab: "abilities",
    }),
    state(
      "ability-open",
      "スキルの 1 行を開いた（メールを送る：本体のチケットの詳細と同じ形の右の窓。題名・項目の行（タグ・使えるテンプレ・配るプランは、選んだ物が札で 1 つずつ並び、× で外せる。押すと、打って探す欄の付いた選ぶ窓。「使えるテンプレ」はいまアプローチ文）・本文＝スキルのフォルダ（左に SKILL.md・references/tone.md・assets/approach-v2.txt の並び・右に開いた SKILL.md＝name・description と字数・目的・手順・確認項目・完了の条件）・試した結果・版の履歴・配った先。その場で直せる）",
      OPS_CATALOG_ABILITY_OPEN,
    ),
    state(
      "ability-center",
      "スキルの中身を中央の窓で開いた（右の窓の「中央で開く」の後。本体のチケットの窓と同じ 2 段目）",
      OPS_CATALOG_ABILITY_CENTER,
    ),
    state(
      "ability-page",
      "スキルの中身を頁で開いた（中央の窓の「このスキルの頁に移動する」の後。左に題名・項目の行・スキルのフォルダ、右のパネルのタブに 試した結果（頼み方の例 3 個の、スキルあり・なしの比べ）・版の履歴・配った先。上の帯のパンくずは「配るもの › メールを送る」）",
      OPS_CATALOG_ABILITY_PAGE,
    ),
    state(
      "ability-edited",
      "スキルの中身をその場で直した後（メールを送る：手順を 1 行足した。札「v7 の下書き」が付き、押す物が「v7 を配る」になる。試した結果は「いまの中身では、まだ試していません」に戻り、「頼み方の例で試す」が出る）",
      OPS_CATALOG_ABILITY_EDITED,
    ),
    state(
      "ability-broken",
      "止まっているスキルの 1 行を開いた（台帳に入れる：項目の行の下に止まった訳の帯・下に「直して版を出す」）",
      OPS_CATALOG_ABILITY_BROKEN,
    ),
    state(
      "ability-release",
      "スキルの新しい版を配る確かめ（請求書を作る v4 → v5・外に出るので承認を挟む注意つき）",
      OPS_CATALOG_ABILITY_RELEASE,
    ),
    state(
      "ability-file",
      "スキルのフォルダで、references/ のファイルを開いた（メールを送る：tone.md。行を押して直せる・「取り出す」つき）",
      OPS_CATALOG_ABILITY_FILE,
    ),
    state(
      "ability-asset",
      "スキルのフォルダで、assets/ のファイルを開いた（請求書を作る：項目の行「使えるテンプレ」で付けた請求書の、いまの版の実物の PDF。出どころはテンプレの 1 つだけ）",
      OPS_CATALOG_ABILITY_ASSET,
    ),
    state(
      "upload",
      "スキルを作る入口「zip を上げる」の小窓：入れる前（受ける形式の説明＝スキル名のフォルダ・SKILL.md の name と description・付けるタグを選ぶ＝打って探す欄の付いた選ぶ窓と札・ファイルを選ぶ・「見本の zip で試す」）",
      OPS_CATALOG_UPLOAD,
    ),
    state(
      "upload-reading",
      "アップロード：読み込み中（この入口は読み込み中のまま止めてある）",
      OPS_CATALOG_UPLOAD_READING,
    ),
    state("upload-bad", "アップロード：形式が合わない（別のファイルを選び直せる）", OPS_CATALOG_UPLOAD_BAD),
    state(
      "upload-no-skill",
      "zip を上げる：.zip の中に SKILL.md が無い（訳つきで受け取れない・別のファイルを選び直せる）",
      OPS_CATALOG_UPLOAD_NO_SKILL,
    ),
    state(
      "upload-same",
      "アップロード：同じ名前がある（新しい版として入れるか・別の名前で入れるか）",
      OPS_CATALOG_UPLOAD_SAME,
    ),
    state(
      "upload-done",
      "zip を上げる：入った（下書きの行が 1 つ増え、スキルのフォルダの形の頁で開いている＝SKILL.md・references/wording.md。「自分のAI と話して作る」の下書きと同じ画面。ここから試して、版を出して配る）",
      OPS_CATALOG_UPLOAD_DONE,
    ),
    state(
      "ability-new",
      "スキルを作る入口「自分のAI と話して作る」を押した（小窓は出ない。空の下書きが、スキルのフォルダの形の頁で開く。帯に、自分のAI に頼む事を書く所と「下書きを書いてもらう」。SKILL.md の name・description が空なので、決まりの訳が出ている）",
      OPS_CATALOG_ABILITY_NEW,
    ),
    state(
      "ability-new-drafted",
      "「下書きを書いてもらう」の後（自分のAI が書いた下書き＝議事録からチケットを起こす：SKILL.md の name・description・本文と references/format.md がフォルダに入っている。試した結果は、まだ試していない）",
      OPS_CATALOG_ABILITY_NEW_DRAFTED,
    ),
    state(
      "ability-new-tried",
      "その下書きを「頼み方の例で試す」の後（右のパネル「試した結果」に、頼み方の例 3 個の スキルあり・なしの比べ。ここから「版を出して配る」で一覧に増える）",
      OPS_CATALOG_ABILITY_NEW_TRIED,
    ),
    state("ability-stop", "スキルを止める確かめの小窓（メールを送る）", OPS_CATALOG_ABILITY_STOP),
    state(
      "tags-manage",
      "「タグを管理する」の小窓（スキルのタブから。13 個のタグ：つまみで並べ替え・色のタグ・付いているスキルの数・直す・消す・タグを足す。「目標」もタグの 1 つ）",
      OPS_CATALOG_TAGS,
    ),
    state(
      "tag-edit",
      "タグの名前と色を直す小窓（受託開発：本体の「〜を足す」の小窓と同じ形＝名前の欄・色の選び・やめる／保存する。一覧と入れ替わりで出る）",
      OPS_CATALOG_TAG_EDIT,
    ),
    state("tag-bad", "タグを足す小窓：もう在る名前を入れた（欄の下に誤り）", OPS_CATALOG_TAG_BAD),
    state(
      "skills-grouped",
      "スキルの一覧を「タグごとにまとめる」にした（タグの区切りごとに表。タグを 2 つ持つスキルは、それぞれのタグの所に出る）",
      OPS_CATALOG_GROUPED,
    ),
    state(
      "goal-open",
      "タグ「目標」のスキルを開いた（営業目標（受託開発）：項目の行にタグ・何を決めるか・工程・版・配るプラン・使っているワークスペース、本文に 工程の並び・置く数・ふりかえりの観点。版の履歴に、見る版を切り替える札）",
      OPS_CATALOG_GOAL_OPEN,
    ),
    state(
      "goal-templates-pick",
      "同じスキルの項目の行「使えるテンプレ」を押した所（打って探す欄の付いた選ぶ窓＝本体のチケットの詳細で担当者を選ぶ窓と同じ部品。名前を打つと絞れ、選ぶと印が付き、閉じずに続けて選べる。タグ・配るプランの行も同じ窓）",
      OPS_CATALOG_GOAL_PICK,
    ),
    state(
      "goal-templates-picked",
      "その窓でテンプレを 2 つ選んだ後（行に札が 1 つずつ並ぶ＝請求書（PDF）・アプローチ文（メールの文）。名前は途中で切れず、折り返す。札の × で外せる。札「v4 の下書き」が付く）",
      OPS_CATALOG_GOAL_PICKED,
    ),
    state(
      "goal-old",
      "同じスキルの前の版（v2）に切り替えた（読むだけ。ふりかえりの観点が 2 つ）",
      OPS_CATALOG_GOAL_OLD,
    ),
    state(
      "tag-quick-bad",
      "開いたスキルの中身で、もう在る名前のタグをその場で足そうとした（タグの欄の下に誤り）",
      OPS_CATALOG_TAG_QUICK_BAD,
    ),
    state("tag-delete", "タグを消す確かめ（営業：付いているスキル 3 個から外れる）", OPS_CATALOG_TAG_DELETE),
  ],
};
