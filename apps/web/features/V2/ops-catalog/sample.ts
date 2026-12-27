// 運営：配るもの の仮の値（K-2011）。プランは今の運営の画面と同じ 無料 21・チーム 19・ビジネス 8（合わせて 48 のワークスペース）。
//   プランの名前・値段・上限は features/V2/plans-sample.ts の 1 つの見本から読む（支払いの画面と同じ並び）。値段は仮（無料 ¥0・チーム ¥15,000・ビジネス ¥40,000）。使っている数は、配るプランのワークスペースの数を超えない
//   スキルは 11（配っている 8・止まっている 1・下書き 1・止めた 1）。うち 3 つは目標の立て方の型で、タグ「目標」が付く（決める人 2026-12-27：目標スキルのタブはなくし、スキルは 1 本）。
//   名前・状態・配るプラン・タグは given.ts の 1 つの並びから読む（プランの見本の「スキル」の数も同じ並びから数える：無料 5・チーム 8・ビジネス 9）
//   止まっているスキル（台帳に入れる）は運営が直して版を出す。ユーザーの側に直す画面は無い（決める人 2026-12-27）
import type { AbilityGoal, CatalogAbility, CatalogTag } from "./views";
import type { OpsCatalogViewProps, PlanKey } from "./views";
import { PLAN_DEFS, planNames, type PlanDef } from "@/features/V2/plans-sample";
import { mockHref } from "@/features/V2/soon";
import { ABILITY_FILTER_NONE } from "./ability-filter";
import { abilityOfTalk, draftedAbility, hookOfDraft } from "./forms";
import { EVERY_PLAN, GOAL_TAG_ID, PAID_PLAN, TOP_PLAN, givenOf } from "./given";
import { HOOK_FILTER_NONE } from "./hook-filter";
import { HOOKS, HOOK_DRAFT, HOOK_PLACES } from "./hook-sample";
import type { OpsCatalogHostSamples } from "./host";
import { OUTWARD_CAUTION, editedAbility, editedHook, triedAbility } from "./shape";
import { TALK_SAMPLE, skillFolderOf } from "./skill-sample";
import { TAG_MANAGE_OPEN, TAG_NEW, tagNameError } from "./tags";
import { TEMPLATE_FILTER_NONE, blankTemplateForm, formOfTemplate } from "./template";
import { TEMPLATE_EXT, mailFile } from "./template-file";
import { INVOICE_V3_PDF } from "./template-files";
import { TEMPLATES } from "./template-sample";
import { UPLOAD_PICK, abilityOfRead, type UploadRead } from "./upload";

const EVERY: readonly PlanKey[] = EVERY_PLAN;
const PAID: readonly PlanKey[] = PAID_PLAN;
const TOP: readonly PlanKey[] = TOP_PLAN;

/** 配った先の升（プラン・使っているワークスペース・使わない形にしている所） */
const sent = (plans: string, using: number, off: number): CatalogAbility["body"]["sent"] => [
  { k: "配るプラン", v: plans },
  { k: "使っているワークスペース", v: `${using} か所` },
  { k: "使わない形にしているワークスペース", v: `${off} か所` },
];

/** タグのマスター（並びの順）。「目標」もタグの 1 つで、業種（受託開発・飲食・制作）もタグで表す。色は本体の選べる色の鍵 */
const TAGS: readonly CatalogTag[] = [
  { id: GOAL_TAG_ID, name: "目標", color: "indigo" },
  { id: "ind-dev", name: "受託開発", color: "blue" },
  { id: "ind-food", name: "飲食", color: "orange" },
  { id: "ind-make", name: "制作", color: "violet" },
  { id: "sales", name: "営業", color: "teal" },
  { id: "ticket", name: "チケット", color: "gray" },
  { id: "ledger", name: "台帳", color: "brown" },
  { id: "mail", name: "メール", color: "green" },
  { id: "quote", name: "見積", color: "amber" },
  { id: "invoice", name: "請求", color: "sage" },
  { id: "inquiry", name: "問い合わせ", color: "lavender" },
  { id: "pr", name: "広報", color: "pink" },
  { id: "outward", name: "外に出る", color: "red" },
];

