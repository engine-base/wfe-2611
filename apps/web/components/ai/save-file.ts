"use client";
// 中身をそのまま手元のファイルに落とす（成果物・表・返事）。置き方はここの 1 か所

export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
