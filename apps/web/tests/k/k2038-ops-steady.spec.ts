// K-2038「運営の画面で、押すたびにサイドバーや横のパネルが消えてちらつくのを止める・スマホの幅の崩れを直す」の画面の試験（実 Chrome）。
//   決める人の言葉（2026-12-28）：「運営側もね、なんか押すと…サイドバーが消えたりとか、サイドの横のパネルが消えたりとかしてちらつく。そういうのもやめろって。」
//   見張り：描きの回ごとに、左のメニューが同じ要素のまま在るか・行の並びが同じか・頁の題が在るか・決めた部品（札・タブ・横の様子）が在り字が同じかを数える（K-2036 と同じ形）。
//     数は答えの後に付くので、字は数字と空白を除いて比べる。
//   口は網の手前で差し替え（ops-*-mock.ts）、GET の答えだけを遅らせる（読み込み中の形を必ず通す）。画面の側で固定の待ちは使わない。
//   行 ID は 11_tickets/K-2038.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { overflowX } from "./f12-mock-kit";
import { afterPaints } from "./kit";
import { mockAudit } from "./ops-audit-mock";
import { BILLS_A, mockBills, type BillsMock } from "./ops-bills-mock";
import { mockCatalog } from "./ops-catalog-mock";
import { mockDisclosure } from "./ops-disclosure-mock";
import { INBOX_A, detailOf, mockInbox, type InboxMock } from "./ops-inbox-mock";
import { mockOpsLlm } from "./ops-llm-mock";
import { MENU, WS_A, local, mockOps, shellOf, signInOps } from "./ops-mock";
import { NOTICES_A, mockNotices } from "./ops-notices-mock";
import { mockPlanMcp } from "./ops-plan-mcp-mock";
import { ME, NOW, PROPOSAL_ID, mockPlans } from "./ops-plans-mock";
import { mockTeam } from "./ops-team-mock";
import { mockTemplates } from "./ops-templates-mock";
import { WS_ID } from "./ops-ws-answers";
import { mockWs } from "./ops-ws-mock";

/** 口の答えを遅らせる間（読み込み中の形が何回か描かれる長さ） */
const SLOW_PAINTS = 15;
const ALL = ["inquiry", "peek", "money", "stop", "notice", "distribute", "plan_propose", "plan_decide", "ops_people"];
const LONG = "very-long-operator-name-without-any-break@example-company-with-a-long-domain.test";

/** 左のメニューの全部の行（上から）と、着いた頁の題。最後に「ワークスペース」へ戻る */
const ROWS = [
  ["/ops/support", "問い合わせ"],
  ["/ops/notices", "お知らせ"],
  ["/ops/billing", "請求"],
  ["/ops/skills", "配るもの"],
  ["/ops/plans", "プラン"],
  ["/ops/audit", "運営の記録"],
  ["/ops/llm", "AI の動かし方と使用量"],
  ["/ops/disclosure", null],
  ["/ops/team", "運営の人"],
  ["/ops", "ワークスペース"],
] as const;

/** 運営の頁の全部（スマホの幅で測る） */
const PAGES = [
  "/ops",
  `/ops/tenants/${WS_ID}`,
  `/ops/tenants/${WS_ID}?tab=members`,
  `/ops/tenants/${WS_ID}?tab=billing`,
  `/ops/tenants/${WS_ID}?tab=inquiries`,
  `/ops/tenants/${WS_ID}?tab=log`,
  "/ops/support",
  `/ops/support?box=mine&id=${INBOX_A[0]!.id}`,
  "/ops/notices",
  `/ops/notices/${NOTICES_A[0]!.id}`,
  "/ops/notices/new",
  "/ops/billing",
  "/ops/skills",
  "/ops/skills/operations",
  "/ops/skills/templates",
  "/ops/plans",
  "/ops/plans/history",
  "/ops/plans/mcp",
  "/ops/plans/new?plan=business",
  `/ops/plans/proposals/${PROPOSAL_ID}`,
  "/ops/audit",
  "/ops/llm",
  "/ops/disclosure",
  "/ops/team",
] as const;