/** 目標の立て方の型の中身の見本（工程の並び・置く数・ふりかえりの観点）。前の版の中身も、ここから作る */
const GOAL_DEV: AbilityGoal = {
  stages: ["引合", "提案", "受注"],
  numbers: ["引合の件数（月）", "提案の件数（月）", "受注の件数（月）", "1 件あたりの単価"],
  views: ["引合から提案に進まなかった訳", "提案から受注までの日数", "失注の訳"],
};
const GOAL_BODY_DEV = {
  what: "受託開発の会社が営業の目標を組む時の型です。工程・置く数・ふりかえりの観点を決めます。チケットは実行しません。",
  steps: [
    "目標を組む画面で、この型の工程と置く数を下書きに入れる",
    "数の値は入れない（件数・単価は、会社の人が決める）",
    "ふりかえりの時に、観点を上から順に出す",
  ],
  checks: ["工程の並びを、会社が直した並びで上書きしていない", "数の値を、勝手に埋めていない"],
  done: "目標の下書きに、工程・置く数・ふりかえりの観点が入っている",
};
const GOAL_MAKE: AbilityGoal = {
  stages: ["受付", "制作", "社内レビュー", "納品"],
  numbers: ["納期を守った割合", "手戻りの回数（1 件あたり）", "レビューの指摘の数"],
  views: ["納期に遅れた訳", "手戻りが起きた工程", "同じ指摘がくり返していないか"],
};
const GOAL_BODY_MAKE = {
  what: "制作の会社が納期を守る目標を組む時の型です。工程・置く数・ふりかえりの観点を決めます。チケットは実行しません。",
  steps: [
    "目標を組む画面で、この型の工程と置く数を下書きに入れる",
    "数の値は入れない（納期を守った割合などは、会社の人が決める）",
    "ふりかえりの時に、観点を上から順に出す",
  ],
  checks: ["数の値を、勝手に埋めていない", "会社が直した工程の並びを上書きしていない"],
  done: "目標の下書きに、工程・置く数・ふりかえりの観点が入っている",
};

