// 運営：配るもの の「zip を上げる」で、スキルのフォルダを読む（K-2011・決める人 2026-12-27「スキルを作る所を、Claude のスキルの形に」）。
//   受ける物：スキル名のフォルダを .zip にした物 1 つ。SKILL.md（頭に name・description）が要る。任意で references/・scripts/・assets/・evals/evals.json。
//   読み方：SKILL.md の頭の name・description をそのまま入れる。本文は「## 見出し」で分け、目的・手順・確認項目・完了の条件 の見出しはその区切りに入れる（ほかの行は、手順に入れる）。
//     references/・scripts/ の字のファイルは、そのまま入れる。evals/evals.json の頼み方（prompt）と、在れば結果（with_skill・without_skill）は、頼み方の例に入れる（結果が全部そろっていれば「試した」）。
//     assets/ のファイルは入れない（数だけ返す）：テンプレの出どころは「テンプレ」のタブの 1 つだけなので、そこで上げて「使えるテンプレ」で付ける。
//   読めない物（.zip でない・SKILL.md が無い・name が無い・大きすぎる）は、訳の字を持った誤りを投げる（飲み込まない）。境界の確かめはここ
import type { PlanKey } from "./abilities";
import { SKILL_MD, type SkillFile, type SkillTry } from "./skill-folder";
import type { UploadRead } from "./upload";
import { ZipError, readZip, type ZipEntry } from "./zip-read";

export class SkillZipError extends Error {}

/** 受ける .zip の大きさの上限 */
const MAX_ZIP = 20 * 1024 * 1024;
/** フォルダに入れる字のファイルの数の上限（references/・scripts/ それぞれ） */
const MAX_FILES = 50;

/** SKILL.md を、頭（--- の間）と本文に分ける */
function splitHead(text: string): { head: readonly string[]; body: readonly string[] } {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0]?.trim() !== "---")
    throw new SkillZipError("SKILL.md の頭に、name と description（--- で囲む）がありません");
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) throw new SkillZipError("SKILL.md の頭の --- が閉じていません");
  return { head: lines.slice(1, end), body: lines.slice(end + 1) };
}

