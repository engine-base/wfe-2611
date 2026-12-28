// K-2046「利用者側の画面で、タブ・札・期間・月・行を押す間、題・タブ・押す物・横の列が消えない・作り直されない」の画面の試験（実 Chrome）。
//   見張り：押す前の要素を覚え、描きの回ごとに「同じ要素のまま在るか」「見えているか」を数える（K-2036・K-2038 と同じ形）。
//   口は網の手前で差し替え（前からの道具）、GET の答えを遅らせるか（slow）・止める（hold）。画面の側で固定の待ちは使わない。
//   前の答えを残す所は「薄い・押せない（inert）・読み上げに待ちを伝える」と「ほかの月・ほかの物の答えを残さない」も見る。
//   行 ID は 11_tickets/K-2046.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { mockApi, openQueue, qrow } from "../features/F5/approve-complete.harness";
import { err, ok, person } from "./credentials-mock";
import { DONE_ROWS, SUMMARY, mockDone } from "./done-mock";
import { SALES, item, mockMine, ok as listOk } from "./f7-list-mock";
import { N_MAINT, mockHelp } from "./help-mock";
import { afterPaints } from "./kit";
import { P_EXPENSE, P_INVOICE, mockKnowledge } from "./knowledge-mock";
import { mockTalk } from "./talk-mock";
import { shellReply } from "./shell-answer";
import { fromBox, mockVersions, openVersions, restoreBtn, toBox } from "./versions-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const SLOW_PAINTS = 15;
const LEFT = 'nav[aria-label="メニュー"]';
const H1 = "#k-main h1";
const ROOM_TABS = '#k-main nav[aria-label="部屋のタブ"]';

interface Seen {
  frames: number;
  /** 選ぶ字ごとの、消えた・見えない・作り直された回 */
  lost: Record<string, number>;
}
type Watched = Window & { __k2046?: Seen };

/** 今の要素を正として、描きの回ごとに「同じ要素のまま見えているか」を数える */
async function watch(page: Page, keep: readonly string[]): Promise<void> {
  for (const s of keep) await expect(page.locator(s).first(), `見張る物が在る：${s}`).toBeVisible();
  await page.evaluate(
    (sels) => {
      const w = window as Watched;
      const first = sels.map((s) => document.querySelector(s));
      const seen: Seen = { frames: 0, lost: {} };
      w.__k2046 = seen;
      const tick = () => {
        if (w.__k2046 !== seen) return; // 次の見張りに替わった
        seen.frames += 1;
        sels.forEach((s, i) => {
          const now = document.querySelector(s);
          if (now !== first[i] || (now?.getBoundingClientRect().width ?? 0) === 0)
            seen.lost[s] = (seen.lost[s] ?? 0) + 1;
        });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    [...keep],
  );
}
async function steady(page: Page, where: string): Promise<void> {
  const seen = await page.evaluate(() => (window as Watched).__k2046 ?? null);
  expect(seen, `${where}：頁ごと読み直していない`).not.toBeNull();
  expect(seen!.frames, `${where}：見張りが回っている`).toBeGreaterThan(0);
  expect(seen!.lost, `${where}：消えた・作り直された物`).toEqual({});
}
/** 読み終えた：読み込み中の棒が無く、前の答えを薄く出してもいない */
async function settled(page: Page): Promise<void> {
  await expect(page.locator("#k-main .k-page-loading-body")).toHaveCount(0);
  await expect(page.locator("#k-main [data-stale]")).toHaveCount(0);
}
/** 口の GET の答えを全部遅らせる（差し替えの後に呼ぶ＝先に当たる） */
async function slow(page: Page): Promise<void> {
  await page.route(/\/api\/v1\//, async (r) => {
    if (r.request().method() === "GET") await afterPaints(page, SLOW_PAINTS);
    await r.fallback();
  });
}
/** 合う GET の答えを止める。返した関数を呼ぶと答える */
async function hold(page: Page, re: RegExp): Promise<() => void> {
  let release!: () => void;
  const wait = new Promise<void>((r) => (release = r));
  await page.route(re, async (r) => {
    if (r.request().method() === "GET") await wait;
    await r.fallback();
  });
  return () => release();
}
/** 薄く出している物は全部押せない（inert）・読み上げに待ちを伝える */
async function dimmed(page: Page, note: string): Promise<void> {
  const old = page.locator("#k-main [data-stale]");
  await expect(old.first()).toBeAttached();
  expect(await old.evaluateAll((l) => l.every((e) => e.hasAttribute("inert")))).toBe(true);
  await expect(page.getByRole("status").filter({ hasText: note }).first()).toBeAttached();
}
const go = async (page: Page, path: string): Promise<void> => {
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto(path))?.status()).toBe(200);
};