/** スキルの行（フォルダの中身＝SKILL.md の name・description・references/・scripts/・頼み方の例 は、skill-sample.ts から足す） */
const ABILITY_ROWS: readonly Omit<CatalogAbility, "folder">[] = [
  {
    ...givenOf("ticket-new"),
    summary: "話した中身やメールから、種別・期限・担当つきのチケットを起こす",
    version: "v3 ・ 12/05",
    out: "inside",
    using: 44,
    body: {
      what: "利用者が自分のAIに頼むと、話した中身・メール・台帳の行から、チケットを 1 件起こします。外には何も出ません。",
      steps: [
        "同じ中身のチケットが無いかを先に探す",
        "種別・期限・担当を入れる。分からない項目は空のままにして、本人に聞く",
        "作った事を、頼んだ人の「今日」に出す",
      ],
      checks: [
        "同じ中身のチケットが、もう 1 件できていない",
        "種別・期限・担当のうち、分からない項目を勝手に埋めていない",
      ],
      done: "チケットが 1 件でき、頼んだ人の「今日」に出ている",
      history: [
        { k: "v3 ・ 12/05", v: "同じ中身のチケットを先に探す手順を足した" },
        { k: "v2 ・ 11/12", v: "期限が無い時は空のままにする形に直した" },
        { k: "v1 ・ 11/01", v: "最初の版" },
      ],
      sent: sent(planNames(EVERY), 44, 4),
    },
  },
  {
    ...givenOf("ticket-edit"),
    summary: "状態・期限・担当・本文を、頼まれた通りに書き替える",
    version: "v2 ・ 11/28",
    out: "inside",
    using: 41,
    body: {
      what: "利用者が自分のAIに頼むと、チケットの状態・期限・担当・本文を書き替えます。外には何も出ません。",
      steps: [
        "直す前の中身を版に残す",
        "頼んだ人が直せないチケットは直さず、直せる人の名前を返す",
        "直した所を、チケットの動きに 1 行で書く",
      ],
      checks: ["直す前の中身が版に残っている", "頼まれていない項目を書き替えていない"],
      done: "頼まれた項目が書き替わり、チケットの動きに 1 行残っている",
      history: [
        { k: "v2 ・ 11/28", v: "直す前の中身を版に残す手順を足した" },
        { k: "v1 ・ 11/01", v: "最初の版" },
      ],
      sent: sent(planNames(EVERY), 41, 7),
    },
  },
  {
    ...givenOf("ledger-add"),
    summary: "案件・入金・名刺などを、決まった項目で台帳に 1 行入れる",
    version: "v3 ・ 12/02",
    out: "inside",
    login: "発注ナビ",
    using: 36,
    body: {
      what: "チケットに付いた中身（新着の案件・入金・名刺）を、台帳の項目に合わせて 1 行入れます。外には何も出ません。",
      steps: [
        "同じ行が在れば足さず、在る行を示す",
        "必須の項目が埋まらない時は入れず、足りない項目を本人に聞く",
        "入れた行の道を、元のチケットに付ける",
      ],
      checks: ["同じ行を 2 回入れていない", "必須の項目が全部埋まっている"],
      done: "台帳に 1 行入り、元のチケットにその行の道が付いている",
      history: [
        { k: "v3 ・ 12/02", v: "発注ナビの新着の読み方を直した" },
        { k: "v2 ・ 11/15", v: "同じ行を足さない手順を足した" },
        { k: "v1 ・ 11/01", v: "最初の版" },
      ],
      sent: sent(planNames(EVERY), 36, 12),
      broken: [
        { k: "いつから", v: "12/25 08:10" },
        { k: "止まった訳", v: "発注ナビの新着の画面が変わり、手順 1 の読み取りが通らない" },
        {
          k: "止まっている所",
          v: "9 か所のワークスペース ・ チケット 14 件（利用者には「止まっています」と出ている）",
        },
        { k: "直し方", v: "読み取りの手順を直し、v4 として配る。配ると、止まっていたチケットは続きから進む" },
      ],
    },
  },
  {
    ...givenOf("mail-send"),
    summary: "チケットの中身から文面を作り、承認の後に本人のアドレスから送る",
    version: "v6 ・ 12/20",
    out: "approval",
    login: "Gmail",
    using: 41,
    body: {
      what: "チケットの中身から宛先・件名・文面を作ります。外に出るので、送る前に必ず人の承認を挟みます。",
      steps: [
        "宛先はチケットか台帳に在るアドレスだけを使う",
        "文面を承認カードに出し、本人が承認してから送る",
        "送った文面と日時を、元のチケットに残す",
      ],
      checks: ["宛先が、チケットか台帳に在るアドレスである", "承認した文面と、送った文面が同じである"],
      done: "承認の後に送り終え、送った文面と日時が元のチケットに残っている",
      history: [
        { k: "v6 ・ 12/20", v: "宛先を台帳のアドレスに限る手順を足した" },
        { k: "v5 ・ 12/08", v: "添付は承認カードに名前を出す形に直した" },
        { k: "v4 ・ 11/25", v: "送った文面をチケットに残す手順を足した" },
      ],
      sent: sent(planNames(EVERY), 41, 7),
    },
  },
  {
    ...givenOf("quote-draft"),
    summary: "チケットの依頼の中身から、内訳つきの見積の下書きを作る",
    version: "v1（下書き）",
    out: "inside",
    using: 0,
    body: {
      what: "チケットの依頼の中身と台帳の単価から、内訳つきの見積の下書きを作ります。下書きはワークスペースの中に置き、外には出しません。",
      steps: [
        "単価は台帳の値だけを使う。無い項目は空のままにして、本人に聞く",
        "下書きを元のチケットに付ける",
        "先方に送るのは、スキル「メールを送る」で承認を挟んでから",
      ],
      checks: ["単価が台帳の値と合っている", "内訳の合計が合っている"],
      done: "見積の下書きが、元のチケットに付いている",
      history: [{ k: "v1（下書き）", v: "まだ配っていない。12/24 に作り始めた" }],
      sent: sent(`${planNames(PAID)}（配る予定）`, 0, 0),
    },
  },
  {
    ...givenOf("invoice-new"),
    summary: "納品が済んだチケットから請求書を作り、承認の後に発行する",
    version: "v4 ・ 12/10",
    out: "approval",
    login: "freee・マネーフォワード",
    using: 38,
    body: {
      what: "納品が済んだチケットから、税込・内訳つきの請求書を作ります。外に出るので、発行の前に必ず人の承認を挟みます。",
      steps: [
        "金額はチケットと台帳の値だけを使う",
        "請求書を承認カードに出し、本人が承認してから、預かったログイン情報で会計ソフトを操作して発行する",
        "銀行は操作しない（入金の照合は、会計ソフトの中の記録だけで見る）",
      ],
      checks: ["金額が、チケットと台帳の値と合っている", "銀行を操作していない"],
      done: "承認の後に請求書を発行し、発行した番号が元のチケットに残っている",
      history: [
        { k: "v4 ・ 12/10", v: "入金の照合の手順を直した" },
        { k: "v3 ・ 11/22", v: "内訳の行を税込で出す形に直した" },
        { k: "v2 ・ 11/08", v: "承認カードに金額の出どころを出す形に直した" },
      ],
      sent: sent(planNames(EVERY), 38, 10),
    },
  },
  {
    ...givenOf("inquiry-reply"),
    summary: "届いた問い合わせに、受け取った事と次の動きを返す",
    version: "v2 ・ 11/20",
    out: "approval",
    login: "Gmail",
    using: 12,
    body: {
      what: "届いた問い合わせをチケットにし、受け取った事と次の動きを返す文面を作ります。外に出るので、返す前に必ず人の承認を挟みます。",
      steps: [
        "値段・納期・契約に触れる中身は書かない（人に回す）",
        "文面を承認カードに出し、本人が承認してから返す",
        "返した文面を、元のチケットに残す",
      ],
      checks: ["値段・納期・契約に触れていない", "承認した文面と、返した文面が同じである"],
      done: "承認の後に一次返信を返し、返した文面が元のチケットに残っている",
      history: [
        { k: "v2 ・ 11/20", v: "値段・納期に触れない決まりを足した" },
        { k: "v1 ・ 11/05", v: "最初の版" },
      ],
      sent: sent(planNames(PAID), 12, 15),
    },
  },
  {
    ...givenOf("x-post"),
    summary: "チケットの中身から投稿の文を作り、承認の後に投稿する",
    version: "v1 ・ 12/22 に止めた",
    out: "approval",
    login: "X",
    using: 0,
    body: {
      what: "チケットの中身から投稿の文を作ります。外に出るので、投稿の前に必ず人の承認を挟みます。いまは止めています。",
      steps: [
        "投稿は、預かった X のログイン情報で操作する（預かっていない人の分は実行しない）",
        "文を承認カードに出し、本人が承認してから投稿する",
        "投稿した文と道を、元のチケットに残す",
      ],
      checks: ["承認した文と、投稿した文が同じである", "預かっていない人の分を実行していない"],
      done: "承認の後に投稿し、投稿した文と道が元のチケットに残っている",
      history: [
        { k: "12/22 に止めた", v: "X の規約の改定で、今の投稿の手順が使えなくなった。作り直すまで止める" },
        { k: "v1 ・ 12/15", v: "最初の版" },
      ],
      sent: sent(planNames(TOP), 0, 8),
    },
  },
  // ---- 目標の立て方の型（タグ「目標」）。チケットは実行せず、ワークスペースの人が目標を組む時に自分のAIが読む ----
  {
    ...givenOf("goal-sales-dev"),
    summary: "件数・単価・工程（引合 → 提案 → 受注）・ふりかえりの観点",
    version: "v3 ・ 12/12",
    out: "inside",
    using: 14,
    body: {
      ...GOAL_BODY_DEV,
      history: [
        { k: "v3 ・ 12/12", v: "ふりかえりの観点に「失注の訳」を足した" },
        { k: "v2 ・ 11/26", v: "置く数に 1 件あたりの単価を足した" },
        { k: "v1 ・ 11/10", v: "最初の版" },
      ],
      sent: sent(planNames(PAID), 14, 13),
      goal: GOAL_DEV,
      olds: [
        {
          k: "v2 ・ 11/26",
          body: { ...GOAL_BODY_DEV, goal: { ...GOAL_DEV, views: GOAL_DEV.views.slice(0, 2) } },
        },
        {
          k: "v1 ・ 11/10",
          body: {
            ...GOAL_BODY_DEV,
            goal: { ...GOAL_DEV, numbers: GOAL_DEV.numbers.slice(0, 3), views: GOAL_DEV.views.slice(0, 2) },
          },
        },
      ],
    },
  },
  {
    ...givenOf("goal-sales-food"),
    summary: "来店・客単価・リピート・工程",
    version: "v1 ・ 12/08",
    out: "inside",
    using: 3,
    body: {
      what: "飲食の店が売上の目標を組む時の型です。工程・置く数・ふりかえりの観点を決めます。チケットは実行しません。",
      steps: [
        "目標を組む画面で、この型の工程と置く数を下書きに入れる",
        "数の値は入れない（来店の数・客単価は、店の人が決める）",
        "ふりかえりの時に、観点を上から順に出す",
      ],
      checks: ["数の値を、勝手に埋めていない", "店が足した工程を消していない"],
      done: "目標の下書きに、工程・置く数・ふりかえりの観点が入っている",
      history: [{ k: "v1 ・ 12/08", v: "最初の版" }],
      sent: sent(planNames(TOP), 3, 5),
      goal: {
        stages: ["来店", "注文", "再来店"],
        numbers: ["来店の数（1 日）", "客単価", "リピートの割合（月）"],
        views: ["曜日ごとの来店の差", "客単価が下がった日の訳", "再来店につながった事"],
      },
    },
  },
  {
    ...givenOf("goal-due-make"),
    summary: "納期・手戻り・レビューの指摘",
    version: "v2 ・ 12/15",
    out: "inside",
    using: 9,
    body: {
      ...GOAL_BODY_MAKE,
      history: [
        { k: "v2 ・ 12/15", v: "工程に「社内レビュー」を足した" },
        { k: "v1 ・ 11/18", v: "最初の版" },
      ],
      sent: sent(planNames(PAID), 9, 18),
      goal: GOAL_MAKE,
      olds: [
        {
          k: "v1 ・ 11/18",
          body: { ...GOAL_BODY_MAKE, goal: { ...GOAL_MAKE, stages: ["受付", "制作", "納品"] } },
        },
      ],
    },
  },
];

