// K-2057「メンバーの使った量」の画面の試験（実 Chrome）。メンバーの 1 人の画面の「詳しく」→ 小窓。口は網の手前で差し替える（f10-kit.ts）。
//   行 ID（K2057-UI-02x）は 11_tickets/K-2057.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { ID, WS_NAME, mockApi, openAt, overflowX } from "./f10-kit";

const PATH = `/members/${ID.suzuki}`;
const inMin = (min: number, now: number) => new Date(now + min * 60_000).toISOString();
const clone = (usage?: Record<string, unknown>) => ({
  clone: { pc: "ok", pc_days_away: null, device: "MacBook Air", ...(usage ? { usage } : {}) },
});
const usage = (now = Date.now()) => ({
  five_hour: { percent: 64, resets_at: inMin(90, now), observed_at: inMin(-3, now) },
  week: { percent: 41, resets_at: inMin(60 * 24 * 3, now), observed_at: inMin(-3, now) },
});
const card = (p: Page) => p.getByRole("region", { name: "分身", exact: true });
const more = (p: Page) => card(p).getByRole("button", { name: "詳しく", exact: true });
const dialog = (p: Page) => p.getByRole("dialog", { name: "鈴木さんの使った量", exact: true });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

test("K2057-UI-020 値が在る人：行に「5 時間の枠は いま 64%」。「詳しく」を押すと小窓に 2 つの枠の % と帯と、最後に届いた時が出る。閉じると元の画面に戻り、書く口は 1 つも呼ばない", async ({
  page,
}) => {
  const mk = await mockApi(page, { detail: clone(usage()) });
  await openAt(page, owner.token, PATH);
  await expect(card(page)).toContainText("5 時間の枠は いま 64%");
  await more(page).click();
  await expect(dialog(page)).toContainText(/最後に届いた値 ・ \d{2}\/\d{2} \d{2}:\d{2}/);
  await expect(dialog(page).getByRole("progressbar", { name: "5 時間の枠 64%", exact: true })).toHaveAttribute(
    "value",
    "64",
  );
  await expect(dialog(page).getByRole("progressbar", { name: "週の枠 41%", exact: true })).toBeVisible();
  await dialog(page).getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(more(page)).toBeVisible();
  expect(mk.calls.filter((c) => c.op !== "getMember")).toEqual([]);
});

test("K2057-UI-021 まだ届いていない人：行は「まだ届いていません」で「詳しく」は押せる。小窓に届いていないと書き、数も帯も出さない", async ({
  page,
}) => {
  await mockApi(page, { detail: clone() });
  await openAt(page, owner.token, PATH);
  await expect(card(page)).toContainText("まだ届いていません");
  await expect(more(page)).not.toHaveAttribute("aria-disabled", "true");
  await more(page).click();
  await expect(dialog(page)).toContainText("この人の PC から、使った量はまだ届いていません");
  await expect(dialog(page).getByRole("progressbar")).toHaveCount(0);
  await expect(dialog(page)).not.toContainText("%");
});

test("K2057-UI-022 幅 320・375・430：小窓を開いても横にはみ出さず、小窓の中の箱も画面の中に収まる", async ({
  page,
}) => {
  await mockApi(page, { detail: clone(usage()) });
  for (const w of [320, 375, 430]) {
    await openAt(page, owner.token, PATH, w);
    await more(page).click();
    // 小窓は開く動きがあるので、落ち着いた形になるまで測り直す
    await expect(async () => {
      const b = (await dialog(page).getByRole("region", { name: "使った量", exact: true }).boundingBox())!;
      expect(b.x, `幅 ${w}`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `幅 ${w}`).toBeLessThanOrEqual(w);
      expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
    }).toPass({ timeout: 10_000 });
  }
});
