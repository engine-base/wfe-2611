// 決定の小窓から自分の AI に頼む文（K-1969）。小窓の「決めたこと」の字を添えて、AI のタブの書く欄に入れる（送るのは本人）
const withText = (ask: string, text: string): string => `${ask}\n\n${text.trim()}`;

/** 一文にまとめてもらう。決めたことが空なら、やり取りからまとめてもらう */
export const summaryAsk = (text: string): string =>
  text.trim() === ""
    ? "このチケットのやり取りで決まったことを、決定ログに残す一文にまとめてください。"
    : withText("次の内容を、決定ログに残す一文にまとめてください。", text);

/** 本文と食い違う所を見つけてもらう */
export const mismatchAsk = (text: string): string =>
  withText("次の決定と、このチケットの本文が食い違う所を見つけて、直す案を出してください。", text);
