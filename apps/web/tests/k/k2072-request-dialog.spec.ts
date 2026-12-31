// K-2072：届いた依頼の小窓は、同じ依頼の住所へ移る間に開いても閉じない。
//   /requests は先頭の依頼を右に出してあり、その行を押すと /requests/:id へ移る。移りの答えが遅いと（staging で 0.5 秒ほど）、その間に小窓を開ける。
//   前は道が替わった時に小窓を必ず閉じていたので、同じ依頼なのに小窓と書きかけが消えた（staging の回 52877411391 の K922-STG-01）。
//   移りの答えを止めている間に小窓を開き、通した後も残る事を見る。別の依頼へ移れば閉じる事は K2046-UI-004 と、ここの後半が見る。
//   ログイン・外枠は本物。届いた依頼と人の一覧の口だけを網の手前で差し替える
import { expect, test, type Page, type Route } from "@playwright/test";
import { loginAs } from "../_lib/api";
import { ok, person, type Reply } from "./credentials-mock";
import { shellReply } from "./shell-answer";

const requestOf = (n: number, title: string) => ({
  id: `0193c5a0-0000-7000-8000-0000000f720${n}`,
  title,
  from_name: "鈴木 健太 様",
  group_name: "セイコー株式会社（ゲスト）",
  route_name: "営業",
  created_at: "2026-11-23T01:20:00Z",
  state: "new",
});
const FIRST = requestOf(1, "12 月分の作業報告書もほしい");
const SECOND = requestOf(2, "管理画面に検索の絞り込みを足したい");
const ITEMS = [FIRST, SECOND];
const GROUP = { id: "g-eg", name: "営業", ticket_prefix: "EG", writable: true, open_count: 0 };
const MEMBERS = [{ id: "m-sato", display_name: "佐藤 花子", kind_id: "human" }];
const send = (route: Route, r: Reply): Promise<void> =>
  route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });

async function open(page: Page): Promise<void> {
  const u = await person();
  await loginAs(page, u.token);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, (route, req) => {
    const p = new URL(req.url()).pathname;
    if (p === "/api/v1/members") return send(route, { status: 200, body: { data: MEMBERS, meta: { limit: 200 } } });
    if (p === "/api/v1/shell") return send(route, shellReply({ groups: [GROUP] }) as Reply);
    if (p === "/api/v1/client_requests") return send(route, ok({ items: ITEMS, counts: { live: ITEMS.length } }));
    const one = ITEMS.find((r) => p === `/api/v1/client_requests/${r.id}`);
    if (!one) return send(route, ok([]));
    return send(
      route,
      ok({
        request: { ...one, body: `${one.title} の本文` },
        messages: [],
        routes: [{ id: GROUP.id, name: GROUP.name }],
        can_act: true,
        pc_connected: false,
        ticket_draft: null,
        reply_draft: null,
      }),
    );
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/requests"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: FIRST.title, exact: true })).toBeVisible();
}

/** その依頼の住所へ移る答えを、let() を呼ぶまで止める。asked は移りが始まった印 */
async function holdMove(page: Page, id: string): Promise<{ asked: () => number; let: () => void }> {
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => {
    release = done;
  });
  let asked = 0;
  await page.route(
    (u) => u.pathname === `/requests/${id}`,
    async (route) => {
      asked += 1;
      await gate;
      await route.continue();
    },
  );
  return { asked: () => asked, let: release };
}

const row = (page: Page, title: string) =>
  page.getByRole("complementary", { name: "届いた依頼", exact: true }).getByRole("link", { name: new RegExp(title) });
const inMain = (page: Page, name: string) => page.locator("#k-main").getByRole("button", { name, exact: true });
const pathOf = (page: Page): string => new URL(page.url()).pathname;

/** 先頭の行を押し、移りの答えを待つ間に小窓を開いて書き、移り終えても小窓と書いた字が残る */
async function keepsWhileMoving(page: Page, button: string, dialog: string, field: string): Promise<void> {
  await open(page);
  const move = await holdMove(page, FIRST.id);
  await row(page, FIRST.title).click();
  await expect.poll(move.asked, "移りが始まった").toBeGreaterThan(0);
  await inMain(page, button).click();
  const box = page.getByRole("dialog", { name: dialog, exact: true });
  await box.getByRole("textbox", { name: field, exact: true }).fill("書きかけの字");
  expect(pathOf(page), "まだ移り終えていない").toBe("/requests");
  move.let();
  await expect.poll(() => pathOf(page), "移り終えた").toBe(`/requests/${FIRST.id}`);
  await expect(box, "同じ依頼の小窓は残る").toBeVisible();
  await expect(box.getByRole("textbox", { name: field, exact: true }), "書いた字も残る").toHaveValue("書きかけの字");
}

test("K2072-UI-005 届いた依頼：先頭の行を押して移る間に「チケットを作る」を開いても、移り終えた後に小窓と書いた字が残り、担当を選べる", async ({
  page,
}) => {
  await keepsWhileMoving(page, "チケットを作る", "チケットを作る", "題");
  const owner = page
    .getByRole("dialog", { name: "チケットを作る", exact: true })
    .getByRole("combobox", { name: "担当", exact: true });
  await owner.click();
  await page.getByRole("option", { name: "佐藤 花子", exact: true }).click();
  await expect(owner).toContainText("佐藤 花子");
});

test("K2072-UI-006 届いた依頼：断る小窓も、同じ依頼へ移る間に開けば残る。別の依頼へ移る間に開いた小窓は、移ると閉じる", async ({
  page,
}) => {
  await keepsWhileMoving(page, "断る（理由を返す）", "この依頼を断る", "先方に返す理由");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const move = await holdMove(page, SECOND.id);
  await row(page, SECOND.title).click();
  await expect.poll(move.asked, "移りが始まった").toBeGreaterThan(0);
  await inMain(page, "断る（理由を返す）").click();
  await expect(page.getByRole("dialog", { name: "この依頼を断る", exact: true })).toBeVisible();
  move.let();
  await expect(page.getByRole("heading", { level: 1, name: SECOND.title, exact: true })).toBeVisible();
  await expect(page.getByRole("dialog"), "前の依頼の小窓は残らない").toHaveCount(0);
});
