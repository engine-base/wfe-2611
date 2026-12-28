// K-2038「運営の画面で、押すたびにサイドバーや横のパネルが消えてちらつくのを止める」の形の試験（ブラウザなし）。
//   行 ID（K2038-LIB-…）は 11_tickets/K-2038.md の表と 1 対 1。押した時に消えないことそのものは実際の画面で見る（apps/web/tests/k/k2038-ops-steady.spec.ts）。
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
/** 運営の画面の置き場の全部（外枠・頁の入口・部品） */
const ROOTS = [
  "app/(ops)",
  "features/F12/ops",
  "features/F12/ops2",
  "features/F12/ops-plan-mcp",
  "features/V2/ops-audit",
  "features/V2/ops-catalog",
  "features/V2/ops-disclosure",
  "features/V2/ops-llm",
];
const sources = ROOTS.flatMap((r) =>
  readdirSync(join(WEB, r), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => join(WEB, r, f)),
).map((f) => ({
  file: relative(WEB, f),
  text: readFileSync(f, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, ""),
}));

/** 運営の外枠の外へ出る行き先（ログイン・はじめの設定・顧客のログイン）。頁ごと読み直してよい */
const OUTSIDE: Readonly<Record<string, number>> = {
  "features/F12/ops/ops-setup.tsx": 2,
  "features/F12/ops/views-team.tsx": 2,
};

describe("K-2038 運営の画面の行き先と読み込み中の形", () => {
  it("K2038-LIB-001 運営の頁の中の行き先は OpsLink か next/link。生の a（href つき）と TextLink は、外枠の外へ出る所だけ", () => {
    const raw = sources
      .map(({ file, text }) => ({ file, n: (text.match(/<a\b[^>]*\bhref=|<TextLink\b/g) ?? []).length }))
      .filter((x) => x.n > 0);
    expect(Object.fromEntries(raw.map((x) => [x.file, x.n]))).toEqual(OUTSIDE);
  });

  it("K2038-LIB-002 頁の部品を読む間の仮の形に null を使わない（本文が真っ白になる）", () => {
    expect(sources.length).toBeGreaterThan(20);
    expect(sources.filter((s) => /fallback=\{null\}/.test(s.text)).map((s) => s.file)).toEqual([]);
  });
});
