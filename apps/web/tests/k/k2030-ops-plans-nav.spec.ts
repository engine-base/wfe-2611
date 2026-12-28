// K-2030「運営のプランを配るものの外に出す（左のメニューに独立した行・道 /ops/plans・頁の頭の行き先からプランを外す・古い道は送る）」の画面の試験（実 Chrome）。
//   決める人 2026-12-27「これプランなんだから配るもんじゃないだろうが。」／2026-12-28「プランが配るものの下に入ったままで、左メニューに独立していません。」
//   正の絵：下絵 /dev/mock/v2/v2-ops-plans（左のメニューの「配るもの」のすぐ下に独立した行「プラン」・絵は CreditCard）。
//   見ること：① 左のメニュー（375 は引き出し）に「プラン」が配るもののすぐ下に 1 つ ② プランの 5 頁で今の印は「プラン」だけ・配るものの頁で今の印は「配るもの」だけ
//     ③ 頁の頭の「配るものの中」にプランの行き先が無い（プランの頁には行き先の行そのものが無い） ④ 古い道 /ops/skills/plans とその下は、問い合わせの字を付けたまま /ops/plans の同じ下の道へ着く。
//   「プラン」を出すのは plan_propose か plan_decide を持つ運営の人（プランを読む口 listOpsPlans の中の確かめと同じ）。
//   口は網の手前で差し替える（ops-mock.ts → ops-plans-mock.ts → ops-plan-mcp-mock.ts → ops-templates-mock.ts）。今は ops-plans-mock.ts の NOW に止める。固定の待ちは使わない。
//   D-200.4・D-200.5・D-200.16：運営の人なら誰にでも出る 3 行（運営の記録・AI の動かし方と使用量・開示資料）が、できることで出る項目の下に増えた。
//   題の「n つ」はできることで出る項目の数。並びの期待は 3 行を入れた全部（ops-mock.ts の withExtra）で、ほかの行が混ざれば赤になる
//   K-2038：読み中のメニューの棒は、誰にでも出る 3 行の分も置くので 7 → 10 に替えた（11_tickets/K-2038.md「前からの試験を替えた所」）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-2030.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { overflowX } from "./f12-mock-kit";
import { MENU, local, mockOps, shellOf, signInOps, uid, withExtra, type OpsMock } from "./ops-mock";
import { ME, mockPlans, NOW, PROPOSAL_ID, type PlansMock } from "./ops-plans-mock";
import { mockPlanMcp, type McpMock } from "./ops-plan-mcp-mock";
import { mockTemplates } from "./ops-templates-mock";

const DRAWER = 'nav[aria-label="運営のメニュー（引き出し）"]';
const KEY = "kaname.shell-view-ops";
const TOKEN = "tok-k965";
const PLANS = "/ops/plans";
const OLD = "/ops/skills/plans";
/** 左のメニューの「配るもの」の着く先（K-2032：3 つのタブの頁。ひな形へは送らない） */
const SKILLS = "/ops/skills";
const TPL = "/ops/skills/templates";
const OPERATIONS = "/ops/skills/operations";
const MOCK = "/dev/mock/v2/v2-ops-plans";
/** できることの全部（ops-team-mock.ts の CAPS と同じ 9 つ） */
const ALL = ["inquiry", "peek", "money", "stop", "notice", "distribute", "plan_propose", "plan_decide", "ops_people"];
const NAV_ALL = withExtra(["ワークスペース", "問い合わせ", "お知らせ", "請求", "配るもの", "プラン", "運営の人"]);
/** プランの 5 頁：道・題・いまの場所の字 */
const PLAN_PAGES: readonly (readonly [string, string, readonly string[]])[] = [
  [PLANS, "プラン", ["プラン"]],
  [`${PLANS}/history`, "プランの記録", ["プラン", "プランの記録"]],
  [`${PLANS}/mcp`, "Claude から使える物", ["プラン", "Claude から使える物"]],
  [`${PLANS}/new?plan=business`, "ビジネスの値段を変える案", ["プラン", "ビジネスの値段を変える案"]],
  [`${PLANS}/proposals/${PROPOSAL_ID}`, "チーム v1 → v2 の案", ["プラン", "チーム v1 → v2 の案"]],
];

