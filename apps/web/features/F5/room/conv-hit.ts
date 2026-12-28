// 会話を探す（K-2057）の、当たった字の見つけ方。React を読まない純粋な関数。
//   口（app.conversation_find）は全角半角・大文字小文字・空白をそろえて探すので、見えている字の中の「そろえると同じになる所」を探して色を付ける

/** 探す言葉の字の上限（口 listConversations の q と同じ） */
export const FIND_MAX = 100;

const norm = (s: string): string =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/\s+/g, " ");

/** text の中で q に当たる所の、書かれたとおりの字（重なりなし・無ければ空の並び） */
export function hitTerms(text: string, q: string): string[] {
  const word = norm(q).trim();
  if (!word) return [];
  // そろえた字の 1 つずつが、元の何番目の字から来たか
  let flat = "";
  const from: number[] = [];
  const to: number[] = [];
  let at = 0;
  for (const ch of text) {
    const n = norm(ch);
    for (let i = 0; i < n.length; i++) {
      from.push(at);
      to.push(at + ch.length);
    }
    flat += n;
    at += ch.length;
  }
  const out = new Set<string>();
  for (let i = flat.indexOf(word); i >= 0; i = flat.indexOf(word, i + word.length))
    out.add(text.slice(from[i], to[i + word.length - 1]));
  return [...out];
}
