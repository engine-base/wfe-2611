// プランの定義の仮の値（K-2010・K-2011）。運営の「配るもの › プランの定義」と、利用者の「支払い方法を登録する」が同じこの並びを読む。
//   プランを決めるのは運営（D-192.18：運営がプランを足すと 1 行増える）。画面はこの並びを map して出すので、ここに 1 行足せば両方の画面に出る。
//   名前と鍵は本体と同じ 無料 free・チーム team・ビジネス business（D-125.125・K-958）。値段は仮（税別・月）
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
}

export const PLAN_DEFS: readonly PlanDef[] = [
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
  },
];

/** 鍵からプランの名前（無い鍵はそのまま返す） */
export function planName(key: string): string {
  return PLAN_DEFS.find((d) => d.key === key)?.name ?? key;
}

/** 鍵の並びを「無料・チーム・ビジネス」の形の字に */
export function planNames(keys: readonly string[]): string {
  return keys.map(planName).join("・");
}
