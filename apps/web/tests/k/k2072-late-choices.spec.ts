// K-2072：届いた依頼の「チケットを作る」小窓の担当。選び肢（listMembers）は小窓を開いてから読むので、答えが届く前に欄を押せる。
//   staging の回（52877411391 の K922-STG-01）で、押した後に答えが 200 で届いたのに選び肢が 1 つも出ないままになった。答えの届く時を変えて押し、どの時でも選べる事を見る。
//   ログイン・外枠は本物。届いた依頼と人の一覧の口だけを網の手前で差し替える。落ちた時は、欄と一覧のその時の形を文に入れる（値はどれも試験の作り物）
import { expect, test, type Page, type Route } from "@playwright/test";
import { loginAs } from "../_lib/api";
import { ok, person, type Reply } from "./credentials-mock";
import { shellReply } from "./shell-answer";

const ID = "0193c5a0-0000-7000-8000-0000000f2072";
const TITLE = "12 月分の作業報告書もほしい";
const ITEM = {
  id: ID,
  title: TITLE,
  from_name: "鈴木 健太 様",
  group_name: "セイコー株式会社（ゲスト）",
  route_name: "営業",
  created_at: "2026-11-23T01:20:00Z",
  state: "new",
};
const GROUP = { id: "g-eg", name: "営業", ticket_prefix: "EG", writable: true, open_count: 0 };
const MEMBERS = [
  { id: "m-takamoto", display_name: "高本 聖斗", kind_id: "human" },
  { id: "m-sato", display_name: "佐藤 花子", kind_id: "human" },
];
const send = (route: Route, r: Reply): Promise<void> =>
  route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });

/** 人の一覧の答えを、let() を呼ぶまで止めておく。asked は口が呼ばれた回数 */
interface Gate {
  asked: number;
  open: Promise<void>;
  let: () => void;
}
function gate(): Gate {
  let release = (): void => undefined;
  const open = new Promise<void>((done) => {
    release = done;
  });
  return { asked: 0, open, let: release };
}

async function mockWorld(page: Page, g: Gate, lateMs: number): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route, req) => {
    const p = new URL(req.url()).pathname;
    if (p === "/api/v1/members") {
      g.asked += 1;
      await g.open;
      if (lateMs > 0) await new Promise((done) => setTimeout(done, lateMs));
      return send(route, { status: 200, body: { data: MEMBERS, meta: { limit: 200 } } });
    }
    if (p === "/api/v1/shell") return send(route, shellReply({ groups: [GROUP] }) as Reply);
    if (p === "/api/v1/client_requests") return send(route, ok({ items: [ITEM], counts: { live: 1 } }));
    if (p === `/api/v1/client_requests/${ID}`)
      return send(
        route,
        ok({
          request: { ...ITEM, body: "12 月分の作業報告書もいただけますか。" },
          messages: [],
          routes: [{ id: GROUP.id, name: GROUP.name }],
          can_act: true,
          pc_connected: false,
          ticket_draft: null,
          reply_draft: null,
        }),
      );
    return send(route, ok([]));
  });
}

const dialog = (page: Page) => page.getByRole("dialog", { name: "チケットを作る", exact: true });
const owner = (page: Page) => dialog(page).getByRole("combobox", { name: "担当", exact: true });

async function openDialog(page: Page, g: Gate, lateMs = 0): Promise<void> {
  const u = await person();
  await loginAs(page, u.token);
  await mockWorld(page, g, lateMs);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto(`/requests/${ID}`))?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: TITLE, exact: true })).toBeVisible();
  await page.locator("#k-main").getByRole("button", { name: "チケットを作る", exact: true }).click();
}

/** 欄と一覧のその時の形（どこで止まったかを、落ちた文だけで読めるように） */
const shapeOf = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const line = (e: Element | null): string => (e ? (e.cloneNode(false) as Element).outerHTML.slice(0, 400) : "無い");
    const hiddenBy = (e: Element | null): string[] => {
      const out: string[] = [];
      for (let x = e; x; x = x.parentElement)
        if (x.hasAttribute("hidden") || x.hasAttribute("inert") || x.getAttribute("aria-hidden") === "true")
          out.push(line(x));
      return out;
    };
    const trigger = document.querySelector('[role="dialog"] [role="combobox"]');
    const layer = document.querySelector(".k-popup-layer");
    const options = [...document.querySelectorAll('[role="option"]')];
    return [
      `欄：${line(trigger)}`,
      `一覧の層（${document.querySelectorAll(".k-popup-layer").length}）：${line(layer)}`,
      `一覧：${line(layer?.firstElementChild ?? null)}`,
      `選び肢 ${options.length}：${options.map((o) => o.textContent).join("・")}`,
      `選び肢を隠している物：${hiddenBy(options[0] ?? layer).join(" ＜ ") || "無い"}`,
      `焦点：${line(document.activeElement)}`,
    ].join("\n");
  });

/** 選び肢が出て、選ぶと欄に名前が入る */
async function canPick(page: Page, when: string): Promise<void> {
  const option = page.getByRole("option", { name: "佐藤 花子", exact: true });
  const seen = await option.waitFor({ state: "visible", timeout: 10_000 }).then(
    () => true,
    () => false,
  );
  if (!seen) throw new Error(`${when}：選び肢が出ない\n${await shapeOf(page)}`);
  await option.click();
  await expect(owner(page), `${when}：選んだ名前が欄に入る`).toContainText("佐藤 花子");
}

test("K2072-UI-005 担当の選び肢が届く前に欄を押しても、届けば出て選べる（開いた後に届く・押している間に届く・小窓が出てすぐ押す）", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const bad: string[] = [];
  const one = async (when: string, lateMs: number, press: (page: Page, g: Gate) => Promise<void>): Promise<void> => {
    const ctx = await browser.newContext({ timezoneId: "Asia/Tokyo" });
    const page = await ctx.newPage();
    const g = gate();
    try {
      await openDialog(page, g, lateMs);
      await press(page, g);
      await canPick(page, when);
    } catch (e: unknown) {
      bad.push(e instanceof Error ? e.message : String(e));
    } finally {
      g.let();
      await ctx.close();
    }
  };

  await one("開いた後に届く", 0, async (page, g) => {
    await owner(page).click();
    await expect(owner(page)).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => g.asked).toBe(1);
    g.let();
  });
  await one("押している間に届く", 0, async (page, g) => {
    await expect(owner(page)).toBeVisible();
    await expect.poll(() => g.asked).toBe(1);
    await owner(page).hover();
    await page.mouse.down();
    const got = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/members");
    g.let();
    await got;
    await page.mouse.up();
  });
  // 小窓が出てすぐ押す。答えは、頼みの後のこの長さで届く（staging では 0.3 秒ほどだった）
  for (const ms of [50, 150, 250, 350, 500, 800])
    await one(`小窓が出てすぐ押す（答えは ${ms} ミリ秒後）`, ms, async (page, g) => {
      g.let();
      await owner(page).click();
    });
  expect(bad.join("\n\n"), "どの時に届いても選べる").toBe("");
});
