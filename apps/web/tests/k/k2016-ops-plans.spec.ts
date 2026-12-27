// K-2016「運営のプランの頁（/ops/skills/plans と中の 4 頁）を 配るもの の外に出す」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-ops-plans（features/V2/ops-plans）。本体の頁と下絵の違いのうち、今ある口のままで直せる 2 つを見る：
//     ① 頁の頭の「配るものの中：操作・ひな形・プラン」を、プランの 5 頁では出さない ② いまの場所は「プラン」・中の頁は「プラン › その頁の題」。
//   口が要る 3 つ（おすすめにする・名前を変える欄・AI の使用量の上限）は、口ができるまで本体に出さない（K2016-UI-015 が今の形を固める）。
//   口は網の手前で差し替える（ops-mock.ts → ops-plans-mock.ts → ops-plan-mcp-mock.ts → ops-templates-mock.ts）。今は ops-plans-mock.ts の NOW に止める。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-2016.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { overflowX } from "./f12-mock-kit";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { ME, mockPlans, NOW, PLANS_A, PROPOSAL_ID, proposalOf, type PlansMock } from "./ops-plans-mock";
import { mockPlanMcp, type McpMock } from "./ops-plan-mcp-mock";
import { mockTemplates } from "./ops-templates-mock";
import { uid } from "./ops-answers";
import { expectArrived } from "../_lib/arrive";

const PATH = "/ops/skills/plans";
const NEW_TEAM = `${PATH}/new?plan=team`;
const ONE = `${PATH}/proposals/${PROPOSAL_ID}`;
const HISTORY = `${PATH}/history`;
const MCP = `${PATH}/mcp`;
const TPL = "/ops/skills/templates";
const OPS = "/ops/skills/operations";
const ADD_ID = uid(0x2016);
const ALL_CAPS = ["plan_propose", "plan_decide", "distribute"];
const UNAVAILABLE = { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };

const T_EDIT = "チームの値段を変える案";
const T_REVIEW = "チーム v1 → v2 の案";
const T_ADD = "新しいプラン「スタート」の案";
const T_LOG = "プランの記録";
const T_MCP = "Claude から使える物";

interface World {
  plans: PlansMock;
  mcp: McpMock;
}
async function open(
  page: Page,
  baseURL: string | undefined,
  path = PATH,
  setup: (w: World) => void = () => undefined,
  caps: readonly string[] = ALL_CAPS,
  width = 1440,
): Promise<World> {
  await page.clock.setFixedTime(NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: ME.member_id, caps: [...caps] } }) },
  });
  const w: World = { plans: await mockPlans(page), mcp: await mockPlanMcp(page) };
  await mockTemplates(page);
  setup(w);
  await signInOps(page, local(baseURL), path, width);
  return w;
}
/** いまの場所の字（区切りの › を除く） */
const crumbs = (page: Page) => page.locator('nav[aria-label="いまの場所"] li > :not(.k-crumb-sep)');
const crumbNav = (page: Page) => page.getByRole("navigation", { name: "いまの場所", exact: true });
const subnav = (page: Page) => page.getByRole("navigation", { name: "配るものの中", exact: true });
const chips = (page: Page) => page.getByRole("group", { name: "プランの見方", exact: true });
const h1 = (page: Page) => page.locator(".k-page-head h1");
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** 中の頁の形：題・「プラン › 題」・親の行き先・今の印・「配るものの中」が無い */
async function expectInner(page: Page, title: string): Promise<void> {
  await expect(h1(page)).toHaveText(title);
  await expect(crumbs(page)).toHaveText(["プラン", title]);
  await expect(crumbNav(page).getByRole("link", { name: "プラン", exact: true })).toHaveAttribute("href", PATH);
  await expect(crumbNav(page).getByRole("link")).toHaveCount(1);
  await expect(crumbNav(page).locator('[aria-current="page"]')).toHaveText(title);
  await expect(subnav(page)).toHaveCount(0);
}
/** 新しいプランの案（決める人を待っている・K-1935 の形） */
const addProposal = () =>
  proposalOf({
    id: ADD_ID,
    plan_key: "p1a2b3c4d",
    plan_name: "スタート",
    from_version: null,
    to_version: 1,
    before: {},
    changes: {
      price_monthly: 8000,
      member_limit: 5,
      trial_days: 14,
      name: "スタート",
      base_plan_key: "team",
      base_plan_name: "チーム",
    },
    existing_policy: "keep",
    notice_days: null,
    new_from: null,
  });