test("K2046-UI-001 AI の部屋：ようす → 話す → やったこと → ようす とタブを押す間、左のメニュー・題・タブが同じ要素のまま在り続ける", async ({
  page,
}) => {
  await mockTalk(page);
  await page.route(/\/api\/v1\/clones\/me\/activity(\?|$)/, (r) =>
    r.fulfill({ json: { data: DONE_ROWS(), meta: { limit: 50, summary: SUMMARY } } }),
  );
  await slow(page);
  await go(page, "/ai");
  await expect(page.locator(H1)).toHaveText("高本のAI");
  await settled(page);
  await watch(page, [LEFT, H1, ROOM_TABS]);
  for (const path of ["/ai/talk", "/ai/done", "/ai"]) {
    await page.locator(`${ROOM_TABS} a[href="${path}"]`).click();
    await expectArrived(page, (u) => u.pathname === path, { message: `→ ${path}` });
    await expect(page.locator(`${ROOM_TABS} a[aria-current="page"]`)).toHaveAttribute("href", path);
    await settled(page);
    await steady(page, path);
  }
});

test("K2046-UI-002 やったこと：札を替えて待つ間、題・タブ・札・箱が同じ要素のまま。前の行は薄く押せず、読み上げに待ちを伝える。答えの後は新しい行に替わる", async ({
  page,
}) => {
  await mockDone(page);
  await go(page, "/ai/done");
  const chips = '#k-main [role="group"][aria-label="やったことの絞り込み"]';
  const box = '#k-main section[aria-label="分身がやったことの記録"]';
  await expect(page.locator(`${box} .k-room-log`).first()).toBeVisible();
  await settled(page);
  const before = await page.locator(`${box} > .k-room-log`).innerText();
  await watch(page, [LEFT, H1, ROOM_TABS, chips, box]);
  const release = await hold(page, /\/api\/v1\/clones\/me\/activity/);
  const stopped = page.locator(chips).getByRole("button", { name: "止まった", exact: true });
  await stopped.click();
  await expect(stopped).toHaveAttribute("aria-pressed", "true");
  await dimmed(page, "やったことを読んでいます");
  expect(await page.locator(`${box} > .k-room-log`).innerText()).toBe(before);
  release();
  await settled(page);
  await expect.poll(() => page.locator(`${box} > .k-room-log`).innerText()).not.toBe(before);
  await steady(page, "札［止まった］");
});

test("K2046-UI-003 ナレッジ：木のページを順に押す・戻る間、左のメニューと木が同じ要素のまま在り続ける", async ({
  page,
}) => {
  await mockKnowledge(page);
  await slow(page);
  await loginAs(page, (await person()).token);
  await go(page, `/knowledge/${P_INVOICE}`);
  const tree = '#k-main aside[aria-label="ナレッジの木"]';
  const title = (name: string) => page.locator("article.k-f9-card").getByRole("heading", { name, level: 1 });
  await expect(title("請求書の送り方")).toBeVisible();
  await watch(page, [LEFT, tree]);
  await page.locator(`${tree} a[href="/knowledge/${P_EXPENSE}"]`).click();
  await expectArrived(page, (u) => u.pathname === `/knowledge/${P_EXPENSE}`);
  await expect(title("経費の精算")).toBeVisible();
  await steady(page, "経費の精算");
  await page.goBack();
  await expectArrived(page, (u) => u.pathname === `/knowledge/${P_INVOICE}`);
  await expect(title("請求書の送り方")).toBeVisible();
  await steady(page, "戻る");
});

