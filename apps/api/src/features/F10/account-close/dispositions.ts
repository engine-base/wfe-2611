// 退会で消える物と残る物の表（K-2027・答え getWorkspaceClosure の erased・kept にこの順のまま出す）。
//   行を足す・並べ替えるのは、この並びだけ（数を口や画面に埋めない）。when：now＝申し込んだ瞬間に切る／after_grace＝取り消せる日数を過ぎたら消す
export interface ErasedItem {
  key: string;
  label: string;
  when: "now" | "after_grace";
}
export interface KeptItem {
  key: string;
  label: string;
  reason: string;
}

export const ERASED: readonly ErasedItem[] = [
  { key: "sessions", label: "全員の端末のログイン", when: "now" },
  { key: "pc", label: "PC のつなぎと動いている仕事", when: "now" },
  { key: "ai_connections", label: "Claude などのつなぎ", when: "now" },
  { key: "tickets", label: "チケットとやり取り", when: "after_grace" },
  { key: "knowledge", label: "ナレッジ", when: "after_grace" },
  { key: "members", label: "メンバーと招待", when: "after_grace" },
  { key: "groups", label: "グループと層", when: "after_grace" },
  { key: "clones", label: "自分のAI と覚えたこと", when: "after_grace" },
  { key: "credentials", label: "預けたログイン情報", when: "after_grace" },
  { key: "files", label: "添付とファイル", when: "after_grace" },
  { key: "settings", label: "ワークスペースの設定", when: "after_grace" },
];

export const KEPT: readonly KeptItem[] = [
  { key: "invoices", label: "請求書と入金の記録", reason: "法令で残す（7 年）" },
  { key: "audit", label: "操作の記録", reason: "法令で残す分" },
  { key: "certificate", label: "消した証明", reason: "消した事を後で示すため" },
];
