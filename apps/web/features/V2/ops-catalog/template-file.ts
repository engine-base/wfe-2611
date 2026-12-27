// 運営：配るもの の、手元のファイルを上げてデザインに起こす決まり（K-2011・決める人 2026-12-27「デザインとかで作って、その時にいろんな形式に変えられるようにする」）。
//   テンプレの正本はデザイン（template-design.ts）。手元の PDF や Word を上げた時は、それを元にデザインへ起こす（上げた PDF を画像にする仕組みは作らない）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）。新しい依存は足さない：
//     字として読める物は、本当に読んで起こす：.txt・.eml＝メールの文（件名と文面）／.md・.html＝紙の書類（題・見出し・文・表）／.csv＝紙の書類（表）／.json＝会社モデルの定義。
//     .docx・.xlsx・.pptx＝中が .zip なので zip-read.ts で開き、中の XML から字を読んで紙の書類に起こす（字だけ。字の大きさ・枠・絵は起こさない）。
//     .pdf＝下絵では中を読めない。本物では自分のAI が読んで起こす所なので、起こした後の見本の形（請求書）を出し、そうである事を画面に出す（raised＝sample）。
//   元にしたファイルは、版ごとに持ち続ける（取り出せる）。受けない拡張子・空のファイル・大きすぎるファイル・読めない中身は、訳の字を持った誤りを投げる（受けない）
import { MODEL_BASICS, TEMPLATE_KIND, TEMPLATE_KIND_ORDER } from "./template-design";
import type { DesignBlock, TemplateDesign, TemplateKV, TemplateKind } from "./template-design";
import { INVOICE_V3 } from "./template-designs";
import { ZipError, readZip } from "./zip-read";

/** ファイル 1 つ（上げた元のファイル・取り出す時に作ったファイル）。字のファイルは text・それ以外は base64 で持つ */
export interface TemplateFile {
  name: string;
  /** 大きさ（バイト） */
  size: number;
  mime: string;
  text?: string;
  b64?: string;
}

/** 元にしたファイルと、起こし方。raised：read＝中を本当に読んで起こした／sample＝下絵では中を読めないので、起こした後の見本の形を出している */
export interface TemplateSource {
  file: TemplateFile;
  raised: "read" | "sample";
  /** どう起こしたか（画面に出す 1 行） */
  how: string;
}

/** 受けるファイルの大きさの上限 */
export const TEMPLATE_FILE_MAX = 10 * 1024 * 1024;

/** 種類ごとの、起こせるファイルの拡張子（上げたファイルの拡張子から、デザインの種類が決まる） */
export const TEMPLATE_ACCEPT: Record<TemplateKind, readonly string[]> = {
  paper: [".pdf", ".docx", ".md", ".html", ".csv", ".xlsx", ".pptx"],
  mail: [".txt", ".eml"],
  model: [".json"],
};

const MIME: Readonly<Record<string, string>> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".eml": "message/rfc822",
  ".md": "text/markdown",
  ".html": "text/html",
  ".doc": "application/msword",
  ".csv": "text/csv",
  ".json": "application/json",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
/** 字として読むファイルの拡張子 */
const TEXT_EXT: readonly string[] = [".txt", ".eml", ".md", ".html", ".csv", ".json"];

export class TemplateFileError extends Error {}

/** ファイルの名前の拡張子（小文字。無ければ空） */
export function extOf(name: string): string {
  const at = name.lastIndexOf(".");
  return at < 0 ? "" : name.slice(at).toLowerCase();
}

/** その名前のファイルから起こせるデザインの種類（拡張子から。受けない物は null） */
export const kindOfFile = (name: string): TemplateKind | null =>
  TEMPLATE_KIND_ORDER.find((k) => TEMPLATE_ACCEPT[k].includes(extOf(name))) ?? null;

/** 受ける拡張子の全部（ファイルを選ぶ欄の accept と、画面の説明に使う） */
export const TEMPLATE_EXT: readonly string[] = TEMPLATE_KIND_ORDER.flatMap((k) => TEMPLATE_ACCEPT[k]);

