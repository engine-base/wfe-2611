// プランの定義の仮の値（K-2010・K-2011）。運営の「プラン」（v2-ops-plans・本体の道 /ops/skills/plans）と、利用者の「支払い方法を登録する」が同じこの並びを読む。
//   プランを決めるのは運営（D-192.18：運営がプランを足すと 1 行増える）。画面はこの並びを map して出すので、ここに 1 行足せば両方の画面に出る。
//   名前と鍵は本体と同じ 無料 free・チーム team・ビジネス business（D-125.125・K-958）。値段は仮（税別・月）
//   おすすめ（決める人 2026-12-27）：運営がおすすめにしたプランは 1 つだけ。鍵を 1 つ PLAN_RECOMMENDED に持ち、各行の印 recommended はそこから作る
//   （2 つに印が付く形を作れない）。支払いの画面はこの印の行に札「おすすめ」を出して最初から選び、運営の「プランの定義」はこの印を付け替える
/** プランの 1 行。鍵は機械の鍵（半角の小文字）・名前は画面に出す字 */
export interface PlanDef {
  key: string;
  name: string;
  /** 月の値段（税別）。「¥15,000」 */
  price: string;
  /** このプランのワークスペースの数 */
  places: number;
  /** 人数の上限。「10 人まで」 */
  people: string;
  /** 配るスキルの数。「5 つ」 */
  abilities: string;
  duties: string;
  runs: string;
  gives: string;
  /** 運営がおすすめにしたプランか（真は 1 行だけ） */
  recommended: boolean;
  /** AI の使用量の上限（運営のキーの月の上限・トークン相当・万）。無ければ上限を決めていない。値は仮 */
  llmLimit?: number;
  /** いまの版（無ければ 1）。値段や中身を変えると新しい版になる（運営の「プラン」の画面） */
  version?: number;
  /** 無料期間の日数（無ければ 0＝なし） */
  trial?: number;
}

/** 運営がおすすめにしているプランの鍵（1 つだけ） */
export const PLAN_RECOMMENDED = "team";

const PLAN_ROWS: readonly Omit<PlanDef, "recommended">[] = [
  {
    key: "free",
    name: "無料",
    price: "¥0",
    places: 21,
    people: "3 人まで",
    abilities: "5 つ",
    duties: "6 まで",
    runs: "20 回",
    gives: "スキル 5 つ（チケットを作る・チケットを直す・台帳に入れる・メールを送る・請求書を作る）",
    llmLimit: 20,
  },
  {
    key: "team",
    name: "チーム",
    price: "¥15,000",
    places: 19,
    people: "10 人まで",
    abilities: "6 つ",
    duties: "20 まで",
    runs: "100 回",
    gives: "＋ スキル「問い合わせに一次返信する」・アプローチ文のテンプレ・目標スキル 2 つ",
    llmLimit: 100,
  },
  {
    key: "business",
    name: "ビジネス",
    price: "¥40,000",
    places: 8,
    people: "30 人まで",
    abilities: "6 つ",
    duties: "上限なし",
    runs: "500 回",
    gives: "＋ 目標スキル 3 つ全部（スキル「X に投稿する」は止めている）",
    llmLimit: 300,
  },
];

/** プランの定義の並び。おすすめの印は PLAN_RECOMMENDED の 1 行だけに付く */
export const PLAN_DEFS: readonly PlanDef[] = PLAN_ROWS.map((d) => ({ ...d, recommended: d.key === PLAN_RECOMMENDED }));

/** 鍵からプランの名前（無い鍵はそのまま返す） */
export function planName(key: string): string {
  return PLAN_DEFS.find((d) => d.key === key)?.name ?? key;
}

/** 鍵の並びを「無料・チーム・ビジネス」の形の字に */
export function planNames(keys: readonly string[]): string {
  return keys.map(planName).join("・");
}
