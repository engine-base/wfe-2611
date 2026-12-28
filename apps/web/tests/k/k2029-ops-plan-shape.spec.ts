// K-2029「プランごとの上限の行（数に限らない・0 行でもよい・人数の上限も決めなくてよい）と知らせる %・案で名前を変える・おすすめを付け替える」の画面の試験（実 Chrome・実装より先に積む）。
//   的：案を作る頁（/ops/plans/new?plan=…・直せる案の頁）の欄「名前」・升「上限と知らせ」と小窓、決める頁の「変わること」、いまのプランの箱（札「おすすめ」・［おすすめにする］）、
//   ［プランを足す］の小窓、プランの記録の行「おすすめにした」。道は K-2030 が替えた /ops/plans。
//   正の絵：下絵 /dev/mock/v2/v2-ops-plans の state default・recommend・edit・review・log と、この葉が足す shape・shape-none・shape-review。
//   口は網の手前で差し替える（ops-mock.ts → ops-plans-mock.ts）。送った体は m.bodies で見る（画面に見えた字から裏の終わりを推さない）。
//   今は ops-plans-mock.ts の NOW に止める。数・単位・% はどれも試験の中だけの見本。行 ID は 11_tickets/K-2029.md の表と 1 対 1
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { overflowX } from "./f12-mock-kit";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import {
  count,
  HISTORY_A,
  ME,
  mockPlans,
  NOW,
  PLANS_A,
  PROPOSAL_ID,
  proposalOf,
  type PlansMock,
} from "./ops-plans-mock";

const PATH = "/ops/plans";
const NEW_TEAM = `${PATH}/new?plan=team`;
const ONE = `${PATH}/proposals/${PROPOSAL_ID}`;
const MOCK = "/dev/mock/v2/v2-ops-plans";
const CAPS = ["plan_propose", "plan_decide", "distribute"];
const LLM = { key: "llm_monthly", label: "AI の使用量（月）", amount: 100, unit: "万トークン相当", note: "" };
const EXTRA = { key: "q1a2b3c4d", label: "追加の分", amount: null, unit: "", note: "使った分だけ請求" };
const E_LABEL = "名前を入れてください";
const E_AMOUNT = "0 〜 2,000,000,000 の整数で入れてください（数で決めないなら空のまま）";
const E_NOTIFY = "1 〜 100 の整数で入れてください（決めないなら空のまま）";

/** チームの行に重ねる（開いた案は無い形にして、作る頁を開けるようにする） */
const plansWith = (team: Record<string, unknown> = {}, more: readonly Record<string, unknown>[] = []) => [
  ...PLANS_A.map((p) => (p.plan_key === "team" ? { ...p, proposal: null, ...team } : p)),
  ...more,
];
async function open(
  page: Page,
  baseURL: string | undefined,
  path: string,
  setup: (m: PlansMock) => void = () => undefined,
  width = 1440,
): Promise<PlansMock> {
  await page.clock.setFixedTime(NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: ME.member_id, caps: CAPS } }) },
  });
  const m = await mockPlans(page);
  m.on.plans = () => ({ status: 200, body: { data: plansWith() } });
  setup(m);
  await signInOps(page, local(baseURL), path, width);
  return m;
}
const btn = (scope: Page | Locator, name: string) => scope.getByRole("button", { name, exact: true });
const cell = (page: Page) => page.locator('[data-testid="plan-shape-cell"]');
const dialog = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "上限と知らせ", exact: true }) });
const rowField = (page: Page, name: string, index: number) => dialog(page).locator(`[name="${name}"]`).nth(index);
const openDialog = async (page: Page) => {
  await btn(cell(page), "上限と知らせを変える…").click();
  await expect(dialog(page)).toBeVisible();
};
const created = (m: PlansMock) => (m.bodies.create ?? []) as Record<string, unknown>[];
const updated = (m: PlansMock) => (m.bodies.update ?? []) as Record<string, unknown>[];
/** 値段を 18000 に変え、理由を入れて［下書きにする］ */
const draftSave = async (page: Page) => {
  await page.locator('[name="price"]').fill("18000");
  await page.locator('[name="reason"]').fill("上限と知らせを見直すため");
  await btn(page, "下書きにする").click();
};