const ABILITIES: readonly CatalogAbility[] = ABILITY_ROWS.map((a) => ({ ...a, folder: skillFolderOf(a.id) }));
/** 配る先に選べるプランは、運営の「プラン」の画面・支払いの画面と同じ 1 つの見本（features/V2/plans-sample.ts）から読む */
const PLANS: readonly PlanDef[] = PLAN_DEFS;

export const OPS_CATALOG: OpsCatalogViewProps = {
  tab: "abilities",
  abilities: ABILITIES,
  hooks: HOOKS,
  hookPlaces: HOOK_PLACES,
  templates: TEMPLATES,
  tags: TAGS,
  plans: PLANS,
  plansHref: mockHref("ops-plans"),
  uploadSample: "estimate-followup.zip",
};

const OUTWARD = OUTWARD_CAUTION;
/** 全部のワークスペースの数（プランごとの数の合わせ。入れ物 host.tsx と同じ数え方） */
const PLACES = PLANS.reduce((sum, p) => sum + p.places, 0);

/** スキル「メールを送る」の新しい版を配る確かめ */
export const OPS_CATALOG_RELEASE: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  release: { name: "メールを送る", from: "v6", to: "v7", to_plans: "全部のプラン", using: 41, outward: OUTWARD },
};

/** スキルの 1 行（メールを送る）の中身を開いた */
export const OPS_CATALOG_ABILITY_OPEN: OpsCatalogViewProps = { ...OPS_CATALOG, openAbility: "mail-send" };

