// リンクを押した時に、移らずにその場で開いてよい押し方か（チケットの一覧・今日やること・カンバンの題名）。
//   修飾キーつき（別のタブで開くなど）と、中・右のボタンは、リンクのまま移す。
//   主のボタンは 0。指で押した時にボタン無し（負の数）で届いても窓が開くよう、断るのは 1 以上だけにする
export interface ClickLike {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export function isPlainClick(e: ClickLike): boolean {
  return e.button <= 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