test.describe("K-2029 案を作る頁の升と小窓", () => {
  test("K2029-UI-001 「変えるところ」の升は 5 つ（値段・人数・無料期間・名前・上限と知らせ）：欄「名前」（plan_name）は 1 つで最初の値は今の名前・升「上限と知らせ」が 1 つ・今の要約・ボタン［上限と知らせを変える…］。欄 llm_limit は無い", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, NEW_TEAM);
    await expect(cell(page)).toHaveCount(1);
    await expect(cell(page)).toContainText("上限と知らせ");
    await expect(cell(page)).toContainText("上限の行 0 行 ・ 人数 上の欄の値 ・ 知らせ 決めていない");
    await expect(btn(cell(page), "上限と知らせを変える…")).toBeEnabled();
    const grid = page.locator(".k-oq-grid2").filter({ has: page.locator('[name="trial_days"]') });
    await expect(grid.locator("> *")).toHaveCount(5);
    await expect(grid.locator("> *").nth(3).locator('[name="plan_name"]')).toHaveCount(1);
    await expect(grid.locator("> *").nth(4)).toHaveAttribute("data-testid", "plan-shape-cell");
    await expect(page.locator('[name="plan_name"]')).toHaveCount(1);
    await expect(page.locator('[name="plan_name"]')).toHaveValue("チーム");
    await expect(page.locator('[name="llm_limit"]')).toHaveCount(0);
    await expect(dialog(page)).toHaveCount(0);
  });

  test("K2029-UI-002 行を 2 つ足して知らせる % を入れる：［この形にする］で小窓が閉じて升の字が変わり、［下書きにする］で POST /api/v1/ops/plan_proposals が 1 回・体の quotas は 2 行（key の鍵なし・数は 100 と null）・notify_percent は 60・member_limit は人数の欄の数", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM);
    await openDialog(page);
    await expect(dialog(page)).toContainText("上限の行はありません（上限を持たないプランです）");
    await btn(dialog(page), "行を足す").click();
    await btn(dialog(page), "行を足す").click();
    await rowField(page, "quota_label", 0).fill(LLM.label);
    await rowField(page, "quota_amount", 0).fill("100");
    await rowField(page, "quota_unit", 0).fill(LLM.unit);
    await rowField(page, "quota_label", 1).fill(EXTRA.label);
    await rowField(page, "quota_note", 1).fill(EXTRA.note);
    await dialog(page).locator('[name="notify_percent"]').fill("60");
    await btn(dialog(page), "この形にする").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(cell(page)).toContainText("上限の行 2 行 ・ 人数 上の欄の値 ・ 知らせ 60%");
    expect(created(m)).toEqual([]);
    await draftSave(page);
    await expect.poll(() => created(m).length).toBe(1);
    const body = created(m)[0]!;
    expect(body["quotas"]).toEqual([
      { label: LLM.label, amount: 100, unit: LLM.unit, note: "" },
      { label: EXTRA.label, amount: null, unit: "", note: EXTRA.note },
    ]);
    expect([body["notify_percent"], body["member_limit"], body["plan_key"]]).toEqual([60, 10, "team"]);
    expect("name" in body).toBe(false);
  });

  test("K2029-UI-003 人数の上限を決めない：チェックを付け、人数の欄を空にして［下書きにする］と、体の member_limit は null・人数の欄に誤りは出ず・口は 1 回", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM);
    await openDialog(page);
    await dialog(page).locator('[name="members_none"]').check();
    await btn(dialog(page), "この形にする").click();
    await expect(cell(page)).toContainText("人数 上限なし");
    await page.locator('[name="people"]').fill("");
    await draftSave(page);
    await expect.poll(() => created(m).length).toBe(1);
    const body = created(m)[0]!;
    expect(["member_limit" in body, body["member_limit"]]).toEqual([true, null]);
    expect("quotas" in body || "notify_percent" in body).toBe(false);
    await expect(page.locator('[name="people"]')).not.toHaveAttribute("aria-invalid", "true");
  });

  test("K2029-UI-004 小窓の誤り：名前が空の行・数に -1・知らせる % に 101 で［この形にする］→ 小窓は閉じず、欄の下に誤りの字。口は呼ばれず、升の字も変わらない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM);
    await openDialog(page);
    await btn(dialog(page), "行を足す").click();
    await rowField(page, "quota_amount", 0).fill("-1");
    await dialog(page).locator('[name="notify_percent"]').fill("101");
    await btn(dialog(page), "この形にする").click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText(E_LABEL);
    await expect(dialog(page)).toContainText(E_AMOUNT);
    await expect(dialog(page)).toContainText(E_NOTIFY);
    await expect(cell(page)).toContainText("上限の行 0 行 ・ 人数 上の欄の値 ・ 知らせ 決めていない");
    expect(created(m)).toEqual([]);
  });

  test("K2029-UI-005 やめる・行の上限：値を変えて［やめる］→ 開き直すと変える前の値。行を 20 まで足すと［行を足す］が押せず、title が「上限の行は 20 行までです」", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, NEW_TEAM, (m) => {
      m.on.plans = () => ({ status: 200, body: { data: plansWith({ quotas: [LLM], notify_percent: 60 }) } });
    });
    await openDialog(page);
    await rowField(page, "quota_amount", 0).fill("999");
    await dialog(page).locator('[name="notify_percent"]').fill("90");
    await btn(dialog(page), "やめる").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(cell(page)).toContainText("上限の行 1 行 ・ 人数 上の欄の値 ・ 知らせ 60%");
    await openDialog(page);
    await expect(rowField(page, "quota_amount", 0)).toHaveValue("100");
    await expect(dialog(page).locator('[name="notify_percent"]')).toHaveValue("60");
    const add = btn(dialog(page), "行を足す");
    for (let i = 0; i < 19; i += 1) await add.click();
    await expect(dialog(page).locator('[name="quota_label"]')).toHaveCount(20);
    await expectDisabled(add);
    await expect(add).toHaveAttribute("title", "上限の行は 20 行までです");
  });

  test("K2029-UI-006 今の版に上限の行と % が在るプラン：升と小窓の最初の値は今の 2 行と 60。値段だけ変えると体に quotas・notify_percent の鍵が無い。行を全部外すと体の quotas は []", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM, (x) => {
      x.on.plans = () => ({ status: 200, body: { data: plansWith({ quotas: [LLM, EXTRA], notify_percent: 60 }) } });
    });
    await expect(cell(page)).toContainText("上限の行 2 行 ・ 人数 上の欄の値 ・ 知らせ 60%");
    await openDialog(page);
    await expect(rowField(page, "quota_label", 0)).toHaveValue(LLM.label);
    await expect(rowField(page, "quota_amount", 0)).toHaveValue("100");
    await expect(rowField(page, "quota_amount", 1)).toHaveValue("");
    await expect(rowField(page, "quota_note", 1)).toHaveValue(EXTRA.note);
    await expect(dialog(page).locator('[name="notify_percent"]')).toHaveValue("60");
    await btn(dialog(page), "やめる").click();
    await draftSave(page);
    await expect.poll(() => created(m).length).toBe(1);
    expect("quotas" in created(m)[0]! || "notify_percent" in created(m)[0]!).toBe(false);

    await page.goto(`${local(baseURL)}${NEW_TEAM}`);
    await openDialog(page);
    await btn(dialog(page), `${LLM.label}を外す`).click();
    await btn(dialog(page), `${EXTRA.label}を外す`).click();
    await expect(dialog(page)).toContainText("上限の行はありません（上限を持たないプランです）");
    await btn(dialog(page), "この形にする").click();
    await draftSave(page);
    await expect.poll(() => created(m).length).toBe(2);
    const body = created(m)[1]!;
    expect([body["quotas"], "notify_percent" in body]).toEqual([[], false]);
  });

  test("K2029-UI-007 差し戻された案を本人が開く：小窓の最初の値は案の値（1 行・チェックが付いている・% は空）。知らせる % を 70 にして［下書きにする］と、PATCH の体は notify_percent 70 を持ち、quotas・member_limit を持たない", async ({
    page,
    baseURL,
  }) => {
    const mine = proposalOf({
      state: "returned",
      proposer: ME,
      can_edit: true,
      can_decide: false,
      return_reason: "知らせる % を入れてください",
      before: { price_monthly: 15000, member_limit: 10, quotas: [LLM, EXTRA], notify_percent: 60 },
      changes: { price_monthly: 18000, member_limit: null, quotas: [EXTRA], notify_percent: null },
    });
    const m = await open(page, baseURL, ONE, (x) => {
      x.on.plans = () => ({
        status: 200,
        body: {
          data: PLANS_A.map((p) => (p.plan_key === "team" ? { ...p, quotas: [LLM, EXTRA], notify_percent: 60 } : p)),
        },
      });
      x.on.proposals = () => ({ status: 200, body: { data: [mine] } });
      x.on.update = () => ({ status: 200, body: { data: mine } });
    });
    await expect(cell(page)).toContainText("上限の行 1 行 ・ 人数 上限なし ・ 知らせ 決めていない");
    await openDialog(page);
    await expect(dialog(page).locator('[name="quota_label"]')).toHaveCount(1);
    await expect(rowField(page, "quota_label", 0)).toHaveValue(EXTRA.label);
    await expect(dialog(page).locator('[name="members_none"]')).toBeChecked();
    await expect(dialog(page).locator('[name="notify_percent"]')).toHaveValue("");
    await dialog(page).locator('[name="notify_percent"]').fill("70");
    await btn(dialog(page), "この形にする").click();
    await btn(page, "下書きにする").click();
    await expect.poll(() => updated(m).length).toBe(1);
    const body = updated(m)[0]!;
    expect(body["notify_percent"]).toBe(70);
    expect("quotas" in body || "member_limit" in body).toBe(false);
  });

  test("K2029-UI-011 口の断り：422（details の欄 quotas）は升の下に「上限と知らせの値を直してください」。409 E-OPS-020・503 は今ある字のまま alert が出る。どれも升の字は入れた値のまま", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM);
    await openDialog(page);
    await dialog(page).locator('[name="notify_percent"]').fill("60");
    await btn(dialog(page), "この形にする").click();
    const kept = "上限の行 0 行 ・ 人数 上の欄の値 ・ 知らせ 60%";
    const alert = page.locator('[role="alert"]:not(#__next-route-announcer__)');
    m.on.create = () => ({
      status: 422,
      body: {
        error: "validation_failed",
        code: "VALIDATION_ERROR",
        details: [{ field: "quotas", message: "値の決まりの外" }],
      },
    });
    await draftSave(page);
    await expect(page.getByText("上限と知らせの値を直してください", { exact: true })).toBeVisible();
    await expect(cell(page)).toContainText(kept);
    m.on.create = () => ({ status: 409, body: { error: "conflict", code: "E-OPS-020" } });
    await btn(page, "下書きにする").click();
    await expect.poll(() => created(m).length).toBe(2);
    await expect(alert.first()).toBeVisible();
    await expect(cell(page)).toContainText(kept);
    m.on.create = () => ({ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
    await btn(page, "下書きにする").click();
    await expect.poll(() => created(m).length).toBe(3);
    await expect(alert.first()).toBeVisible();
    await expect(cell(page)).toContainText(kept);
    expect(created(m).map((b) => b["notify_percent"])).toEqual([60, 60, 60]);
  });
});

