// 会話の画面の試験が落ちた時に、どこで途切れたかを残す記録（K-2072）。CI は赤の時に .md と .png だけを残すので、.md に書く。
//   並べて残す物：口が返した答え（網の側）・画面の fetch が受けた答え（頁の側）・見える／隠れる・道・落ちた時の画面の字。
//   網には在って頁に無い＝ブラウザが答えを使い回した。両方に在って画面に無い＝画面が捨てた。どちらにも無い＝画面が見に行っていない。
//   会話の中身・鍵は書かない（行の種類と数だけ）
import { writeFileSync } from "node:fs";
import type { Page, TestInfo } from "@playwright/test";

const TALK = /\/api\/v1\/(conversations|ticket_draft_conversations)(\/|$)/;
const BINDING = "kanameTalkProbe";

/** 会話の答えを 1 行に（行の種類・作業中か） */
function brief(text: string): string {
  try {
    const d = (JSON.parse(text) as { data?: Record<string, unknown> }).data;
    if (!d || !Array.isArray(d["messages"])) return `${text.length} 字`;
    const rows = (d["messages"] as { who?: string; proposal?: unknown }[]).map((m) => (m.proposal ? "案" : m.who));
    return `行=[${rows.join(",")}] 作業中=${Boolean(d["running_job_id"] || d["work"])}`;
  } catch {
    return `読めない体 ${text.length} 字`;
  }
}

export interface TalkProbe {
  /** 落ちた時だけ .md に書く */
  save: (info: TestInfo) => Promise<void>;
}

/** 頁を開く前に付ける */
export async function probeTalk(page: Page): Promise<TalkProbe> {
  const t0 = Date.now();
  const lines: string[] = [];
  const add = (s: string): void => void lines.push(`${String(Date.now() - t0).padStart(6)} ms  ${s}`);
  const pathOf = (u: string): string => new URL(u).pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) => id.slice(-6));
  page.on("request", (r) => {
    if (TALK.test(r.url())) add(`網 → ${r.method()} ${pathOf(r.url())}`);
  });
  page.on("requestfailed", (r) => {
    if (TALK.test(r.url())) add(`網 ✕ ${r.method()} ${pathOf(r.url())} ${r.failure()?.errorText ?? ""}`);
  });
  page.on("response", (r) => {
    if (!TALK.test(r.url())) return;
    const head = `網 ← ${r.status()} ${r.request().method()} ${pathOf(r.url())}`;
    r.text().then(
      (b) => add(`${head} ${brief(b)}`),
      () => add(`${head} 体は読めない`),
    );
  });
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) add(`道 ${pathOf(f.url())}${new URL(f.url()).search}`);
  });
  page.on("pageerror", (e) => add(`画面の誤り ${e.message}`));
  await page.exposeFunction(BINDING, (kind: string, text: string) => add(kind === "体" ? `頁 ← ${brief(text)}` : text));
  await page.addInitScript(
    ({ name, talk }) => {
      const tell = (kind: string, text: string) =>
        void (window as unknown as Record<string, (k: string, t: string) => Promise<void>>)[name]?.(kind, text);
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const res = await real(input, init);
        const get = (init?.method ?? "GET") === "GET";
        if (get && new RegExp(talk).test(url) && !url.endsWith("/stream"))
          void res
            .clone()
            .text()
            .then((b) => tell("体", b));
        return res;
      };
      document.addEventListener("visibilitychange", () => tell("字", `頁 ${document.visibilityState}`));
    },
    { name: BINDING, talk: TALK.source },
  );
  return {
    save: async (info) => {
      if (info.status === info.expectedStatus) return;
      const now = await page
        .evaluate(() => ({ seen: document.visibilityState, text: document.body.innerText }))
        .catch((e: unknown) => ({ seen: "読めない", text: String(e) }));
      const body = [
        `# 会話の記録：${info.title}`,
        `見え方：${now.seen}・道：${pathOf(page.url())}`,
        "```",
        ...lines,
        "```",
      ];
      writeFileSync(info.outputPath("talk-probe.md"), [...body, "## 画面の字", "```", now.text, "```", ""].join("\n"));
      await page.screenshot({ path: info.outputPath("talk-probe.png") }).catch(() => undefined);
    },
  };
}
