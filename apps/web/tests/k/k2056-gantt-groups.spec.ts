// K-2056「カレンダーの帯と週・ガントのまとめ方」のうち、ガントの画面の試験（実ブラウザ・口は網の手前で差し替え）。
//   行 ID（K2056-UI-011〜015）は 11_tickets/K-2056.md の表の行と 1 対 1。
//   口の作り物は、本物の口（apps/api/src/features/F4/ticket-list/gantt-groups.ts）と同じ形で答える：まとまりの順の行と group_id、meta.groups。
//   時計は 2026-11-02（月）10:00 日本時間に固定。固定の待ちは使わない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { countWrites, overflowX, quietFor } from "./kit";
import { gate, idOf, item, ok, open } from "./list-mock";
import { ME, SALES, SUZUKI, mockMine } from "./f7-list-mock";
import { kPick } from "../_lib/kselect";

test.use({ timezoneId: "Asia/Tokyo" });

const PATH = `/tickets?view=gantt&scope=${SALES}`;
const MILE = "77777777-0000-4000-8000-000000000001";
interface Row extends Record<string, unknown> {
  id: string;
  start_on: string;
  due_on: string;
  assignee: { id: string; display_name: string } | null;
  milestone: { id: string; name: string } | null;
}
const row = (i: number, start: string, due: string, o: Record<string, unknown> = {}): Row => ({
  ...item(i, { number: `EG-${i}`, title: `チケット ${i}` }),
  start_on: start,
  due_on: due,
  assignee: null,
  milestone: null,
  ...o,
});
const me = { id: ME, display_name: "高本" };
const suzuki = { id: SUZUKI, display_name: "鈴木" };
const mile = { id: MILE, name: "初回の納品" };
const ROWS: Row[] = [
  row(301, "2026-11-02", "2026-11-06", { assignee: suzuki, milestone: mile }),
  row(302, "2026-11-04", "2026-11-05", { assignee: suzuki, parent_ticket_id: idOf(301) }),
  row(303, "2026-11-03", "2026-11-10", { assignee: me, milestone: mile }),
  row(304, "2026-11-01", "2026-11-04"),
];

const minOf = (xs: string[]): string => xs.reduce((a, b) => (a < b ? a : b));
const maxOf = (xs: string[]): string => xs.reduce((a, b) => (a > b ? a : b));
/** まとめた答え（まとまりは一番早い開始の順・無い物は最後。中は開始の順） */
function grouped(rows: readonly Row[], by: "assignee" | "milestone", limit: number, from: number) {
  const keyOf = (r: Row) => (by === "assignee" ? r.assignee?.id : r.milestone?.id) ?? null;
  const nameOf = (r: Row) => (by === "assignee" ? r.assignee?.display_name : r.milestone?.name) ?? null;
  const heads = [...new Set(rows.map(keyOf))]
    .map((id) => {
      const mine = rows.filter((r) => keyOf(r) === id);
      return {
        id,
        name: nameOf(mine[0]!),
        count: mine.length,
        start: minOf(mine.map((r) => r.start_on)),
        end: maxOf(mine.map((r) => r.due_on)),
      };
    })
    .sort((a, b) => Number(a.id === null) - Number(b.id === null) || (a.start < b.start ? -1 : 1));
  const all = heads.flatMap((h) =>
    rows.filter((r) => keyOf(r) === h.id).sort((a, b) => (a.start_on < b.start_on ? -1 : 1)),
  );
  const data = all.slice(from, from + limit).map((r) => ({
    ...r,
    group_id: keyOf(r),
    tree: { depth: 0, parent_id: null, child_count: 0, context: false },
    span: { start: r.start_on, end: r.due_on },
  }));
  return ok(data, {
    next_cursor: from + limit < all.length ? `g${from + limit}` : null,
    tree: { total: all.length, context_total: 0 },
    period: { from: minOf(rows.map((r) => r.start_on)), to: maxOf(rows.map((r) => r.due_on)) },
    groups: heads,
  });
}

interface Asked {
  q: URLSearchParams[];
  hold: (() => Promise<void>) | null;
}
/** size を渡すと、まとめた答えを 1 回にその行数だけ返す（続きの試験） */
async function setup(page: Page, size?: number): Promise<Asked> {
  const asked: Asked = { q: [], hold: null };
  await mockMine(page, {
    reply: async (q) => {
      if (q.get("due") === "none") return ok([], { next_cursor: null });
      asked.q.push(q);
      await asked.hold?.();
      const by = q.get("gantt_group");
      if (by !== "assignee" && by !== "milestone") return ok(ROWS, { next_cursor: null });
      return grouped(ROWS, by, size ?? Number(q.get("limit")), Number((q.get("cursor") ?? "g0").slice(1)));
    },
  });
  await page.clock.setFixedTime(new Date("2026-11-02T10:00:00+09:00"));
  return asked;
}
const by = (p: Page) => p.getByRole("combobox", { name: "まとめ方", exact: true });
const bar = (p: Page, text: string): Locator => p.locator(".wx-bar").filter({ hasText: text });
/** 左の表の件名を上から */
const names = async (p: Page): Promise<string[]> => {
  const cells = p.locator(".wx-grid .wx-row[data-id]").filter({ hasText: /EG-|（\d+）/ });
  const got = await cells.evaluateAll((els) =>
    els.map((e) => ({ y: e.getBoundingClientRect().top, text: (e.textContent ?? "").trim() })),
  );
  return got.sort((a, b) => a.y - b.y).map((x) => /EG-\d+|.+?（\d+）/.exec(x.text)?.[0] ?? x.text);
};
const field = (p: Page, name: string) => new URL(p.url()).searchParams.get(name);

