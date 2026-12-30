// K-2064「準備中」の洗い出しの直しのうち、見る権限が無い画面（E-PAGE-002）の一手の画面の試験。
//   行 ID は 11_tickets/K-2064.md の表と 1 対 1。「マネージャーに頼む」は頼む口がまだ無いので押せない形と訳、「戻る」は行き先つきのリンク。
//   前は、押せる見た目で何も起きない・押すと前の頁へ戻る・字だけ「マネージャーに頼む」のリンクで別の頁へ行く、の 3 通りがあった。
//   ログイン・外枠は本物。役（/api/auth-ext/me）と請求書の口だけを網の手前で差し替える。固定の待ちは使わない
import { expect, test, type Page, type Route } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

async function expectNoAccess(page: Page, path: string): Promise<void> {
  await loginAs(page, owner.token);
  await page.goto(path);
  const box = page.locator('.k-state[data-state="error"][data-code="E-PAGE-002"]');
  await expect(box).toBeVisible();
  const ask = box.getByRole("button", { name: "マネージャーに頼む", exact: true });
  await expectDisabled(ask);
  await expect(ask).toHaveAttribute("title", "ここから頼む仕組みはまだありません");
  await expect(box.getByRole("link", { name: "マネージャーに頼む", exact: true })).toHaveCount(0);
  await expect(box.getByRole("link", { name: "戻る", exact: true })).toHaveAttribute("href", "/tickets");
}

for (const path of ["/members", "/workspace/ai"])
  test(`K2064-UI-131 担当者の役で ${path} を直に開く：「マネージャーに頼む」は押せない形と訳・「戻る」はチケットへのリンク`, async ({
    page,
  }) => {
    await page.route(/\/api\/auth-ext\/me(\?|$)/, (r) =>
      json(r, 200, {
        data: { member_id: "m", tenant_id: "w", display_name: "鈴木", role_id: "staff", scope_id: null },
      }),
    );
    await expectNoAccess(page, path);
  });

test("K2064-UI-132 請求書の口が 403：「マネージャーに頼む」は押せない形と訳（別の頁へ行くリンクにしない）・「戻る」はチケットへのリンク", async ({
  page,
}) => {
  await page.route(/\/api\/v1\/workspace\/billing(\?|$)/, (r) =>
    json(r, 403, { error: { code: "FORBIDDEN", message: "forbidden" } }),
  );
  await expectNoAccess(page, "/billing");
});
