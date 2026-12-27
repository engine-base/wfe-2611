// 下見（/dev/mock/v2）の左のメニューに足す入口の並び（K-2000）。
//   左のメニューの土台は本番の物そのまま（外枠 Shell が lib/nav.ts ← flow.json の navigation から出す：
//   「チケットを作る」・チケット・承認待ち・（名前）のAI・ナレッジ・届いた依頼・グループ・ワークスペースの管理）。
//   ここに並べるのは、v2 で新しく足す画面（まだ無い画面）の入口だけ。本番の項目は消さない・名前も並びも変えない
//   （決める人 2026-12-27 の通話「なんで既存のものがなくなるみたいなことが起きるわけ」）。
//   足す場所：グループの行の下に見出し「v2 で足す画面」を置き、その下にまとまりごと（Shell の差し込み口 belowGroups）
//   ・「今日」の入口は置かない（決める人 2026-12-26 の通話「今日やることはなしにしてタスクだけに」）。今日の下絵は索引からだけ開ける
//   ・「覚え直させる」の入口は置かない（決める人 2026-12-27：ユーザー側からなくす。画面ごと下絵から消した。止まったスキルは運営が直す）
//   ・「担当業務」の入口は置かない（決める人 2026-12-27：画面ごと下絵から消した。決まった時に回す仕事は、くり返すチケットとしてチケットの側に置く）。
//     代わりに「タスク」の次に「チケット（くり返し）」を 1 行
//   ・「会社モデル」の中の「ルール」（会社のルール）の入口は置かない（決める人 2026-12-27：画面ごと下絵から消した。やり方・決まりの文はナレッジに書き、
//     確実に止める物は運営がフックをかける＝運営の「配るもの」の「フック」のタブ）
//   本番の並びを変えるときは flow.json の navigation を直す（ここは下見だけで、本番には効かない）

export type V2NavIcon = "tasks" | "work" | "ai" | "goal" | "knowledge" | "model" | "admin";

export interface V2NavLeaf {
  /** 画面の id（flow.json の screens） */
  screen: string;
  label: string;
  href: string;
  /** 本物の道がまだ無い（押せない形で出す） */
  pending: boolean;
  /** 下絵の道へ行く入口か（偽なら本物の画面へ出る） */
  mock: boolean;
}
export interface V2NavGroup {
  key: string;
  label: string;
  icon: V2NavIcon;
  items: readonly V2NavLeaf[];
}

/** 下絵の索引 */
export const V2_INDEX = "/dev/mock/v2";

/** まだ無い画面：下絵の道へ */
const mock = (screen: string, label: string): V2NavLeaf => ({
  screen,
  label,
  href: `${V2_INDEX}/v2-${screen}`,
  pending: false,
  mock: true,
});
/** v2 で足す画面の入口（本番の左のメニューの下に足す分だけ）。名前の「（名前）」は自分の名前に置き換える */
export const V2_NAV_MAIN: readonly V2NavGroup[] = [
  { key: "tasks", label: "タスク", icon: "tasks", items: [mock("tasks", "タスク")] },
  {
    key: "ticket-repeat",
    label: "チケット（くり返し）",
    icon: "tasks",
    items: [mock("ticket-repeat", "チケット（くり返し）")],
  },
  {
    key: "work",
    label: "台帳",
    icon: "work",
    items: [mock("records", "台帳"), mock("record-detail", "台帳の1件"), mock("ledger-def", "台帳の形")],
  },
  {
    key: "ai",
    label: "AI の設定",
    icon: "ai",
    items: [
      mock("skills", "スキル"),
      mock("rules", "ルール"),
      mock("work-types", "業務の型"),
      mock("clone-thread", "会話（スレッド）"),
    ],
  },
  {
    key: "goal",
    label: "目標",
    icon: "goal",
    items: [
      // 「仮説と施策」を一番上に（決める人 2026-12-26 の声）。ほかの順は前のまま
      mock("hypotheses", "仮説と施策"),
      mock("goals", "目標"),
      mock("goal-allocation", "目標の配分"),
      mock("goal-edit", "目標を改訂する"),
      mock("review", "ふりかえり"),
      mock("my-progress", "自分の目標"),
    ],
  },
  {
    key: "model",
    label: "会社モデル",
    icon: "model",
    items: [mock("company-model", "会社モデル")],
  },
  {
    key: "company",
    label: "管理に足す画面",
    icon: "admin",
    items: [
      mock("layers", "グループ"),
      mock("billing-setup", "支払い方法を登録する"),
      mock("import", "取り込み"),
      mock("services", "外部サービスの連携"),
      mock("llm-routes", "AI の経路"),
      mock("app-setup", "アプリと通知"),
      mock("security-brief", "できること・できないこと"),
      mock("disclosure", "開示資料"),
      mock("account-close", "退会する"),
    ],
  },
];

/** 運営の場所のまだ無い画面（運営の外枠の左のバーには足す口が無いので、帯の上の段に並べる） */
export const V2_NAV_OPS: readonly V2NavLeaf[] = [
  mock("ops-catalog", "配るもの"),
  mock("ops-services", "サービス台帳"),
  mock("ops-review", "公開の審査"),
  // 名前は本番の運営の画面の言い方（「運営の記録」）と、この画面の題・パンくずに合わせる
  mock("ops-audit", "運営の記録"),
  mock("ops-llm", "AI の経路と使用量"),
  mock("ops-disclosure", "開示資料"),
];
