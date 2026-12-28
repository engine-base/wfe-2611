// Word・Excel・PowerPoint（docx・xlsx・pptx）から字だけを抜く（K-2034）。AI に渡す道具は「読む」だけで、この 3 つの形は読めないため、PC の中で字にする。
//   3 つとも中身は zip の中の XML。新しい部品は足さず、Node の zlib で読む。飾り・図・数式は捨てる。
//   大きさの守り：1 つの部品を開いた大きさ・全部の字の長さに上限を持つ（小さい zip から巨大な中身を出す物で PC を止めない）。
//   読めない・この 3 つでない物は null。中身はログに出さない
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { inflateRawSync } from "node:zlib";

const PART_MAX = 30 * 1024 * 1024;
const TEXT_MAX = 400_000;
const PARTS_MAX = 5_000;

type Parts = (name: string) => string | null;

/** zip の目次を読み、名前 → 中身の字 を返す関数と、名前の並び */
function openZip(b: Buffer): { names: string[]; read: Parts } | null {
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const count = Math.min(b.readUInt16LE(end + 10), PARTS_MAX);
  let at = b.readUInt32LE(end + 16);
  const found = new Map<string, { method: number; size: number; from: number }>();
  for (let n = 0; n < count; n++) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) return null;
    const nameLen = b.readUInt16LE(at + 28);
    found.set(b.toString("utf8", at + 46, at + 46 + nameLen), {
      method: b.readUInt16LE(at + 10),
      size: b.readUInt32LE(at + 20),
      from: b.readUInt32LE(at + 42),
    });
    at += 46 + nameLen + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  const read: Parts = (name) => {
    const f = found.get(name);
    if (!f) return null;
    const from = f.from + 30 + b.readUInt16LE(f.from + 26) + b.readUInt16LE(f.from + 28);
    const raw = b.subarray(from, from + f.size);
    if (f.method === 0) return raw.toString("utf8");
    return f.method === 8 ? inflateRawSync(raw, { maxOutputLength: PART_MAX }).toString("utf8") : null;
  };
  return { names: [...found.keys()], read };
}

const NAMED: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s: string): string =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (all, hex, dec, name) => {
    if (name) return NAMED[String(name).toLowerCase()] ?? all;
    const n = hex ? parseInt(String(hex), 16) : Number(dec);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });

/** 段落（</p>）ごとに 1 行。タブと改行の印は字にする。p は w か a */
function paragraphs(xml: string, p: "w" | "a"): string {
  const token = new RegExp(`<${p}:t(?:\\s[^<>]*)?>([^<]*)</${p}:t>|<${p}:(tab|br)\\s*/>|(</${p}:p>)`, "g");
  let out = "";
  for (const m of xml.matchAll(token)) {
    if (m[1] !== undefined) out += plain(m[1]);
    else if (m[2]) out += m[2] === "tab" ? "\t" : "\n";
    else out += "\n";
    if (out.length > TEXT_MAX) break;
  }
  return out;
}

const texts = (xml: string): string =>
  [...xml.matchAll(/<t(?:\s[^<>]*)?>([^<]*)<\/t>/g)].map((m) => plain(m[1] ?? "")).join("");

/** 升の字に付いたふりがな（<rPh>…</rPh>）を外す */
const noRuby = (xml: string): string =>
  xml
    .split("</rPh>")
    .map((x) => (x.includes("<rPh") ? x.slice(0, x.indexOf("<rPh")) : x))
    .join("");

/** <tag …>…</tag> を順に取り出す（閉じる印で切る。壊れた物でも長さに比例した時間で終わる）。中が無い <tag …/> は飛ばす */
function blocks(xml: string, tag: string): { attrs: string; body: string }[] {
  return xml
    .split(`</${tag}>`)
    .slice(0, -1)
    .flatMap((x) => {
      const from = Math.max(x.lastIndexOf(`<${tag} `), x.lastIndexOf(`<${tag}>`));
      const to = from < 0 ? -1 : x.indexOf(">", from);
      return to < 0 ? [] : [{ attrs: x.slice(from + tag.length + 1, to), body: x.slice(to + 1) }];
    });
}

/** 表の 1 枚：行ごとに 1 行・升はタブで区切る */
function sheet(xml: string, shared: readonly string[]): string {
  return blocks(xml, "row")
    .map((r) =>
      blocks(r.body, "c")
        .map(({ attrs, body }) => {
          if (attrs.includes('t="inlineStr"')) return texts(body);
          const v = plain(blocks(body, "v")[0]?.body ?? "");
          return attrs.includes('t="s"') ? (shared[Number(v)] ?? "") : v;
        })
        .join("\t")
        .trimEnd(),
    )
    .join("\n");
}

const numbered = (names: readonly string[], re: RegExp): string[] =>
  names.filter((n) => re.test(n)).sort((a, b) => Number(re.exec(a)?.[1]) - Number(re.exec(b)?.[1]));

function textOf(ext: string, z: { names: string[]; read: Parts }): string {
  if (ext === ".docx") return paragraphs(z.read("word/document.xml") ?? "", "w");
  if (ext === ".pptx")
    return numbered(z.names, /^ppt\/slides\/slide(\d+)\.xml$/)
      .map((n) => paragraphs(z.read(n) ?? "", "a").trim())
      .join("\n\n");
  const shared = blocks(z.read("xl/sharedStrings.xml") ?? "", "si").map((x) => texts(noRuby(x.body)));
  return numbered(z.names, /^xl\/worksheets\/sheet(\d+)\.xml$/)
    .map((n) => sheet(z.read(n) ?? "", shared))
    .join("\n\n");
}

/** この拡張子は字を抜いてから渡す物か */
export const isOffice = (path: string): boolean => [".docx", ".xlsx", ".pptx"].includes(extname(path).toLowerCase());

/** 字を抜く。この 3 つでない・壊れている・字が 1 つも無い時は null */
export function officeText(path: string): string | null {
  if (!isOffice(path)) return null;
  try {
    const z = openZip(readFileSync(path));
    const s = z ? textOf(extname(path).toLowerCase(), z).trim() : "";
    return s ? s.slice(0, TEXT_MAX) : null;
  } catch {
    return null; // 壊れている・大きすぎる（読めないファイルとして扱う）
  }
}
