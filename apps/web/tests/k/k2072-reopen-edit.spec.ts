// K-2072：成果物を直して保存した後、読み直しが届く前に［自分で直す］をもう一度押しても、前の版の字から直させない。
//   面は保存の答えで閉じるが、版と字は読み直した答えから取っていた。間に押すと直す前の字が出て、直した物が消えたように見え、保存も断られた
//   （CI 52906145363 の K2069-UI-030）。作業中に戻した後の面と、承認待ちの間の面の 2 つとも同じ形。
//   読み直しの答えを止めて、その間を毎回起こす。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import {
  A_OPEN,
  ME,
  bandOf,
  detailOf,
  k62Band,
  mockApi,
  openTicket,
  pending,
  ticketOf,
} from "../features/F5/approve-complete.harness";
import { TICKET, confirmOf, layer, noticeOf, type Writes } from "./f5-more-kit";

const EDIT = /^\/api\/v1\/(tickets\/[^/]+\/artifacts|approvals\/[^/]+)\/edit$/;
const STOP = /^\/api\/v1\/approvals\/[^/]+\/stop$/;
const OLD = "請求書の本文\n10/19 の追加対応 20,000 円";
const FIXED = "請求書の本文\n追加対応は無償";
const OTHER = "請求書の本文\nほかの人の直し";

interface Desk {
  w: Writes;
  art: { version: number; text: string };
  /** 読み直しの答えを止める。返した関数で通す */
  hold: () => () => void;
  /** 止めている間に届いた読み直しの数 */
  waiting: () => number;
}
/** where：band＝承認待ちの間の面・back＝作業中に戻した後の面 */
async function desk(page: Page, where: "band" | "back"): Promise<Desk> {
  const m = await mockApi(page, { stage: "awaiting_approval", approval: pending() });
  let gate: Promise<void> | null = null;
  let held = 0;
  const pass = async () => {
    if (!gate) return;
    held += 1;
    await gate;
  };
  const d: Desk = {
    w: undefined as unknown as Writes,
    art: { version: 2, text: OLD },
    hold: () => {
      let open = (): void => undefined;
      held = 0;
      gate = new Promise<void>((done) => {
        open = done;
      });
      return () => {
        gate = null;
        open();
      };
    },
    waiting: () => held,
  };
  if (where === "band")
    m.on.detail = async () => {
      await pass();
      return { status: 200, body: { data: detailOf(A_OPEN, { artifact_version: d.art }) } };
    };
  const back = () => {
    m.on.ticket = async () => {
      await pass();
      const data = Object.assign(ticketOf({ stage: "doing", can_delegate: true }), {
        assignee: { id: ME, display_name: "高本" },
        results: { artifacts: { ...d.art, updated_at: "2026-11-15T00:00:00Z" } },
      });
      return { status: 200, body: { data } };
    };
  };
  d.w = await layer(page, (req, path) => {
    if (req.method() !== "POST") return null;
    const now = new Date().toISOString();
    if (STOP.test(path)) {
      back();
      const data = { id: A_OPEN, decided_at: now, status_id: "stopped", ticket_id: TICKET };
      return { status: 201, body: { data: { ...data, artifact_version: d.art.version } } };
    }
    if (!EDIT.test(path)) return null;
    const b = req.postDataJSON() as { text: string; version: number };
    d.art = { version: b.version + 1, text: b.text };
    return { status: 201, body: { data: { id: A_OPEN, ticket_id: TICKET, version: b.version + 1, edited_at: now } } };
  });
  await openTicket(page);
  if (where === "back") {
    await bandOf(page).getByRole("button", { name: "止める", exact: true }).click();
    await confirmOf(page).getByRole("button", { name: "止める", exact: true }).click();
    await expect(k62Band(page).getByRole("heading", { name: "承認待ちの成果物を止めました" })).toBeVisible();
  }
  return d;
}
const surface = (page: Page) => page.getByRole("region", { name: "成果物を直す", exact: true });
const box = (page: Page) => surface(page).getByRole("textbox", { name: "成果物の字", exact: true });
const press = (page: Page, name: string) => surface(page).getByRole("button", { name, exact: true }).click();
const head = (page: Page, v: number) =>
  surface(page).getByRole("heading", { name: `成果物を直す（版 ${v} をもとに）`, exact: true });

for (const [where, name, ids] of [
  ["back", "作業中に戻した後", ["K2072-UI-010", "K2072-UI-012"]],
  ["band", "承認待ちの間", ["K2072-UI-011", "K2072-UI-013"]],
] as const) {
  const act = (page: Page) =>
    (where === "back" ? k62Band(page) : bandOf(page)).getByRole("button", { name: "自分で直す", exact: true });

  test(`${ids[0]} ${name}：保存した後、読み直しが届く前にもう一度開いても、直した字の版 3 が出て、続けて保存できる`, async ({
    page,
  }) => {
    const d = await desk(page, where);
    await act(page).click();
    await expect(box(page)).toHaveValue(OLD);
    await box(page).fill(FIXED);
    const pass = d.hold();
    await press(page, "直して保存する");
    await expect(surface(page)).toHaveCount(0);
    await expect.poll(d.waiting, "読み直しが届き、答えを止めている").toBeGreaterThan(0);
    await act(page).click();
    await expect(head(page, 3)).toBeVisible();
    await expect(box(page)).toHaveValue(FIXED);
    // 読み直しは止めたまま：保存中の形で待たされず、続けて直して保存できる
    await box(page).fill(`${FIXED}。`);
    await press(page, "直して保存する");
    await expect(surface(page)).toHaveCount(0);
    pass();
    await expect
      .poll(() => d.w.of(EDIT).map((x) => x.body))
      .toEqual([
        { text: FIXED, version: 2 },
        { text: `${FIXED}。`, version: 3 },
      ]);
  });

  test(`${ids[1]} ${name}：先に別の画面で直されていて断られた後、読み直しが届くまでは［自分で直す］が押せない形。届いたら新しい版の字で開く`, async ({
    page,
  }) => {
    const d = await desk(page, where);
    await act(page).click();
    await box(page).fill(FIXED);
    d.w.next.push({ status: 409, body: { error: "conflict", code: "E-APR-020", current_version: 3 } });
    d.art = { version: 3, text: OTHER };
    const pass = d.hold();
    await press(page, "直して保存する");
    await expect(noticeOf(page)).toContainText("（版 3）");
    await expect.poll(d.waiting, "読み直しが届き、答えを止めている").toBeGreaterThan(0);
    await press(page, "やめる");
    await expect(surface(page)).toHaveCount(0);
    await expectDisabled(act(page));
    pass();
    await act(page).click();
    await expect(head(page, 3)).toBeVisible();
    await expect(box(page)).toHaveValue(OTHER);
  });
}