const draft = (o: Record<string, unknown> = {}) =>
  proposalOf({ state: "draft", can_edit: true, can_decide: false, submitted_at: null, ...o });

test.describe("K-2016 運営のプランの頁を 配るもの の外に出す", () => {
  test("K2016-UI-001 いまのプラン（/ops/skills/plans）：題「プラン」・いまの場所は「プラン」の 1 つ（押せる親は無い）・頁の頭に「配るものの中」が無い・札「プランの見方」の 4 つと 3 つの箱は今のまま", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    await expect(h1(page)).toHaveText("プラン");
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await expect(crumbNav(page).getByRole("link")).toHaveCount(0);
    await expect(crumbNav(page).locator('[aria-current="page"]')).toHaveText("プラン");
    await expect(subnav(page)).toHaveCount(0);
    await expect(page.locator(".k-oq-subnav")).toHaveCount(0);
    for (const label of ["いまのプラン", "変える案", "記録", "Claude から使う"])
      await expect(chips(page).getByRole("button", { name: new RegExp(`^${label}`) })).toBeVisible();
    await expect(page.locator(".k-oq-plans .k-op-card")).toHaveCount(3);
  });

  test("K2016-UI-002 記録（/ops/skills/plans/history）：題「プランの記録」・いまの場所は「プラン › プランの記録」（「プラン」は /ops/skills/plans への行き先・終わりに今の印）・「配るものの中」が無い", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, HISTORY);
    await expectInner(page, T_LOG);
    // 札で絞っても（?plan=team・?kind=price）いまの場所は同じ
    await page.goto(`${local(baseURL)}${HISTORY}?plan=team&kind=price`);
    await expectInner(page, T_LOG);
  });

  test("K2016-UI-003 新しい案を作る（/ops/skills/plans/new?plan=team）：題「チームの値段を変える案」・いまの場所は「プラン › チームの値段を変える案」・「配るものの中」が無い", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, NEW_TEAM, (w) => {
      // チームに開いている案が無い形（新しい案を作れる）
      w.plans.on.plans = () => ({
        status: 200,
        body: { data: PLANS_A.map((p) => (p.plan_key === "team" ? { ...p, proposal: null } : p)) },
      });
    });
    await expectInner(page, T_EDIT);
  });

  test("K2016-UI-004 決める人を待っている案（/ops/skills/plans/proposals/<id>）：題「チーム v1 → v2 の案」・いまの場所は「プラン › チーム v1 → v2 の案」。決めた案・自分の案（押せない形）も同じ", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL, ONE);
    await expectInner(page, T_REVIEW);
    w.plans.on.proposals = () => ({
      status: 200,
      body: { data: [proposalOf({ state: "decided", can_decide: false, decider: ME })] },
    });
    await page.reload();
    await expectInner(page, T_REVIEW);
    w.plans.on.proposals = () => ({ status: 200, body: { data: [proposalOf({ can_decide: false, proposer: ME })] } });
    await page.reload();
    await expectInner(page, T_REVIEW);
    await expect(page.getByText("自分の案は自分で決められません", { exact: true })).toBeVisible();
  });

  test("K2016-UI-005 直せる案（下書き・差し戻された）の頁：作る形で開き、題もいまの場所の終わりも「チームの値段を変える案」", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL, ONE, (x) => {
      x.plans.on.proposals = () => ({ status: 200, body: { data: [draft()] } });
    });
    await expectInner(page, T_EDIT);
    w.plans.on.proposals = () => ({
      status: 200,
      body: { data: [draft({ state: "returned", decider: ME, return_reason: "上げ幅が大きい" })] },
    });
    await page.reload();
    await expectInner(page, T_EDIT);
  });

  test("K2016-UI-006 新しいプランの案の頁：題もいまの場所の終わりも「新しいプラン「スタート」の案」", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, `${PATH}/proposals/${ADD_ID}`, (w) => {
      w.plans.on.proposals = () => ({ status: 200, body: { data: [addProposal(), proposalOf()] } });
    });
    await expectInner(page, T_ADD);
  });

  test("K2016-UI-007 Claude から使う（/ops/skills/plans/mcp）：題「Claude から使える物」・いまの場所は「プラン › Claude から使える物」・「配るものの中」が無い。変えて確かめの小窓（題「Claude から使える物を変える」）に進んでも、いまの場所は同じ", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, MCP);
    await expectInner(page, T_MCP);
    await page.getByRole("switch", { name: "チームで実行", exact: true }).click();
    await page.locator(".k-page-head").getByRole("button", { name: "確かめて保存する…", exact: true }).click();
    // 確かめの面は小窓（共通の Confirm・role="alertdialog"・k1518-plan-mcp-save.spec.ts と同じ掴み方）。頁の題は「Claude から使える物」のまま
    await expect(
      page
        .getByRole("alertdialog")
        .filter({ has: page.getByRole("heading", { name: "Claude から使える物を変える", exact: true }) }),
    ).toBeVisible();
    await expect(h1(page)).toHaveText(T_MCP);
    await expect(crumbs(page)).toHaveText(["プラン", T_MCP]);
    await expect(subnav(page)).toHaveCount(0);
  });

  test("K2016-UI-008 いまの場所の「プラン」を押す：記録の頁から /ops/skills/plans へ移り、いまの場所は「プラン」だけになる。Claude から使う頁で変えたままなら共通の確かめ「この頁から移りますか」が出て、戻ると頁のまま・移るで /ops/skills/plans", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, HISTORY);
    await expectInner(page, T_LOG);
    await crumbNav(page).getByRole("link", { name: "プラン", exact: true }).click();
    await expectArrived(page, /\/ops\/skills\/plans$/);
    await expect(h1(page)).toHaveText("プラン");
    await expect(crumbs(page)).toHaveText(["プラン"]);

    await page.goto(`${local(baseURL)}${MCP}`);
    await expectInner(page, T_MCP);
    await page.getByRole("switch", { name: "チームで実行", exact: true }).click();
    await crumbNav(page).getByRole("link", { name: "プラン", exact: true }).click();
    const leave = page.getByRole("alertdialog").filter({ hasText: "この頁から移りますか" });
    await expect(leave).toBeVisible();
    await leave.getByRole("button", { name: "戻って書き続ける", exact: true }).click();
    await expectArrived(page, /\/ops\/skills\/plans\/mcp$/);
    await expect(crumbs(page)).toHaveText(["プラン", T_MCP]);
    await crumbNav(page).getByRole("link", { name: "プラン", exact: true }).click();
    await leave.getByRole("button", { name: "移る（書いた内容を捨てる）", exact: true }).click();
    await expectArrived(page, /\/ops\/skills\/plans$/);
    await expect(crumbs(page)).toHaveText(["プラン"]);
  });

  test("K2016-UI-009 頁を移る：札で いまのプラン → 記録 → いまのプラン → Claude から使う と移り、ブラウザの［戻る］で戻る。いまの場所は移るたびにその頁の物に替わり、前の頁の題が残らない", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await chips(page).getByRole("button", { name: "記録", exact: true }).click();
    await expectArrived(page, /\/ops\/skills\/plans\/history$/);
    await expect(crumbs(page)).toHaveText(["プラン", T_LOG]);
    await chips(page).getByRole("button", { name: "いまのプラン", exact: true }).click();
    await expectArrived(page, /\/ops\/skills\/plans$/);
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await chips(page).getByRole("button", { name: "Claude から使う", exact: true }).click();
    await expectArrived(page, /\/ops\/skills\/plans\/mcp$/);
    await expect(crumbs(page)).toHaveText(["プラン", T_MCP]);
    await page.goBack();
    await expectArrived(page, /\/ops\/skills\/plans$/);
    await expect(crumbs(page)).toHaveText(["プラン"]);
    // 札「変える案」で、開いている案の頁へ（チームの待っている案）
    await chips(page)
      .getByRole("button", { name: /^変える案/ })
      .click();
    await expectArrived(page, new RegExp(`/ops/skills/plans/proposals/${PROPOSAL_ID}$`));
    await expect(crumbs(page)).toHaveText(["プラン", T_REVIEW]);
  });

  test("K2016-UI-010 答えを待つ間：案の頁でプランの一覧の口が答えるまで、いまの場所は「プラン」だけ（題が決まっていない）。答えた後に「プラン › チーム v1 → v2 の案」に替わる", async ({
    page,
    baseURL,
  }) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    await open(page, baseURL, ONE);
    // 後に足した route が先に効く：プランの一覧の答えだけを止める
    await page.route(/\/api\/v1\/ops\/plans$/, async (route, req) => {
      if (req.method() === "GET") await gate;
      await route.fallback();
    });
    await page.reload();
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await expect(h1(page).filter({ hasText: T_REVIEW })).toHaveCount(0);
    await expect(subnav(page)).toHaveCount(0);
    release();
    await expectInner(page, T_REVIEW);
  });

  test("K2016-UI-011 読めない・見えない・無い：案を作る頁でプランの一覧が 503 なら いまの場所は「プラン」だけで「もう一度」・押して読めたら「プラン › チームの値段を変える案」。403 は「この権限では見えない」・無い案の id と無いプランの鍵は「見つかりませんでした」で、どれも「プラン」だけ。記録の頁が 503 のときは「プラン › プランの記録」のまま「もう一度」", async ({
    page,
    baseURL,
  }) => {
    let n = 0;
    const w = await open(page, baseURL, NEW_TEAM, (x) => {
      x.plans.on.plans = () =>
        ++n === 1
          ? UNAVAILABLE
          : {
              status: 200,
              body: { data: PLANS_A.map((p) => (p.plan_key === "team" ? { ...p, proposal: null } : p)) },
            };
    });
    await expect(btn(page, "もう一度")).toBeVisible();
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await expect(subnav(page)).toHaveCount(0);
    await btn(page, "もう一度").click();
    await expectInner(page, T_EDIT);

    // 無いプランの鍵
    await page.goto(`${local(baseURL)}${PATH}/new?plan=zzz`);
    await expect(page.getByText("見つかりませんでした", { exact: false }).first()).toBeVisible();
    await expect(crumbs(page)).toHaveText(["プラン"]);
    // 無い案の id
    w.plans.on.proposals = () => ({ status: 200, body: { data: [] } });
    const before = w.plans.calls.length;
    await page.goto(`${local(baseURL)}${ONE}`);
    await expect.poll(() => w.plans.calls.length, { message: "案の頁の頼みが口に着く" }).toBeGreaterThan(before);
    await expect(page.getByText("見つかりませんでした", { exact: false }).first()).toBeVisible();
    await expect(crumbs(page)).toHaveText(["プラン"]);
    // 403
    w.plans.on.plans = () => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
    await page.goto(`${local(baseURL)}${NEW_TEAM}`);
    await expect(page.getByText("この権限では見えない", { exact: false }).first()).toBeVisible();
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await expect(subnav(page)).toHaveCount(0);
    // 記録の頁：題は口の答えに依らないので、読めない間も「プラン › プランの記録」
    w.plans.on.history = () => UNAVAILABLE;
    await page.goto(`${local(baseURL)}${HISTORY}`);
    await expect(btn(page, "もう一度")).toBeVisible();
    await expect(crumbs(page)).toHaveText(["プラン", T_LOG]);
    await expect(subnav(page)).toHaveCount(0);
  });

  test("K2016-UI-012 ひな形・操作の頁（/ops/skills/templates・/ops/skills/operations）：「配るものの中」は今のまま 操作・ひな形・プラン の 3 つで、行き先は本番の道・今の頁に今の印。「プラン」を押すと /ops/skills/plans へ移り、移った先には「配るものの中」が無い", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, TPL, undefined, ["distribute"]);
    const link = (n: string) => subnav(page).getByRole("link").filter({ hasText: n });
    await expect(subnav(page).getByRole("link")).toHaveCount(3);
    await expect(link("操作")).toHaveAttribute("href", OPS);
    await expect(link("ひな形")).toHaveAttribute("href", TPL);
    await expect(link("プラン")).toHaveAttribute("href", PATH);
    await expect(link("ひな形")).toHaveAttribute("aria-current", "page");
    await page.goto(`${local(baseURL)}${OPS}`);
    await expect(subnav(page).getByRole("link")).toHaveCount(3);
    await expect(link("操作")).toHaveAttribute("aria-current", "page");
    await expect(link("プラン")).toHaveAttribute("href", PATH);
    await link("プラン").click();
    await expectArrived(page, /\/ops\/skills\/plans$/);
    await expect(h1(page)).toHaveText("プラン");
    await expect(subnav(page)).toHaveCount(0);
    await expect(crumbs(page)).toHaveText(["プラン"]);
  });

  test("K2016-UI-013 幅：プランの 5 頁が 320・375・768・1024・1440 で横のはみ出し 0 以下。767 以下ではいまの場所は出ず（外枠の今の決まり）題だけが見え、768 以上では「プラン › 題」が見える。どの幅でも「配るものの中」が無い", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL);
    const pages: readonly (readonly [string, string])[] = [
      [PATH, "プラン"],
      [`${PATH}/new?plan=business`, "ビジネスの値段を変える案"],
      [ONE, T_REVIEW],
      [HISTORY, T_LOG],
      [MCP, T_MCP],
    ];
    for (const [path, title] of pages) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${local(baseURL)}${path}`);
      await expect(h1(page)).toHaveText(title);
      for (const width of [320, 375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await overflowX(page), `${path} ${width}`).toBeLessThanOrEqual(0);
        await expect(h1(page), `${path} ${width}`).toBeVisible();
        await expect(subnav(page), `${path} ${width}`).toHaveCount(0);
        if (width < 768) await expect(crumbNav(page), `${path} ${width}`).toBeHidden();
        else await expect(crumbs(page).last(), `${path} ${width}`).toHaveText(title);
      }
    }
  });

  test("K2016-UI-014 下絵と本番：下絵 /dev/mock/v2/v2-ops-plans の いまのプラン・記録・Claude から使える物 と、本番の同じ頁で、いまの場所の字の並び・題・札「プランの見方」の字・「配るものの中」が無いこと が同じ", async ({
    page,
    baseURL,
  }) => {
    const read = async () => ({
      crumbs: await crumbs(page).allInnerTexts(),
      h1: await h1(page).innerText(),
      chips: (await chips(page).getByRole("button").allInnerTexts()).map((t) => t.replace(/\s*\d+$/, "").trim()),
      subnav: await subnav(page).count(),
    });
    const pairs: readonly (readonly [string, string, string])[] = [
      ["/dev/mock/v2/v2-ops-plans", PATH, "プラン"],
      ["/dev/mock/v2/v2-ops-plans?state=log", HISTORY, T_LOG],
      ["/dev/mock/v2/v2-ops-plans?state=mcp", MCP, T_MCP],
    ];
    const mock: unknown[] = [];
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [href, , title] of pairs) {
      await page.goto(`${local(baseURL)}${href}`);
      await expect(crumbs(page).last()).toHaveText(title);
      mock.push(await read());
    }
    await open(page, baseURL);
    for (const [i, [, path, title]] of pairs.entries()) {
      await page.goto(`${local(baseURL)}${path}`);
      await expect(h1(page)).toHaveText(title);
      await expect(crumbs(page).last()).toHaveText(title);
      expect(await read(), path).toEqual(mock[i]);
    }
  });

  test("K2016-UI-015 口ができるまで本体に出さない物：いまのプランに札「おすすめ」と［…をおすすめにする］が無い・案を作る頁に欄「名前」（plan_name）と「AI の使用量の上限」（llm_limit）が無い・決める頁の「変わること」に行「名前」「AI の使用量の上限（月）」が無い。下書きにすると、口に送る体の鍵は今の 8 つの内だけ", async ({
    page,
    baseURL,
  }) => {
    const w = await open(page, baseURL, PATH, (x) => {
      x.plans.on.plans = () => ({
        status: 200,
        body: { data: PLANS_A.map((p) => (p.plan_key === "team" ? { ...p, proposal: null } : p)) },
      });
    });
    await expect(page.locator(".k-oq-plans .k-op-card")).toHaveCount(3);
    await expect(page.getByRole("button", { name: /おすすめにする/ })).toHaveCount(0);
    await expect(page.locator(".k-oq-plans").getByText("おすすめ", { exact: true })).toHaveCount(0);

    await page.goto(`${local(baseURL)}${NEW_TEAM}`);
    await expect(h1(page)).toHaveText(T_EDIT);
    await expect(page.locator('[name="plan_name"]')).toHaveCount(0);
    await expect(page.locator('[name="llm_limit"]')).toHaveCount(0);
    await expect(page.locator('[name="price"]')).toHaveCount(1);
    await page.locator('[name="price"]').fill("18000");
    await page.locator('[name="reason"]').fill("人数の上限に当たる会社が多いため");
    await btn(page, "下書きにする").click();
    await expect.poll(() => w.plans.bodies.create?.length ?? 0).toBe(1);
    const allowed = [
      "plan_key",
      "price_monthly",
      "member_limit",
      "trial_days",
      "existing_policy",
      "notice_days",
      "new_from",
      "reason",
    ];
    const sent = Object.keys((w.plans.bodies.create?.[0] ?? {}) as Record<string, unknown>);
    expect(sent.filter((k) => !allowed.includes(k))).toEqual([]);

    await page.goto(`${local(baseURL)}${ONE}`);
    await expect(h1(page)).toHaveText(T_REVIEW);
    const facts = page.locator(".k-op-card").filter({ hasText: "変わること" }).first();
    await expect(facts).toBeVisible();
    await expect(facts.getByText("名前", { exact: true })).toHaveCount(0);
    await expect(facts.getByText(/AI の使用量の上限/)).toHaveCount(0);
  });

  test("K2016-UI-016 字の守り：HTML の入ったプランの名前は、題にもいまの場所にも字のまま出て（2 つは同じ字）、スクリプトが動かない", async ({
    page,
    baseURL,
  }) => {
    const evil = "<img src=x onerror=window.__k2016=1>チーム";
    await open(page, baseURL, NEW_TEAM, (w) => {
      w.plans.on.plans = () => ({
        status: 200,
        body: { data: PLANS_A.map((p) => (p.plan_key === "team" ? { ...p, name: evil, proposal: null } : p)) },
      });
      w.plans.on.proposals = () => ({ status: 200, body: { data: [proposalOf({ plan_name: evil })] } });
    });
    await expectInner(page, `${evil}の値段を変える案`);
    await page.goto(`${local(baseURL)}${ONE}`);
    await expectInner(page, `${evil} v1 → v2 の案`);
    await expect(crumbNav(page).locator("img")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __k2016?: number }).__k2016)).toBeUndefined();
  });

  test("K2016-UI-017 できることが少ない人：配るもの（distribute）だけの人（案を作れない・決められない）でも、プランの頁と記録の頁は題「プラン」・いまの場所「プラン」・「配るものの中」が無い形で出る", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, PATH, undefined, ["distribute"]);
    await expect(h1(page)).toHaveText("プラン");
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await expect(subnav(page)).toHaveCount(0);
    await expect(page.locator(".k-oq-plans .k-op-card")).toHaveCount(3);
    await page.goto(`${local(baseURL)}${HISTORY}`);
    await expectInner(page, T_LOG);
  });

  test("K2016-UI-018 できることを 1 つも持たない運営の人が /ops/skills/plans を直に開く：頁は出て、題「プラン」・いまの場所「プラン」・「配るものの中」が無い", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, PATH, undefined, []);
    await expect(h1(page)).toHaveText("プラン");
    await expect(crumbs(page)).toHaveText(["プラン"]);
    await expect(subnav(page)).toHaveCount(0);
    await expect(page.locator(".k-oq-plans .k-op-card")).toHaveCount(3);
  });
});