/** 同じ中身を、中央の窓で開いた（右の窓の「中央で開く」を押した後） */
export const OPS_CATALOG_ABILITY_CENTER: OpsCatalogViewProps = { ...OPS_CATALOG_ABILITY_OPEN, place: "center" };

/** 同じ中身を、頁で開いた（中央の窓の「このスキルの頁に移動する」を押した後。右のパネルに 版の履歴・配った先） */
export const OPS_CATALOG_ABILITY_PAGE: OpsCatalogViewProps = { ...OPS_CATALOG_ABILITY_OPEN, place: "page" };

/** 開いた中身で、手順をその場で直した後：次の版（v7）の下書きの札が付き、「v7 を配る」になる */
export const OPS_CATALOG_ABILITY_EDITED: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  abilities: ABILITIES.map((a) =>
    a.id === "mail-send"
      ? editedAbility(
          a,
          {
            body: {
              steps: [...a.body.steps.slice(0, 1), "同じ相手に 1 日 3 通を超えて送らない", ...a.body.steps.slice(1)],
            },
          },
          "12/27",
        )
      : a,
  ),
  openAbility: "mail-send",
};

/** 止まっているスキル（台帳に入れる）の中身を開いた：止まった訳と「直して版を出す」 */
export const OPS_CATALOG_ABILITY_BROKEN: OpsCatalogViewProps = { ...OPS_CATALOG, openAbility: "ledger-add" };

/** 中身から「新しい版を配る」を押した：スキル「請求書を作る」の確かめ */
export const OPS_CATALOG_ABILITY_RELEASE: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  release: { name: "請求書を作る", from: "v4", to: "v5", to_plans: "全部のプラン", using: 38, outward: OUTWARD },
};

/** 今日（配った日・作った日に書く字）。支払いの画面の下絵と同じ 2026/12/27 */
const TODAY = "12/27";

/** アップロードで読めた中身の見本：名前が決まっていないファイルは、この新しいスキルとして読める */
const UPLOAD_NEW: UploadRead = {
  name: "見積の後追いをする",
  summary: "見積を送って 3 日たった案件に、後追いの文面を作る",
  what: "見積を送ってから 3 日たっても返事が無い案件に、後追いの文面を作ります。外に出るので、送る前に必ず人の承認を挟みます。",
  steps: [
    "台帳で、見積を送って 3 日たち、返事が無い案件を探す",
    "値段を変える・納期を約束する中身は書かない（人に回す）",
    "文面を承認カードに出し、本人が承認してから、預かったログイン情報で送る",
  ],
  out: "approval",
  login: "Gmail",
  plans: PAID,
  checks: ["値段・納期に触れていない", "承認した文面と、送った文面が同じである"],
  done: "承認の後に後追いの文面を送り、送った文面が元のチケットに残っている",
  folder: {
    slug: "estimate-followup",
    description:
      "見積を送って 3 日たっても返事が無い案件に、後追いの文面を作り、人の承認の後に送る。「見積の後追いをして」と頼まれた時・見積を送って 3 日たった時に使う。値段を変える・納期を約束する文面には使わない。",
    refs: [
      {
        name: "wording.md",
        text: [
          "後追いは 1 案件に 2 回まで。2 回目は 7 日あけて出す",
          "「ご検討の状況はいかがでしょうか」の形で聞く。返事を急がせる言い方はしない",
          "値段を変える・納期を約束する中身は書かない（人に回す）",
        ].join("\n"),
      },
    ],
    scripts: [],
    tries: [
      {
        ask: "見積を送ったまま返事が無い案件に、後追いを出して",
        withSkill: "台帳で 3 日たった 2 件を見つけ、文面を承認カードに出した。もう 2 回出した 1 件は除いた",
        without: "見積を送った案件の全部（昨日送った物も）に、文面を作った",
      },
      {
        ask: "返事が無いので、1 割引くと伝えて",
        withSkill: "値段を変える中身なので文面を作らず、人に回すと返した",
        without: "「1 割お引きします」と書いた文面を作った",
      },
    ],
    tried: false,
  },
};
/** mail-send.zip を入れると、もう在る「メールを送る」と同じ名前として読める */
const UPLOAD_MAIL: UploadRead = {
  name: "メールを送る",
  summary: "チケットの中身から文面を作り、承認の後に本人のアドレスから送る",
  what: "チケットの中身から宛先・件名・文面を作ります。外に出るので、送る前に必ず人の承認を挟みます。",
  steps: [
    "宛先はチケットか台帳に在るアドレスだけを使う",
    "同じ相手に 1 日 3 通を超えて送らない",
    "文面を承認カードに出し、本人が承認してから送る",
    "送った文面と日時を、元のチケットに残す",
  ],
  out: "approval",
  login: "Gmail",
  plans: EVERY,
  folder: { ...skillFolderOf("mail-send"), tried: false },
};

