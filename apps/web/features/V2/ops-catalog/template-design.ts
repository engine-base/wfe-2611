// 運営：配るもの の、テンプレのデザイン（正本）の形と決まり（K-2011・決める人 2026-12-27「デザインとかで作って、その時にいろんな形式に変えられるようにするのがいいのでは」）。
//   テンプレの正本は、画像にした PDF ではなく「デザイン」＝組み方（題・見出し・文・升・表・枠）と、差し込む欄（〔顧客の会社名〕など）。値として持つ（ブロックの並び）。
//   画面は、この値をそのまま字と線で紙の形に出す（template-preview.tsx）。画像を使わないので、どの倍率・どの幅でもくっきり見える。
//   形式（PDF・Word・HTML・メールの文 など）は、取り出す時に選ぶ（template-out.ts）。ここは、デザインから字・HTML・Markdown・JSON を作る所まで。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない・元の値は変えない）
export interface TemplateKV {
  k: string;
  v: string;
}

/** 紙の書類のブロック 1 つ。字の中の〔 〕が差し込む欄（スキルが実行の時に、チケットや台帳の値を入れる所） */
export type DesignBlock =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string }
  /** 文（1 行ずつ）。side＝紙の右に寄せる（発行した側の名前 など） */
  | { kind: "text"; lines: readonly string[]; side?: "right" }
  /** 名前と値の升（「請求番号：〔請求番号〕」）。side＝紙の右に寄せる（合計 など） */
  | { kind: "pairs"; items: readonly TemplateKV[]; side?: "right" }
  /** 表。nums＝数の列の番号（0 から。右に寄せる） */
  | { kind: "table"; head: readonly string[]; rows: readonly (readonly string[])[]; nums?: readonly number[] }
  /** 枠（小さい題と、中の行） */
  | { kind: "box"; title: string; lines: readonly string[] };

/** デザインの種類：paper＝紙の書類（A4 縦）／mail＝メールの文／model＝会社モデルの定義（紙ではなく、区切りごとの升） */
export type TemplateDesign =
  | { kind: "paper"; blocks: readonly DesignBlock[] }
  | { kind: "mail"; subject: string; paragraphs: readonly string[] }
  | { kind: "model"; sections: readonly { title: string; items: readonly TemplateKV[] }[] };
export type TemplateKind = TemplateDesign["kind"];
export type PaperDesign = Extract<TemplateDesign, { kind: "paper" }>;
export type MailDesign = Extract<TemplateDesign, { kind: "mail" }>;
export type ModelDesign = Extract<TemplateDesign, { kind: "model" }>;

export const TEMPLATE_KIND: Record<TemplateKind, string> = {
  paper: "紙の書類",
  mail: "メールの文",
  model: "会社モデルの定義",
};
export const TEMPLATE_KIND_ORDER: readonly TemplateKind[] = ["paper", "mail", "model"];

/** 会社モデルの定義で、区切りを持たない項目（名前・何に使うか）を入れる区切りの名前 */
export const MODEL_BASICS = "基本";

// ---- 差し込む欄 ----

const SLOT = /〔[^〔〕]*〕/g;

/** 字を、ふつうの字と差し込む欄に分ける（紙の上で欄と分かる見え方にするため） */
export function slotParts(text: string): { text: string; slot: boolean }[] {
  const out: { text: string; slot: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(SLOT)) {
    const start = m.index ?? at;
    if (start > at) out.push({ text: text.slice(at, start), slot: false });
    out.push({ text: m[0], slot: true });
    at = start + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), slot: false });
  return out;
}

/** ブロックの中の字の全部（上から順） */
function blockTexts(b: DesignBlock): string[] {
  switch (b.kind) {
    case "title":
    case "heading":
      return [b.text];
    case "text":
      return [...b.lines];
    case "pairs":
      return b.items.flatMap((x) => [x.k, x.v]);
    case "table":
      return [...b.head, ...b.rows.flat()];
    case "box":
      return [b.title, ...b.lines];
  }
}

/** デザインの中の字の全部（上から順） */
function designTexts(d: TemplateDesign): string[] {
  if (d.kind === "paper") return d.blocks.flatMap(blockTexts);
  if (d.kind === "mail") return [d.subject, ...d.paragraphs];
  return d.sections.flatMap((s) => [s.title, ...s.items.flatMap((x) => [x.k, x.v])]);
}

/** デザインの差し込む欄の名前（出てくる順・同じ名前は 1 つ） */
export const slotsOf = (d: TemplateDesign): string[] => [
  ...new Set(designTexts(d).flatMap((t) => t.match(SLOT) ?? [])),
];

/** 中身が 1 つも無いデザインか（題も文も空） */
export const designEmpty = (d: TemplateDesign): boolean => designTexts(d).every((t) => t.trim() === "");

// ---- デザイン → 字 ----

/** メールの文 → 字（頭に「件名：」・その下が文面。段落の間は 1 行あける） */
export const mailText = (d: MailDesign): string => `件名：${d.subject}\n\n${d.paragraphs.join("\n\n")}\n`;

function blockText(b: DesignBlock): string {
  switch (b.kind) {
    case "title":
    case "heading":
      return b.text;
    case "text":
      return b.lines.join("\n");
    case "pairs":
      return b.items.map((x) => `${x.k}：${x.v}`).join("\n");
    case "table":
      return [b.head, ...b.rows].map((r) => r.join("\t")).join("\n");
    case "box":
      return [`【${b.title}】`, ...b.lines].join("\n");
  }
}

/** デザイン → 字だけ（組み方は落ちる。ブロックの間は 1 行あける） */
export function designText(d: TemplateDesign): string {
  if (d.kind === "mail") return mailText(d);
  if (d.kind === "paper") return `${d.blocks.map(blockText).join("\n\n")}\n`;
  return `${d.sections.map((s) => [s.title, ...s.items.map((x) => `${x.k}：${x.v}`)].join("\n")).join("\n\n")}\n`;
}

