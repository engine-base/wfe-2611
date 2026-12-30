/** 住所の末尾の / を全部外す。正規表現（/\/+$/）は、/ がたくさん並んだ字で遅くなるので使わない（CodeQL js/polynomial-redos） */
export function noTailSlash(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === "/") end--;
  return s.slice(0, end);
}