/** 入れ物だけが使う見本の値（どの状態の入口でも同じ） */
export const OPS_CATALOG_SAMPLES: OpsCatalogHostSamples = {
  hookDraft: HOOK_DRAFT,
  today: TODAY,
  upload: { reads: { "mail-send": UPLOAD_MAIL }, fallback: UPLOAD_NEW },
  talk: TALK_SAMPLE,
};

/** 「zip を上げる」の小窓：入れる前 */
export const OPS_CATALOG_UPLOAD: OpsCatalogViewProps = { ...OPS_CATALOG, upload: UPLOAD_PICK };
/** 読み込み中（この入口は読み込み中のまま止めてある） */
export const OPS_CATALOG_UPLOAD_READING: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  upload: { ...UPLOAD_PICK, look: "reading", file: "estimate-followup.zip" },
};
/** .zip として読めたが、SKILL.md が無い（訳つきで「受け取れません」） */
export const OPS_CATALOG_UPLOAD_NO_SKILL: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  upload: {
    ...UPLOAD_PICK,
    look: "bad",
    file: "資料一式.zip",
    why: "SKILL.md がありません。スキル名のフォルダ（直下に SKILL.md）を .zip にしてください",
  },
};
/** 形式が合わない */
export const OPS_CATALOG_UPLOAD_BAD: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  upload: { ...UPLOAD_PICK, look: "bad", file: "見積の後追い.docx" },
};
/** 同じ名前がある（新しい版として入れるか・別の名前で入れるか） */
export const OPS_CATALOG_UPLOAD_SAME: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  upload: { ...UPLOAD_PICK, look: "same", file: "mail-send.zip", read: UPLOAD_MAIL },
};
/** 入った：下書きの行が 1 つ増え、その中身が開いている（ここから版を出して配る） */
export const OPS_CATALOG_UPLOAD_DONE: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  abilities: [
    ...ABILITIES,
    abilityOfRead(UPLOAD_NEW, "upload-0", UPLOAD_NEW.name, "estimate-followup.zip", PLANS, TODAY, ["sales", "quote"]),
  ],
  openAbility: "upload-0",
  place: "page",
};

/** スキルの一覧を、タグ「目標」の札で絞った（前の「目標スキル」のタブの 3 つ） */
export const OPS_CATALOG_GOALS: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  abilityFilter: { ...ABILITY_FILTER_NONE, tag: GOAL_TAG_ID },
};
/** スキルの一覧を、タグごとにまとめた（タグを 2 つ持つスキルは、それぞれのタグの所に出る） */
export const OPS_CATALOG_GROUPED: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  abilityFilter: { ...ABILITY_FILTER_NONE, grouped: true },
};
/** タグ「目標」のスキル（営業目標（受託開発））の中身を開いた：工程の並び・置く数・ふりかえりの観点が見える */
export const OPS_CATALOG_GOAL_OPEN: OpsCatalogViewProps = { ...OPS_CATALOG_GOALS, openAbility: "goal-sales-dev" };
/** 同じ中身で、項目の行「使えるテンプレ」を押した：打って探す欄の付いた選ぶ窓が開いている */
export const OPS_CATALOG_GOAL_PICK: OpsCatalogViewProps = { ...OPS_CATALOG_GOAL_OPEN, abilityPick: "templates" };
/** その窓でテンプレを 2 つ選んだ後：行に札が 2 つ並び（× で外せる）、次の版の下書きの札が付く */
export const OPS_CATALOG_GOAL_PICKED: OpsCatalogViewProps = {
  ...OPS_CATALOG_GOAL_OPEN,
  abilities: ABILITIES.map((a) =>
    a.id === "goal-sales-dev" ? editedAbility(a, { templates: ["t1", "t2"] }, "12/27") : a,
  ),
};
/** 同じスキルの前の版（v2）に切り替えた：読むだけ */
export const OPS_CATALOG_GOAL_OLD: OpsCatalogViewProps = { ...OPS_CATALOG_GOAL_OPEN, abilityShown: "v2 ・ 11/26" };
/** 開いた中身で、もう在る名前のタグをその場で足そうとした（タグの欄の下に誤り） */
export const OPS_CATALOG_TAG_QUICK_BAD: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  openAbility: "mail-send",
  tagQuickError: tagNameError("営業", TAGS),
};

/** 「タグを管理する」の小窓を開いた（つまみ・色のタグ・付いているスキルの数・直す・消す・タグを足す） */
export const OPS_CATALOG_TAGS: OpsCatalogViewProps = { ...OPS_CATALOG, tagManage: TAG_MANAGE_OPEN };
/** タグ「受託開発」の名前と色を直している所 */
export const OPS_CATALOG_TAG_EDIT: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  tagManage: { editing: "ind-dev", draft: { name: "受託開発", color: "blue" }, deleting: null },
};
/** タグを足そうとして、もう在る名前を入れた所（欄の下に誤り） */
export const OPS_CATALOG_TAG_BAD: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  tagManage: {
    editing: TAG_NEW,
    draft: { name: "営業", color: "teal" },
    error: tagNameError("営業", TAGS),
    deleting: null,
  },
};
/** タグ「営業」を消す確かめ（付いているスキルの数を出す） */
export const OPS_CATALOG_TAG_DELETE: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  tagManage: { ...TAG_MANAGE_OPEN, deleting: "sales" },
};

