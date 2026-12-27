// 運営：配るもの の、テンプレの元のファイル（実物）の決まり（K-2011・決める人 2026-12-27「中身を 1 行ずつ書くとかじゃなくて、ちゃんと出さないと」）。
//   テンプレは実物のファイル。上げたファイルをそのまま持ち（取り出せる）、画面には、ファイルから読んだ中身を実物の形で出す。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）。新しい依存は足さない：
//     .pdf＝ 1 頁ずつの画像（pages）を紙の形で出す。画像を持たない PDF（その場で上げた物）は、名前と大きさと「取り出す」だけ（本体のブラウザへの決まりで、PDF をブラウザの見え方に渡せない）／.txt・.eml・.md・.csv・.json＝字として読む／.docx・.xlsx・.pptx＝中が .zip なので zip-read.ts で開き、中の XML から字を読む。
//   形式は、上げたファイルの拡張子から自動で入る（formatsOf）。受けない拡張子・空のファイル・大きすぎるファイル・読めない中身は、訳の字を持った誤りを投げる
import { TEMPLATE_FORMAT, TEMPLATE_FORMAT_ORDER } from "./template";
import type { TemplateBody, TemplateFormat, TemplateKV } from "./template";
import { ZipError, readZip } from "./zip-read";

/** テンプレの元のファイル。字のファイルは text・それ以外（PDF・書類・表・スライド）は base64 で持つ */
export interface TemplateFile {
  name: string;
  /** 大きさ（バイト） */
  size: number;
  mime: string;
  text?: string;
  b64?: string;
  /** PDF の紙の見え方（1 頁ずつの画像の道）。持っていれば、画面はこれを紙の形で出す（PDF をブラウザの見え方に渡せないため：template-pages.ts） */
  pages?: readonly string[];
}

/** 受けるファイルの大きさの上限 */
export const TEMPLATE_FILE_MAX = 10 * 1024 * 1024;

const MIME: Readonly<Record<string, string>> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".eml": "message/rfc822",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
/** 字として読むファイルの拡張子 */
const TEXT_EXT: readonly string[] = [".txt", ".eml", ".md", ".csv", ".json"];

export class TemplateFileError extends Error {}

/** ファイルの名前の拡張子（小文字。無ければ空） */
export function extOf(name: string): string {
  const at = name.lastIndexOf(".");
  return at < 0 ? "" : name.slice(at).toLowerCase();
}

/** その名前のファイルを受ける形式（拡張子から。無ければ空の並び） */
export const formatsOf = (name: string): TemplateFormat[] =>
  TEMPLATE_FORMAT_ORDER.filter((k) => TEMPLATE_FORMAT[k].ext.includes(extOf(name)));

/** 受ける拡張子の全部（ファイルを選ぶ欄の accept と、画面の説明に使う） */
export const TEMPLATE_EXT: readonly string[] = [
  ...new Set(TEMPLATE_FORMAT_ORDER.flatMap((k) => TEMPLATE_FORMAT[k].ext)),
];

