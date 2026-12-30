// K-2069「作業中に戻した後の［自分で直す］」の画面の試験（実 Chrome・D-220.5）。入口は 2 つ（差し戻して自分で直すを選ぶ・承認待ちを止める）。
//   土台は approve-complete.harness.ts の mockApi、書く口は f5-more-kit.ts の layer に控える。固定の待ちは使わない。
//   行 ID は 11_tickets/K-2069.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import {
  A_OPEN,
  ME,
  bandOf,
  k62Band,
  mockApi,
  openTicket,
  pending,
  ticketOf,
  type Mock,
} from "../features/F5/approve-complete.harness";
import {
  DOWN,
  TICKET,
  WIDTHS,
  confirmOf,
  dialogOf,
  layer,
  msg,
  noOverflow,
  noticeOf,
  refuse,
  trailOf,
  type Writes,
} from "./f5-more-kit";

const EDIT = /^\/api\/v1\/tickets\/[^/]+\/artifacts\/edit$/;
const STOP = /^\/api\/v1\/approvals\/[^/]+\/stop$/;
const TEXT = "請求書の本文\n10/19 の追加対応 20,000 円";
const FIXED = "請求書の本文\n追加対応は無償";
const NOTE = "直した物は新しい版になり、AI の仕事はあなたが引き取った形になります";

interface Back {
  m: Mock;
  w: Writes;
  /** 今の成果物（null はまだ無い） */
  art: { text: string; version: number } | null;
}
/** 作業中のチケットの答え（担当者と最後の成果物つき）。ticketOf の答えに書き足す（土台が同じ物で実行を引くため） */
const doing = (b: Back, assignee: string) =>
  Object.assign(ticketOf({ stage: "doing", can_delegate: true }), {
    assignee: { id: assignee, display_name: assignee === ME ? "高本" : "鈴木" },
    results: { artifacts: b.art && { ...b.art, updated_at: "2026-11-15T00:00:00Z" } },
  });