interface World {
  ops: OpsMock;
  plans: PlansMock;
  mcp: McpMock;
}
/** 口の作り物を置く（外枠の答えのできることを caps に） */
async function world(page: Page, caps: readonly string[]): Promise<World> {
  await page.clock.setFixedTime(NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: ME.member_id, caps: [...caps] } }) },
  });
  const w: World = { ops, plans: await mockPlans(page), mcp: await mockPlanMcp(page) };
  await mockTemplates(page);
  return w;
}
/** 運営のログインを通して path に入る */
async function open(
  page: Page,
  baseURL: string | undefined,
  path: string = PLANS,
  caps: readonly string[] = ALL,
  width = 1440,
): Promise<World> {
  const w = await world(page, caps);
  await signInOps(page, local(baseURL), path, width);
  return w;
}
const labels = (page: Page, nav = MENU) => page.locator(`${nav} .k-nav-item .k-nav-label`);
const items = (page: Page, nav = MENU) => page.locator(`${nav} .k-nav-item`);
const item = (page: Page, label: string, nav = MENU) => {
  const name = page.locator(".k-nav-label", { hasText: new RegExp(`^${label}$`) });
  return page.locator(`${nav} .k-nav-item`).filter({ has: name });
};
/** 今の印（aria-current="page"）が付いた項目の字 */
const here = (page: Page, nav = MENU) => page.locator(`${nav} .k-nav-item[aria-current="page"] .k-nav-label`);
const skels = (page: Page) => page.locator(`${MENU} .k-nav-skel`);
const crumbs = (page: Page) => page.locator('nav[aria-label="いまの場所"] li > :not(.k-crumb-sep)');
const subnav = (page: Page) => page.getByRole("navigation", { name: "配るものの中", exact: true });
const h1 = (page: Page) => page.locator(".k-page-head h1");
const pathOf = (page: Page): string => {
  const u = new URL(page.url());
  return `${u.pathname}${u.search}`;
};
/** 「プラン」が 1 つで、配るもののすぐ下に在る */
async function expectPlanRow(page: Page, nav = MENU): Promise<void> {
  await expect(item(page, "プラン", nav)).toHaveCount(1);
  const all = await labels(page, nav).allInnerTexts();
  expect(all.indexOf("プラン"), all.join("・")).toBe(all.indexOf("配るもの") + 1);
  expect(all.indexOf("配るもの"), all.join("・")).toBeGreaterThanOrEqual(0);
}
/** 開く前に 1 回だけ印と残した運営の印を置く（kept が null なら残した印を置かない） */
async function seed(page: Page, kept: object | null): Promise<void> {
  await page.addInitScript(
    ({ token, key, value }) => {
      if (window.sessionStorage.getItem("k2030-seeded")) return;
      window.sessionStorage.setItem("k2030-seeded", "1");
      window.localStorage.setItem("kaname.token", token);
      if (value) window.localStorage.setItem(key, value);
    },
    { token: TOKEN, key: KEY, value: kept ? JSON.stringify(kept) : "" },
  );
}
/** 外枠の口を止める（放すと作り物の答え） */
async function holdShell(page: Page): Promise<() => void> {
  let go!: () => void;
  const held = new Promise<void>((r) => (go = r));
  await page.route(/\/api\/v1\/ops\/shell$/, async (route) => {
    await held;
    await route.fallback();
  });
  return () => go();
}