test.describe("K-2029 決める頁・いまのプラン・足す小窓", () => {
  test("K2029-UI-008 決める頁の「変わること」：上限の行・知らせる %・人数の上限なしを持つ案は 3 行（人数・上限の行・知らせ）が出る。持たない案には 3 行とも無い", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, ONE, (x) => {
      x.on.proposals = () => ({
        status: 200,
        body: {
          data: [
            proposalOf({
              before: { price_monthly: 15000, member_limit: 10, quotas: [], notify_percent: null },
              changes: { price_monthly: 18000, member_limit: null, quotas: [LLM, EXTRA], notify_percent: 60 },
            }),
          ],
        },
      });
    });
    const facts = page.locator(".k-op-card").filter({ hasText: "変わること" }).first();
    await expect(facts).toBeVisible();
    await expect(facts).toContainText("10 人まで → 上限なし");
    await expect(facts.getByText("上限の行", { exact: true })).toHaveCount(1);
    await expect(facts).toContainText("なし → AI の使用量（月） 100 万トークン相当、追加の分 使った分だけ請求");
    await expect(facts.getByText("知らせ", { exact: true })).toHaveCount(1);
    await expect(facts).toContainText("決めていない → 60% で知らせる");

    m.on.proposals = () => ({ status: 200, body: { data: [proposalOf()] } });
    await page.reload();
    await expect(facts).toBeVisible();
    await expect(facts.getByText("上限の行", { exact: true })).toHaveCount(0);
    await expect(facts.getByText("知らせ", { exact: true })).toHaveCount(0);
    await expect(facts).not.toContainText("上限なし");
  });

  test("K2029-UI-009 いまのプランの箱：上限の行 2 つと知らせる % の在る行は、箱に行ごとの名前と字・「知らせ 60% で知らせる」が出る。鍵の無い行の箱は今までの行だけ。人数が null の行は「上限なし」", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, PATH, (m) => {
      m.on.plans = () => ({
        status: 200,
        body: {
          data: PLANS_A.map((p) =>
            p.plan_key === "team"
              ? { ...p, proposal: null, quotas: [LLM, EXTRA], notify_percent: 60 }
              : p.plan_key === "business"
                ? { ...p, member_limit: null, facts: [{ label: "人数", value: "上限なし" }, p.facts[1]] }
                : p,
          ),
        },
      });
    });
    const cards = page.locator(".k-oq-plans .k-op-card");
    await expect(cards).toHaveCount(3);
    const team = cards.nth(1);
    await expect(team.getByText(LLM.label, { exact: true })).toHaveCount(1);
    await expect(team).toContainText("100 万トークン相当");
    await expect(team.getByText(EXTRA.label, { exact: true })).toHaveCount(1);
    await expect(team).toContainText("使った分だけ請求");
    await expect(team).toContainText("60% で知らせる");
    const free = cards.nth(0);
    await expect(free.getByText("知らせ", { exact: true })).toHaveCount(0);
    await expect(free).not.toContainText("で知らせる");
    await expect(cards.nth(2)).toContainText("上限なし");
  });

  test("K2029-UI-010 ［プランを足す］の小窓：チェック 2 つを付けると人数の欄が押せない形になり、POST /api/v1/ops/plans の体は member_limit null・quotas []。付けなければ体は今までの 6 鍵だけ", async ({
    page,
    baseURL,
  }) => {
    const bodies: Record<string, unknown>[] = [];
    await open(page, baseURL, PATH);
    await page.route(/\/api\/v1\/ops\/plans$/, async (route, req) => {
      if (req.method() !== "POST") return route.fallback();
      bodies.push(req.postDataJSON() as Record<string, unknown>);
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          data: proposalOf({ from_version: null, to_version: 1, plan_name: "スタート", before: {}, proposer: ME }),
        }),
      });
    });
    const add = page
      .getByRole("dialog")
      .filter({ has: page.getByRole("heading", { name: "プランを足す", exact: true }) });
    const fill = async (members: string | null) => {
      await btn(page, "プランを足す").click();
      await add.locator('[name="name"]').fill("スタート");
      await add.locator('[name="price_monthly"]').fill("8000");
      if (members !== null) await add.locator('[name="member_limit"]').fill(members);
      await add.locator('[name="trial_days"]').fill("14");
      await add.getByRole("combobox", { name: /^元にするプラン/ }).click();
      await page.getByRole("option", { name: "チーム", exact: true }).click();
      await add.locator('[name="reason"]').fill("小さな会社が入りやすくするため");
    };
    await fill(null);
    await add.locator('[name="members_none"]').check();
    await add.locator('[name="no_quotas"]').check();
    await expectDisabled(add.locator('[name="member_limit"]'));
    await btn(add, "案として出す").click();
    await expect.poll(() => bodies.length).toBe(1);
    await expect
      .poll(() => bodies[0])
      .toEqual({
        name: "スタート",
        price_monthly: 8000,
        member_limit: null,
        trial_days: 14,
        base_plan_key: "team",
        reason: "小さな会社が入りやすくするため",
        quotas: [],
      });
    await expect(add).toHaveCount(0);
    await fill("5");
    await btn(add, "案として出す").click();
    await expect.poll(() => bodies.length).toBe(2);
    await expect
      .poll(() => Object.keys(bodies[1]!).sort())
      .toEqual(["base_plan_key", "member_limit", "name", "price_monthly", "reason", "trial_days"].sort());
    await expect.poll(() => bodies[1]!["member_limit"]).toBe(5);
  });
});