/** 大きさの字（「67 KB」「1.2 MB」「512 バイト」） */
export function fileSizeText(size: number): string {
  if (size < 1024) return `${size} バイト`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

/** 字のファイルを作る（取り出す時のファイル・スキルのフォルダのファイル） */
export function textFile(name: string, text: string): TemplateFile {
  return {
    name,
    size: new TextEncoder().encode(text).length,
    mime: MIME[extOf(name)] ?? "text/plain",
    text,
  };
}

const bytesOf = (b64: string): Uint8Array<ArrayBuffer> => {
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
};

/** ファイルの実物（取り出す時に使う。ブラウザの中だけで呼ぶ） */
export const blobOf = (f: TemplateFile): Blob =>
  new Blob([f.b64 === undefined ? (f.text ?? "") : bytesOf(f.b64)], { type: f.mime });

const b64Of = (bytes: Uint8Array): string => {
  const CHUNK = 0x8000;
  let raw = "";
  for (let at = 0; at < bytes.length; at += CHUNK) raw += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  return btoa(raw);
};

/** 選んだファイルを受け取る（境界で確かめる：受ける拡張子か・空でないか・大きすぎないか） */
export async function pickedFile(file: File): Promise<TemplateFile> {
  const ext = extOf(file.name);
  if (kindOfFile(file.name) === null) {
    throw new TemplateFileError(
      `${file.name} は、デザインに起こせるファイル（${TEMPLATE_EXT.join("・")}）ではありません`,
    );
  }
  if (file.size === 0) throw new TemplateFileError(`${file.name} は、中身が空です`);
  if (file.size > TEMPLATE_FILE_MAX) {
    throw new TemplateFileError(
      `${file.name} は大きすぎます（${fileSizeText(file.size)}）。${fileSizeText(TEMPLATE_FILE_MAX)} までにしてください`,
    );
  }
  const mime = MIME[ext] ?? "application/octet-stream";
  if (TEXT_EXT.includes(ext)) return { name: file.name, size: file.size, mime, text: await file.text() };
  return { name: file.name, size: file.size, mime, b64: b64Of(new Uint8Array(await file.arrayBuffer())) };
}

// ---- ファイル → デザイン ----

const linesOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");

const paper = (blocks: readonly DesignBlock[]): TemplateDesign => ({ kind: "paper", blocks });

/** 表のブロック（1 行目が見出し。数の列は決めない） */
const tableOf = (rows: readonly (readonly string[])[]): DesignBlock => ({
  kind: "table",
  head: rows[0] ?? [],
  rows: rows.slice(1),
});

/** メールの文のファイル：頭の「件名：…」の行が件名・その下が文面（段落の間は 1 行あける） */
function mailOf(text: string): TemplateDesign {
  const rows = text.replace(/\r\n/g, "\n").split("\n");
  const at = rows.findIndex((l) => l.trim() !== "");
  const head = at < 0 ? "" : (rows[at] ?? "").trim();
  const m = /^(?:件名|Subject)\s*[：:]\s*(.*)$/i.exec(head);
  const rest = (m ? rows.slice(at + 1) : rows).join("\n");
  const paragraphs = rest
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
  return { kind: "mail", subject: m?.[1]?.trim() ?? "", paragraphs };
}

/** 表の 1 行（「,」で区切る。「"」で囲んだ升の中の「,」は区切らない） */
function csvRow(line: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? "";
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      out.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  return [...out, cell.trim()];
}

/** Markdown の表の 1 行（「| a | b |」→ 升。区切りの行「|---|」は null） */
function mdRow(line: string): string[] | null {
  const cells = line
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
  return cells.every((c) => /^:?-+:?$/.test(c)) ? null : cells;
}

/** Markdown：「# 」＝題（最初の 1 つ。後は見出し）・「## 」＝見出し・「|」で始まる続きの行＝表・ほかの続きの行＝文 */
function markdownOf(text: string): TemplateDesign {
  const blocks: DesignBlock[] = [];
  let lines: string[] = [];
  let rows: string[][] = [];
  const flush = (): void => {
    if (lines.length > 0) blocks.push({ kind: "text", lines });
    if (rows.length > 0) blocks.push(tableOf(rows));
    lines = [];
    rows = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const head = /^(#{1,6})\s+(.*)$/.exec(line);
    if (line === "") flush();
    else if (head) {
      flush();
      const titled = blocks.some((b) => b.kind === "title");
      blocks.push({ kind: head[1] === "#" && !titled ? "title" : "heading", text: head[2] ?? "" });
    } else if (line.startsWith("|")) {
      if (lines.length > 0) flush();
      const cells = mdRow(line);
      if (cells) rows = [...rows, cells];
    } else {
      if (rows.length > 0) flush();
      lines = [...lines, line.replace(/^[-*]\s+/, "・")];
    }
  }
  flush();
  return paper(blocks);
}

/** HTML：h1＝題（最初の 1 つ）・h2〜h6＝見出し・p と li＝文・table＝表（上から順。表の中の p は表の升として読む） */
function htmlOf(text: string): TemplateDesign {
  const doc = new DOMParser().parseFromString(text, "text/html");
  const blocks: DesignBlock[] = [];
  let lines: string[] = [];
  const flush = (): void => {
    if (lines.length > 0) blocks.push({ kind: "text", lines });
    lines = [];
  };
  const textOf = (el: Element): string => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  for (const el of doc.body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,table")) {
    const tag = el.tagName.toLowerCase();
    if (tag !== "table" && el.closest("table")) continue;
    if (tag === "table") {
      flush();
      const rows = [...el.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("th,td")].map(textOf));
      if (rows.length > 0) blocks.push(tableOf(rows));
    } else if (tag === "p" || tag === "li") {
      const line = textOf(el);
      if (line !== "") lines = [...lines, tag === "li" ? `・${line}` : line];
    } else {
      flush();
      const titled = blocks.some((b) => b.kind === "title");
      blocks.push({ kind: tag === "h1" && !titled ? "title" : "heading", text: textOf(el) });
    }
  }
  flush();
  return paper(blocks);
}

/** JSON の値 → 1 行の字 */
function valueText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map(valueText).join("・");
  if (typeof v === "object") {
    return Object.entries(v)
      .map(([k, x]) => `${k}：${valueText(x)}`)
      .join("／");
  }
  return String(v);
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 会社モデルの定義（JSON）：頭の階の鍵ごとに区切り。値が { } なら 項目：値・[ ] なら 1 つずつの行（「名前」が在れば、それを行の名前に） */
function modelOf(text: string): TemplateDesign {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new TemplateFileError("JSON として読めませんでした。書き方を確かめてください");
  }
  if (!isRecord(root)) throw new TemplateFileError("会社モデルの定義は、{ } で始まる JSON にしてください");
  const basics: TemplateKV[] = [];
  const sections: { title: string; items: TemplateKV[] }[] = [];
  for (const [key, value] of Object.entries(root)) {
    if (isRecord(value)) {
      sections.push({ title: key, items: Object.entries(value).map(([k, v]) => ({ k, v: valueText(v) })) });
    } else if (Array.isArray(value) && value.some(isRecord)) {
      const items = value.map((row, i) => {
        if (!isRecord(row)) return { k: String(i + 1), v: valueText(row) };
        const { 名前: name, ...rest } = row;
        return { k: typeof name === "string" ? name : String(i + 1), v: valueText(Object.values(rest)) };
      });
      sections.push({ title: key, items });
    } else basics.push({ k: key, v: valueText(value) });
  }
  return {
    kind: "model",
    sections: basics.length > 0 ? [{ title: MODEL_BASICS, items: basics }, ...sections] : sections,
  };
}

