"use client";
// 中身をそのまま手元のファイルに落とす（成果物・表・返事）。置き方はここの 1 か所

/** 住所を捨てるまでの間。大きい物は、押した後にブラウザが中身を読みに来るので、すぐには捨てない（bridge-presence.ts と同じ） */
const KEEP_MS = 10_000;

function press(href: string, name?: string): void {
  const a = document.createElement("a");
  a.href = href;
  if (name !== undefined) a.download = name;
  a.click();
}
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  press(url, name);
  setTimeout(() => URL.revokeObjectURL(url), KEEP_MS);
}
/** 保存の指定つきで返る住所を開く（中身を手元に溜めない。今の頁はそのまま残る） */
export const saveByLink = (href: string): void => press(href);
