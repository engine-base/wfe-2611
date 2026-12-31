// 赤になった時に、画面で何が起きていたかを残す手つき（K-2072）。CI は赤の時に .md と .png だけを残すので、その形で書く。
//   残すのは、頁と口への頼みの始まり・答え・切れ、移り、誤りの字、最後の画面の字。頭（ログインの印）は書かず、道の後ろの印は伏せる
import { writeFileSync } from "node:fs";
import type { Page, Request, TestInfo } from "@playwright/test";

export interface PageRecord {
  /** 試験の置き場に、記録（screen-record.md）と画面の写し（screen-record.png）を書く */
  keep: (info: TestInfo) => Promise<void>;
}
const GIVE_UP_MS = 5_000;
const placeOf = (url: string): string => {
  if (!URL.canParse(url)) return url;
  const u = new URL(url);
  return `${u.pathname}${u.search.replace(/(token=)[^&]+/g, "$1…")}`;
};
const watched = (r: Request): boolean => r.isNavigationRequest() || r.url().includes("/api/");
const nameOf = (r: Request): string => `${r.method()} ${placeOf(r.url())}`;

export function recordPage(page: Page): PageRecord {
  const from = Date.now();
  let lines: string[] = [];
  const open = new Map<Request, string>();
  const add = (s: string): void => void (lines = [...lines, `${String(Date.now() - from).padStart(6)}ms ${s}`]);
  page.on("request", (r) => {
    if (!watched(r)) return;
    open.set(r, nameOf(r));
    add(`→ ${nameOf(r)}${r.isNavigationRequest() ? "（頁）" : ""}`);
  });
  page.on("response", (r) => {
    if (watched(r.request())) add(`← ${r.status()} ${nameOf(r.request())}`);
  });
  page.on("requestfinished", (r) => void open.delete(r));
  page.on("requestfailed", (r) => {
    open.delete(r);
    if (watched(r)) add(`× ${nameOf(r)}（${r.failure()?.errorText ?? "訳なし"}）`);
  });
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) add(`移った ${placeOf(f.url())}`);
  });
  page.on("domcontentloaded", () => add("頁の骨が読めた"));
  page.on("console", (m) => {
    if (m.type() === "error") add(`お知らせの誤り ${m.text().slice(0, 300)}`);
  });
  page.on("pageerror", (e) => add(`画面の中の誤り ${e.message.slice(0, 300)}`));
  return {
    keep: async (info) => {
      add("ここで記録を書いた");
      // 画面が答えない・閉じている時も、行き来の記録は必ず書く（元の赤を隠さない）
      const text = await page
        .locator("body")
        .innerText({ timeout: GIVE_UP_MS })
        .catch((e: unknown) => `（画面の字を読めなかった：${String(e).slice(0, 300)}）`);
      const shot = await page.screenshot({ path: info.outputPath("screen-record.png"), timeout: GIVE_UP_MS }).then(
        () => "screen-record.png",
        (e: unknown) => `（写しを撮れなかった：${String(e).slice(0, 300)}）`,
      );
      const parts = ["# 記録", "## 画面の字", text.slice(0, 4_000), "## 画面の写し", shot];
      const calls = ["## 終わっていない頼み", ...open.values(), "## 行き来", ...lines];
      writeFileSync(info.outputPath("screen-record.md"), `${[...parts, ...calls].join("\n")}\n`);
    },
  };
}
