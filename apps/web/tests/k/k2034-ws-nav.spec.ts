// K-2034「管理の中のメニューに「AI の動かし方」「退会する」を足し、2 つの頁を同じ枠に入れる」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下見の管理の枠（/dev/mock/v2/v2-llm-routes・v2-account-close の第 2 ナビ）。支払い方法の行はまだ無い（お金の決めが先）。
//   行 ID は 11_tickets/K-2034.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { openAt } from "./f10-kit";
import { BASE, SEC, mock } from "./k2024-kit";

const NAV = 'aside[aria-label="ワークスペースの管理の中"]';
const ROWS = ["メンバー", "チケットの設定", "記録", "つないだ AI", "設定", "会社モデル", "AI の動かし方", "退会する"];
const sub = (page: Page) => page.locator(NAV);
const NONE = {
  status: "none",
  requested_at: null,
  erase_at: null,
  days_left: null,
  grace_days: 30,
  requested_by: null,
};
const closure = (page: Page, status = 200) =>
  page.route(/\/api\/v1\/workspace\/closure(\?.*)?$/, (r) =>
    r.fulfill(
      status === 200
        ? {
            json: {
              data: {
                workspace: { id: "0193c5a0-0000-7000-8000-00000000f001", name: "ENGINE BASE" },
                closure: NONE,
                legacy_deletion: false,
                erased: [],
                kept: [],
                holds: [],
              },
            },
          }
        : { status, json: { error: "forbidden", code: "FORBIDDEN" } },
    ),
  );

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

test("K2034-UI-010 /settings/llm：会社の帯・8 行のメニュー（会社モデルは K-2048 が足した）・「AI の動かし方」がいまの場所。頁の題は 1 つ", async ({
  page,
}) => {
  await mock(page, BASE);
  await openAt(page, owner.token, "/settings/llm");
  await expect(sub(page).locator(".k-me-sub-t")).toHaveText(ROWS);
  await expect(sub(page).getByRole("link", { name: "AI の動かし方", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(sub(page).locator('[aria-disabled="true"]')).toHaveCount(0);
  await expect(page.locator(".k-inv-ws")).toHaveCount(1);
  await expect(page.locator(SEC).getByRole("heading", { level: 1 })).toHaveText("AI の動かし方");
});

test("K2034-UI-011 メニューから「退会する」へ行け、同じ枠のまま、いまの場所が替わる", async ({ page }) => {
  await mock(page, BASE);
  await closure(page);
  await openAt(page, owner.token, "/settings/llm");
  await sub(page).getByRole("link", { name: "退会する", exact: true }).click();
  await expectArrived(page, /\/settings\/close$/);
  await expect(page.getByRole("heading", { level: 1, name: "退会する", exact: true })).toBeVisible();
  await expect(sub(page).locator(".k-me-sub-t")).toHaveText(ROWS);
  await expect(sub(page).getByRole("link", { name: "退会する", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".k-inv-ws")).toHaveCount(1);
});

test("K2034-UI-012 見る権限が無い答え（403）の時は、管理の中のメニューを出さない", async ({ page }) => {
  await closure(page, 403);
  await openAt(page, owner.token, "/settings/close");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(sub(page)).toHaveCount(0);
});
