// K-1953「自分の設定 › AI との連携（本番の頁）と、会話の入力欄で AI を選ぶ所」の画面の試験（実 Chrome）。
//   正のモック：/dev/mock/v107-gray の v107-ai-link（K-1948・持ち主が通した下絵「PC もインストールも要らない」）。見た目の照らしは K-1948 の試験が持つ。
//   ログイン・外枠は本物。連携の口 4 本（getMyAiLinks・startChatgptLink・finishChatgptLink・removeChatgptLink）だけを網の手前で差し替える。
//   会話の画面は talk-mock.ts の mockTalk を使い、連携の状態を読む口だけを足す。固定の時間の待ちは使わない。name は { exact: true }
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { WS_NAME, openAt } from "./f10-kit";
import { C1, composer, mockTalk } from "./talk-mock";
import { openRoom } from "./room-mock";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";

type Op = "read" | "start" | "finish" | "remove";
interface Reply {
  status: number;
  body: unknown;
}
const ok = (data: unknown, status = 200): Reply => ({ status, body: { data } });
const err = (status: number, code: string): Reply => ({ status, body: { error: code.toLowerCase(), code } });
const LINKED_AT = "2026-12-27T15:00:00Z";

interface LinkMock {
  calls: { op: Op; body: Record<string, unknown> | null }[];
  count: (op: Op) => number;
  state: { available: boolean; linked: boolean };
  on: Partial<Record<Op, () => Reply>>;
}
async function mockLinks(page: Page, o: { available?: boolean; linked?: boolean } = {}): Promise<LinkMock> {
  const m: LinkMock = {
    calls: [],
    count: (op) => m.calls.filter((c) => c.op === op).length,
    state: { available: o.available ?? true, linked: o.linked ?? false },
    on: {},
  };
  const defaults: Record<Op, () => Reply> = {
    read: () =>
      ok({
        available: { chatgpt: m.state.available },
        items: m.state.linked ? [{ provider: "chatgpt", state: "linked", linked_at: LINKED_AT }] : [],
      }),
    // 発行元の画面の代わりに、許した後の戻り（code と state つき）へそのまま移す
    start: () => ok({ url: "/account/ai-link?code=code-1&state=state-1" }, 201),
    finish: () => {
      m.state.linked = true;
      return ok({ provider: "chatgpt", state: "linked", linked_at: LINKED_AT }, 201);
    },
    remove: () => {
      m.state.linked = false;
      return ok({ provider: "chatgpt", state: "unlinked" });
    },
  };
  await page.route(/\/api\/v1\/me\/ai-links(\/chatgpt(\/(start|finish))?)?$/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const method = req.method();
    const op: Op | null =
      method === "GET" && p.endsWith("/ai-links")
        ? "read"
        : method === "POST" && p.endsWith("/start")
          ? "start"
          : method === "POST" && p.endsWith("/finish")
            ? "finish"
            : method === "DELETE" && p.endsWith("/chatgpt")
              ? "remove"
              : null;
    if (!op) return route.fallback();
    m.calls.push({ op, body: method === "POST" ? ((req.postDataJSON() ?? {}) as Record<string, unknown>) : null });
    const r = (m.on[op] ?? defaults[op])();
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}

const SEC = 'section[aria-labelledby="ai-link-title"]';
const row = (page: Page, ai: "claude" | "chatgpt") => page.locator(`${SEC} li.k-pc-row[data-ai="${ai}"]`);
const linkBtn = (page: Page) => page.locator(SEC).getByRole("button", { name: "ChatGPT と連携する", exact: true });
const unlinkBtn = (page: Page) => page.locator(SEC).getByRole("button", { name: "連携を外す", exact: true });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

test("K1953-UI-001 入口：自分の設定の左メニューに「AI との連携」が在り、押すと /account/ai-link が開く。見出し「AI との連携」・今の場所の印・状態を読む口は 1 回", async ({
  page,
}) => {
  const mk = await mockLinks(page);
  await openAt(page, owner.token, "/account/ai");
  const sub = page.locator('aside[aria-label="自分の設定の中"]');
  await sub.getByRole("link", { name: "AI との連携", exact: true }).click();
  await expectArrived(page, /\/account\/ai-link$/);
  await expect(page.getByRole("heading", { level: 1, name: "AI との連携", exact: true })).toBeVisible();
  await expect(sub.getByRole("link", { name: "AI との連携", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(linkBtn(page)).toBeVisible();
  await expect.poll(() => mk.count("read")).toBe(1);
});

test("K1953-UI-002 この環境で ChatGPT が使えない（client ID が無い）：ChatGPT の行は「準備中」の札と訳で出て、押す所は出ない。Claude の行と「AI を動かす場所」は出る（K-2041）", async ({
  page,
}) => {
  await mockLinks(page, { available: false });
  await openAt(page, owner.token, "/account/ai-link");
  await expect(page.getByRole("heading", { level: 2, name: "AI を動かす場所", exact: true })).toBeVisible();
  await expect(row(page, "claude")).toHaveCount(1);
  await expect(row(page, "chatgpt")).toHaveAttribute("data-state", "soon");
  await expect(row(page, "chatgpt").getByText("準備中", { exact: true })).toBeVisible();
  await expect(
    row(page, "chatgpt").getByText("まだ使えません。OpenAI の許可が下りると、ここで連携できます", { exact: true }),
  ).toBeVisible();
  await expect(row(page, "chatgpt").getByRole("button")).toHaveCount(0);
});

test("K1953-UI-003 連携する：「ChatGPT と連携する」→ 始める口が返した URL へ移る → 戻りの code と state を戻りの口へ 1 回だけ送る → 道から code と state が消え、札が「連携済み」・「連携を外す」が出る", async ({
  page,
}) => {
  const mk = await mockLinks(page);
  await openAt(page, owner.token, "/account/ai-link");
  await expect(row(page, "chatgpt")).toHaveAttribute("data-state", "unlinked");
  await expect(row(page, "chatgpt").getByText("まだ連携していません", { exact: true })).toBeVisible();
  await linkBtn(page).click();
  await expect(unlinkBtn(page)).toBeVisible();
  await expectArrived(page, /\/account\/ai-link$/);
  await expect(row(page, "chatgpt").getByText("連携済み", { exact: true })).toBeVisible();
  await expect.poll(() => mk.count("start")).toBe(1);
  await expect
    .poll(() => mk.calls.filter((c) => c.op === "finish").map((c) => c.body))
    .toEqual([{ code: "code-1", state: "state-1" }]);
  // 読み直しても、もう一度は送らない
  await page.reload();
  await expect(unlinkBtn(page)).toBeVisible();
  await expect.poll(() => mk.count("finish")).toBe(1);
});

test("K1953-UI-004 うまくいかない戻り：戻りの口が 409 → 「確かめられませんでした」、410 → 「時間が切れました」、502 → 「届きませんでした」。許さずに戻った（error つき）は戻りの口を呼ばない。どれも「ChatGPT と連携する」は残る", async ({
  page,
}) => {
  const mk = await mockLinks(page);
  const cases: [Reply, string][] = [
    [err(409, "CONFLICT"), "ChatGPT との連携を確かめられませんでした。もう一度「ChatGPT と連携する」を押してください"],
    [err(410, "GONE"), "連携の途中で時間が切れました。もう一度「ChatGPT と連携する」を押してください"],
    [err(502, "EXTERNAL_FAILED"), "ChatGPT に届きませんでした。少し待ってから、もう一度押してください"],
  ];
  await openAt(page, owner.token, "/account/ai-link");
  for (const [reply, text] of cases) {
    mk.on.finish = () => reply;
    await page.goto("/account/ai-link?code=c&state=s");
    await expect(page.locator(SEC).getByText(text, { exact: true })).toBeVisible();
    await expectArrived(page, /\/account\/ai-link$/);
    await expect(linkBtn(page)).toBeEnabled();
  }
  await page.goto("/account/ai-link?error=access_denied&state=s");
  await expect(page.locator(SEC).getByText(cases[0]![1], { exact: true })).toBeVisible();
  await expectArrived(page, /\/account\/ai-link$/);
  // 上の 3 回のほかには、戻りの口へ送っていない
  await expect.poll(() => mk.count("finish")).toBe(cases.length);
});

test("K1953-UI-005 始められない：始める口が 409（この環境ではまだ使えない）→ 文を出し、道は変わらない。502 → 「届きませんでした」。ボタンはまた押せる", async ({
  page,
}) => {
  const mk = await mockLinks(page);
  await openAt(page, owner.token, "/account/ai-link");
  mk.on.start = () => err(409, "CONFLICT");
  await linkBtn(page).click();
  await expect(
    page.locator(SEC).getByText("この環境では、ChatGPT との連携はまだ使えません", { exact: true }),
  ).toBeVisible();
  mk.on.start = () => err(502, "EXTERNAL_FAILED");
  await linkBtn(page).click();
  await expect(
    page.locator(SEC).getByText("ChatGPT に届きませんでした。少し待ってから、もう一度押してください", { exact: true }),
  ).toBeVisible();
  await expectArrived(page, /\/account\/ai-link$/);
  await expect(linkBtn(page)).toBeEnabled();
  expect(mk.count("finish")).toBe(0);
});

test("K1953-UI-006 外す：連携済みの行の「連携を外す」→ 外す口を 1 回 → 札が「まだ連携していません」に戻り「ChatGPT と連携する」が出る。Claude の行に「連携を外す」は出ない", async ({
  page,
}) => {
  const mk = await mockLinks(page, { linked: true });
  await openAt(page, owner.token, "/account/ai-link");
  await expect(unlinkBtn(page)).toHaveCount(1);
  await expect(row(page, "claude").getByRole("button", { name: "連携を外す", exact: true })).toHaveCount(0);
  await unlinkBtn(page).click();
  await expect(linkBtn(page)).toBeVisible();
  await expect(unlinkBtn(page)).toHaveCount(0);
  await expect.poll(() => mk.count("remove")).toBe(1);
});

// ---------------------------------------------------------------- 会話の入力欄で AI を選ぶ
// K-2060：書く欄は共通の会話の部品 AiTalk。AI の選びは、どの会話でも同じ「モデル」の選びになった（名前は「モデル：Claude」・一覧は option）
const aiPick = (page: Page) => page.locator(".k-aitalk-box").getByRole("button", { name: /^モデル：/ });
const send = (page: Page) => page.locator(".k-aitalk-box").getByRole("button", { name: "送る", exact: true });

for (const [label, o] of [
  ["ChatGPT と連携していない人", { linked: false }],
  ["この環境で ChatGPT が使えない時", { available: false, linked: true }],
] as const) {
  test(`K1953-UI-007 会話：${label}は、AI を選ぶ部品が出ない。送る体は { text } だけ（今までどおり）`, async ({
    page,
  }) => {
    const t = await mockTalk(page);
    const mk = await mockLinks(page, o);
    await openRoom(page, "/ai/talk");
    await expect(composer(page)).toBeEnabled();
    await expect.poll(() => mk.count("read")).toBeGreaterThan(0);
    await expect(aiPick(page)).toHaveCount(0);
    await composer(page).fill("こんにちは");
    await send(page).click();
    await expect.poll(() => t.says.map((s) => s.body)).toEqual([{ text: "こんにちは" }]);
  });
}

test("K1953-UI-008 会話：連携済みの人にはAI の選び「Claude」が出る。ChatGPT を選んで送ると体に provider: chatgpt が付く。選んだ方は開き直しても覚えている。Claude に戻すと provider は付かない", async ({
  page,
}) => {
  const t = await mockTalk(page);
  await mockLinks(page, { linked: true });
  await openRoom(page, "/ai/talk");
  await expect(aiPick(page)).toHaveText("Claude");
  await aiPick(page).click();
  await page.getByRole("option", { name: "ChatGPT", exact: true }).click();
  await expect(aiPick(page)).toHaveText("ChatGPT");
  await composer(page).fill("要点をまとめて");
  await send(page).click();
  await expect.poll(() => t.says.map((s) => s.body)).toEqual([{ text: "要点をまとめて", provider: "chatgpt" }]);
  await expect.poll(() => t.says[0]?.id).toBe(C1);
  await page.reload();
  await expect(aiPick(page)).toHaveText("ChatGPT");
  await aiPick(page).click();
  await page.getByRole("option", { name: "Claude", exact: true }).click();
  await expect(aiPick(page)).toHaveText("Claude");
  await composer(page).fill("もう一度");
  await send(page).click();
  await expect.poll(() => t.says.at(-1)?.body).toEqual({ text: "もう一度" });
});

test("K1953-UI-009 会話：PC をつないでいない人でも、ChatGPT を選んでいれば入力欄が開いて送れる（PC の案内は出ない）。Claude に戻すと入力欄は閉じ、PC の案内が出る", async ({
  page,
}) => {
  const t = await mockTalk(page, { pc: "none" });
  await mockLinks(page, { linked: true });
  await openRoom(page, "/ai/talk");
  await expectDisabled(composer(page));
  await aiPick(page).click();
  await page.getByRole("option", { name: "ChatGPT", exact: true }).click();
  await expect(composer(page)).toBeEnabled();
  await composer(page).fill("PC なしで話す");
  await send(page).click();
  await expect.poll(() => t.says.map((s) => s.body)).toEqual([{ text: "PC なしで話す", provider: "chatgpt" }]);
  await aiPick(page).click();
  await page.getByRole("option", { name: "Claude", exact: true }).click();
  await expectDisabled(composer(page));
});

test("K1953-UI-010 下絵 v107-ai-link-unlink：連携済みの ChatGPT の行に「連携を外す」が 1 つ・Claude の行には出ない・「ChatGPT と連携する」は出ない。口は呼ばない", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto("/dev/mock/v107-gray/v107-ai-link-unlink");
  await expect(page.locator('[data-mock="v107-ai-link-unlink"]')).toBeVisible();
  await expect(row(page, "chatgpt").getByRole("button", { name: "連携を外す", exact: true })).toHaveCount(1);
  await expect(row(page, "chatgpt").getByText("連携済み", { exact: true })).toBeVisible();
  await expect(row(page, "claude").getByRole("button")).toHaveCount(0);
  await expect(linkBtn(page)).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("K2041-MK-001 下絵 v107-ai-link-soon：ChatGPT の行は「準備中」と訳で、押す所は無い。口は呼ばず、幅 320・375 で横にはみ出さない", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dev/mock/v107-gray/v107-ai-link-soon");
    await expect(row(page, "chatgpt")).toHaveAttribute("data-state", "soon");
    await expect(row(page, "chatgpt").getByText("準備中", { exact: true })).toBeVisible();
    await expect(row(page, "chatgpt").getByRole("button")).toHaveCount(0);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `幅 ${width}`).toBeLessThanOrEqual(0);
  }
  expect(calls).toEqual([]);
});
