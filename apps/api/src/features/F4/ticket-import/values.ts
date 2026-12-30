// CSV の字 → チケットの値（K-2067）。DB に触らない純粋な関数だけ。読めない字は null を返す（黙って直さない）。

/** 名前を比べる時の形：全角と半角・大文字と小文字・空白の違いを無視する（「高本 聖斗」と「高本　聖斗」と「高本聖斗」は同じ） */
export const nameKey = (s: string): string => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

const DATE_FORMS = [
  /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/,
  /^(\d{4})年(\d{1,2})月(\d{1,2})日(?:\s.*)?$/,
  /^(\d{4})(\d{2})(\d{2})$/,
] as const;

/** 日付：2026/1/5・2026-01-05・2026.1.5・2026年1月5日・20260105（後ろに時刻が付いていてもよい）→ YYYY-MM-DD。暦に無い日・ほかの形は null */
export function readDate(text: string): string | null {
  const s = text.normalize("NFKC").trim();
  const m = DATE_FORMS.map((re) => re.exec(s)).find((x) => x !== null);
  if (!m) return null;
  const ymd = `${m[1]!}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  const at = new Date(`${ymd}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === ymd ? ymd : null;
}

/** 見込み時間（時間の数。1.5・2時間・3h）→ 分。負の数・ほかの字は null */
export function readHours(text: string): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*(?:時間|h)?$/i.exec(text.normalize("NFKC").trim());
  return m ? Math.round(Number(m[1]) * 60) : null;
}
