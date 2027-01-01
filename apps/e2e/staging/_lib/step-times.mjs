// 統合テスト（staging）の 1 本の中で、どこに何秒かかったかの内訳（K-2072）。試験の中身は変えず、Playwright が報告に渡す歩の記録だけから作る。
//   前は 1 本の合計の秒しか残らず、長くなった時に、画面を開く所・押した後の待ち・画面の外の待ち（メールの箱・PC の口）のどれかを決められなかった。
//   出すのは、種類・始まりの時刻（日本時間）・秒・ファイルの名前と行だけ。歩の題には入れた字（パスワード）・住所・確かめの文が乗るので、題は種類を決めるためにだけ読み、出さない。
//   型の無い素の JS にしてある：形の試験（scripts/ci/k2072_step_times_test.py）が node でそのまま動かして確かめる

/** 1 行ずつ出す歩の下限（ミリ秒） */
export const SLOW_STEP_MS = 2_000;
/** 中の歩を見る入れ物（前後の片付け・試験の道具・名前を付けたまとまり） */
const BOXES = new Set(["hook", "fixture", "test.step"]);
const KINDS = ["開く", "操作", "確かめ"];
const PREP = "準備・片付け";
const GAP = "画面の外";

const kindOf = (step) => {
  if (BOXES.has(step.category)) return PREP; // 中の歩が無い入れ物（試験の道具の用意）。箱の読みの待ちと混ぜない
  if (step.category === "expect") return "確かめ";
  return /^(?:Navigate|Reload|page\.(?:goto|reload))\b/.test(step.title) ? "開く" : "操作";
};
const placeOf = (step) => {
  const file = step.location?.file?.split(/[\\/]/).pop();
  return file ? `${file}:${step.location.line}` : "場所の記録なし";
};
const leaves = (steps) => steps.flatMap((s) => (BOXES.has(s.category) && s.steps.length > 0 ? leaves(s.steps) : [s]));
const sec = (ms) => (ms / 1000).toFixed(1);
const clock = (at) => new Date(at + 9 * 3_600_000).toISOString().slice(11, 19);

/** 1 本の結果（Playwright の TestResult）から、記録に出す行を作る。歩の記録が無ければ空 */
export function stepLines(result) {
  const from = result.startTime.getTime();
  const until = from + result.duration;
  const items = leaves(result.steps)
    .map((s) => {
      const at = s.startTime.getTime();
      // 終わらなかった歩（時間切れ）の長さは -1 で来る。試験の終わりまでかかったとみなす
      return { at, ms: s.duration < 0 ? Math.max(0, until - at) : s.duration, kind: kindOf(s), place: placeOf(s) };
    })
    .sort((a, b) => a.at - b.at);
  if (items.length === 0) return [];

  // どの歩も動いていない間＝画面の外の待ち（メールの箱を読む・PC の口を呼ぶ・試験の計算）
  const gaps = [];
  let end = from;
  let last = "始まり";
  for (const i of [...items, { at: until, ms: 0, place: "" }]) {
    if (i.at > end) gaps.push({ at: end, ms: i.at - end, kind: GAP, place: `${last} の後` });
    if (i.at + i.ms >= end) {
      end = i.at + i.ms;
      last = i.place;
    }
  }
  const sum = (list) => sec(list.reduce((n, i) => n + i.ms, 0));
  const kinds = items.some((i) => i.kind === PREP) ? [...KINDS, PREP] : KINDS;
  const totals = kinds.map((k) => {
    const mine = items.filter((i) => i.kind === k);
    return `${k} ${mine.length} 回 ${sum(mine)} 秒`;
  });
  const slow = [...items, ...gaps].filter((i) => i.ms >= SLOW_STEP_MS).sort((a, b) => a.at - b.at);
  return [
    `  内訳：${totals.join("・")}・${GAP} ${sum(gaps)} 秒`,
    ...slow.map((i) => `  ${clock(i.at)} から ${sec(i.ms)} 秒 ${i.kind} ${i.place}`),
  ];
}