// ---------------------------------------------------------------- 届いた依頼
const RQ = (n: number, title: string) => ({
  id: `0193c5a0-0000-7000-8000-0000000f${String(n).padStart(4, "0")}`,
  title,
  from_name: "鈴木 健太 様",
  group_name: "セイコー株式会社（ゲスト）",
  route_name: "EG 営業",
  created_at: "2026-11-23T01:20:00Z",
  state: "new",
});
const RQS = [RQ(1, "12 月分の作業報告書もほしい"), RQ(2, "管理画面に検索の絞り込みを足したい")];

test("K2046-UI-004 届いた依頼：行を順に押す・戻る間、左のメニューと一覧が同じ要素のまま。開いた小窓は次の依頼に残らない", async ({
  page,
}) => {
  await loginAs(page, (await person()).token);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, (route) => {
    const p = new URL(route.request().url()).pathname;
    const one = RQS.find((r) => p === `/api/v1/client_requests/${r.id}`);
    const reply =
      p === "/api/v1/shell"
        ? shellReply()
        : p === "/api/v1/client_requests"
          ? ok({ items: RQS, counts: { live: RQS.length } })
          : one
            ? ok({
                request: { ...one, body: `${one.title} の本文` },
                messages: [],
                routes: [{ id: "g-eg", name: "EG 営業" }],
                can_act: true,
                pc_connected: true,
                ticket_draft: null,
                reply_draft: null,
              })
            : ok([]);
    return route.fulfill({ status: reply.status, json: reply.body });
  });
  await slow(page);
  await go(page, `/requests/${RQS[0]!.id}`);
  const list = '#k-main aside[aria-label="届いた依頼"]';
  const title = (r: (typeof RQS)[number]) =>
    page.locator("article.k-f11q-detail").getByRole("heading", { name: r.title, level: 1, exact: true });
  await expect(title(RQS[0]!)).toBeVisible();
  await watch(page, [LEFT, list]);
  await page
    .locator(list)
    .getByRole("link", { name: new RegExp(RQS[1]!.title) })
    .click();
  await expectArrived(page, (u) => u.pathname === `/requests/${RQS[1]!.id}`);
  await expect(title(RQS[1]!)).toBeVisible();
  await steady(page, "次の行");
  await page.locator("#k-main").getByRole("button", { name: "断る（理由を返す）", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "この依頼を断る", exact: true })).toBeVisible();
  await page.goBack();
  await expectArrived(page, (u) => u.pathname === `/requests/${RQS[0]!.id}`);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(title(RQS[0]!)).toBeVisible();
  await steady(page, "戻る");
});

// ---------------------------------------------------------------- 承認待ち
test("K2046-UI-005 承認待ち：札を替えて待つ間、題・札・一覧の箱が同じ要素のまま。前の行は薄く押せない。絞って 0 件でも札が残り「すべて」に戻れる", async ({
  page,
}) => {
  const m = await mockApi(page);
  const all = [
    qrow("0193c5a0-0000-7000-8000-0000000a0201", { title: "見積を出す" }),
    qrow("0193c5a0-0000-7000-8000-0000000a0203", { kind: "handover", title: "渡された行", check_summary: "" }),
  ];
  m.on.queue = (req) => {
    const kind = new URL(req.url()).searchParams.get("kind");
    const rows = kind === "artifact" ? [] : kind === "handover" ? [all[1]] : all;
    return {
      status: 200,
      body: { data: rows, meta: { limit: 20, counts: { total: 2, artifact: 0, handover: 1 } } },
    };
  };
  await openQueue(page);
  const card = '#k-main section[aria-label="承認待ちの一覧"]';
  const chips = `${card} [role="group"][aria-label="絞り込み"]`;
  const chip = (name: string) => page.locator(chips).getByRole("button", { name });
  const row = (name: string) => page.locator(card).getByRole("row").filter({ hasText: name });
  await expect(row("見積を出す")).toHaveCount(1);
  await watch(page, [LEFT, H1, card, chips]);
  const release = await hold(page, /\/api\/v1\/approvals\/queue/);
  await chip("渡された").click();
  await expect(chip("渡された")).toHaveAttribute("aria-pressed", "true");
  await dimmed(page, "承認待ちを読み込んでいます");
  await expect(page.locator(card)).toContainText("見積を出す");
  release();
  await settled(page);
  await expect(row("見積を出す")).toHaveCount(0);
  await expect(row("渡された行")).toHaveCount(1);
  await steady(page, "札［渡された］");
  await chip("AI の成果物").click();
  await settled(page);
  await expect(page.locator(card)).toContainText("「AI の成果物」で決めるものはありません");
  await chip("すべて").click();
  await settled(page);
  await expect(row("見積を出す")).toHaveCount(1);
  await steady(page, "0 件から［すべて］へ");
});