test.describe("K-2030 左のメニューの独立した行「プラン」", () => {
  test("K2030-UI-001 できることの全部を持つ人で /ops：左のメニューは上から ワークスペース・問い合わせ・お知らせ・請求・配るもの・プラン、下に 運営の人。「プラン」は 1 つで行き先 /ops/plans・配るもののすぐ下・配るものとは別の絵。今の印は ワークスペース だけ", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops");
    await expect(labels(page)).toHaveText(NAV_ALL);
    await expectPlanRow(page);
    await expect(item(page, "プラン")).toHaveAttribute("href", PLANS);
    await expect(item(page, "配るもの")).toHaveAttribute("href", "/ops/skills");
    await expect(item(page, "プラン").locator("svg.lucide-credit-card")).toHaveCount(1);
    await expect(item(page, "配るもの").locator("svg.lucide-credit-card")).toHaveCount(0);
    await expect(here(page)).toHaveText(["ワークスペース"]);
  });

  test("K2030-UI-002 プランの 5 頁（いまのプラン・記録・Claude から使う・案を作る・案）：今の印は「プラン」の 1 つだけで「配るもの」には付かない。題といまの場所の頭は「プラン」（中の頁は プラン › 題・「プラン」は /ops/plans への行き先）", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops");
    for (const [path, title, trail] of PLAN_PAGES) {
      await page.goto(`${local(baseURL)}${path}`);
      await expect(h1(page), path).toHaveText(title);
      await expect(here(page), path).toHaveText(["プラン"]);
      await expect(item(page, "配るもの"), path).not.toHaveAttribute("aria-current", "page");
      await expect(crumbs(page), path).toHaveText([...trail]);
      if (trail.length > 1)
        await expect(
          page.locator('nav[aria-label="いまの場所"]').getByRole("link", { name: "プラン", exact: true }),
          path,
        ).toHaveAttribute("href", PLANS);
    }
  });

  test("K2030-UI-003 配るものの頁（ひな形・操作・/ops/skills）：今の印は「配るもの」の 1 つだけで「プラン」には付かない。/ops/skills は送らずにそのまま開く（K-2032）", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, TPL);
    await expect(h1(page)).toBeVisible();
    await expect(here(page)).toHaveText(["配るもの"]);
    await expect(item(page, "プラン")).not.toHaveAttribute("aria-current", "page");
    await page.goto(`${local(baseURL)}${OPERATIONS}`);
    await expect(subnav(page).getByRole("link").filter({ hasText: "操作" })).toHaveAttribute("aria-current", "page");
    await expect(here(page)).toHaveText(["配るもの"]);
    await page.goto(`${local(baseURL)}/ops/skills`);
    await expect(h1(page)).toHaveText("配るもの");
    expect(pathOf(page)).toBe("/ops/skills");
    await expect(here(page)).toHaveText(["配るもの"]);
    await expectPlanRow(page);
  });

  test("K2030-UI-004 頁の頭の行き先：ひな形・操作の頁の「配るものの中」は 操作・ひな形 の 2 つで、プランの道へのリンクが無い。プランの 5 頁には「配るものの中」の行そのものが無い", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, TPL);
    for (const path of [TPL, OPERATIONS]) {
      await page.goto(`${local(baseURL)}${path}`);
      const links = subnav(page).getByRole("link");
      await expect(links, path).toHaveCount(2);
      await expect(links, path).toHaveText([/^操作/, /^ひな形/]);
      await expect(links.nth(0), path).toHaveAttribute("href", OPERATIONS);
      await expect(links.nth(1), path).toHaveAttribute("href", TPL);
      await expect(page.locator('#k-main a[href*="/plans"]'), path).toHaveCount(0);
    }
    for (const [path, title] of PLAN_PAGES) {
      await page.goto(`${local(baseURL)}${path}`);
      await expect(h1(page), path).toHaveText(title);
      await expect(subnav(page), path).toHaveCount(0);
      await expect(page.locator(".k-oq-subnav"), path).toHaveCount(0);
    }
  });

  test("K2030-UI-005 左のメニューで行き来する：/ops で「プラン」を押すと /ops/plans に着き今の印は プラン。「配るもの」を押すと /ops/skills に着き今の印は 配るもの。記録の頁で「プラン」を押すと /ops/plans に戻る", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops");
    await item(page, "プラン").click();
    await expectArrived(page, (u) => u.pathname === PLANS);
    await expect(h1(page)).toHaveText("プラン");
    await expect(here(page)).toHaveText(["プラン"]);
    await item(page, "配るもの").click();
    await expectArrived(page, (u) => u.pathname === SKILLS);
    await expect(here(page)).toHaveText(["配るもの"]);
    await page.goto(`${local(baseURL)}${PLANS}/history`);
    await expect(h1(page)).toHaveText("プランの記録");
    await item(page, "プラン").click();
    await expectArrived(page, (u) => u.pathname === PLANS);
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await expect(here(page)).toHaveText(["プラン"]);
  });
});

