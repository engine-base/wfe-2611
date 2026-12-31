// K-2072：CSS の作り方（postcss の設定・外の字を落とす仕掛け・Tailwind の版）を変えたら、前の回の組み立ての控えを使わない。
//   Vercel は前の回の .next/cache を戻すので、鍵に入っていないと、前に作った CSS がそのまま配られる
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import nextConfig from "../next.config";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAKERS = [
  "postcss.config.mjs",
  "postcss-no-outside-font.cjs",
  "node_modules/@tailwindcss/postcss/package.json",
] as const;
const POSTCSS = pathToFileURL(join(WEB, "postcss.config.mjs")).href;
let made: string[] = [];
afterEach(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
  made = [];
});
function copied(): string {
  const dir = mkdtempSync(join(tmpdir(), "k2072-css-"));
  made = [...made, dir];
  for (const f of MAKERS) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(WEB, f), join(dir, f), { dereference: true });
  }
  return dir;
}
type Config = { resolve: object; cache: unknown };
type Hook = (config: Config, context: { dir: string }) => Config;
const run = (dir: string, cache: unknown): unknown =>
  (nextConfig.webpack as unknown as Hook)({ resolve: {}, cache }, { dir }).cache;
const versionOf = (dir: string): string =>
  (run(dir, { type: "filesystem", version: "next" }) as { version: string }).version;

describe("K-2072 組み立ての控えの鍵", () => {
  it("K2072-UT-010 CSS の作り方が同じなら鍵も同じで、Next.js の鍵を残したまま足す", () => {
    const a = versionOf(copied());
    expect(versionOf(copied())).toBe(a);
    expect(versionOf(WEB)).toBe(a);
    expect(a).toMatch(/^next\|css:[0-9a-f]{64}$/);
  });
  it.each(MAKERS)("K2072-UT-011 %s を変えると鍵が変わる", (file) => {
    const dir = copied();
    const before = versionOf(dir);
    writeFileSync(join(dir, file), `${readFileSync(join(dir, file), "utf8")}\n`);
    expect(versionOf(dir)).not.toBe(before);
  });
  it("K2072-UT-012 postcss の設定が使う仕掛けは、全部が鍵に入っている", async () => {
    const { default: postcss } = (await import(/* @vite-ignore */ POSTCSS)) as { default: { plugins: object } };
    for (const name of Object.keys(postcss.plugins)) {
      const file = name.startsWith("./") ? name.slice(2) : `node_modules/${name}/package.json`;
      expect(MAKERS as readonly string[], name).toContain(file);
    }
  });
  it("K2072-UT-013 控えをファイルに持たない時は触らない", () => {
    expect(run(WEB, false)).toBe(false);
    expect(run(WEB, { type: "memory" })).toEqual({ type: "memory" });
  });
});
