// 下見の間だけの置き場（localStorage）を読む・書く・消す（K-2000）。置き場が使えない・字が壊れている時は投げずに null／false を返す。
//   下絵どうしで値をつなぐ所（運営のプラン → 支払いの画面 など）が使う。本体には持ち込まない

/** 置き場の値（JSON）。無い・読めない・字が壊れている時は null（呼び手は見本の値を使う） */
export function readStore(key: string): unknown {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    // 置き場が使えないブラウザの設定（置き場を止めている など）：下見は見本の値で続ける
    return null;
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    // 置き場の字が壊れている：見本の値に戻す
    return null;
  }
}

/** 置き場に書く。書けなかった時は false（容量・設定。呼び手が知らせを出す） */
export function writeStore(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** 置き場を消す。使えない時は、もともと値を置けていないので何もしない */
export function clearStore(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 置き場が使えない時は消す物が無い
  }
}
