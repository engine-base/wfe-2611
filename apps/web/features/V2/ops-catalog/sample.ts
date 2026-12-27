// 運営：配るもの の仮の値（K-2011）。プランは今の運営の画面と同じ 無料 21・チーム 19・ビジネス 8（合わせて 48 のワークスペース）。
//   プランの名前・値段・上限は features/V2/plans-sample.ts の 1 つの見本から読む（支払いの画面と同じ並び）。値段は仮（無料 ¥0・チーム ¥15,000・ビジネス ¥40,000）。使っている数は、配るプランのワークスペースの数を超えない
//   スキルは 11（配っている 8・止まっている 1・下書き 1・止めた 1）。うち 3 つは目標の立て方の型で、タグ「目標」が付く（決める人 2026-12-27：目標スキルのタブはなくし、スキルは 1 本）。
//   名前・状態・配るプラン・タグは given.ts の 1 つの並びから読む（プランの見本の「スキル」の数も同じ並びから数える：無料 5・チーム 8・ビジネス 9）
//   止まっているスキル（台帳に入れる）は運営が直して版を出す。ユーザーの側に直す画面は無い（決める人 2026-12-27）
import type { AbilityGoal, CatalogAbility, CatalogHook, CatalogTag, HookDraft, HookPlace } from "./views";
import type { OpsCatalogViewProps, PlanKey } from "./views";
import { PLAN_DEFS, planNames, type PlanDef } from "@/features/V2/plans-sample";
import { mockHref } from "@/features/V2/soon";
import { ABILITY_FILTER_NONE } from "./ability-filter";
import { blankCreate } from "./forms";
import { EVERY_PLAN, GOAL_TAG_ID, PAID_PLAN, TOP_PLAN, givenOf } from "./given";
import { HOOK_FILTER_NONE } from "./hook-filter";
import type { OpsCatalogHostSamples } from "./host";
import { OUTWARD_CAUTION, editedAbility } from "./shape";
import { TAG_MANAGE_OPEN, TAG_NEW, tagNameError } from "./tags";
import { TEMPLATE_FILTER_NONE, blankTemplateForm, formOfTemplate } from "./template";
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

