// 赤になった時に、画面で何が起きていたかを残す手つき（K-2072）。CI は赤の時に .md と .png だけを残すので、その形で書く。
//   残すのは、自分の頁と口への頼みの始まり・答え・切れ、移り、誤りの字、最後の画面の字。頭（ログインの印）は書かず、メールのリンクの印は伏せる
import { writeFileSync } from "node:fs";
import type { Page, Request, TestInfo } from "@playwright/test";

export interface PageRecord {
  /** 落ちた試験の置き場に、記録（screen-record.md）と画面の写しを書く */
  keep: (info: TestInfo) => Promise<void>;
}
const GIVE_UP_MS = 5_000;
const within = <T>(p: Promise<T>, other: T): Promise<T> =>
  Promise.race([p.catch(() => other), new Promise<T>((ok) => setTimeout(() => ok(other), GIVE_UP_MS))]);
const placeOf = (url: string): string => {
  const u = new URL(url);
  return `${u.pathname}${u.search.replace(/(token=)[^&]+/g, "$1…")}`;
};
const watched = (r: Request): boolean => r.isNavigationRequest() || r.url().includes("/api/");

export function recordPage(page: Page): PageRecord {
  const from = Date.now();
  const lines: string[] = [];
  const open = new Map<Request, string>();
  const add = (s: string): void => void lines.push(`${String(Date.now() - from).padStart(6)}ms ${s}`);
  page.on("request", (r) => {
    if (!watched(r)) return;
    open.set(r, `${r.method()} ${placeOf(r.url())}`);
    add(`→ ${r.method()} ${placeOf(r.url())}${r.isNavigationRequest() ? "（頁）" : ""}`);
  });
  page.on("response", (r) => {
    if (watched(r.request())) add(`← ${r.status()} ${r.request().method()} ${placeOf(r.url())}`);
  });
  page.on("requestfinished", (r) => void open.delete(r));
  page.on("requestfailed", (r) => {
    open.delete(r);
    if (watched(r)) add(`× ${r.method()} ${placeOf(r.url())}（${r.failure()?.errorText ?? "訳なし"}）`);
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
      add("ここで落ちた");
      const text = await within(
        page.evaluate(() => document.body.innerText.slice(0, 4_000)),
        "（画面が答えない）",
      );
      await within(page.screenshot({ path: info.outputPath("screen-record.png") }), null);
      const body = [
        "# 落ちた時の記録",
        "## 画面の字",
        text,
        "## 終わっていない頼み",
        ...open.values(),
        "## 行き来",
        ...lines,
      ];
      writeFileSync(info.outputPath("screen-record.md"), `${body.join("\n")}\n`);
    },
  };
}