/** 「自分のAI と話して作る」を押した：空の下書きが、スキルのフォルダの形の頁で開いている（帯に、自分のAI に頼む所） */
const TALK_ROW = abilityOfTalk("new-abilities-0", "新しいスキル", PLANS, TODAY);
export const OPS_CATALOG_ABILITY_NEW: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  abilities: [...ABILITIES, TALK_ROW],
  openAbility: TALK_ROW.id,
  place: "page",
};
/** 「下書きを書いてもらう」の後：自分のAI が書いた SKILL.md・references/ がフォルダに入っている（まだ試していない） */
const TALK_DRAFTED = draftedAbility(
  {
    ...TALK_ROW,
    folder: {
      ...TALK_ROW.folder,
      talk: { ask: "会議の議事録から、やる事をチケットに起こすスキルを作って", done: false },
    },
  },
  TALK_SAMPLE,
  ABILITIES.map((a) => a.name),
);
export const OPS_CATALOG_ABILITY_NEW_DRAFTED: OpsCatalogViewProps = {
  ...OPS_CATALOG_ABILITY_NEW,
  abilities: [...ABILITIES, TALK_DRAFTED],
};
/** その下書きを、頼み方の例で試した後：右のパネル「試した結果」に、スキルあり・なしの比べ */
export const OPS_CATALOG_ABILITY_NEW_TRIED: OpsCatalogViewProps = {
  ...OPS_CATALOG_ABILITY_NEW,
  abilities: [...ABILITIES, triedAbility(TALK_DRAFTED)],
};
/** スキルのフォルダで、references/ のファイルを開いた（メールを送る：tone.md） */
export const OPS_CATALOG_ABILITY_FILE: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  openAbility: "mail-send",
  place: "page",
  abilityFile: "references/tone.md",
};
/** スキルのフォルダで、assets/ のファイルを開いた（請求書を作る：付けたテンプレ「請求書」の実物の PDF） */
export const OPS_CATALOG_ABILITY_ASSET: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  openAbility: "invoice-new",
  place: "page",
  abilityFile: "assets/invoice-v3.pdf",
};
/** スキル「メールを送る」を止める確かめ */
export const OPS_CATALOG_ABILITY_STOP: OpsCatalogViewProps = { ...OPS_CATALOG, stopAsk: "mail-send" };

const TEMPLATE_TAB: OpsCatalogViewProps = { ...OPS_CATALOG, tab: "templates" };
/** メールの文をここで書いている途中の見本（件名と 1 段落） */
const NEW_MAIL = {
  kind: "mail" as const,
  subject: "〔相手の会社名〕様 本日のお礼",
  paragraphs: ["〔相手の担当者名〕様\n本日はお時間をいただき、ありがとうございました。"],
};
const NEW_MAIL_FILE = mailFile("お礼のメール.txt", NEW_MAIL);
/** テンプレの 1 行を開いた：請求書（PDF）の実物の見た目 */
export const OPS_CATALOG_TEMPLATE_OPEN: OpsCatalogViewProps = { ...TEMPLATE_TAB, openTemplate: "t1" };
/** 前の版に切り替えた：請求書の v2 */
export const OPS_CATALOG_TEMPLATE_OLD: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t1",
  templateShown: "v2",
};
/** メールの文のテンプレを開いた：アプローチ文 */
export const OPS_CATALOG_TEMPLATE_MAIL: OpsCatalogViewProps = { ...TEMPLATE_TAB, openTemplate: "t2" };
/** 会社モデルの定義のテンプレを開いた：受託開発（一人社長） */
export const OPS_CATALOG_TEMPLATE_MODEL: OpsCatalogViewProps = { ...TEMPLATE_TAB, openTemplate: "t3" };
/** 請求書のテンプレを、頁で開いた（左に項目の行と請求書の形、右のパネルに 版の履歴＝前の版と今の版の切り替え） */
export const OPS_CATALOG_TEMPLATE_PAGE: OpsCatalogViewProps = { ...TEMPLATE_TAB, openTemplate: "t1", place: "page" };
/** 形式の札で絞った：メールの文だけ */
export const OPS_CATALOG_TEMPLATE_FORMAT: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateFilter: { ...TEMPLATE_FILTER_NONE, format: "mail" },
};
/** 「テンプレを作る」の小窓（何も入れていない：名前・ファイルを上げる所・配るプラン。「中身」の文字の欄は無い） */
export const OPS_CATALOG_TEMPLATE_NEW: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: blankTemplateForm(PLANS),
};
/** ファイルを上げた後：形式（PDF）が自動で入り、上げた請求書が実物の形で見える（名前は、ファイルの名前から入る） */
export const OPS_CATALOG_TEMPLATE_NEW_FILE: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: {
    ...blankTemplateForm(PLANS),
    name: "invoice-v3",
    format: "pdf",
    file: INVOICE_V3_PDF,
    body: { kind: "pdf" },
  },
};
/** 「ファイルなしで、メールの文をここで書く」：できあがりの形（件名と文面）の上で、押して書く */
export const OPS_CATALOG_TEMPLATE_NEW_MAIL: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: {
    ...blankTemplateForm(PLANS),
    name: "お礼のメール",
    format: "mail",
    write: true,
    file: NEW_MAIL_FILE,
    body: NEW_MAIL,
  },
};
/** 受けない形式のファイルを選んだ（欄の下に訳） */
export const OPS_CATALOG_TEMPLATE_NEW_BAD: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: blankTemplateForm(PLANS),
  templateErrors: { file: `見積の控え.png は、テンプレで受けるファイル（${TEMPLATE_EXT.join("・")}）ではありません` },
};
/** 開いた所から「中身を直す」を押した：アプローチ文（メールの文）は、できあがりの形の上で件名と文面を直す */
export const OPS_CATALOG_TEMPLATE_EDIT: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t2",
  templateForm: TEMPLATES.slice(1, 2).map(formOfTemplate)[0] ?? null,
};
/** 開いた所から「中身を直す」を押した：請求書（PDF）は、ファイルを差し替える（いまの実物が見えている） */
export const OPS_CATALOG_TEMPLATE_EDIT_FILE: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t1",
  templateForm: TEMPLATES.slice(0, 1).map(formOfTemplate)[0] ?? null,
};
/** 開いた所から「止める」を押した：請求書はスキル「請求書を作る」が使っているので、止められない訳が出る */
export const OPS_CATALOG_TEMPLATE_STOP_USED: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t1",
  templateStopAsk: "t1",
};
/** 開いた所から「止める」を押した：会社モデルのたたき台は、どのスキルも使っていないので、止める確かめが出る */
export const OPS_CATALOG_TEMPLATE_STOP: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t3",
  templateStopAsk: "t3",
};
/** 開いた所から「版を出す」を押した：請求書の v3 → v4 を配る確かめ */
export const OPS_CATALOG_TEMPLATE_RELEASE: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t1",
  releaseTemplate: "t1",
};