interface World {
  inbox: InboxMock;
  bills: BillsMock;
}
/** 口の作り物を全部置く（できることを全部持つ運営の人）。slow なら GET の答えを遅らせる */
async function world(page: Page, slow: boolean): Promise<World> {
  await page.clock.setFixedTime(NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: ME.member_id, caps: [...ALL] } }) },
  });
  await mockWs(page);
  const inbox = await mockInbox(page);
  // 1 件の口は、押した行の 1 件を返す
  inbox.on.one = (req) => {
    const id = new URL(req.url()).pathname.split("/").pop();
    return { status: 200, body: { data: detailOf(INBOX_A.find((r) => r.id === id) ?? {}) } };
  };
  await mockNotices(page);
  const bills = await mockBills(page);
  await mockPlans(page);
  await mockPlanMcp(page);
  await mockTemplates(page);
  await mockCatalog(page);
  await mockAudit(page);
  await mockOpsLlm(page);
  await mockDisclosure(page);
  await mockTeam(page);
  if (slow)
    await page.route(/\/api\/v1\//, async (r) => {
      if (r.request().method() === "GET") await afterPaints(page, SLOW_PAINTS);
      await r.fallback();
    });
  return { inbox, bills };
}

interface Seen {
  frames: number;
  /** 左のメニューが無い・作り直された回 */
  menu: number;
  /** 左のメニューの行の並びが変わった形 */
  rows: string[];
  /** 頁の題（h1）が無い回 */
  title: number;
  /** 決めた部品が無い回（選ぶ字ごと） */
  gone: Record<string, number>;
  /** 決めた部品の字が変わった形（選ぶ字ごと） */
  words: Record<string, string[]>;
}
type Watched = Window & { __k2038?: Seen };