async function mockBack(page: Page, o: { art?: Back["art"]; assignee?: string } = {}): Promise<Back> {
  const m = await mockApi(page, { stage: "awaiting_approval", approval: pending() });
  const b: Back = {
    m,
    w: undefined as unknown as Writes,
    art: o.art === undefined ? { text: TEXT, version: 2 } : o.art,
  };
  const back = () => {
    m.on.ticket = () => ({ status: 200, body: { data: doing(b, o.assignee ?? ME) } });
  };
  m.on.ret = () => {
    back();
    const data = { id: A_OPEN, decision: "return", decided_at: new Date().toISOString(), status_id: "returned" };
    return { status: 201, body: { data: { ...data, ticket_id: TICKET, run_id: null, pc: "live" } } };
  };
  b.w = await layer(page, (req, path) => {
    if (req.method() !== "POST") return null;
    if (STOP.test(path)) {
      back();
      const data = { id: A_OPEN, decided_at: new Date().toISOString(), status_id: "stopped", ticket_id: TICKET };
      return { status: 201, body: { data: { ...data, artifact_version: b.art?.version ?? null } } };
    }
    if (!EDIT.test(path)) return null;
    const { text, version } = req.postDataJSON() as { text: string; version: number };
    b.art = { text, version: version + 1 };
    return {
      status: 201,
      body: { data: { ticket_id: TICKET, version: version + 1, edited_at: new Date().toISOString() } },
    };
  });
  return b;
}
/** 差し戻しの小窓で「自分で直す」を選んで作業中に戻す */
async function returnToMe(page: Page): Promise<void> {
  await openTicket(page);
  await bandOf(page).getByRole("button", { name: "差し戻す", exact: true }).click();
  const d = dialogOf(page);
  await d.getByRole("textbox", { name: "差し戻す理由", exact: true }).fill("追加対応は無償なので外してください");
  await d.getByRole("radio", { name: "自分で直す（チケットは作業中に戻ります）", exact: true }).check();
  await d.locator(".k-dialog-actions").getByRole("button", { name: "差し戻す", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(k62Band(page).getByRole("heading", { name: /差し戻しました/ })).toBeVisible();
}
const act = (page: Page) => k62Band(page).getByRole("button", { name: "自分で直す", exact: true });
const box = (page: Page) => page.getByRole("region", { name: "成果物を直す", exact: true });
const text = (page: Page) => box(page).getByRole("textbox", { name: "成果物の字", exact: true });
const save = (page: Page) => box(page).getByRole("button", { name: "直して保存する", exact: true });

test("K2069-UI-030 差し戻して自分で直すを選んだ後：［自分で直す］で最後の成果物（版 2）が字の欄に入って開き、保存すると口に 1 回・体は字と元の版だけ。面が閉じ、帯の下に「高本が成果物を直しました（版 3）」。もう一度開くと直した字の版 3", async ({
  page,
}) => {
  const b = await mockBack(page);
  await returnToMe(page);
  await act(page).click();
  await expect(box(page).getByRole("heading", { name: "成果物を直す（版 2 をもとに）", exact: true })).toBeVisible();
  await expect(text(page)).toHaveValue(TEXT);
  await expect(text(page)).toBeFocused();
  await expect(box(page)).toContainText(NOTE);
  await text(page).fill(FIXED);
  await save(page).click();
  await expect
    .poll(() => b.w.of(EDIT))
    .toEqual([{ method: "POST", path: `/api/v1/tickets/${TICKET}/artifacts/edit`, body: { text: FIXED, version: 2 } }]);
  await expect(box(page)).toHaveCount(0);
  await expect(trailOf(page).filter({ hasText: "高本が成果物を直しました（版 3）" })).toHaveCount(1);
  await act(page).click();
  await expect(box(page).getByRole("heading", { name: "成果物を直す（版 3 をもとに）", exact: true })).toBeVisible();
  await expect(text(page)).toHaveValue(FIXED);
});

test("K2069-UI-031 承認待ちを止めた後の箱からも、同じ面が開いて保存できる", async ({ page }) => {
  const b = await mockBack(page);
  await openTicket(page);
  await bandOf(page).getByRole("button", { name: "止める", exact: true }).click();
  await confirmOf(page).getByRole("button", { name: "止める", exact: true }).click();
  await expect(k62Band(page).getByRole("heading", { name: "承認待ちの成果物を止めました" })).toBeVisible();
  await act(page).click();
  await text(page).fill(FIXED);
  await save(page).click();
  await expect.poll(() => b.w.of(EDIT).map((x) => x.body)).toEqual([{ text: FIXED, version: 2 }]);
  await expect(box(page)).toHaveCount(0);
});

test("K2069-UI-032 「やめる」は何も送らずに閉じ、焦点が［自分で直す］に戻る。空白だけの字では保存を押せない。答えを待つ間は 2 回押しても口は 1 回", async ({
  page,
}) => {
  const b = await mockBack(page);
  await returnToMe(page);
  await act(page).click();
  await text(page).fill(" 　\n");
  await expectDisabled(save(page));
  await box(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(box(page)).toHaveCount(0);
  await expect(act(page)).toBeFocused();
  expect(b.w.of(EDIT)).toEqual([]);
  await act(page).click();
  await expect(text(page)).toHaveValue(TEXT);
  await text(page).fill(FIXED);
  const release = b.w.hold();
  await save(page).dblclick();
  await expect(box(page)).toContainText("保存しています");
  release();
  await expect(box(page)).toHaveCount(0);
  await expect.poll(() => b.w.of(EDIT).length).toBe(1);
});

test("K2069-UI-033 押せない時は訳つきの押せない形：成果物がまだ無い・担当者でない。押しても面は開かず口は呼ばない", async ({
  browser,
}) => {
  const other = "33333333-0000-4000-8000-000000000001";
  for (const [o, why] of [
    [{ art: null }, "直す成果物がまだありません"],
    [{ assignee: other }, msg("E-STP-001")],
  ] as const) {
    const page = await browser.newPage();
    const b = await mockBack(page, o);
    await returnToMe(page);
    await expect(act(page)).toHaveAttribute("aria-disabled", "true");
    await expect(act(page)).toHaveAttribute("title", why);
    await act(page).click({ force: true });
    await expect(box(page)).toHaveCount(0);
    expect(b.w.of(EDIT)).toEqual([]);
    await page.close();
  }
});

test("K2069-UI-034 先に別の画面で直されていた（409 E-APR-020・版 5）：知らせを出し、書いた字は残したまま保存を押せなくする", async ({
  page,
}) => {
  const b = await mockBack(page);
  await returnToMe(page);
  await act(page).click();
  await text(page).fill(FIXED);
  b.w.next.push({ status: 409, body: { error: "conflict", code: "E-APR-020", current_version: 5 } });
  await save(page).click();
  await expect(noticeOf(page)).toContainText("先に別の画面で成果物が直されていました（版 5）");
  await expect(text(page)).toHaveValue(FIXED);
  await expectDisabled(save(page));
});

test("K2069-UI-035 口が落ちている（503）・断られた（403）：正本の文を出し、書いた字は残り、もう一度押すと通る。今は直せない（409 E-STP-002）なら面を閉じて文を出す", async ({
  page,
}) => {
  const b = await mockBack(page);
  await returnToMe(page);
  await act(page).click();
  await text(page).fill(FIXED);
  for (const [r, id] of [
    [DOWN, "E-PAGE-003"],
    [refuse(403, "E-STP-001", "forbidden"), "E-STP-001"],
  ] as const) {
    b.w.next.push(r);
    await save(page).click();
    await expect(noticeOf(page)).toContainText(msg(id));
    await expect(text(page)).toHaveValue(FIXED);
  }
  await save(page).click();
  await expect(box(page)).toHaveCount(0);
  await expect(noticeOf(page)).toHaveCount(0);
  await act(page).click();
  b.w.next.push(refuse(409, "E-STP-002"));
  await save(page).click();
  await expect(noticeOf(page)).toContainText(msg("E-STP-002"));
  await expect(box(page)).toHaveCount(0);
});

test("K2069-UI-036 幅 375・768・1440 で、開いた面が横にはみ出さない", async ({ page }) => {
  await mockBack(page);
  await returnToMe(page);
  await act(page).click();
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 1000 });
    await expect(box(page)).toBeVisible();
    await noOverflow(page, w);
  }
});
