// チケットの地図（K-2073）の下絵の状態の並び。正の欄（11_tickets/K-2073.md の mock:）が指す状態の id。描き手は render.tsx。
//   状態の並びは機械が読む（scripts/ci/canvas_field_gate.py）：{ id, screen, label, ticket } の順と引用符を崩さない。

export interface MockEntry {
  id: string;
  screen: "tickets";
  label: string;
  /** この状態を本物にする葉 */
  ticket: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "map-sample", screen: "tickets", label: "見本：矢印が本文から付いたグループ（押す・絞る・探す・矢印を直すが試せる）", ticket: "K-2073" },
  { id: "map-real", screen: "tickets", label: "ステージングの Kaname-Dev の写し：今あるチケットの本文から矢印を付けた形", ticket: "K-2073" },
  { id: "map-no-links", screen: "tickets", label: "順番が書かれた本文がまだ無い", ticket: "K-2073" },
  { id: "map-empty", screen: "tickets", label: "チケットが 0 件", ticket: "K-2073" },
  { id: "map-many", screen: "tickets", label: "多い：チケット 300 件", ticket: "K-2073" },
  { id: "map-dark", screen: "tickets", label: "暗い色", ticket: "K-2073" },
  { id: "map-phone", screen: "tickets", label: "スマホの形：一覧から始まり、押した行の下に中身が開く", ticket: "K-2073" },
];