/** 今の形を正として、描きの回ごとに見張る。keep は在り続ける部品・still はその中で字も変わらない部品 */
async function watch(page: Page, keep: readonly string[] = [], still: readonly string[] = keep): Promise<void> {
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  await page.evaluate(
    ({ menuSel, keep, still }) => {
      const w = window as Watched;
      const plain = (e: Element | null) => (e?.textContent ?? "").replace(/[0-9,.\s]/g, "");
      const shown = (e: Element | null) => (e?.getBoundingClientRect().width ?? 0) > 0;
      const rowsOf = () =>
        [...document.querySelectorAll(`${menuSel} .k-nav-label`)].map((e) => e.textContent).join("／");
      const menu = document.querySelector(menuSel);
      const rows = rowsOf();
      const words = Object.fromEntries(still.map((s) => [s, plain(document.querySelector(s))]));
      const seen: Seen = { frames: 0, menu: 0, rows: [], title: 0, gone: {}, words: {} };
      w.__k2038 = seen;
      const tick = () => {
        if (w.__k2038 !== seen) return; // 次の見張りに替わった
        seen.frames += 1;
        if (document.querySelector(menuSel) !== menu || !shown(menu)) seen.menu += 1;
        else if (rowsOf() !== rows && !seen.rows.includes(rowsOf())) seen.rows.push(rowsOf());
        if (!shown(document.querySelector("#k-main h1"))) seen.title += 1;
        for (const s of keep) if (!shown(document.querySelector(s))) seen.gone[s] = (seen.gone[s] ?? 0) + 1;
        for (const s of still) {
          const now = plain(document.querySelector(s));
          const list = (seen.words[s] ??= []);
          if (now !== words[s] && !list.includes(now)) list.push(now);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { menuSel: MENU, keep: [...keep], still: [...still] },
  );
}
/** 見張りの始めから今まで、消えた回・作り直した回・並びが変わった回が 0 */
async function steady(page: Page, where: string): Promise<void> {
  const seen = await page.evaluate(() => (window as Watched).__k2038 ?? null);
  expect(seen, `${where}：頁を読み直していない`).not.toBeNull();
  expect(seen!.frames, `${where}：見張りが回っている`).toBeGreaterThan(0);
  const words = Object.fromEntries(Object.entries(seen!.words).filter(([, v]) => v.length > 0));
  expect({ menu: seen!.menu, rows: seen!.rows, title: seen!.title, gone: seen!.gone, words }, where).toEqual({
    menu: 0,
    rows: [],
    title: 0,
    gone: {},
    words: {},
  });
}
/** 読み終えた：本文に読み込み中の棒が無く、前の答えを薄く出してもいない */
async function settled(page: Page): Promise<void> {
  await expect(page.locator("#k-main h1").first()).toBeVisible();
  await expect(page.locator("#k-main .k-page-loading-body")).toHaveCount(0);
  await expect(page.locator("#k-main [data-stale]")).toHaveCount(0);
}
/** 運営に入って path を開き、読み終えるまで待つ */
async function open(page: Page, baseURL: string | undefined, path: string, slow = true): Promise<World> {
  const w = await world(page, slow);
  await signInOps(page, local(baseURL), path);
  await settled(page);
  return w;
}
/** 並びの物を順に全部押し（最後に 1 つ目へ戻る）、押すたびに見張りを確かめる */
async function pressAll(page: Page, all: Locator, where: string): Promise<void> {
  const n = await all.count();
  expect(n, `${where}：押す物が在る`).toBeGreaterThan(1);
  for (const i of [...Array(n).keys()].slice(1).concat(0)) {
    const name = (await all.nth(i).innerText()).replace(/\s+/g, " ");
    await all.nth(i).click();
    await expect(all.nth(i)).toHaveAttribute(await stateOf(all.nth(i)), "true");
    await settled(page);
    await steady(page, `${where}［${name}］`);
  }
}
/** 押した形を持つ属性（札は aria-pressed・タブは aria-selected） */
const stateOf = async (l: Locator): Promise<string> =>
  (await l.getAttribute("aria-pressed")) !== null ? "aria-pressed" : "aria-selected";
const group = (name: string): string => `#k-main [role="group"][aria-label="${name}"]`;
const tablist = "#k-main .k-tabs-list";

test.describe("K-2038 押しても消えない", () => {
  test("K2038-UI-001 左のメニューの 10 の行を順に押して移る間、左のメニューは同じ要素のまま・行の並びも変わらず・頁の題が一度も消えない", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops");
    await expect(page.locator(`${MENU} .k-nav-item`)).toHaveCount(ROWS.length);
    await watch(page);
    for (const [path, title] of ROWS) {
      await page.locator(`${MENU} a.k-nav-item[href="${path}"]`).click();
      await expectArrived(page, (u) => u.pathname === path, { message: `→ ${path}` });
      await settled(page);
      if (title) await expect(page.locator("#k-main h1").first()).toHaveText(title);
      await steady(page, path);
    }
  });

  for (const [path, groups] of [
    ["/ops", ["絞り込み"]],
    ["/ops/support", ["箱", "種類"]],
    ["/ops/notices", ["種類"]],
    ["/ops/billing", ["絞り込み"]],
    ["/ops/plans/history", ["プラン", "記録の種類"]],
  ] as const)
    test(`K2038-UI-002 ${path}：札を順に押す間、題・札・左のメニューが一度も消えず、札の並びも変わらない`, async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, path);
      await watch(page, groups.map(group));
      for (const g of groups) await pressAll(page, page.locator(`${group(g)} button`), `${path} ${g}`);
    });

  for (const path of [`/ops/tenants/${WS_ID}`, "/ops/skills", "/ops/audit"])
    test(`K2038-UI-003 ${path.replace(WS_ID, ":id")}：タブを順に押す間、題・タブ・左のメニューが一度も消えず、タブの並びも変わらない`, async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, path);
      // 1 社の画面は、横の「ワークスペースの情報」も在り続ける
      const side = path.includes("/tenants/") ? ['#k-main aside[aria-label="ワークスペースの情報"]'] : [];
      await watch(page, [tablist, ...side]);
      await pressAll(page, page.locator(`${tablist} [role="tab"]`), path);
    });

  test("K2038-UI-004 プランの見方の札（いまのプラン・変える案・記録・Claude から使う）と、配るものの中のメニュー（操作・ひな形）で頁を移る間、題・札・中のメニュー・左のメニューが消えない", async ({
    page,
    baseURL,
  }) => {
    const plans = group("プランの見方");
    await open(page, baseURL, "/ops/plans");
    await watch(page, [plans]);
    for (const [name, path] of [
      ["記録", "/ops/plans/history"],
      ["Claude から使う", "/ops/plans/mcp"],
      ["変える案", `/ops/plans/proposals/${PROPOSAL_ID}`],
      ["いまのプラン", "/ops/plans"],
    ] as const) {
      await page.locator(`${plans} button`, { hasText: name }).click();
      await expectArrived(page, (u) => u.pathname === path, { message: `［${name}］→ ${path}` });
      await settled(page);
      await steady(page, `プランの見方［${name}］`);
    }
    const nav = '#k-main nav[aria-label="配るものの中"]';
    await page.goto(`${local(baseURL)}/ops/skills/operations`);
    await settled(page);
    await watch(page, [nav]);
    for (const path of ["/ops/skills/templates", "/ops/skills/operations"]) {
      await page.locator(`${nav} a[href="${path}"]`).click();
      await expectArrived(page, (u) => u.pathname === path);
      await settled(page);
      await steady(page, path);
    }
  });

  test("K2038-UI-005 受信箱：行を押して 1 件を開く・次の行・戻る・進む の間、一覧・札・横のワークスペースの様子・左のメニューが一度も消えない", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops/support?box=mine");
    const keep = [group("箱"), group("種類"), "#k-main .k-oq-list", "#k-main .k-ops2-side"];
    await expect(page.locator("#k-main .k-ops2-side")).toBeVisible();
    // 横の様子の字は 1 件ごとに替わるので、在ることだけを見る
    await watch(page, keep, keep.slice(0, 3));
    for (const r of [INBOX_A[1]!, INBOX_A[0]!]) {
      await page.locator("#k-main .k-oq-list li", { hasText: r.title }).click();
      await expect(page.locator("#k-main .k-oq-thread")).toHaveAttribute("aria-label", r.title);
      await settled(page);
      await steady(page, r.title);
    }
    await page.goBack();
    await expect(page.locator("#k-main .k-oq-thread")).toHaveAttribute("aria-label", INBOX_A[1]!.title);
    await page.goBack();
    await expect(page.locator("#k-main .k-oq-thread")).toHaveCount(0);
    await page.goForward();
    await expect(page.locator("#k-main .k-oq-thread")).toHaveAttribute("aria-label", INBOX_A[1]!.title);
    await steady(page, "戻る・進む");
  });

  test("K2038-UI-006 一覧から 1 件（ワークスペース・お知らせ）を開いて戻る間、頁を読み直さず、左のメニューと題が一度も消えない", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops");
    await watch(page);
    await page.locator("#k-main a", { hasText: WS_A[0]!.name }).first().click();
    await expectArrived(page, (u) => u.pathname === `/ops/tenants/${WS_A[0]!.id}`);
    await settled(page);
    await steady(page, "1 社を開く");
    await page.goBack();
    await expectArrived(page, (u) => u.pathname === "/ops");
    await settled(page);
    await steady(page, "1 社から戻る");
    await page.locator(`${MENU} a[href="/ops/notices"]`).click();
    await expectArrived(page, (u) => u.pathname === "/ops/notices");
    await page.locator("#k-main a", { hasText: NOTICES_A[0]!.title }).first().click();
    await expectArrived(page, (u) => u.pathname === `/ops/notices/${NOTICES_A[0]!.id}`);
    await settled(page);
    await steady(page, "お知らせを開く");
    await page.goBack();
    await expectArrived(page, (u) => u.pathname === "/ops/notices");
    await settled(page);
    await steady(page, "お知らせから戻る");
  });

  test("K2038-UI-007 請求の月を替えて待つ間、前の月の数と表を薄く出したまま（中は押せない）。答えが来たら新しい月の数に替わる", async ({
    page,
    baseURL,
  }) => {
    const { bills } = await open(page, baseURL, "/ops/billing");
    const before = await page.locator("#k-main .k-op-stat-label").first().innerText();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/api\/v1\/ops\/invoices(\?|$)/, async (r) => {
      await held;
      await r.fallback();
    });
    const asked = bills.listQueries.length;
    await page.getByRole("combobox", { name: "月", exact: true }).click();
    await page.getByRole("option", { name: "9 月分", exact: true }).click();
    await expect(page.locator("#k-main [data-stale]").first()).toBeVisible();
    await expect(page.locator("#k-main .k-op-stat-label").first()).toHaveText(before);
    await expect(page.locator("#k-main .k-page-loading-body")).toHaveCount(0);
    expect(await page.locator("#k-main [data-stale]").evaluateAll((l) => l.every((e) => e.hasAttribute("inert")))).toBe(
      true,
    );
    release();
    await settled(page);
    await expect.poll(() => bills.listQueries.length).toBe(asked + 1);
    await expect(page.locator("#k-main .k-op-stat-label").first()).not.toHaveText(before);
  });
});