const ABILITIES: readonly CatalogAbility[] = [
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

/** フックをかけられるワークスペース（絞り込みの選ぶ欄と、「フックを足す」の小窓の選ぶ欄の中身）。会社の名前と、いまのプラン */
const HOOK_PLACES: readonly HookPlace[] = [
  { id: "minato", name: "合同会社ミナト企画", plan: "business" },
  { id: "sakura", name: "株式会社サクラ会計", plan: "team" },
  { id: "yamada", name: "山田工務店", plan: "free" },
  { id: "aoba", name: "株式会社あおば設計", plan: "team" },
];

/** フック＝仕組みで止める物（言葉の決まりは置かず、仕組みで止める物だけ）。全部＝48 のワークスペース。
 *  絞り込みが意味を持つ数と散らばり：全部 2・スキルごと 4・ワークスペースごと 4（3 社。あおば設計はこの会社だけの物を持たない）／効いている 8・止めた 2。
 *  かかっているワークスペースの数：全部＝48・スキルごと＝そのスキルを使っている数・ワークスペースごと＝1・止めた＝0 */
const QUIET_MESSAGE = "運営の決まりで止まっています（22:00〜7:00 は外に出しません）。7:00 に続きを実行します。";
const HOOKS: readonly CatalogHook[] = [
  {
    id: "h1",
    name: "「メールを送る」は実行の前に人の承認",
    action: "approve",
    scope: "skill",
    target: "メールを送る",
    state: "on",
    using: 41,
    message: "運営の決まりで、メールは人が承認してから送ります。承認待ちに並べました。",
    version: "v2 ・ 12/10",
    why: "メールは外に出ると取り消せない。宛先や文面の間違いを、送る前に人が止められるようにする",
    cond: "スキル「メールを送る」が、メールを送ろうとした時",
    history: [
      { k: "v2 ・ 12/10", v: "止まった時に出す文を、承認待ちに並んだ事が分かる文に直した" },
      { k: "v1 ・ 11/01", v: "最初にかけた" },
    ],
  },
  {
    id: "h2",
    name: "「請求書を作る」は実行の前に人の承認",
    action: "approve",
    scope: "skill",
    target: "請求書を作る",
    state: "on",
    using: 38,
    message: "運営の決まりで、請求書は人が承認してから発行します。承認待ちに並べました。",
    version: "v1 ・ 11/08",
    why: "請求書は金額の間違いがそのまま先方に届く。発行の前に人が確かめる",
    cond: "スキル「請求書を作る」が、請求書を発行しようとした時",
    history: [{ k: "v1 ・ 11/08", v: "最初にかけた" }],
  },
  {
    id: "h3",
    name: "22:00〜7:00 は外に出さない",
    action: "quiet",
    scope: "all",
    state: "on",
    using: 48,
    message: QUIET_MESSAGE,
    version: "v2 ・ 12/01",
    why: "夜の間に先方へメールや投稿が届くと、相手の迷惑になり、間違いにも朝まで気づけない",
    cond: "22:00〜7:00 の間に、外に出るスキルが実行されようとした時",
    history: [
      { k: "v2 ・ 12/01", v: "時間を 23:00〜6:00 から 22:00〜7:00 に広げた" },
      { k: "v1 ・ 11/01", v: "最初にかけた" },
    ],
  },
  {
    id: "h4",
    name: "支払いが止まっている間は実行させない",
    action: "block",
    scope: "all",
    state: "on",
    using: 48,
    message: "運営の決まりで止まっています（支払いが確かめられるまで、スキルを実行できません）。",
    version: "v1 ・ 11/01",
    why: "支払いが確かめられない間に、AI の使用量だけが増えるのを止める",
    cond: "ワークスペースの支払いが止まっている間に、スキルが実行されようとした時",
    history: [{ k: "v1 ・ 11/01", v: "最初にかけた" }],
  },
  {
    id: "h5",
    name: "「問い合わせに一次返信する」は土日は外に出さない",
    action: "quiet",
    scope: "skill",
    target: "問い合わせに一次返信する",
    state: "on",
    using: 12,
    message: "運営の決まりで止まっています（土日は返信を外に出しません）。月曜の 9:00 に続きを実行します。",
    version: "v1 ・ 11/20",
    why: "土日に一次返信が出ると、続きの問い合わせに月曜まで人が答えられない",
    cond: "土曜・日曜に、スキル「問い合わせに一次返信する」が返信を出そうとした時",
    history: [{ k: "v1 ・ 11/20", v: "最初にかけた" }],
  },
  {
    id: "h6",
    name: "山田工務店は実行の前に人の承認",
    action: "approve",
    scope: "workspace",
    target: "山田工務店",
    state: "on",
    using: 1,
    message: "運営の決まりで、このワークスペースでは人が承認してから実行します。承認待ちに並べました。",
    version: "v1 ・ 12/03",
    why: "山田工務店から、慣れるまでは全部の実行を人が確かめたいと頼まれた",
    cond: "山田工務店で、スキルが実行されようとした時（全部のスキル）",
    history: [{ k: "v1 ・ 12/03", v: "最初にかけた" }],
  },
  {
    id: "h7",
    name: "サクラ会計は 18:00〜9:00 は外に出さない",
    action: "quiet",
    scope: "workspace",
    target: "株式会社サクラ会計",
    state: "on",
    using: 1,
    message: "運営の決まりで止まっています（18:00〜9:00 は外に出しません）。9:00 に続きを実行します。",
    version: "v1 ・ 12/05",
    why: "サクラ会計から、営業時間の外に先方へ連絡が出ないようにと頼まれた",
    cond: "株式会社サクラ会計で、18:00〜9:00 の間に、外に出るスキルが実行されようとした時",
    history: [{ k: "v1 ・ 12/05", v: "最初にかけた" }],
  },
  {
    id: "h8",
    name: "ミナト企画は実行させない（やめる手続きの間）",
    action: "block",
    scope: "workspace",
    target: "合同会社ミナト企画",
    state: "on",
    using: 1,
    message: "運営の決まりで止まっています（やめる手続きの間は、スキルを実行できません）。",
    version: "v1 ・ 12/18",
    why: "やめる手続きの間に、新しい実行が始まらないようにする",
    cond: "合同会社ミナト企画で、スキルが実行されようとした時（全部のスキル）",
    history: [{ k: "v1 ・ 12/18", v: "最初にかけた" }],
  },
  {
    id: "h9",
    name: "山田工務店は 20:00〜8:00 は外に出さない",
    action: "quiet",
    scope: "workspace",
    target: "山田工務店",
    state: "off",
    using: 0,
    message: "運営の決まりで止まっています（20:00〜8:00 は外に出しません）。8:00 に続きを実行します。",
    version: "v1 ・ 12/03",
    why: "山田工務店から、夜の間は外に出さないでほしいと頼まれた（12/15 に、全部にかかる 22:00〜7:00 で足りると分かり止めた）",
    cond: "山田工務店で、20:00〜8:00 の間に、外に出るスキルが実行されようとした時",
    history: [{ k: "v1 ・ 12/03", v: "最初にかけた" }],
  },
  {
    id: "h10",
    name: "規約で禁止のサービスは実行させない",
    action: "block",
    scope: "skill",
    target: "台帳に入れる",
    state: "off",
    using: 0,
    message: "運営の決まりで止まっています（規約で自動の操作を禁じるサービスは操作しません）。",
    version: "v1 ・ 11/15",
    why: "自動の操作を規約で禁じているサービスを、スキルが操作しないようにする（12/02 にスキルの側の手順で止める形にして、止めた）",
    cond: "スキル「台帳に入れる」が、規約で自動の操作を禁じるサービスを操作しようとした時",
    history: [{ k: "v1 ・ 11/15", v: "最初にかけた" }],
  },
];

/** 「フックを足す」の小窓に入れてある値（22:00〜7:00 は外に出さない を全部にかける所） */
const HOOK_DRAFT: HookDraft = {
  name: "22:00〜7:00 は外に出さない",
  scope: "all",
  target: "",
  skills: [
    { value: "mail-send", label: "メールを送る" },
    { value: "invoice-new", label: "請求書を作る" },
    { value: "ledger-add", label: "台帳に入れる" },
    { value: "x-post", label: "X に投稿する" },
  ],
  workspaces: HOOK_PLACES.map((p) => ({ value: p.id, label: p.name })),
  action: "quiet",
  hours: "22:00〜7:00",
  message: QUIET_MESSAGE,
};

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
};

