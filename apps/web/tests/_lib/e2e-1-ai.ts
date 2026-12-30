// K-2068 の端から端の試験の道具（受け持ち e2e-1・AI と話す筋）。答えを返す PC だけは CI 用の代わり（_lib/test-pc.ts・決まった答え）：
//   本物の接続の口・仕事を取る口・道具の口・返事を写す口・終わりの口を、本物の Bridge と同じ頭で 1 回ずつ呼ぶ。画面の答えは差し替えない
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page } from "@playwright/test";
import { API, uniq } from "./api";
import { expectArrived } from "./arrive";
import { dock, dockClose } from "./dock";
import { button, enterTicket, press, type Hand } from "./e2e-1";
import { CREATE_TICKET_RE, answered, jstDay, makeBtn, specsOf, typeDue } from "./f4-flow";
import { workOf, type Job, type PcWork } from "./f5-flow";
import { expectDisabled } from "./hydrated";
import type { Newcomer } from "./newcomer";
import { pairedPc } from "./prep";
import type { TestPc } from "./test-pc";

type Body = Record<string, unknown>;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const bridgeUa = (): string =>
  (createRequire(join(ROOT, "apps/bridge/src/main.ts"))("./pairing.ts") as { BRIDGE_UA: string }).BRIDGE_UA;
const PC_IP = `10.73.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;

/** つないだ PC（CI 用の代わり）と、その PC の仕事の手 */
export interface AiPc {
  pc: TestPc;
  w: PcWork;
  session: string;
}
export async function aiPc(page: Page, me: Newcomer): Promise<AiPc> {
  const pc = await pairedPc(page, me.token, "端から端の試験の PC");
  return { pc, w: workOf(pc), session: randomUUID() };
}
async function pcPost(pc: TestPc, path: string, body: Body, extra: Record<string, string> = {}): Promise<number> {
  const r = await fetch(`${API}/api/v1/bridge/jobs${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-bridge-session": pc.token() ?? "",
      "user-agent": bridgeUa(),
      "x-forwarded-for": PC_IP,
      ...extra,
    },
    body: JSON.stringify(body),
  });
  await r.text();
  return r.status;
}
/** 仕事が届くまで取りに行く（本物の Bridge の輪と同じ。時間では決めない） */
export async function takeSoon(a: AiPc, what: string): Promise<Job> {
  let job: Job | null = null;
  await expect.poll(async () => (job ??= await a.w.take()), what).not.toBeNull();
  return job!;
}
export interface Proposal {
  title?: string;
  body?: string;
  checks?: string[];
}
/** 話した言葉の仕事を取り、（在れば案を出し）返事を会話に写して終える */
export async function replyTo(a: AiPc, said: string, reply: string, proposal?: Proposal): Promise<void> {
  const job = await takeSoon(a, "話した言葉が自分の PC の仕事になる");
  expect(job.kind).toBe("chat");
  expect(job.prompt, "話した言葉が仕事に入る").toContain(said);
  if (proposal) {
    const key = { "x-kaname-tool-token": job.tool_token ?? "" };
    const status = await pcPost(a.pc, `/${job.job_id}/tools/draft_propose`, { input: { ...proposal } }, key);
    expect(status, "案の道具が受ける").toBe(201);
  }
  const entries = [{ uuid: randomUUID(), text: reply }];
  expect(await pcPost(a.pc, `/${job.job_id}/conversation-entries`, { entries }), "返事を写す口が受ける").toBe(201);
  const end = await a.w.finish(job.job_id, { state: "done", result: reply, agent_session_id: a.session });
  expect(end.status, "終わりの口が受ける").toBe(201);
}