/** 画面の幅の外に出ている、押せる物・字の箱（横に送れる箱の中の物は除く） */
const outside = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const wide = document.documentElement.clientWidth;
    const scrolls = (e: Element | null): boolean => {
      for (let p = e?.parentElement ?? null; p; p = p.parentElement)
        if (["auto", "scroll"].includes(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true;
      return false;
    };
    return [...document.querySelectorAll("#k-main :is(button, a, input, textarea, h1, h3, b, p, dd)")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 1 && r.height > 1 && (r.right > wide + 1 || r.left < -1) && !scrolls(e);
      })
      .map((e) => `${e.tagName}：${(e.textContent ?? "").slice(0, 30)}`);
  });

test.describe("K-2038 スマホの幅", () => {
  for (const width of [320, 375, 430])
    test(`K2038-UI-008 幅 ${width}：運営の全部の頁で横のはみ出しが 0・押せる物と字が画面の外に出ない`, async ({
      page,
      baseURL,
    }) => {
      test.setTimeout(180_000);
      await open(page, baseURL, "/ops", false);
      await page.setViewportSize({ width, height: 812 });
      for (const path of PAGES) {
        await page.goto(`${local(baseURL)}${path}`);
        await settled(page);
        expect.soft(await overflowX(page), `${path} 横のはみ出し`).toBeLessThanOrEqual(0);
        expect.soft(await outside(page), `${path} 画面の外の物`).toEqual([]);
      }
    });

  test("K2038-UI-009 幅 375 の受信箱：行を押すと一覧の代わりにその 1 件が出て、［一覧に戻る］で一覧に戻る", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops", false);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${local(baseURL)}/ops/support?box=mine`);
    const list = page.locator("#k-main .k-oq-list");
    await list.locator("li").first().click();
    await expect(page.locator("#k-main .k-oq-thread")).toBeInViewport();
    await expect(list).toBeHidden();
    await page.getByRole("button", { name: "一覧に戻る", exact: true }).click();
    await expect(list).toBeVisible();
    await expect(page.locator("#k-main .k-oq-thread")).toHaveCount(0);
  });

  test("K2038-UI-010 幅 320：大きい金額・切れ目の無い長い名前が箱の外に出ない。札は指で押せる高さ（32 以上）", async ({
    page,
    baseURL,
  }) => {
    const { bills } = await open(page, baseURL, "/ops", false);
    bills.on.list = () => ({
      status: 200,
      body: {
        data: BILLS_A.map((b, i) =>
          i === 0 ? { ...b, amount_total: 1_234_567_890, workspace: { ...b.workspace, name: LONG } } : b,
        ),
      },
    });
    await page.setViewportSize({ width: 320, height: 812 });
    await page.goto(`${local(baseURL)}/ops/billing`);
    await settled(page);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    expect(await outside(page)).toEqual([]);
    const cut = await page
      .locator("#k-main :is(.k-op-stat, .k-f12-rt-card)")
      .evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(cut).toEqual([]);
    const heights = await page
      .locator("#k-main .k-op-chip")
      .evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(0);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(32);
  });
});
