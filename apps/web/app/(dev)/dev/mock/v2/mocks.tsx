// まだ無い画面 27 個の下絵（K-2000。持ち出す画面は作らない・人とは別の AI の担い手の 2 画面は作らず、スキルの画面を足した・覚え直させる画面はユーザーの側に作らない・担当業務の画面は作らず、チケット（くり返し）の画面を足した・会社のルールの画面はユーザーの側に作らない（やり方・決まりの文はナレッジ、確実に止める物は運営のフック）・自分のAIのルールの画面もユーザーの側に作らない（中身はナレッジに書く物、止めたい事は運営のフック）・業務の型の画面もユーザーの側に作らない（やり方はナレッジ、実行は運営が管理するスキル）・外部サービスの連携の画面もユーザーの側に作らない（つなぐのは AI の側のコネクタ、ログインが要るサービスは預けたログイン情報で AI が操作する）・管理の「取り込み」の画面も作らず、本体のナレッジの作成（木の「＋」）の中に「ファイルをアップロードする」を置いた形（ナレッジ（作成でアップロード））を足した（顧客リストは台帳の「リストを取り込む」）・運営のプランの画面は、本体に在る画面（/ops/plans）を土台にした下絵（運営：プラン）を足した：決める人 2026-12-27・「タスク」の画面はやめ（K-2037）、チケットの見え方の「カンバン」を足した（K-2050）：2026-12-29）。1 つの id ＝ 1 つの画面（状態は features/V2/<画面>/mock.tsx の states・索引 /dev/mock/v2 から開く）。
//   本番と同じ部品（components/k・features/V2/<画面>/views.tsx）に仮の値を渡すだけ（口は呼ばない）。本人の OK が出た画面から、同じ views を本物の道につなぐ。
//   状態の並びは機械が読む（scripts/ci/canvas_field_gate.py）：{ id, screen, label, ticket } の順と引用符を崩さない。

export interface MockEntry {
  id: string;
  /** 画面の id（05_flow/flow.json の screens。skills と ticket-repeat と knowledge-upload と ops-plans と ticket-board は flow.json にまだ無い：決める人 2026-12-27 の声から足した画面） */
  screen: string;
  label: string;
  /** この画面を作る葉 */
  ticket: string;
  /** 本物の道（まだ作っていない。ops-plans と knowledge-upload と ticket-board は本体に在る道） */
  route: string;
  /** 元の下絵（無ければ空：案を作った画面） */
  source: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "v2-today", screen: "today", label: "今日やること", ticket: "K-2001", route: "/tickets?view=today", source: "06_mockup/v1/v1-today.html" },
  { id: "v2-ticket-board", screen: "ticket-board", label: "チケット（カンバン）", ticket: "K-2050", route: "/tickets?view=board", source: "" },
  { id: "v2-my-progress", screen: "my-progress", label: "自分の目標", ticket: "K-2001", route: "/my-progress", source: "06_mockup/v1/v1-my-progress.html" },
  { id: "v2-review", screen: "review", label: "ふりかえり", ticket: "K-2002", route: "/review", source: "06_mockup/v1/v1-review.html" },
  { id: "v2-hypotheses", screen: "hypotheses", label: "仮説と施策", ticket: "K-2002", route: "/hypotheses", source: "06_mockup/v1/v1-hypotheses.html" },
  { id: "v2-goals", screen: "goals", label: "目標", ticket: "K-2002", route: "/goals", source: "06_mockup/v1/v1-goals.html" },
  { id: "v2-goal-allocation", screen: "goal-allocation", label: "目標の配分", ticket: "K-2003", route: "/goals/:id/allocation", source: "06_mockup/v1/v1-goal-allocation.html" },
  { id: "v2-goal-edit", screen: "goal-edit", label: "目標を改訂する", ticket: "K-2003", route: "/goals/:id/edit", source: "06_mockup/v1/v1-goal-edit.html" },
  { id: "v2-company-model", screen: "company-model", label: "会社モデル", ticket: "K-2003", route: "/company-model", source: "06_mockup/v1/v1-company-model.html" },
  { id: "v2-records", screen: "records", label: "台帳", ticket: "K-2004", route: "/records", source: "06_mockup/v1/v1-records.html" },
  { id: "v2-record-detail", screen: "record-detail", label: "台帳の1件", ticket: "K-2004", route: "/records/:id", source: "06_mockup/v1/v1-record-detail.html" },
  { id: "v2-ledger-def", screen: "ledger-def", label: "台帳の形", ticket: "K-2004", route: "/settings/ledgers", source: "06_mockup/v1/v1-ledger-def.html" },
  { id: "v2-knowledge-upload", screen: "knowledge-upload", label: "ナレッジ（作成でアップロード）", ticket: "K-2005", route: "/knowledge", source: "" },
  { id: "v2-account-close", screen: "account-close", label: "退会する", ticket: "K-2005", route: "/settings/close", source: "06_mockup/v1/v1-account-close.html" },
  { id: "v2-skills", screen: "skills", label: "スキル", ticket: "K-2006", route: "/ai/skills", source: "" },
  { id: "v2-clone-thread", screen: "clone-thread", label: "会話（スレッド）", ticket: "K-2006", route: "/ai/thread", source: "06_mockup/v1/v1-clone-thread.html" },
  { id: "v2-ticket-repeat", screen: "ticket-repeat", label: "チケット（くり返し）", ticket: "K-2007", route: "/tickets/:id/repeat", source: "" },
  { id: "v2-layers", screen: "layers", label: "グループ（メンバーの中）", ticket: "K-2008", route: "/workspace/members/groups", source: "" },
  { id: "v2-llm-routes", screen: "llm-routes", label: "AI の動かし方", ticket: "K-2009", route: "/settings/llm", source: "06_mockup/v2/v2-llm-routes.html" },
  { id: "v2-app-setup", screen: "app-setup", label: "アプリと通知", ticket: "K-2009", route: "/settings/app", source: "06_mockup/v2/v2-app-setup.html" },
  { id: "v2-notices", screen: "notices", label: "お知らせ", ticket: "K-2009", route: "/notifications", source: "" },
  { id: "v2-billing-setup", screen: "billing-setup", label: "支払い方法を登録する", ticket: "K-2010", route: "/billing-setup", source: "06_mockup/v2/v2-billing-setup.html" },
  { id: "v2-ops-audit", screen: "ops-audit", label: "運営：運営の証跡", ticket: "K-2011", route: "/ops/audit", source: "06_mockup/v1/v1-ops-audit.html" },
  { id: "v2-ops-catalog", screen: "ops-catalog", label: "運営：配るもの", ticket: "K-2011", route: "/ops/skills", source: "06_mockup/v1/v1-ops-catalog.html" },
  { id: "v2-ops-plans", screen: "ops-plans", label: "運営：プラン", ticket: "K-2011", route: "/ops/plans", source: "" },
  { id: "v2-ops-disclosure", screen: "ops-disclosure", label: "運営：開示資料", ticket: "K-2012", route: "/ops/disclosure", source: "06_mockup/v2/v2-ops-disclosure.html" },
  { id: "v2-ops-llm", screen: "ops-llm", label: "運営：AI の動かし方と使用量", ticket: "K-2012", route: "/ops/llm", source: "06_mockup/v2/v2-ops-llm.html" },
];