/** 頭の 1 つの値（「name: x」。次の行からの字下げの続きも読む。引用符は外す） */
function headValue(head: readonly string[], key: string): string {
  const at = head.findIndex((l) => l.startsWith(`${key}:`));
  if (at < 0) return "";
  const first = (head[at] ?? "").slice(key.length + 1).trim();
  const rest: string[] = [];
  for (const line of head.slice(at + 1)) {
    if (!/^\s+\S/.test(line)) break;
    rest.push(line.trim());
  }
  const joined = [/^[>|][+-]?$/.test(first) ? "" : first, ...rest].filter((x) => x !== "").join(" ");
  return joined.replace(/^(["'])(.*)\1$/, "$2");
}

const KNOWN: Readonly<Record<string, "what" | "steps" | "checks" | "done">> = {
  目的: "what",
  手順: "steps",
  確認項目: "checks",
  完了の条件: "done",
};

/** 本文を、見出しごとの区切りに分ける（行の頭の「- 」「1. 」は外す） */
function sectionsOf(body: readonly string[]): Record<"what" | "steps" | "checks" | "done", string[]> {
  const out: Record<"what" | "steps" | "checks" | "done", string[]> = { what: [], steps: [], checks: [], done: [] };
  let now: "what" | "steps" | "checks" | "done" = "steps";
  for (const raw of body) {
    const line = raw.trim();
    if (line === "" || /^#\s/.test(line)) continue;
    const heading = /^#{2,}\s+(.*)$/.exec(line);
    if (heading) {
      now = KNOWN[(heading[1] ?? "").trim()] ?? "steps";
      continue;
    }
    out[now].push(line.replace(/^([-*]|\d+\.)\s+/, ""));
  }
  return out;
}

/** フォルダの中の字のファイル（dir/ の直下と、その下） */
async function textFiles(entries: readonly ZipEntry[], root: string, dir: string): Promise<SkillFile[]> {
  const under = entries.filter((e) => e.name.startsWith(`${root}${dir}/`));
  if (under.length > MAX_FILES) throw new SkillZipError(`${dir}/ のファイルが多すぎます（${MAX_FILES} 個まで）`);
  return Promise.all(
    under.map(async (e) => ({ name: e.name.slice(root.length + dir.length + 1), text: await e.text() })),
  );
}

/** evals/evals.json の頼み方（prompt）と結果（with_skill・without_skill）。無ければ空・読めなければ誤り */
async function triesOf(entries: readonly ZipEntry[], root: string): Promise<SkillTry[]> {
  const entry = entries.find((e) => e.name === `${root}evals/evals.json`);
  if (!entry) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(await entry.text());
  } catch {
    throw new SkillZipError("evals/evals.json を読めませんでした（JSON の形になっていません）");
  }
  const list = typeof parsed === "object" && parsed !== null && "evals" in parsed ? parsed.evals : undefined;
  if (!Array.isArray(list)) return [];
  const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
  return list.flatMap((x: unknown) => {
    const row = typeof x === "object" && x !== null ? (x as Record<string, unknown>) : {};
    const ask = text(row["prompt"]);
    return ask === "" ? [] : [{ ask, withSkill: text(row["with_skill"]), without: text(row["without_skill"]) }];
  });
}

/** 1 行の説明：description の最初の文 */
const summaryOf = (description: string): string => {
  const first = /^[^。.]*[。.]?/.exec(description)?.[0] ?? description;
  return first.length > 0 ? first : description;
};

/** 選んだ .zip を読んで、スキルの下書きにする中身を返す。plans＝配るプランの最初の値（開いた中身で選び直せる） */
export async function readSkillZip(file: File, plans: readonly PlanKey[]): Promise<UploadRead> {
  if (file.size === 0) throw new SkillZipError(`${file.name} は空のファイルです`);
  if (file.size > MAX_ZIP) throw new SkillZipError(`${file.name} は大きすぎます（20 MB まで）`);
  let entries: ZipEntry[];
  try {
    entries = readZip(await file.arrayBuffer());
  } catch (e) {
    if (e instanceof ZipError) throw new SkillZipError(e.message);
    throw e;
  }
  const md = entries.find((e) => e.name === SKILL_MD) ?? entries.find((e) => /^[^/]+\/SKILL\.md$/.test(e.name));
  if (!md)
    throw new SkillZipError("SKILL.md がありません。スキル名のフォルダ（直下に SKILL.md）を .zip にしてください");
  const root = md.name.slice(0, md.name.length - SKILL_MD.length);
  let mdText: string;
  try {
    mdText = await md.text();
  } catch (e) {
    if (e instanceof ZipError) throw new SkillZipError(e.message);
    throw e;
  }
  const { head, body } = splitHead(mdText);
  const slug = headValue(head, "name");
  const description = headValue(head, "description");
  if (slug === "") throw new SkillZipError("SKILL.md の頭に name がありません");
  const parts = sectionsOf(body);
  const [refs, scripts, tries] = await Promise.all([
    textFiles(entries, root, "references"),
    textFiles(entries, root, "scripts"),
    triesOf(entries, root),
  ]);
  return {
    name: slug,
    summary: summaryOf(description),
    what: parts.what.join(" "),
    steps: parts.steps,
    checks: parts.checks,
    done: parts.done.join(" "),
    out: "inside",
    plans,
    folder: {
      slug,
      description,
      refs,
      scripts,
      tries,
      tried: tries.length > 0 && tries.every((t) => t.withSkill !== "" && t.without !== ""),
    },
    skipped: entries.filter((e) => e.name.startsWith(`${root}assets/`)).length,
  };
}
