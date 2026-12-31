import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
// 2026-11-14：配りを起こし直した（コミットの名義が個人の物だった間、Vercel が配りを止めていた・K-201）

// CSS の作り方を決める物。組み立ての控え（.next/cache）の鍵に入れる（K-2072）。
//   Next.js の鍵にはこれらが入らず、Vercel は前の回の控えを戻して組み立てる。変えても前に作った CSS がそのまま配られていた
//   （外の字を落とす仕掛けを足した後も、staging のガントの CSS に cdn.svar.dev の @font-face が残った）
const CSS_MAKERS = [
  "postcss.config.mjs",
  "postcss-no-outside-font.cjs",
  "node_modules/@tailwindcss/postcss/package.json",
] as const;
const cssKey = (dir: string): string =>
  CSS_MAKERS.reduce((h, f) => h.update(`${f}\n`).update(readFileSync(join(dir, f))), createHash("sha256")).digest(
    "hex",
  );

// 画面は API（apps/api）を叩くだけ（D-043.3）。業務ロジックを Server Actions に置かない。API の口は NEXT_PUBLIC_API_BASE
const nextConfig: NextConfig = {
  // 本番ビルドの出力先を分けられるようにする（同じ .next を next dev と next start が奪い合うと壊れる）
  ...(process.env["NEXT_DIST_DIR"] ? { distDir: process.env["NEXT_DIST_DIR"] } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
  // 古い道（配るものの下のプラン）は、頁を描く前にここで新しい道へ送る（K-2030）。頁の redirect だけだと、運営の外枠が答えを待つ間は
  //   頁が描かれず送られないので、入っていない人はログインの戻り先が古い道のままになる。問い合わせの字は Next.js がそのまま付ける
  redirects: async () => [{ source: "/ops/skills/plans/:path*", destination: "/ops/plans/:path*", permanent: false }],
  transpilePackages: ["@kaname/contracts", "@kaname/config"], // workspace は src（.ts）を export している
  // 規約・プライバシーポリシーの文面のページ（K-53）は、ひな形（content/legal/*.md）を要求のときに読む。配布物にひな形を含める
  outputFileTracingIncludes: { "/legal/[kind]": ["./content/legal/**"] },
  webpack: (config, { dir }) => {
    // workspace の packages は NodeNext（import "./x.js" が x.ts を指す）。bundler にもその解決を教える
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"], ".mjs": [".mts", ".mjs"] };
    // 控えをファイルに持つ時だけ、鍵に CSS の作り方を足す
    if (config.cache && config.cache.type === "filesystem") {
      config.cache = { ...config.cache, version: `${config.cache.version}|css:${cssKey(dir)}` };
    }
    return config;
  },
  turbopack: { resolveExtensions: [".tsx", ".ts", ".jsx", ".js", ".mjs", ".json"] },
};
export default nextConfig;