/** フックのタブ（前の「ルール」のタブの状態 key の中身）：効いているフックだけに絞った所 */
export const OPS_CATALOG_HOOKS_ON: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  tab: "hooks",
  hookFilter: { ...HOOK_FILTER_NONE, state: "on" },
};

/** フックの一覧で、ワークスペース（山田工務店）を選んだ所：その会社で実際に効く物が、かかり方の印つきで並ぶ */
export const OPS_CATALOG_HOOKS_PLACE: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  tab: "hooks",
  hookFilter: { ...HOOK_FILTER_NONE, place: "yamada" },
};

/** フックの一覧で、絞り込みを重ねて 0 件になった所（あおば設計 × かける先＝ワークスペースごと） */
export const OPS_CATALOG_HOOKS_NONE: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  tab: "hooks",
  hookFilter: { ...HOOK_FILTER_NONE, place: "aoba", scope: "workspace" },
};

/** フックの 1 行（「メールを送る」は実行の前に人の承認）の中身を開いた：本体のチケットの詳細と同じ形の右の窓 */
export const OPS_CATALOG_HOOK_OPEN: OpsCatalogViewProps = { ...OPS_CATALOG, tab: "hooks", openHook: "h1" };

/** 同じフックを、頁で開いた（パンくずが「配るもの › フックの名前」になる） */
export const OPS_CATALOG_HOOK_PAGE: OpsCatalogViewProps = { ...OPS_CATALOG_HOOK_OPEN, place: "page" };

/** 開いた中身で、何をするかを直した後：次の版（v3）の下書きの札が付く。「v3 をかける」までは、いまの版（v2）がかかったまま */
export const OPS_CATALOG_HOOK_EDITED: OpsCatalogViewProps = {
  ...OPS_CATALOG_HOOK_OPEN,
  hooks: HOOKS.map((h) => (h.id === "h1" ? editedHook(h, { action: "block" }, "12/27", ABILITIES, PLACES) : h)),
};

/** 「フックを足す」の小窓を開いた */
export const OPS_CATALOG_HOOK_NEW: OpsCatalogViewProps = { ...OPS_CATALOG, tab: "hooks", hookNew: HOOK_DRAFT };

/** 「フックを足す」で下書きを作った後：状態「下書き」の行が 1 つ増え、その中身が開いている（まだ効いていない。「v1 をかける」で効く） */
export const OPS_CATALOG_HOOK_DRAFT: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  tab: "hooks",
  hooks: [...HOOKS, hookOfDraft(HOOK_DRAFT, "new-hook-0", ABILITIES, PLACES, "12/27")],
  openHook: "new-hook-0",
};

/** まだ何も配っていない：運営のフックだけが最初から在る */
export const OPS_CATALOG_EMPTY: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  abilities: [],
  templates: [],
};