// ---------------------------------------------------------------- カレンダー
const CAL_TOOLS = '#k-main [role="group"][aria-label="カレンダーの道具"]';
const CAL_BAND = '#k-main section[aria-label="検索条件"]';
const CAL_TRAY = '#k-main aside[aria-label="期限が決まっていないもの"]';
async function openCalendar(page: Page): Promise<Locator> {
  const nov = item(105, { number: "EG-105", title: "セイコー様の締め", due_on: "2026-11-05" });
  await mockMine(page, {
    reply: (q) => {
      if (q.get("due") === "none")
        return listOk([item(131, { number: "EG-131", due_on: null })], { next_cursor: null });
      const hit = "2026-11-05" >= (q.get("due_from") ?? "") && "2026-11-05" <= (q.get("due_to") ?? "9999");
      return listOk(hit ? [nov] : [], { next_cursor: null });
    },
  });
  await page.clock.setFixedTime(new Date("2026-11-02T01:00:00Z"));
  await go(page, `/tickets?view=calendar&scope=${SALES}`);
  await expect(page.getByRole("table", { name: "2026年 11月", exact: true })).toContainText("EG-105");
  await expect(page.locator(CAL_TRAY)).toContainText("EG-131");
  return page.locator("#k-main .k-f7-calendar-scroll");
}
const MONTH_READ = /\/api\/v1\/tickets\?.*days_from=/;

test("K2046-UI-006 カレンダー：月を替えて待つ間、題・検索条件の帯・道具・右の列が同じ要素のまま、‹ › は押せる。格子は替えた月で、前の月のチケットは出さず、押せない", async ({
  page,
}) => {
  const grid = await openCalendar(page);
  await watch(page, [LEFT, H1, CAL_BAND, CAL_TOOLS, CAL_TRAY]);
  const release = await hold(page, MONTH_READ);
  await page.getByRole("button", { name: "次の月", exact: true }).click();
  await expect(grid.locator('table[aria-label="2026年 12月"]')).toBeVisible();
  await dimmed(page, "カレンダーを読み込んでいます");
  await expect(grid.locator(".k-f7-calendar-item")).toHaveCount(0);
  await page.getByRole("button", { name: "次の月", exact: true }).click();
  await expect(grid.locator('table[aria-label="2027年 1月"]')).toBeVisible();
  release();
  await settled(page);
  await page.getByRole("button", { name: "今日", exact: true }).click();
  await expect(page.getByRole("table", { name: "2026年 11月", exact: true })).toContainText("EG-105");
  await settled(page);
  await steady(page, "月を替える");
});

test("K2046-UI-007 カレンダー：帯の札を替えて待つ間、同じ月の前の行を薄く残し、押せない。帯・道具・右の列は同じ要素のまま", async ({
  page,
}) => {
  const grid = await openCalendar(page);
  await watch(page, [LEFT, H1, CAL_BAND, CAL_TOOLS, CAL_TRAY]);
  const release = await hold(page, MONTH_READ);
  await page
    .locator(CAL_BAND)
    .getByRole("button", { name: /^作業中/ })
    .click();
  await dimmed(page, "カレンダーを読み込んでいます");
  await expect(grid).toContainText("EG-105");
  release();
  await settled(page);
  await steady(page, "帯を替える");
});

