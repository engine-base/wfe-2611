// プランの上限の行 1 つ（K-2029）。口の値の形を API と画面で 1 か所から読む（写しを作らない）。
//   数・値・種類を決め打ちにしない：行は運営が自由に決める（名前・数・単位・説明）。amount の null は「上限なし」
export interface PlanQuota {
  key: string;
  label: string;
  amount: number | null;
  unit: string;
  note: string;
}
