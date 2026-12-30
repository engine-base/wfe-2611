// K-2064「準備中」の洗い出しの直しのうち、メンバーの画面のゲストのタブ（招待中の行の「送り直す」「取り消す」・役割の字）の画面の試験。
//   行 ID は 11_tickets/K-2064.md の表と 1 対 1。ログイン・外枠・役は本物。メンバーの口・ゲストのグループの口・送り直す・取り消すだけを網の手前で差し替える。
//   断りの字の出し分け（1 日 1 回・別のタブで替わった招待）は同じ関数（use-invite-rows.ts）を K-809 の試験が見る。固定の待ちは使わない
import { expect, test, type Page, type Route } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { overflowX } from "./kit";

const INVITE = "0193c5a0-0000-7000-8000-00000000b064";
const MAIL = "tamura@seiko.example";
const SEIKO = "セイコー株式会社（ゲスト）";
const SCOPE = { id: "0193c5a0-0000-7000-8000-00000000e001", name: "営業" };

interface Mk {
  invitations: { id: string; email: string; left_days: number }[];
  guestReads: number;
  /** 送り直す・取り消すの口に届いた「メソッド 道」 */
  calls: string[];
}
const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function mockApi(page: Page): Promise<Mk> {
  const mk: Mk = { invitations: [{ id: INVITE, email: MAIL, left_days: 2 }], guestReads: 0, calls: [] };
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\/workspace\/members(\?|$)/, (r) =>
    json(r, 200, { data: { groups: [{ ...SCOPE, code: "EG", members: [] }], invitations: [], alerts: [], count: 0 } }),
  );
  await page.route(/\/api\/v1\/guest-groups(\?|$)/, (r) => {
    mk.guestReads++;
    const guests = [{ id: "g1", name: "山田 花子", email: "yamada@seiko.example", suspended: false }];
    const group = { id: "gg1", name: SEIKO, request_scope: SCOPE, guests, invitations: mk.invitations };
    return json(r, 200, { data: { groups: [group] } });
  });
  await page.route(/\/api\/v1\/invitations\/[^/]+(\/resend)?$/, (r, req) => {
    mk.calls.push(`${req.method()} ${new URL(req.url()).pathname}`);
    if (req.method() === "DELETE") {
      mk.invitations = [];
      return json(r, 200, { data: { id: INVITE, revoked_at: "2026-12-30T00:00:00Z" } });
    }
    mk.invitations = mk.invitations.map((v) => ({ ...v, left_days: 7 }));
    return json(r, 200, { data: { id: INVITE, email: MAIL, expires_at: "2027-01-06T00:00:00Z", mail: "sent" } });
  });
  return mk;
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});
async function openGuests(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await loginAs(page, owner.token);
  await page.goto("/members?tab=guests");
  await expect(row(page, MAIL)).toBeVisible();
}
const row = (page: Page, text: string) => page.locator(".k-inv-row").filter({ hasText: text });
const btn = (page: Page, name: string) => row(page, MAIL).getByRole("button", { name, exact: true });

test("K2064-UI-111 招待中のゲストの「送り直す」：口を 1 回呼び、上に「… に招待を送り直しました」・行は「送り直しました ・ あと 7 日」・ゲストの並びを読み直す", async ({
  page,
}) => {
  const mk = await mockApi(page);
  await openGuests(page);
  await expect(row(page, MAIL)).toContainText("招待中 ・ あと 2 日");
  const reads = mk.guestReads;
  await btn(page, "送り直す").click();
  await expect(
    page.locator(".k-callout").filter({ hasText: `${MAIL} に招待を送り直しました。7 日のあいだ入れます` }),
  ).toBeVisible();
  await expect(row(page, MAIL).getByRole("status")).toHaveText("送り直しました ・ あと 7 日");
  await expect.poll(() => mk.calls).toEqual([`POST /api/v1/invitations/${INVITE}/resend`]);
  await expect.poll(() => mk.guestReads).toBeGreaterThan(reads);
});

test("K2064-UI-112 招待中のゲストの「取り消す」：確かめの小窓を通してから口を 1 回呼び、行が消える。「やめる」では呼ばない", async ({
  page,
}) => {
  const mk = await mockApi(page);
  await openGuests(page);
  const box = page.getByRole("alertdialog", { name: "招待を取り消しますか", exact: true });
  await btn(page, "取り消す").click();
  await expect(box).toContainText(MAIL);
  await box.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(box).toHaveCount(0);
  expect(mk.calls).toEqual([]);
  await btn(page, "取り消す").click();
  await box.getByRole("button", { name: "招待を取り消す", exact: true }).click();
  await expect(row(page, MAIL)).toHaveCount(0);
  await expect.poll(() => mk.calls).toEqual([`DELETE /api/v1/invitations/${INVITE}`]);
});

test("K2064-UI-113 ゲストの役割は字だけ（選ぶ形の ▾ を出さない）・「まだ使えません」が無い。幅 375 でも「送り直す」「取り消す」が見えて横溢れ 0", async ({
  page,
}) => {
  await mockApi(page);
  await openGuests(page);
  await expect(row(page, "山田 花子").getByText("ゲスト", { exact: true })).toBeVisible();
  const body = page.locator('section[aria-labelledby="members-title"]');
  await expect(body).not.toContainText("▾");
  await expect(body.getByTitle("まだ使えません")).toHaveCount(0);
  await openGuests(page, 375);
  for (const name of ["送り直す", "取り消す"]) await expect(btn(page, name)).toBeVisible();
  expect(await overflowX(page)).toBe(0);
});
