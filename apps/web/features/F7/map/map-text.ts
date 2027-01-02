// 地図の箱の字を、幅に合わせて行に分ける（K-2073）。SVG の字は自分で折り返さないので、ここで決める。画面は測らない
//   全角は字の大きさ 1 つ分・半角はその 0.6 と見て、はみ出さない側に寄せる
const HALF = 0.6;
const widthOf = (ch: string): number => (/[ -~｡-ﾟ]/.test(ch) ? HALF : 1);

/** em（字の大きさ 1 つ分）の数で表した幅 */
export const emOf = (s: string): number => [...s].reduce((sum, ch) => sum + widthOf(ch), 0);

/** 1 行に入る所まで。入り切らなければ最後を「…」にする */
export function cutTo(s: string, em: number): string {
  if (emOf(s) <= em) return s;
  let used = 1;
  let out = "";
  for (const ch of s) {
    used += widthOf(ch);
    if (used > em) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
}

/** 行の終わりで英数の語が切れるなら、その語の頭まで戻す（戻すと行が半分より短くなる長い語は、そのまま切る） */
function keepWord(line: string, next: string): string {
  if (!/^[!-~]/.test(next)) return line;
  const head = line.replace(/[!-~]+$/, "");
  return emOf(head) * 2 >= emOf(line) ? head : line;
}

/** max 行までに分ける。入り切らなければ最後の行を「…」にする */
export function linesOf(s: string, em: number, max: number): string[] {
  const out: string[] = [];
  let rest = s.trim();
  while (rest && out.length < max - 1 && emOf(rest) > em) {
    let used = 0;
    let line = "";
    for (const ch of rest) {
      used += widthOf(ch);
      if (used > em) break;
      line += ch;
    }
    line = keepWord(line, rest.slice(line.length));
    out.push(line.trimEnd());
    rest = rest.slice(line.length).trimStart();
  }
  return rest ? [...out, cutTo(rest, em)] : out;
}