const OUTWARD = OUTWARD_CAUTION;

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
};

/** 入れ物だけが使う見本の値（どの状態の入口でも同じ） */
export const OPS_CATALOG_SAMPLES: OpsCatalogHostSamples = {
  hookDraft: HOOK_DRAFT,
  today: TODAY,
  upload: { reads: { "mail-send": UPLOAD_MAIL }, fallback: UPLOAD_NEW },
};

/** 「スキルをアップロード」の小窓：入れる前 */
export const OPS_CATALOG_UPLOAD: OpsCatalogViewProps = { ...OPS_CATALOG, upload: UPLOAD_PICK };
/** 読み込み中（この入口は読み込み中のまま止めてある） */
export const OPS_CATALOG_UPLOAD_READING: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  upload: { ...UPLOAD_PICK, look: "reading", file: "estimate-followup.zip" },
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

/** 「スキルを作る」の小窓（何も入れていない） */
export const OPS_CATALOG_ABILITY_NEW: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  createDraft: blankCreate(PLANS),
};
/** スキル「メールを送る」を止める確かめ */
export const OPS_CATALOG_ABILITY_STOP: OpsCatalogViewProps = { ...OPS_CATALOG, stopAsk: "mail-send" };

const TEMPLATE_TAB: OpsCatalogViewProps = { ...OPS_CATALOG, tab: "templates" };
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
/** 「テンプレを作る」の小窓（何も入れていない・形式は書類・その場で書く） */
export const OPS_CATALOG_TEMPLATE_NEW: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  templateForm: blankTemplateForm(PLANS),
};
/** 開いた所から「直す」を押した：アプローチ文の件名と文面が入った小窓 */
export const OPS_CATALOG_TEMPLATE_EDIT: OpsCatalogViewProps = {
  ...TEMPLATE_TAB,
  openTemplate: "t2",
  templateForm: TEMPLATES.slice(1, 2).map(formOfTemplate)[0] ?? null,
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

/** 「フックを足す」の小窓を開いた */
export const OPS_CATALOG_HOOK_NEW: OpsCatalogViewProps = { ...OPS_CATALOG, tab: "hooks", hookNew: HOOK_DRAFT };

/** まだ何も配っていない：運営のフックだけが最初から在る */
export const OPS_CATALOG_EMPTY: OpsCatalogViewProps = {
  ...OPS_CATALOG,
  abilities: [],
  templates: [],
};