test.describe("K-2029 名前を変える", () => {
  const E_NAME = "名前を入れてください";
  const E_NAME_SAME = "同じ名前のプランがもうあります";
  const E_NAME_TAKEN = "同じ名前のプランか、決める人を待っている同じ名前の案がもうあります。名前を変えてください";

  test("K2029-UI-014 欄「名前」：新しい名前を入れて［下書きにする］と、POST /api/v1/ops/plan_proposals が 1 回・体の name は前後の空白を落とした新しい名前。欄の説明に「いま チーム」（名前を変えない時に体に name の鍵が無いことは K2029-UI-002 が見る）", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM);
    const name = page.locator('[name="plan_name"]');
    await expect(name).toHaveValue("チーム");
    await expect(page.getByText("顧客の画面と請求書に出る ・ いま チーム", { exact: true })).toBeVisible();
    await name.fill("  チームプラス  ");
    await draftSave(page);
    await expect.poll(() => created(m).length).toBe(1);
    expect(created(m)[0]!["name"]).toBe("チームプラス");
    expect(created(m)[0]!["price_monthly"]).toBe(18000);
  });

  test("K2029-UI-015 名前の誤り：空は「名前を入れてください」・ほかのプランと同じ名前は「同じ名前のプランがもうあります」で、どちらも口は呼ばれない。口が 422（details の欄 name）を返したら、欄の下に「同じ名前のプランか、決める人を待っている同じ名前の案がもうあります。名前を変えてください」で、入れた名前は残る", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, NEW_TEAM);
    const name = page.locator('[name="plan_name"]');
    await name.fill("");
    await draftSave(page);
    await expect(page.getByText(E_NAME, { exact: true })).toBeVisible();
    await name.fill("ビジネス");
    await btn(page, "下書きにする").click();
    await expect(page.getByText(E_NAME_SAME, { exact: true })).toBeVisible();
    expect(created(m)).toEqual([]);
    m.on.create = () => ({
      status: 422,
      body: {
        error: "validation_failed",
        code: "VALIDATION_ERROR",
        details: [{ field: "name", message: "同じ名前のプランがもうある" }],
      },
    });
    await name.fill("スタート");
    await btn(page, "下書きにする").click();
    await expect.poll(() => created(m).length).toBe(1);
    await expect(page.getByText(E_NAME_TAKEN, { exact: true })).toBeVisible();
    await expect(name).toHaveValue("スタート");
  });

  test("K2029-UI-016 決める頁・直せる案：changes に name を持つ待っている案は「変わること」に行「名前」（チーム → チームプラス）。差し戻された自分の案を開くと、欄「名前」の最初の値は案の名前。name を持たない案には行「名前」が無い", async ({
    page,
    baseURL,
  }) => {
    const renamed = {
      before: { price_monthly: 15000, member_limit: 10, name: "チーム" },
      changes: { price_monthly: 18000, member_limit: 12, name: "チームプラス" },
    };
    const m = await open(page, baseURL, ONE, (x) => {
      x.on.proposals = () => ({ status: 200, body: { data: [proposalOf(renamed)] } });
    });
    const facts = page.locator(".k-op-card").filter({ hasText: "変わること" }).first();
    await expect(facts).toBeVisible();
    await expect(facts.getByText("名前", { exact: true })).toHaveCount(1);
    await expect(facts).toContainText("チーム → チームプラス");

    m.on.proposals = () => ({ status: 200, body: { data: [proposalOf()] } });
    await page.reload();
    await expect(facts).toBeVisible();
    await expect(facts.getByText("名前", { exact: true })).toHaveCount(0);

    m.on.proposals = () => ({
      status: 200,
      body: {
        data: [proposalOf({ ...renamed, state: "returned", proposer: ME, can_edit: true, can_decide: false })],
      },
    });
    await page.reload();
    await expect(page.locator('[name="plan_name"]')).toHaveValue("チームプラス");
  });
});

