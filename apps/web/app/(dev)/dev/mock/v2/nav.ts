// 下見（/dev/mock/v2）の左のメニューで、v2 で増える主ナビの項目（K-2000）。
//   左のメニューは本番で v2 を出した時の形そのものにする（決める人 2026-12-27 の通話「本番通りなんだろ？…サイドバーが違ったら、合わないじゃないか」）。
//   下見を見るための見出し・まとまり（「v2 で足す画面」「管理に足す画面」）は置かない。
//   ・本番の今の項目（チケットを作る・チケット・承認待ち・（名前）のAI・ナレッジ・届いた依頼・グループ・ワークスペースの管理）は
//     外枠 Shell がそのまま出す（消さない・並べ替えない）
//   ・v2 で増える主ナビ：タスク・台帳・目標・会社モデル（本番の項目のすぐ下・Shell の口 afterMain）
//   ・主ナビに置かない物（本番で置く場所の中に在る）：
//       スキル＝（名前）のAI の中／会話のスレッド＝（名前）のAI の「話す」の中／チケットのくり返し＝チケットの中／台帳の 1 件＝台帳の行を開いた先
//       管理に属する画面＝ワークスペースの管理の中のメニュー（ws-sub.tsx）
//   ・「今日」の入口は置かない（決める人 2026-12-26）。今日なくすと決めた画面の入口はどこにも置かない
//   ・見るための入口は「下絵の一覧」1 つだけ（左のメニューの一番下）
//   ・「外部サービスの連携」の入口は置かない（決める人 2026-12-27：画面ごと下絵から消した。サービスとつなぐのは AI の側のコネクタに任せ、
//     ログインが要るサービスは、本番の「預けたログイン情報」に預けた物で AI が操作する）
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
/** v2 で増える主ナビの項目（本番の項目のすぐ下に並ぶ） */
export const V2_NAV_MAIN: readonly V2NavGroup[] = [
  { key: "tasks", label: "タスク", icon: "tasks", items: [mock("tasks", "タスク")] },
  {
    key: "work",
    label: "台帳",
    icon: "work",
    items: [mock("records", "台帳"), mock("ledger-def", "台帳の形")],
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
  { key: "model", label: "会社モデル", icon: "model", items: [mock("company-model", "会社モデル")] },
];

/** 運営の場所で v2 で増える行（運営の左のバーの プラン のすぐ下・OpsShell の口 extraNav）。配るもの（ops-catalog）とプラン（ops-plans）は本番の項目そのものなので入れない */
export const V2_NAV_OPS: readonly V2NavLeaf[] = [
  // 名前は本番の運営の画面の言い方（「運営の記録」）と、この画面の題・パンくずに合わせる
  // プランは「配るもの」の外の独立した項目（決める人 2026-12-27「これプランなんだから配るもんじゃないだろうが。」）。
  //   本体の運営の外枠の行（OPS_NAV の plans・K-2030）になったので、ここには入れない（二重に出さない）
  mock("ops-audit", "運営の記録"),
  mock("ops-llm", "AI の動かし方と使用量"),
  mock("ops-disclosure", "開示資料"),
];