test("K2056-UI-011 まとめ方「担当者」：見出し（名前と件数）の下にその人のチケットが開始の早い順に並び、担当者なしは最後。「マイルストーン」も同じ。「親子」に戻すと見出しは無くなる", async ({
  page,
}) => {
  const asked = await setup(page);
  await open(page, PATH);
  await expect(bar(page, "EG-301")).toBeVisible();
  await kPick(page, by(page), "担当者");
  await expect
    .poll(() => names(page))
    .toEqual(["鈴木（2）", "EG-301", "EG-302", "高本（1）", "EG-303", "担当者なし（1）", "EG-304"]);
  expect(asked.q.at(-1)?.get("gantt_group")).toBe("assignee");
  await kPick(page, by(page), "マイルストーン");
  await expect
    .poll(() => names(page))
    .toEqual(["初回の納品（2）", "EG-301", "EG-303", "マイルストーンなし（2）", "EG-304", "EG-302"]);
  await kPick(page, by(page), "親子");
  await expect.poll(async () => (await names(page)).some((n) => n.includes("（"))).toBe(false);
});

test("K2056-UI-012 まとめ方は URL に残り、読み直しても同じ。親子に戻すと欄が消える", async ({ page }) => {
  await setup(page);
  await open(page, PATH);
  await expect(bar(page, "EG-301")).toBeVisible();
  await kPick(page, by(page), "担当者");
  await expect.poll(() => field(page, "gantt_by")).toBe("assignee");
  await page.reload();
  await expect(by(page)).toContainText("担当者");
  await expect.poll(async () => (await names(page))[0]).toBe("鈴木（2）");
  await kPick(page, by(page), "親子");
  await expect.poll(() => field(page, "gantt_by")).toBeNull();
  expect(field(page, "view")).toBe("gantt");
});

test("K2056-UI-013 見出しは動かせず、押しても開かない（書く口は 0 回・小窓も出ない）", async ({ page }) => {
  await setup(page);
  const writes = countWrites(page);
  await open(page, `${PATH}&gantt_by=assignee`);
  const head = bar(page, "鈴木（2）");
  await expect(head).toBeVisible();
  await head.click({ trial: true }); // 横の位置が決まって動かなくなるまで待つ（押さない）
  const box = (await head.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await head.click();
  // 来ないことを見る：押した後に少し待ってから数える
  await quietFor(page, 500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(Math.round((await head.boundingBox())!.x)).toBe(Math.round(box.x));
  expect(writes.n).toBe(0);
});

test("K2056-UI-014 替えて待つ間：前の行を薄く残し（data-stale）、道具は押せるまま。答えが届いたらまとめた形になる", async ({
  page,
}) => {
  const asked = await setup(page);
  await open(page, PATH);
  await expect(bar(page, "EG-301")).toBeVisible();
  const g = gate();
  asked.hold = () => g.wait;
  await kPick(page, by(page), "担当者");
  const body = page.locator(".k-f7-gantt-body");
  await expect(body).toHaveAttribute("data-stale", "");
  await expect(bar(page, "EG-301")).toBeVisible();
  await expect(by(page)).toBeEnabled();
  g.open();
  asked.hold = null;
  await expect(body).not.toHaveAttribute("data-stale", "");
  await expect.poll(async () => (await names(page))[0]).toBe("鈴木（2）");
});

test("K2056-UI-015 続き：まとまりの途中で切れても、見出しの件数は全部の数のまま。「もっと見る」で同じまとまりの続きから入る。スマホはガントを出さず、はみ出さない", async ({
  page,
}) => {
  const asked = await setup(page, 1);
  await open(page, `${PATH}&gantt_by=assignee`);
  await expect.poll(() => names(page)).toEqual(["鈴木（2）", "EG-301"]);
  await page.getByRole("button", { name: "もっと見る", exact: true }).click();
  await expect.poll(() => names(page)).toEqual(["鈴木（2）", "EG-301", "EG-302"]);
  expect(asked.q.at(-1)?.get("cursor")).toBe("g1");
  expect(asked.q.at(-1)?.get("gantt_group")).toBe("assignee");
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".k-f7-gantt-phone-note")).toBeVisible();
    await expect.poll(() => overflowX(page)).toBeLessThanOrEqual(0);
  }
});
