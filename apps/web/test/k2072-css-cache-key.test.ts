// K-2072：CSS の作り方（postcss の設定・外の字を落とす仕掛け・Tailwind の版）を変えたら、前の回の組み立ての控えを使わない。
//   Vercel は前の回の .next/cache を戻すので、「変わったら控えを捨てる物」（webpack の buildDependencies）に入っていないと、前に作った CSS がそのまま配られる
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const POSTCSS = pathToFileURL(join(WEB, "postcss.config.mjs")).href;
const NEXT = {
  type: "filesystem",
  version: "next",
  buildDependencies: { config: ["/next.config.ts"], defaultWebpack: [] },
};

type Config = { resolve: object; cache: unknown };
type Hook = (config: Config, context: { dir: string }) => Config;
const run = (cache: unknown): unknown =>
  (nextConfig.webpack as unknown as Hook)({ resolve: {}, cache }, { dir: WEB }).cache;
const watched = (): string[] => (run(NEXT) as { buildDependencies: { css: string[] } }).buildDependencies.css;

describe("K-2072 組み立ての控えを捨てる条件", () => {
  it("K2072-UT-010 Next.js が入れた物を残したまま、CSS の作り方を足す", () => {
    expect(run(NEXT)).toEqual({ ...NEXT, buildDependencies: { ...NEXT.buildDependencies, css: watched() } });
  });
  it("K2072-UT-011 足した物は 3 つとも、在るファイルの絶対の道", () => {
    expect(watched()).toHaveLength(3);
    for (const file of watched()) {
      expect(file.startsWith(WEB), file).toBe(true);
      expect(existsSync(file), file).toBe(true);
    }
  });
  it("K2072-UT-012 postcss の設定と、その設定が使う仕掛けは全部が入っている", async () => {
    const { default: postcss } = (await import(/* @vite-ignore */ POSTCSS)) as { default: { plugins: object } };
    expect(watched()).toContain(join(WEB, "postcss.config.mjs"));
    for (const name of Object.keys(postcss.plugins)) {
      const file = name.startsWith("./") ? name.slice(2) : `node_modules/${name}/package.json`;
      expect(watched(), name).toContain(join(WEB, file));
    }
  });
  it("K2072-UT-013 控えをファイルに持たない時は触らない", () => {
    expect(run(false)).toBe(false);
    expect(run({ type: "memory" })).toEqual({ type: "memory" });
  });
});
