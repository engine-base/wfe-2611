// 台帳・段階・項目・選び肢の名前の確かめ（K-2064）。決まった形だけ（口は呼ばない）。
//   決まりは口と同じ：前後の空白を落として 1 字から上限まで・同じ台帳の中で同じ名前は使えない。上限の数は口の meta.limits を渡す

/** 口と同じそろえ方（前後の空白を落とし、濁点つきの字を 1 字にする） */
export const cleanName = (s: string): string => s.normalize("NFC").trim();

/** 名前の誤りの字（正しければ undefined） */
export function nameError(name: string, taken: readonly string[], max: number, what = "名前"): string | undefined {
  const v = cleanName(name);
  if (!v) return `${what}を入れてください`;
  if ([...v].length > max) return `${what}は ${max} 字までで入れてください`;
  if (taken.some((t) => cleanName(t) === v)) return "同じ名前がすでにあります";
  return undefined;
}

/** 選び肢の誤りの字：空の行は数えない・1 つは要る・上限・字数・重なり */
export function optionsError(rows: readonly string[], max: number, chars: number): string | undefined {
  const list = cleanOptions(rows);
  if (list.length === 0) return "選ぶ物を 1 つ以上入れてください";
  if (list.length > max) return `選ぶ物は ${max} 個までです`;
  if (list.some((o) => [...o].length > chars)) return `選ぶ物は ${chars} 字までで入れてください`;
  if (new Set(list).size !== list.length) return "同じ選ぶ物があります";
  return undefined;
}
/** 送る選び肢：前後の空白を落とし、空の行を外す */
export const cleanOptions = (rows: readonly string[]): string[] => rows.map(cleanName).filter((o) => o !== "");