test.describe("K-2030 古い道 /ops/skills/plans とその下は新しい道へ着く", () => {
  const MOVES: readonly (readonly [string, string, string])[] = [
    [OLD, PLANS, "プラン"],
    [`${OLD}?from=mail`, `${PLANS}?from=mail`, "プラン"],
    [`${OLD}/history`, `${PLANS}/history`, "プランの記録"],
    [`${OLD}/history?plan=team&kind=price`, `${PLANS}/history?plan=team&kind=price`, "プランの記録"],
    [`${OLD}/mcp`, `${PLANS}/mcp`, "Claude から使える物"],
    [`${OLD}/new?plan=business`, `${PLANS}/new?plan=business`, "ビジネスの値段を変える案"],
    [`${OLD}/proposals/${PROPOSAL_ID}`, `${PLANS}/proposals/${PROPOSAL_ID}`, "チーム v1 → v2 の案"],
  ];
  for (const [from, to, title] of MOVES)
    test(`K2030-UI-006 古い道 ${from.replace(PROPOSAL_ID, ":id")} を直に開く：${to.replace(PROPOSAL_ID, ":id")} に着き（問い合わせの字はそのまま）、題「${title}」・今の印は「プラン」・「配るものの中」が無い。ブラウザの［戻る］は前の頁 /ops に戻る（古い道に戻って送り直されない）`, async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, "/ops");
      await page.goto(`${local(baseURL)}${from}`);
      await expectArrived(page, (u) => `${u.pathname}${u.search}` === to);
      await expect(h1(page)).toHaveText(title);
      await expect(here(page)).toHaveText(["プラン"]);
      await expect(subnav(page)).toHaveCount(0);
      await page.goBack();
      await expectArrived(page, (u) => u.pathname === "/ops");
    });

  test("K2030-UI-007 古い道の絞り（記録の ?plan=team&kind=price）は着いた先で効く：記録の口に plan_key=team が渡り、道は /ops/plans/history?plan=team&kind=price のまま", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL, "/ops");
    await page.goto(`${local(baseURL)}${OLD}/history?plan=team&kind=price`);
    await expectArrived(page, (u) => `${u.pathname}${u.search}` === `${PLANS}/history?plan=team&kind=price`);
    await expect(h1(page)).toHaveText("プランの記録");
    const asked = () => w.plans.queries.filter((q) => q.get("plan_key") === "team").length;
    await expect.poll(asked).toBeGreaterThanOrEqual(1);
    expect(pathOf(page)).toBe(`${PLANS}/history?plan=team&kind=price`);
  });

  test("K2030-UI-008 入っていない人（外枠の口が 401）が古い道を開く：運営のログインへ移り、戻り先は新しい道（next=/ops/plans/history?plan=team）。運営のメニューは描かれない", async ({
    page,
    baseURL,
  }) => {
    const w = await world(page, ALL);
    w.ops.on.shell = () => ({ status: 401, body: { code: "UNAUTHORIZED" } });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${local(baseURL)}${OLD}/history?plan=team`);
    await expectArrived(page, /\/ops\/login\?next=%2Fops%2Fplans%2Fhistory%3Fplan%3Dteam$/);
    await expect(page.locator(MENU)).toHaveCount(0);
  });

  test("K2030-UI-009 守り：古い道に外の場所を指す問い合わせの字（?next=https://evil.example/）や、道を上る字を包んだ案の id を付けて開く：同じ場所の /ops/plans の下に着くだけで、外へ移らない", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops");
    const origin = new URL(page.url()).origin;
    await page.goto(`${local(baseURL)}${OLD}?next=${encodeURIComponent("https://evil.example/")}`);
    await expectArrived(page, (u) => u.pathname === PLANS);
    expect(new URL(page.url()).origin).toBe(origin);
    expect(new URL(page.url()).searchParams.get("next")).toBe("https://evil.example/");
    await expect(h1(page)).toHaveText("プラン");
    await page.goto(`${local(baseURL)}${OLD}/proposals/${encodeURIComponent("../../login")}`);
    await expectArrived(page, (u) => u.pathname.startsWith(`${PLANS}/proposals/`));
    expect(new URL(page.url()).origin).toBe(origin);
    await expect(page.getByText("見つかりませんでした", { exact: false }).first()).toBeVisible();
    await expect(here(page)).toHaveText(["プラン"]);
  });
});

test.describe("K-2030 できること・幅・待つ間・失敗", () => {
  test("K2030-UI-010 できることで出し分ける：distribute だけの人は 配るもの が在り プラン が無い。plan_propose だけ・plan_decide だけの人は プラン が在り 配るもの が無い。できること 0 の人はどちらも無い", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL, "/ops", ["distribute"]);
    await expect(labels(page)).toHaveText(withExtra(["ワークスペース", "配るもの"]));
    const caps = (c: string[]) => () => ({
      status: 200,
      body: { data: shellOf({ operator: { member_id: ME.member_id, caps: c } }) },
    });
    for (const [c, want] of [
      [["plan_propose"], ["ワークスペース", "プラン"]],
      [["plan_decide"], ["ワークスペース", "プラン"]],
      [
        ["distribute", "plan_decide"],
        ["ワークスペース", "配るもの", "プラン"],
      ],
      [[], ["ワークスペース"]],
    ] as [string[], string[]][]) {
      w.ops.on.shell = caps(c);
      const done = page.waitForResponse((r) => /\/api\/v1\/ops\/shell$/.test(r.url()));
      await page.reload();
      await done;
      await expect(labels(page), c.join(",")).toHaveText(withExtra(want));
    }
  });

  test("K2030-UI-011 メニューに無い頁を直に開く：distribute だけの人が /ops/plans を開くと、左のメニューに「プラン」は無く今の印の項目は 0・いまの場所は「プラン」。plan_decide だけの人が /ops/skills/templates を開くと「配るもの」は無く今の印は 0・/ops/plans では今の印が「プラン」", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, PLANS, ["distribute"]);
    await expect(labels(page)).toHaveText(withExtra(["ワークスペース", "配るもの"]));
    await expect(items(page).and(page.locator('[aria-current="page"]'))).toHaveCount(0);
    await expect(crumbs(page)).toHaveText(["プラン"]);
    const p2 = await page.context().newPage();
    await open(p2, baseURL, TPL, ["plan_decide"]);
    await expect(labels(p2)).toHaveText(withExtra(["ワークスペース", "プラン"]));
    await expect(items(p2).and(p2.locator('[aria-current="page"]'))).toHaveCount(0);
    await p2.goto(`${local(baseURL)}${PLANS}`);
    await expect(h1(p2)).toHaveText("プラン");
    await expect(here(p2)).toHaveText(["プラン"]);
  });

  test("K2030-UI-012 幅 375（引き出し）：左のバーは出ず、引き出しに同じ 7 つ・「プラン」は配るもののすぐ下に 1 つ。「プラン」を押すと /ops/plans に着いて引き出しが閉じ、開き直すと今の印は「プラン」だけ", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops", ALL, 375);
    await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
    await expect(page.locator(MENU)).toBeHidden();
    await expect(labels(page, DRAWER)).toHaveText(NAV_ALL);
    await expectPlanRow(page, DRAWER);
    await item(page, "プラン", DRAWER).click();
    await expectArrived(page, (u) => u.pathname === PLANS);
    await expect(page.locator(DRAWER)).toHaveCount(0);
    await expect(h1(page)).toHaveText("プラン");
    await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
    await expect(here(page, DRAWER)).toHaveText(["プラン"]);
  });

  test("K2030-UI-013 幅 375 で古い道を開く：/ops/plans/history?plan=team に着き、題「プランの記録」・横のはみ出し 0・引き出しの今の印は「プラン」", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, "/ops", ALL, 375);
    await page.goto(`${local(baseURL)}${OLD}/history?plan=team`);
    await expectArrived(page, (u) => `${u.pathname}${u.search}` === `${PLANS}/history?plan=team`);
    await expect(h1(page)).toHaveText("プランの記録");
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
    await expect(here(page, DRAWER)).toHaveText(["プラン"]);
    await expectPlanRow(page, DRAWER);
  });

  for (const w of [320, 375, 768, 1024, 1440])
    test(`K2030-UI-014 横にはみ出さない（幅 ${w}・できることの全部・/ops と /ops/plans）。768 以上は左のバーに「プラン」の行が 1 つ（768 は字を隠すレールで title が「プラン」）`, async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, "/ops", ALL, w);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      await page.goto(`${local(baseURL)}${PLANS}`);
      await expect(h1(page)).toHaveText("プラン");
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      if (w >= 768) {
        await expect(page.locator(`${MENU} .k-nav-item[title="プラン"]`)).toHaveCount(1);
        await expect(page.locator(`${MENU} .k-nav-item[title="プラン"]`)).toHaveAttribute("aria-current", "page");
      } else await expect(page.locator(MENU)).toBeHidden();
    });

  test("K2030-UI-015 外枠の口を待つ間に /ops/plans を開く：残した印（できることの全部）が在れば、答えの前から 7 つが出て今の印は「プラン」・いまの場所は「プラン」・棒 0。答えの後も今の印は「プラン」のまま（配るものに一度も付かない）", async ({
    page,
  }) => {
    await world(page, ALL);
    await page.addInitScript(() => {
      const w = window as unknown as { __k2030Here: string[] };
      w.__k2030Here = [];
      const grab = () => {
        const marked = document.querySelectorAll('nav .k-nav-item[aria-current="page"] .k-nav-label');
        for (const el of Array.from(marked)) {
          const t = (el.textContent ?? "").trim();
          if (t && !w.__k2030Here.includes(t)) w.__k2030Here.push(t);
        }
      };
      new MutationObserver(grab).observe(document, { childList: true, subtree: true, attributes: true });
    });
    await seed(page, { v: 1, member_id: uid(0x9a1), caps: ALL });
    const release = await holdShell(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect((await page.goto(PLANS))?.status()).toBe(200);
    await expect(labels(page)).toHaveText(NAV_ALL);
    await expect(skels(page)).toHaveCount(0);
    await expect(here(page)).toHaveText(["プラン"]);
    await expect(crumbs(page)).toHaveText(["プラン"]);
    release();
    await expect(h1(page)).toHaveText("プラン");
    await expect(here(page)).toHaveText(["プラン"]);
    const marked = await page.evaluate(() => (window as unknown as { __k2030Here: string[] }).__k2030Here);
    expect(marked).toEqual(["プラン"]);
  });

  test("K2030-UI-016 残した印が無く外枠の口を待つ間に /ops/plans を開く：メニューの所に棒 10・項目 0。答え（できることの全部）で 7 つになり今の印は「プラン」", async ({
    page,
  }) => {
    await world(page, ALL);
    await seed(page, null);
    const release = await holdShell(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect((await page.goto(PLANS))?.status()).toBe(200);
    await expect(skels(page)).toHaveCount(10);
    await expect(items(page)).toHaveCount(0);
    release();
    await expect(labels(page)).toHaveText(NAV_ALL);
    await expect(skels(page)).toHaveCount(0);
    await expect(here(page)).toHaveText(["プラン"]);
  });

  test("K2030-UI-017 失敗：残した印（plan_propose）が在り外枠の口が 503 で /ops/plans を開く：メニューは ワークスペース・プラン・今の印は「プラン」・数の印 0。プランの一覧の口が 503 のときは［もう一度］が出て、今の印といまの場所は「プラン」のまま", async ({
    page,
  }) => {
    const w = await world(page, ALL);
    w.ops.on.shell = () => ({ status: 503, body: { code: "E-PAGE-003" } });
    w.plans.on.plans = () => ({ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
    await seed(page, { v: 1, member_id: uid(0x9a1), caps: ["plan_propose"] });
    await page.setViewportSize({ width: 1440, height: 900 });
    expect((await page.goto(PLANS))?.status()).toBe(200);
    await expect(page.getByRole("button", { name: "もう一度", exact: true })).toBeVisible();
    await expect(labels(page)).toHaveText(withExtra(["ワークスペース", "プラン"]));
    await expect(here(page)).toHaveText(["プラン"]);
    await expect(page.locator(`${MENU} .k-nav-badge`)).toHaveCount(0);
    await expect(crumbs(page)).toHaveText(["プラン"]);
  });

  test("K2030-UI-018 操作の揺れ：/ops/plans に居て「プラン」を押しても道は /ops/plans のまま（題は 1 つ）。/ops で「プラン」を続けて 2 回押しても /ops/plans に着き、題「プラン」は 1 つ・一覧の口は 2 回を超えない", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL, PLANS);
    await expect(h1(page)).toHaveText("プラン");
    await item(page, "プラン").click();
    await expectArrived(page, (u) => `${u.pathname}${u.search}` === PLANS);
    await expect(h1(page)).toHaveCount(1);
    await page.goto(`${local(baseURL)}/ops`);
    await expect(item(page, "プラン")).toBeVisible();
    const before = w.plans.calls.filter((c) => c.startsWith("GET /api/v1/ops/plans")).length;
    await item(page, "プラン").dblclick();
    await expectArrived(page, (u) => u.pathname === PLANS);
    await expect(h1(page)).toHaveCount(1);
    await expect(h1(page)).toHaveText("プラン");
    await expect(here(page)).toHaveText(["プラン"]);
    await expect
      .poll(() => w.plans.calls.filter((c) => c.startsWith("GET /api/v1/ops/plans")).length - before)
      .toBeLessThanOrEqual(2);
  });

  test("K2030-UI-019 書きかけで左のメニューの「配るもの」を押す（Claude から使う頁でスイッチを変えたまま）：共通の確かめ「この頁から移りますか」が出て、［戻って書き続ける］で道は /ops/plans/mcp・今の印は「プラン」のまま。もう一度押して［移る（書いた内容を捨てる）］で /ops/skills に着き、今の印は「配るもの」", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, `${PLANS}/mcp`);
    await page.getByRole("switch", { name: "チームで実行", exact: true }).click();
    await item(page, "配るもの").click();
    const leave = page.getByRole("alertdialog").filter({ hasText: "この頁から移りますか" });
    await expect(leave).toBeVisible();
    await leave.getByRole("button", { name: "戻って書き続ける", exact: true }).click();
    await expectArrived(page, (u) => u.pathname === `${PLANS}/mcp`);
    await expect(here(page)).toHaveText(["プラン"]);
    await item(page, "配るもの").click();
    await expect(leave).toBeVisible();
    await leave.getByRole("button", { name: "移る（書いた内容を捨てる）", exact: true }).click();
    await expectArrived(page, (u) => u.pathname === SKILLS);
    await expect(here(page)).toHaveText(["配るもの"]);
  });
});

test.describe("K-2030 下絵と本番", () => {
  for (const w of [1440, 375])
    test(`K2030-UI-020 下絵 v2-ops-plans と本番 /ops/plans（できることの全部・幅 ${w}）：左のメニュー（375 は引き出し）の「プラン」は 1 つ（下絵で二重に出ない）・配るもののすぐ下・絵が同じ・今の印は「プラン」だけ。上の 6 つの字の並びが同じ。どちらも横のはみ出し 0`, async ({
      page,
      baseURL,
    }) => {
      const nav = w < 768 ? DRAWER : MENU;
      const shape = async () => {
        const all = await labels(page, nav).allInnerTexts();
        return {
          top: all.slice(0, all.indexOf("プラン") + 1),
          plans: all.filter((t) => t === "プラン").length,
          here: await here(page, nav).allInnerTexts(),
          icon: await item(page, "プラン", nav)
            .locator("svg")
            .first()
            .evaluate((e) => e.innerHTML),
        };
      };
      await page.setViewportSize({ width: w, height: w < 768 ? 812 : 900 });
      expect((await page.goto(MOCK))?.status()).toBe(200);
      await expect(h1(page)).toHaveText("プラン");
      if (w < 768) await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
      await expect(item(page, "プラン", nav)).toHaveCount(1);
      const drawn = await shape();
      expect(drawn.top).toEqual(NAV_ALL.slice(0, 6));
      expect(drawn.plans).toBe(1);
      expect(drawn.here).toEqual(["プラン"]);
      await expect(item(page, "プラン", nav)).toHaveAttribute("href", MOCK);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      await open(page, baseURL, PLANS, ALL, w);
      await expect(h1(page)).toHaveText("プラン");
      if (w < 768) await page.getByRole("button", { name: "メニューを開く", exact: true }).click();
      await expect(item(page, "プラン", nav)).toHaveCount(1);
      expect(await shape()).toEqual(drawn);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
    });
});