// ---------------------------------------------------------------- 版と差分
test("K2046-UI-008 版と差分：比べる元を選び直して待つ間、題・選ぶ欄が同じ要素のまま新しい選びを出し、前の差分は薄く、「戻す」は押しても送らない。答えの後は新しい差分になる", async ({
  page,
}) => {
  const m = await mockVersions(page);
  await openVersions(page);
  await expect(fromBox(page)).toBeVisible();
  await settled(page);
  await watch(page, [LEFT, H1, '#k-main ul[aria-label="差分"]']);
  const release = await hold(page, /\/api\/v1\/tickets\/[^/]+\/versions(\?|$)/);
  await fromBox(page).click();
  await page.getByRole("option", { name: /版 1 ・/ }).click();
  await expect(fromBox(page)).toContainText("版 1");
  await expect(toBox(page)).toContainText("版 3");
  await dimmed(page, "差分を読み込んでいます");
  await expect(restoreBtn(page, "本文", 2)).toHaveAttribute("aria-disabled", "true");
  await restoreBtn(page, "本文", 2).click({ force: true });
  release();
  await settled(page);
  await expect(page.getByText("本文：版 1 → 版 3", { exact: true })).toBeVisible();
  expect(m.restores).toHaveLength(0);
  await steady(page, "比べる元");
});

// ---------------------------------------------------------------- スキル・困ったとき・ゲスト
test("K2046-UI-009 スキル：答えを待つ間も、読めない時も、題「スキル」と部屋のタブを出したまま", async ({ page }) => {
  await loginAs(page, (await person()).token);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\/me\/skills(\?|$)/, (r) =>
    r.fulfill({ status: 503, json: { error: "server_error", code: "E-PAGE-003" } }),
  );
  const release = await hold(page, /\/api\/v1\/me\/skills(\?|$)/);
  await go(page, "/ai/skills");
  const both = async () => {
    await expect(page.locator(H1)).toHaveText("スキル");
    await expect(page.locator(ROOM_TABS)).toBeVisible();
  };
  await expect(page.locator("#k-main .k-page-loading-body")).toBeVisible();
  await both();
  release();
  await expect(page.locator('#k-main [data-state="error"]')).toBeVisible();
  await both();
});

test("K2046-UI-010 困ったとき：待つ間も題を出したまま。お知らせの行を押す・一覧へ戻る間、頁ごと読み直さず左のメニューが同じ要素のまま", async ({
  page,
}) => {
  await mockHelp(page);
  await loginAs(page, (await person()).token);
  const release = await hold(page, /\/api\/v1\/(notices|inquiries)(\?|$)/);
  await go(page, "/notices");
  await expect(page.locator("#k-main .k-page-loading-body")).toBeVisible();
  await expect(page.locator(H1)).toHaveText("困ったとき・お知らせ");
  release();
  await settled(page);
  await watch(page, [LEFT]);
  await page.locator(`#k-main a[href="/notices/${N_MAINT}"]`).click();
  await expectArrived(page, (u) => u.pathname === `/notices/${N_MAINT}`);
  await steady(page, "1 件を開く");
  await page.getByRole("link", { name: "困ったとき・お知らせへ戻る", exact: true }).click();
  await expectArrived(page, (u) => u.pathname === "/notices");
  await expect(page.locator(H1)).toHaveText("困ったとき・お知らせ");
  await steady(page, "一覧へ戻る");
});

test("K2046-UI-011 ゲストの場所：依頼を出す頁・依頼のやり取りは、答えを待つ間も空白にせず、会社の名前は答えの前に出さない", async ({
  page,
}) => {
  await loginAs(page, (await person()).token);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, (route) => {
    const p = new URL(route.request().url()).pathname;
    const reply =
      p === "/api/auth-ext/me"
        ? ok({
            member_id: "11111111-0000-4000-8000-0000000000a1",
            tenant_id: "11111111-0000-4000-8000-0000000000a2",
            display_name: "山田 花子",
            role_id: null,
            role: "requester",
            scope_id: null,
          })
        : err(404, "NOT_FOUND");
    return route.fulfill({ status: reply.status, json: reply.body });
  });
  await hold(page, /\/api\/v1\/portal/); // 答えないまま待つ間の形だけを見る
  for (const [path, title] of [
    ["/portal/requests/new", "依頼を出す"],
    ["/portal/requests/0193c5a0-0000-7000-8000-0000000c0001", null],
  ] as const) {
    await go(page, path);
    await expect(page.locator("main").getByText("読み込んでいます", { exact: true })).toBeVisible();
    if (title) await expect(page.getByRole("heading", { name: title, level: 1, exact: true })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("ENGINE BASE");
  }
});