test.describe("K-2029 おすすめ", () => {
  const RECOMMEND = /\/api\/v1\/ops\/plans\/([^/]+)\/recommend$/;
  /** おすすめの印を持つ一覧の答え（mark＝いまのおすすめの鍵・can＝値段を決めるを持つ人か） */
  const marked = (mark: string, can: boolean) =>
    PLANS_A.map((p) => ({
      ...p,
      proposal: null,
      recommended: p.plan_key === mark,
      can_recommend: can && p.plan_key !== mark,
    }));
  const cards = (page: Page) => page.locator(".k-oq-plans .k-op-card");
  const confirm = (page: Page, name: string) =>
    page
      .getByRole("dialog")
      .filter({ has: page.getByRole("heading", { name: `${name}をおすすめにする`, exact: true }) });
  interface Calls {
    keys: string[];
    reply: () => { status: number; body: unknown };
  }
  /** おすすめにする口を網の手前で差し替える（mockPlans の後に足すので、こちらが先に当たる） */
  const mockRecommend = async (page: Page): Promise<Calls> => {
    const c: Calls = {
      keys: [],
      reply: () => ({ status: 200, body: { data: marked("business", true).find((p) => p.plan_key === "business") } }),
    };
    await page.route(RECOMMEND, async (route, req) => {
      if (req.method() !== "POST") return route.fallback();
      c.keys.push(RECOMMEND.exec(new URL(req.url()).pathname)?.[1] ?? "");
      const r = c.reply();
      await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    });
    return c;
  };

  test("K2029-UI-017 札と付け替え：おすすめの行（チーム）の箱に札「おすすめ」が 1 つ・ほかの 2 つの箱に［…をおすすめにする］。ビジネスの［おすすめにする］→ 確かめの小窓（題「ビジネスをおすすめにする」・「いまのおすすめ（チーム）からは外れます」）→［やめる］は口を呼ばない →もう 1 度開いて［おすすめにする］で POST /api/v1/ops/plans/business/recommend が 1 回 → 一覧を読み直し、札がビジネスの箱に移り、知らせ「ビジネスをおすすめにしました。…」が出る", async ({
    page,
    baseURL,
  }) => {
    let mark = "team";
    const m = await open(page, baseURL, PATH, (x) => {
      x.on.plans = () => ({ status: 200, body: { data: marked(mark, true) } });
    });
    const c = await mockRecommend(page);
    await expect(cards(page)).toHaveCount(3);
    await expect(page.locator(".k-oq-plans").getByText("おすすめ", { exact: true })).toHaveCount(1);
    await expect(cards(page).nth(1).getByText("おすすめ", { exact: true })).toHaveCount(1);
    await expect(btn(page, "チームをおすすめにする")).toHaveCount(0);
    await expect(btn(page, "無料をおすすめにする")).toHaveCount(1);
    await btn(page, "ビジネスをおすすめにする").click();
    const dlg = confirm(page, "ビジネス");
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText("おすすめは 1 つだけです。いまのおすすめ（チーム）からは外れます。");
    await expect(dlg).toContainText("値段と中身は変わりません。");
    await btn(dlg, "やめる").click();
    await expect(dlg).toHaveCount(0);
    expect(c.keys).toEqual([]);

    const reads = count(m, "GET /api/v1/ops/plans");
    await btn(page, "ビジネスをおすすめにする").click();
    mark = "business";
    await btn(dlg, "おすすめにする").click();
    await expect.poll(() => c.keys).toEqual(["business"]);
    await expect.poll(() => count(m, "GET /api/v1/ops/plans")).toBeGreaterThan(reads);
    await expect(dlg).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText(
      "ビジネスをおすすめにしました。顧客の「支払い方法を登録する」と「プランを変える」に札が出ます",
    );
    await expect(cards(page).nth(2).getByText("おすすめ", { exact: true })).toHaveCount(1);
    await expect(page.locator(".k-oq-plans").getByText("おすすめ", { exact: true })).toHaveCount(1);
    await expect(btn(page, "チームをおすすめにする")).toHaveCount(1);
  });

  test("K2029-UI-018 出ない形と失敗：値段を決めるを持たない人の答え（can_recommend がどれも偽）は、札は出るが［おすすめにする］が 0。印の鍵が無い答え（今までの答え）は札もボタンも 0。口が 503 を返したら小窓が閉じ、知らせに「おすすめにしました」が出ず・誤りの字が出て・札はチームのまま。［おすすめにする］を続けて 2 回押しても口は 1 回", async ({
    page,
    baseURL,
  }) => {
    let data: readonly Record<string, unknown>[] = marked("team", false);
    await open(page, baseURL, PATH, (x) => {
      x.on.plans = () => ({ status: 200, body: { data } });
    });
    const c = await mockRecommend(page);
    await expect(cards(page)).toHaveCount(3);
    await expect(page.locator(".k-oq-plans").getByText("おすすめ", { exact: true })).toHaveCount(1);
    await expect(page.getByRole("button", { name: /おすすめにする/ })).toHaveCount(0);

    data = PLANS_A.map((p) => ({ ...p, proposal: null }));
    await page.reload();
    await expect(cards(page)).toHaveCount(3);
    await expect(page.locator(".k-oq-plans").getByText("おすすめ", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /おすすめにする/ })).toHaveCount(0);

    data = marked("team", true);
    await page.reload();
    c.reply = () => ({ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
    await btn(page, "ビジネスをおすすめにする").click();
    const dlg = confirm(page, "ビジネス");
    const go = btn(dlg, "おすすめにする");
    await go.dblclick();
    await expect.poll(() => c.keys.length).toBe(1);
    await expect(dlg).toHaveCount(0);
    await expect(page.getByRole("status")).not.toContainText("おすすめにしました");
    await expect(page.getByRole("status")).not.toHaveText("");
    await expect(cards(page).nth(1).getByText("おすすめ", { exact: true })).toHaveCount(1);
    await expect.poll(() => c.keys).toEqual(["business"]);
  });

  test("K2029-UI-019 プランの記録：action が plan.recommend の行は「高本 が ビジネス をおすすめにした」と出る（版の字「v」・値段・人数の字は付かない）。ほかの行は今までの字のまま", async ({
    page,
    baseURL,
  }) => {
    const row = {
      id: "00000000-0000-4000-8000-000000002029",
      at: "2026-11-08T03:00:00Z",
      actor_name: ME.name,
      action: "plan.recommend",
      plan_name: "ビジネス",
      to_version: null,
      reason: null,
      price: null,
      members: null,
    };
    await open(page, baseURL, `${PATH}/history`, (x) => {
      x.on.history = () => ({ status: 200, body: { data: [row, ...HISTORY_A] } });
    });
    const line = page.getByText("が ビジネス をおすすめにした", { exact: false }).first();
    await expect(line).toBeVisible();
    await expect(page.getByText(/ビジネス v\S* をおすすめ/)).toHaveCount(0);
    await expect(page.getByText(/をおすすめにした/)).toHaveCount(1);
  });
});

test.describe("K-2029 下絵", () => {
  test("K2029-UI-012 下絵の足した 4 状態と今ある state edit を 375・768・1024・1440 で開く：h1 が 1 つ・ブラウザの誤りが 0・横のはみ出しが 1 以下。shape と shape-none は小窓「上限と知らせ」が 1 つ、shape-none は「上限の行はありません」、shape-review は「変わること」に行「上限の行」「知らせ」、add-none は［プランを足す］の小窓のチェック 2 つが付いている。edit は欄「名前」が 1 つ・欄 llm_limit が無く・升が 1 つ", async ({
    page,
    baseURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const state of ["shape", "shape-none", "shape-review", "add-none", "edit"]) {
        const at = `${state} @${width}`;
        await page.goto(`${local(baseURL)}${MOCK}?state=${state}`);
        await expect(page.locator("h1"), at).toHaveCount(1);
        expect(await overflowX(page), at).toBeLessThanOrEqual(1);
        if (state === "shape" || state === "shape-none") {
          await expect(dialog(page), at).toHaveCount(1);
          await expect(dialog(page).locator('[name="notify_percent"]'), at).toHaveCount(1);
        }
        if (state === "shape") await expect(dialog(page).locator('[name="quota_label"]'), at).toHaveCount(2);
        if (state === "shape-none") {
          await expect(dialog(page), at).toContainText("上限の行はありません（上限を持たないプランです）");
          await expect(dialog(page).locator('[name="members_none"]'), at).toBeChecked();
          await expect(dialog(page).locator('[name="notify_percent"]'), at).toHaveValue("");
        }
        if (state === "shape-review") {
          const facts = page.locator(".k-op-card").filter({ hasText: "変わること" }).first();
          await expect(facts.getByText("上限の行", { exact: true }), at).toHaveCount(1);
          await expect(facts.getByText("知らせ", { exact: true }), at).toHaveCount(1);
        }
        if (state === "add-none") {
          const add = page
            .getByRole("dialog")
            .filter({ has: page.getByRole("heading", { name: "プランを足す", exact: true }) });
          await expect(add, at).toHaveCount(1);
          await expect(add.locator('[name="members_none"]'), at).toBeChecked();
          await expect(add.locator('[name="no_quotas"]'), at).toBeChecked();
        }
        if (state === "edit") {
          await expect(page.locator('[name="plan_name"]'), at).toHaveCount(1);
          await expect(page.locator('[name="llm_limit"]'), at).toHaveCount(0);
          await expect(cell(page), at).toHaveCount(1);
          await expect(dialog(page), at).toHaveCount(0);
        }
      }
    }
    expect(errors).toEqual([]);
  });

  test("K2029-UI-013 人が確かめる：下絵の足した 4 状態と本物の小窓を、決める人が 375 と 1440 で見て、字・並び・余白が今の運営の画面と同じ作りかを見る（見た日と名前を PR に書く）。ここでは下絵の小窓が幅 375 と 1440 で画面の幅の中に収まることだけを見る", async ({
    page,
    baseURL,
  }) => {
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${local(baseURL)}${MOCK}?state=shape`);
      await expect(dialog(page)).toBeVisible();
      const box = await dialog(page).boundingBox();
      expect(box).toBeTruthy();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    }
  });
});