// ---------------------------------------------------------------- 作る画面の会話
const DRAFT_SAY_RE = /^\/api\/v1\/ticket_draft_conversations\/[^/]+\/messages$/;
const ADOPT_RE = /^\/api\/v1\/ticket_draft_conversations\/[^/]+\/adopt$/;
export const chat = (page: Page): Locator => page.getByRole("region", { name: "AI との会話", exact: true });
export const chatBox = (page: Page): Locator => chat(page).getByRole("textbox", { name: /AI に話す$/ });
/** 書く欄の字を送る */
export async function sendDraft(h: Hand): Promise<void> {
  const sent = answered(h.page, "POST", DRAFT_SAY_RE);
  await press(h, button(chat(h.page), "送る"));
  expect((await sent).status(), "言う口が受ける").toBe(201);
}
/** AI の案を全部使い、担当者（本人）と期限を入れて作る。作ったチケットの id を返す */
export async function useAndCreate(h: Hand, me: Newcomer, p: Required<Proposal>): Promise<string> {
  const { page } = h;
  const card = chat(page).getByRole("article", { name: "AI の案", exact: true });
  await expect(card).toHaveCount(1);
  await press(h, button(card, "全部使う"));
  await expect(card).toContainText("全部の欄に入りました");
  if (h.phone) {
    // スマホの会話は画面いっぱいに出るので、閉じて欄に戻る
    await press(h, dockClose(page));
    await expect(dock(page)).toBeHidden();
  }
  await expect(page.getByRole("textbox", { name: /^題名/ })).toHaveValue(p.title);
  await expect(page.getByRole("textbox", { name: /^本文/ })).toContainText(p.body);
  const checks = page.getByRole("group", { name: "確認項目の欄", exact: true });
  for (const c of p.checks) await expect(checks).toContainText(c);
  await page.getByRole("combobox", { name: "担当者", exact: true }).click();
  await page.getByRole("option").filter({ hasText: me.name }).click();
  await typeDue(page, jstDay(3));
  const made = answered(page, "POST", CREATE_TICKET_RE);
  const adopted = answered(page, "POST", ADOPT_RE);
  await press(h, makeBtn(page));
  expect((await made).status(), "作る口が受ける").toBe(201);
  expect((await adopted).status(), "会話をチケットへ移す口が受ける").toBe(201);
  await expectArrived(page, /\/tickets\/[0-9a-f-]{36}\?ai=1$/, { message: "作ったチケットへ移る" });
  const id = new URL(page.url()).pathname.split("/").pop()!;
  expect((await specsOf(id)).map((s) => s.title)).toEqual(p.checks);
  return id;
}

// ---------------------------------------------------------------- P-03 0 件から AI と話して作る
async function talkFromEmpty(h: Hand): Promise<void> {
  const { page } = h;
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 2, name: "まだチケットはありません", exact: true })).toBeVisible();
  await press(h, button(page, "分身と話して作る"));
  await expectArrived(page, (u) => u.searchParams.get("how") === "ai", { message: "会話つきで作る画面が開く" });
  await expect(chat(page)).toBeVisible();
}
/** PC の無い人：書く欄は書けず、［PC をつなぐ］で PC の設定に着く。PC では、つなぐ小窓が先に開く（スマホは Bridge を入れられないので開かない・K-373） */
export async function connectFromCreate(h: Hand): Promise<void> {
  const { page } = h;
  await talkFromEmpty(h);
  await expect(chat(page)).toContainText("PC がまだつながっていません");
  await expectDisabled(chatBox(page));
  await press(h, chat(page).getByRole("link", { name: "PC をつなぐ（3 分）", exact: true }));
  await expectArrived(page, (u) => u.pathname === "/setup/bridge", { message: "PC の設定に着く" });
  const connect = page.getByRole("dialog", { name: "PC をつなぐ", exact: true });
  if (!h.phone) {
    await expect(connect).toBeVisible();
    await press(h, button(connect, "あとで"));
  }
  await expect(page.getByRole("heading", { level: 1, name: "PC と使った量", exact: true })).toBeVisible();
  await expect(connect).toHaveCount(0);
}
export async function talkFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const a = await aiPc(page, me);
  try {
    const p = {
      title: `作業報告書を送る ${uniq()}`,
      body: "先月と同じ形で作って、先方に送ります。",
      checks: ["作業時間の合計が合っている", "宛名が合っている"],
    };
    await talkFromEmpty(h);
    const said = "今月の作業報告書を送りたい";
    await a.pc.beat();
    await chatBox(page).fill(said);
    await sendDraft(h);
    await replyTo(a, said, "案を作りました。欄に入れる物を選んでください。", p);
    const id = await useAndCreate(h, me, p);
    expect((await page.goto("/tickets?view=all"))?.status()).toBe(200);
    const link = page.locator("#k-main").getByRole("link", { name: p.title, exact: true }).first();
    await enterTicket(h, link, id, p.title);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: p.title, exact: true })).toBeVisible();
    await expect(page.locator(".k-detail-doc")).toContainText(p.body);
  } finally {
    await a.pc.close();
  }
}