/** 会社モデルの定義 → JSON の字（区切りごとの { }。区切り「基本」の項目は、頭の階にそのまま置く） */
export function modelJson(d: ModelDesign): string {
  const root: Record<string, unknown> = {};
  for (const s of d.sections) {
    const items = Object.fromEntries(s.items.map((x) => [x.k, x.v]));
    if (s.title === MODEL_BASICS) Object.assign(root, items);
    else root[s.title] = items;
  }
  return `${JSON.stringify(root, null, 2)}\n`;
}

/** 会社モデルの定義 → Markdown の字 */
export const modelMarkdown = (d: ModelDesign, name: string): string =>
  `${[`# ${name}`, ...d.sections.map((s) => [`## ${s.title}`, "", ...s.items.map((x) => `- ${x.k}：${x.v}`)].join("\n"))].join("\n\n")}\n`;

// ---- デザイン → HTML（取り出した先で、そのまま開ける 1 枚。字と線だけ・画像なし） ----

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** 字 → HTML（差し込む欄は印を付ける） */
const slotHtml = (text: string): string =>
  slotParts(text)
    .map((p) => (p.slot ? `<span class="slot">${escapeHtml(p.text)}</span>` : escapeHtml(p.text)))
    .join("");

const linesHtml = (lines: readonly string[]): string => lines.map((l) => `<p>${slotHtml(l)}</p>`).join("");

function blockHtml(b: DesignBlock): string {
  const side = "side" in b && b.side === "right" ? ' class="right"' : "";
  switch (b.kind) {
    case "title":
      return `<h1>${slotHtml(b.text)}</h1>`;
    case "heading":
      return `<h2>${slotHtml(b.text)}</h2>`;
    case "text":
      return `<div${side}>${linesHtml(b.lines)}</div>`;
    case "pairs":
      return `<table${side ? ' class="pairs right"' : ' class="pairs"'}>${b.items
        .map((x) => `<tr><th>${slotHtml(x.k)}</th><td>${slotHtml(x.v)}</td></tr>`)
        .join("")}</table>`;
    case "table": {
      const num = (i: number): string => (b.nums?.includes(i) ? ' class="num"' : "");
      const row = (cells: readonly string[], tag: "th" | "td"): string =>
        `<tr>${cells.map((c, i) => `<${tag}${num(i)}>${slotHtml(c)}</${tag}>`).join("")}</tr>`;
      return `<table class="grid"><thead>${row(b.head, "th")}</thead><tbody>${b.rows.map((r) => row(r, "td")).join("")}</tbody></table>`;
    }
    case "box":
      return `<section class="box"><h3>${slotHtml(b.title)}</h3>${linesHtml(b.lines)}</section>`;
  }
}

/** 取り出す HTML の見た目（紙＝A4 縦の幅。印刷しても同じ形）。外へ出す 1 枚の紙なので画面のトークンは読めない：色は rgb()・長さは紙の単位（mm・pt）で書く */
const HTML_STYLE = [
  "body{margin:0;background:white;color:rgb(17,17,17);font-family:'Noto Sans JP','Hiragino Sans','Yu Gothic UI',sans-serif;font-size:11pt;line-height:1.7}",
  "main{box-sizing:border-box;max-width:210mm;margin:0 auto;padding:18mm}",
  "h1{margin:0 0 8mm;text-align:center;font-size:20pt}h2{margin:6mm 0 2mm;font-size:13pt}h3{margin:0 0 1mm;font-size:10pt}",
  "p{margin:0}div,table,section{margin:0 0 5mm}.right{margin-left:auto;text-align:right}",
  "table{border-collapse:collapse}table.grid{width:100%}table.grid th,table.grid td{border:0.3mm solid rgb(153,153,153);padding:1.5mm 2.5mm;text-align:left}",
  "table.pairs th{padding:0 4mm 0 0;font-weight:normal;text-align:left;color:rgb(85,85,85)}table.pairs.right{margin-left:auto}",
  "table.grid .num,table.pairs.right td{text-align:right}.box{border:0.3mm solid rgb(153,153,153);padding:3mm 4mm}",
  ".slot{background:rgb(220,228,242);border-radius:0.5mm;padding:0 0.5mm}",
  "@page{size:A4;margin:0}",
].join("");

/** デザイン → HTML の 1 枚（title＝頁の題） */
export function designHtml(d: TemplateDesign, title: string): string {
  const body =
    d.kind === "paper"
      ? d.blocks.map(blockHtml).join("\n")
      : d.kind === "mail"
        ? `<table class="pairs"><tr><th>件名</th><td>${slotHtml(d.subject)}</td></tr></table>\n${d.paragraphs
            .map((p) => `<div>${linesHtml(p.split("\n"))}</div>`)
            .join("\n")}`
        : d.sections
            .map(
              (s) =>
                `<h2>${escapeHtml(s.title)}</h2><table class="pairs">${s.items
                  .map((x) => `<tr><th>${escapeHtml(x.k)}</th><td>${escapeHtml(x.v)}</td></tr>`)
                  .join("")}</table>`,
            )
            .join("\n");
  return `<!DOCTYPE html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(title)}</title>\n<style>${HTML_STYLE}</style>\n</head>\n<body>\n<main>\n${body}\n</main>\n</body>\n</html>\n`;
}

/** ブロック 1 つを替えた紙の書類（元の値は変えない） */
export const withBlock = (d: PaperDesign, at: number, block: DesignBlock): PaperDesign => ({
  ...d,
  blocks: d.blocks.map((b, i) => (i === at ? block : b)),
});
