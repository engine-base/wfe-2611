// K-1954「人が止めた後の白い箱の［自分で直す］を押せるようにする」の画面の試験（実 Chrome）。Kaname の中のチケット DEV-84。
//   前は押せない置き物だった。理由ごとの帯（K-486）と同じ手：確認の小窓 → takeoverActionRun（体は空）→ 読み直し。押せるのは担当者本人だけ。
//   口は網の手前で差し替える（stopped-mock.ts の mockStopped）。固定の時間の待ちは使わない。name は { exact: true }
import { expect, test, type Page } from "@playwright/test";
import { openTicketSettled } from "../features/F5/approve-complete.harness";
import { RUN_ID, delegateSec, errReply, mockStopped, run, takeoverDialog, type StopOptions } from "./stopped-mock";

const TAKEOVER = "自分で直す";
const BY_HAND = "高本が止めました";
const TITLE = "高本のAI を止めました";
const humanStopped = (o: Parameters<typeof run>[0] = {}) => [run({ stopped_reason: BY_HAND, ...o })];
const box = (page: Page) => delegateSec(page).locator(".k-band").filter({ hasText: TITLE });
const fix = (page: Page) => box(page).getByRole("button", { name: TAKEOVER, exact: true });
async function open(page: Page, o: StopOptions = {}) {
  const s = await mockStopped(page, o);
  await openTicketSettled(page);
  return s;
}

test("K1954-UI-001 担当者本人：人が止めた後の白い箱「高本のAI を止めました」の［自分で直す］は押せる形（aria-disabled でない）。押すと確認の小窓が開き、開いた時点で口は 0 回。「やめる」で閉じて口は 0 回のまま", async ({
  page,
}) => {
  const s = await open(page, { runs: humanStopped() });
  await expect(box(page)).toBeVisible();
  await expect(box(page).getByRole("alert")).toHaveCount(0);
  await expect(fix(page)).not.toHaveAttribute("aria-disabled", "true");
  await fix(page).click();
  await expect(takeoverDialog(page)).toBeVisible();
  await expect(takeoverDialog(page)).toContainText("高本のAI の仕事を外して");
  await takeoverDialog(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(takeoverDialog(page)).toHaveCount(0);
  expect(s.takeovers).toEqual([]);
});

test("K1954-UI-002 担当者本人が確認する：口に 1 回（その実行の id・体は空）。小窓が閉じ、お知らせ「自分で進めることにしました」が出て、白い箱「高本のAI を止めました」は消える", async ({
  page,
}) => {
  const s = await open(page, { runs: humanStopped() });
  await fix(page).click();
  await takeoverDialog(page).getByRole("button", { name: TAKEOVER, exact: true }).click();
  await expect.poll(() => s.takeovers.length).toBe(1);
  await expect.poll(() => s.takeovers[0]?.id).toBe(RUN_ID);
  await expect.poll(() => s.takeovers[0]?.body ?? {}).toEqual({});
  await expect(takeoverDialog(page)).toHaveCount(0);
  await expect(page.getByText("自分で進めることにしました")).toBeVisible();
  await expect(box(page)).toHaveCount(0);
});

for (const viewer of ["other", "viewer"] as const)
  test(`K1954-UI-003 担当者でない人（${viewer}）：［自分で直す］は押せない形（aria-disabled・Tab で止まらない・title「押せるのは担当者の高本さんだけです」）。押しても小窓は開かず、口は 0 回`, async ({
    page,
  }) => {
    const s = await open(page, { runs: humanStopped(), viewer });
    await expect(fix(page)).toHaveAttribute("aria-disabled", "true");
    await expect(fix(page)).toHaveAttribute("tabindex", "-1");
    await expect(fix(page)).toHaveAttribute("title", "押せるのは担当者の高本さんだけです");
    await fix(page).click({ force: true });
    await expect(takeoverDialog(page)).toHaveCount(0);
    expect(s.takeovers).toEqual([]);
  });

test("K1954-UI-004 口が断る（403・E-STP-001）・落ちている（500）：小窓の上の赤い箱に文を出して閉じない（もう一度押せる）。やめるで閉じると白い箱は残る", async ({
  page,
}) => {
  const s = await open(page, { runs: humanStopped() });
  for (const reply of [errReply(403, "E-STP-001"), { status: 500, body: { error: "internal", code: "INTERNAL" } }]) {
    s.on.takeover = () => reply;
    await fix(page).click();
    const go = takeoverDialog(page).getByRole("button", { name: TAKEOVER, exact: true });
    await go.click();
    await expect(takeoverDialog(page).locator(".k-band-notice")).toBeVisible();
    await expect(go).toBeEnabled();
    await takeoverDialog(page).getByRole("button", { name: "やめる", exact: true }).click();
    await expect(takeoverDialog(page)).toHaveCount(0);
    await expect(box(page)).toBeVisible();
  }
  await expect.poll(() => s.takeovers.length).toBe(2);
});

test("K1954-UI-005 引き取れない実行（承認の後の実行が人に止められた）：［自分で直す］は前からの押せない形のまま（口は呼べない）", async ({
  page,
}) => {
  const s = await open(page, { runs: humanStopped({ phase: "execute" }) });
  const any = delegateSec(page).getByRole("button", { name: TAKEOVER, exact: true });
  if ((await any.count()) > 0) {
    await expect(any.first()).toHaveAttribute("aria-disabled", "true");
    await any.first().click({ force: true });
  }
  await expect(takeoverDialog(page)).toHaveCount(0);
  expect(s.takeovers).toEqual([]);
});