/** 大きさの字（「67 KB」「1.2 MB」「512 バイト」） */
export function fileSizeText(size: number): string {
  if (size < 1024) return `${size} バイト`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

/** 字のファイルを作る（見本のファイル・メールの文をここで直した時のファイル） */
export function textFile(name: string, text: string): TemplateFile {
  return {
    name,
    size: new TextEncoder().encode(text).length,
    mime: MIME[extOf(name)] ?? "text/plain",
    text,
  };
}

/** base64 のファイルを作る（見本の PDF）。大きさは、base64 の長さから数える */
export function binaryFile(name: string, b64: string): TemplateFile {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return { name, size: (b64.length / 4) * 3 - pad, mime: MIME[extOf(name)] ?? "application/octet-stream", b64 };
}

const bytesOf = (b64: string): Uint8Array<ArrayBuffer> => {
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
};

/** ファイルの実物（取り出す時・PDF を出す時に使う。ブラウザの中だけで呼ぶ） */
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
  if (formatsOf(file.name).length === 0) {
    throw new TemplateFileError(
      `${file.name} は、テンプレで受けるファイル（${TEMPLATE_EXT.join("・")}）ではありません`,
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

// ---- ファイル → 実物の見え方 ----

const linesOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");

/** メールの文のファイル：頭の「件名：…」の行が件名・その下が文面（段落の間は 1 行あける） */
function mailOf(text: string): TemplateBody {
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

/** メールの文 → ファイルの字（mailOf の逆） */
export const mailText = (b: Extract<TemplateBody, { kind: "mail" }>): string =>
  `件名：${b.subject}\n\n${b.paragraphs.join("\n\n")}\n`;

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

const sheetOf = (rows: readonly (readonly string[])[]): TemplateBody => ({
  kind: "sheet",
  head: rows[0] ?? [],
  rows: rows.slice(1),
});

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
function modelOf(text: string): TemplateBody {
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
  return { kind: "model", sections: basics.length > 0 ? [{ title: "基本", items: basics }, ...sections] : sections };
}

/** 字のファイル → 実物の見え方（形式ごと） */
export function bodyOfText(format: TemplateFormat, text: string): TemplateBody {
  if (format === "mail") return mailOf(text);
  if (format === "sheet") return sheetOf(linesOf(text).map(csvRow));
  if (format === "model") return modelOf(text);
  return { kind: "text", lines: linesOf(text) };
}

const xmlOf = (text: string): Document => new DOMParser().parseFromString(text, "application/xml");
const textsOf = (el: Element | Document, tag: string): string =>
  [...el.getElementsByTagName(tag)].map((t) => t.textContent ?? "").join("");

/** 書類（.docx）：段落ごとの字 */
async function docxOf(buffer: ArrayBuffer): Promise<TemplateBody> {
  const entry = readZip(buffer).find((e) => e.name === "word/document.xml");
  if (!entry) throw new TemplateFileError("書類（.docx）として読めませんでした");
  const doc = xmlOf(await entry.text());
  const lines = [...doc.getElementsByTagName("w:p")].map((p) => textsOf(p, "w:t").trim()).filter((l) => l !== "");
  return { kind: "text", lines };
}

/** 升の場所（「B2」）→ 列の番号（0 から） */
const colOf = (ref: string): number =>
  [...(/^[A-Z]+/.exec(ref)?.[0] ?? "A")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** 表（.xlsx）：1 枚目の表。1 行目が見出し */
async function xlsxOf(buffer: ArrayBuffer): Promise<TemplateBody> {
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
  return sheetOf(rows.filter((r) => r.some((x) => x !== "")));
}

/** スライド（.pptx）：1 枚ごとに、頭の段落が題・残りが中身 */
async function pptxOf(buffer: ArrayBuffer): Promise<TemplateBody> {
  const no = (name: string): number => Number(/slide(\d+)\.xml$/.exec(name)?.[1] ?? "0");
  const pages = readZip(buffer)
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((a, b) => no(a.name) - no(b.name));
  if (pages.length === 0) throw new TemplateFileError("スライド（.pptx）として読めませんでした");
  const slides = await Promise.all(
    pages.map(async (page) => {
      const paras = [...xmlOf(await page.text()).getElementsByTagName("a:p")]
        .map((p) => textsOf(p, "a:t").trim())
        .filter((l) => l !== "");
      return { title: paras[0] ?? "（題なし）", points: paras.slice(1) };
    }),
  );
  return { kind: "slides", slides };
}

/** 上げたファイル → 実物の見え方。読めない時は、訳の字を持った誤りを投げる */
export async function bodyOfFile(f: TemplateFile, format: TemplateFormat): Promise<TemplateBody> {
  const ext = extOf(f.name);
  if (ext === ".pdf") return { kind: "pdf" };
  if (f.text !== undefined) return bodyOfText(format, f.text);
  if (f.b64 === undefined) throw new TemplateFileError(`${f.name} の中身がありません`);
  const buffer = bytesOf(f.b64).buffer;
  if (ext === ".docx") return docxOf(buffer);
  if (ext === ".xlsx") return xlsxOf(buffer);
  if (ext === ".pptx") return pptxOf(buffer);
  throw new TemplateFileError(`${f.name} は、この画面で開けない形式です`);
}

/** 誤りを、画面に出す字にする（知らない誤りは、読めなかった事だけを言う） */
export const fileErrorText = (e: unknown, name: string): string =>
  e instanceof TemplateFileError || e instanceof ZipError ? e.message : `${name} を読めませんでした`;

/** ファイルの名前から、テンプレの名前の初めの値を作る（拡張子を除く） */
export const nameOfFile = (file: string): string => file.slice(0, file.length - extOf(file).length);

/** メールの文を、できあがりの形の上で直した時：直した文から、元のファイル（.txt）を作り直す（実物と見え方を食い違わせない） */
export function mailFile(name: string, body: Extract<TemplateBody, { kind: "mail" }>): TemplateFile {
  return textFile(`${nameOfFile(name) || "メールの文"}.txt`, mailText(body));
}

/** 実物を手元に取り出す（ブラウザの保存の道に渡す。一時の道は、渡した後で捨てる） */
export function takeOut(file: TemplateFile): void {
  const url = URL.createObjectURL(blobOf(file));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}