const xmlOf = (text: string): Document => new DOMParser().parseFromString(text, "application/xml");
const textsOf = (el: Element | Document, tag: string): string =>
  [...el.getElementsByTagName(tag)].map((t) => t.textContent ?? "").join("");

/** 文のブロック */
const textBlock = (lines: readonly string[]): DesignBlock => ({ kind: "text", lines });

/** 書類（.docx）：段落ごとの字。頭の段落を題にする */
async function docxOf(buffer: ArrayBuffer): Promise<TemplateDesign> {
  const entry = readZip(buffer).find((e) => e.name === "word/document.xml");
  if (!entry) throw new TemplateFileError("書類（.docx）として読めませんでした");
  const doc = xmlOf(await entry.text());
  const lines = [...doc.getElementsByTagName("w:p")].map((p) => textsOf(p, "w:t").trim()).filter((l) => l !== "");
  return paper([{ kind: "title", text: lines[0] ?? "" }, ...(lines.length > 1 ? [textBlock(lines.slice(1))] : [])]);
}

/** 升の場所（「B2」）→ 列の番号（0 から） */
const colOf = (ref: string): number =>
  [...(/^[A-Z]+/.exec(ref)?.[0] ?? "A")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** 表（.xlsx）：1 枚目の表。1 行目が見出し */
async function xlsxOf(buffer: ArrayBuffer): Promise<TemplateDesign> {
  const entries = readZip(buffer);
  const sheet = entries.find((e) => /^xl\/worksheets\/sheet1\.xml$/.test(e.name));
  if (!sheet) throw new TemplateFileError("表（.xlsx）として読めませんでした");
  const shared = entries.find((e) => e.name === "xl/sharedStrings.xml");
  const strings = shared
    ? [...xmlOf(await shared.text()).getElementsByTagName("si")].map((si) => textsOf(si, "t"))
    : [];
  const rows = [...xmlOf(await sheet.text()).getElementsByTagName("row")].map((row) => {
    const cells: string[] = [];
    for (const c of row.getElementsByTagName("c")) {
      const raw = c.getAttribute("t") === "inlineStr" ? textsOf(c, "t") : textsOf(c, "v");
      cells[colOf(c.getAttribute("r") ?? "")] = c.getAttribute("t") === "s" ? (strings[Number(raw)] ?? "") : raw;
    }
    return Array.from(cells, (x) => x ?? "");
  });
  return paper([tableOf(rows.filter((r) => r.some((x) => x !== "")))]);
}

/** スライド（.pptx）：1 枚ごとに、頭の段落を見出し・残りを文にする */
async function pptxOf(buffer: ArrayBuffer): Promise<TemplateDesign> {
  const no = (name: string): number => Number(/slide(\d+)\.xml$/.exec(name)?.[1] ?? "0");
  const pages = readZip(buffer)
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((a, b) => no(a.name) - no(b.name));
  if (pages.length === 0) throw new TemplateFileError("スライド（.pptx）として読めませんでした");
  const slides = await Promise.all(
    pages.map(async (page): Promise<DesignBlock[]> => {
      const paras = [...xmlOf(await page.text()).getElementsByTagName("a:p")]
        .map((p) => textsOf(p, "a:t").trim())
        .filter((l) => l !== "");
      return [
        { kind: "heading", text: paras[0] ?? "（題なし）" },
        ...(paras.length > 1 ? [textBlock(paras.slice(1))] : []),
      ];
    }),
  );
  return paper(slides.flat());
}

const READ_TEXT = "ファイルの字を読んで、デザインに起こしました。";
const READ_ZIP = "ファイルの中の字を読んで、デザインに起こしました（字だけ。字の大きさ・枠・絵は起こしていません）。";
const SAMPLE_PDF =
  "下絵では、PDF の中は読めません。本物では、自分のAI が PDF を読んでデザインに起こします。下は、起こした後の見本の形（請求書）で、上げた PDF の中身ではありません。";

/** 上げたファイル → デザインと起こし方。読めない時は、訳の字を持った誤りを投げる（受けない） */
export async function designOfFile(f: TemplateFile): Promise<{ design: TemplateDesign; source: TemplateSource }> {
  const ext = extOf(f.name);
  const read = (design: TemplateDesign, how: string): { design: TemplateDesign; source: TemplateSource } => ({
    design,
    source: { file: f, raised: "read", how },
  });
  if (ext === ".pdf") return { design: INVOICE_V3, source: { file: f, raised: "sample", how: SAMPLE_PDF } };
  if (f.text !== undefined) {
    if (ext === ".txt" || ext === ".eml") return read(mailOf(f.text), READ_TEXT);
    if (ext === ".json") return read(modelOf(f.text), READ_TEXT);
    if (ext === ".csv") return read(paper([tableOf(linesOf(f.text).map(csvRow))]), READ_TEXT);
    if (ext === ".html") return read(htmlOf(f.text), READ_TEXT);
    return read(markdownOf(f.text), READ_TEXT);
  }
  if (f.b64 === undefined) throw new TemplateFileError(`${f.name} の中身がありません`);
  const buffer = bytesOf(f.b64).buffer;
  if (ext === ".docx") return read(await docxOf(buffer), READ_ZIP);
  if (ext === ".xlsx") return read(await xlsxOf(buffer), READ_ZIP);
  if (ext === ".pptx") return read(await pptxOf(buffer), READ_ZIP);
  throw new TemplateFileError(`${f.name} は、デザインに起こせない形式です`);
}

/** その種類のテンプレに、そのファイルを受けない時の訳（直す時は、テンプレの種類を変えない） */
export const wrongKindText = (name: string, want: TemplateKind, got: TemplateKind): string =>
  `${name} は「${TEMPLATE_KIND[got]}」に起こすファイルです。このテンプレは「${TEMPLATE_KIND[want]}」なので、受け取れません`;

/** 誤りを、画面に出す字にする（知らない誤りは、読めなかった事だけを言う） */
export const fileErrorText = (e: unknown, name: string): string =>
  e instanceof TemplateFileError || e instanceof ZipError ? e.message : `${name} を読めませんでした`;

/** ファイルの名前から、テンプレの名前とファイルの名前の元を作る（拡張子を除く） */
export const nameOfFile = (file: string): string => file.slice(0, file.length - extOf(file).length);

/** ファイルを手元に取り出す（ブラウザの保存の道に渡す。一時の道は、渡した後で捨てる） */
export function takeOut(file: TemplateFile): void {
  const url = URL.createObjectURL(blobOf(file));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}
