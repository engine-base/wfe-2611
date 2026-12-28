// K-2039「スマホの幅（320〜430）で、利用者側の画面が崩れない」の画面の試験（実 Chrome）。
//   本番の道は、登録・外枠・口の答えとも本物で開く（中身は空か 1 件）。中身の入った形は、本番と同じ部品の下絵（/dev/mock）で見る。
//   1 つの道を開くのは 1 回だけ。幅を替えて測る（開き直さない）。測り手 measure は頁の中で 1 回に 4 つを数える：
//     over＝頁の横のはみ出し・tall＝縦書きのように折れた字・small＝高さか幅が 24 未満の押す所（文の途中のリンクは除く・WCAG 2.5.8）・hidden＝下のタブに隠れたままの押す所
//   行 ID は 11_tickets/K-2039.md の表と 1 対 1（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { loginAs, setupDone, signupViaApi } from "../_lib/api";
import { makeTicket } from "../_lib/f4-flow";
import { overflowX } from "./f10-kit";

const PHONE = [320, 375, 430] as const;
const H = 812;
const OK = { over: 0, tall: [], small: [], hidden: [] };

const measure = (page: Page) =>
  page.evaluate(() => {
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()}.${[...e.classList].join(".")}「${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 20)}」`;
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      return (
        r.width > 1 &&
        r.height > 1 &&
        e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        !e.closest('.sr-only, .k-skip, [aria-hidden="true"], nextjs-portal')
      );
    };
    // 見せないために幅を 1 にした字・切り抜いた字（読み上げ用）は数えない
    const clipped = (e: Element) => {
      for (let p: Element | null = e; p; p = p.parentElement)
        if (getComputedStyle(p).clip !== "auto" || p.getBoundingClientRect().width < 2) return true;
      return false;
    };
    const tall: string[] = [];
    const small: string[] = [];
    const hidden: string[] = [];
    for (const e of document.body.querySelectorAll("*")) {
      if (e.closest("svg") || !seen(e)) continue;
      const css = getComputedStyle(e);
      const own = [...e.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
      if (own.length >= 3) {
        const range = document.createRange();
        range.selectNodeContents(e);
        const rects = [...range.getClientRects()].filter((r) => r.width > 1);
        const lines = new Set(rects.map((r) => Math.round(r.top))).size;
        const wide = Math.max(0, ...rects.map((r) => r.width));
        if (lines >= 3 && wide < parseFloat(css.fontSize) * 3.2 && !clipped(e)) tall.push(name(e));
      }
      if (
        !e.matches('a[href], button:not(:disabled), [role="tab"], [role="switch"], summary, input:not([type="hidden"])')
      )
        continue;
      const hit = e.matches('input[type="checkbox"], input[type="radio"]') ? (e.closest("label") ?? e) : e;
      const box = hit.getBoundingClientRect();
      const more = ["::before", "::after"]
        .map((p) => getComputedStyle(hit, p))
        .filter((p) => p.content !== "none" && p.position === "absolute");
      const h = Math.max(box.height, ...more.map((p) => parseFloat(p.height) || 0));
      const w = Math.max(box.width, ...more.map((p) => parseFloat(p.width) || 0));
      const inText =
        css.display === "inline" &&
        (e.parentElement?.textContent?.trim().length ?? 0) > (e.textContent?.trim().length ?? 0);
      if (Math.min(h, w) < 23.5 && !inText && !clipped(e)) small.push(`${name(e)} ${Math.round(w)}x${Math.round(h)}`);
    }
    // 末まで流しても下のタブの後ろに残る押す所
    const tabs = [...document.querySelectorAll(".k-tabs")];
    window.scrollTo(0, document.documentElement.scrollHeight);
    const under = (e: Element) => {
      const r = e.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return at !== null && tabs.some((t) => t.contains(at));
    };
    for (const e of document.querySelectorAll(".k-main :is(a[href], button, input, select, textarea)")) {
      if (!seen(e) || !under(e)) continue;
      e.scrollIntoView({ block: "center" });
      if (under(e)) hidden.push(name(e));
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
    window.scrollTo(0, 0);
    return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, tall, small, hidden };
  });

/** 口の答え・書体を待って落ち着いた形にする（棒が消え、字が読めている） */
async function settle(page: Page): Promise<void> {
  // 外枠の無い頁（/billing-setup・下見と同じ）は、頁の入れ物を見る
  await expect(page.locator(".k-main, .k-v2bs-page")).toBeVisible();
  await expect(page.locator(':is(.k-main, .k-v2bs-page) [aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
async function walk(page: Page, paths: readonly string[]): Promise<void> {
  for (const path of paths) {
    await page.setViewportSize({ width: PHONE[0], height: H });
    expect((await page.goto(path))?.status(), path).toBe(200);
    await settle(page);
    for (const width of PHONE) {
      await page.setViewportSize({ width, height: H });
      expect.soft(await measure(page), `${path} 幅 ${width}`).toEqual(OK);
    }
  }
}
async function mock(page: Page, path: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: H });
  expect((await page.goto(path))?.status(), path).toBe(200);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
const px = (page: Page, sel: string, prop: "fontSize" | "minWidth") =>
  page
    .locator(sel)
    .first()
    .evaluate((e, p) => parseFloat(getComputedStyle(e)[p]), prop);

async function owner(page: Page) {
  const me = await signupViaApi("株式会社ENGINE BASE");
  await setupDone(me);
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await loginAs(page, me.token);
  return { ...me, name: "高本 聖斗", company: "株式会社ENGINE BASE" };
}

test("K2039-UI-001 自分の設定とワークスペースの管理の全部の道（本番）：幅 320・375・430 で、頁の横はみ出し 0・縦書きに折れた字 0・24 未満の押す所 0・下のタブに隠れる押す所 0", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await owner(page);
  await walk(page, [
    "/account",
    "/account/ai",
    "/account/ai-link",
    "/mfa-setup",
    "/setup/bridge",
    "/settings/app",
    "/settings/credentials",
    "/notifications",
    "/members",
    "/workspace/members/groups",
    "/workspace/ticket-settings",
    "/audit",
    "/workspace/ai",
    "/settings/company",
    "/settings/llm",
    "/settings/close",
    "/settings/ledgers",
    "/settings/template-updates",
    "/billing",
    "/billing-setup",
  ]);
});

test("K2039-UI-002 仕事の全部の道（本番）：チケット・台帳・会社モデル・自分のAI・ナレッジ・承認・届いた依頼・お知らせ・問い合わせで、UI-001 と同じ 4 つが 0", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const me = await owner(page);
  await page.goto("/account"); // 口はその人の画面から呼ぶ（asPerson）ので、先に頁を開く
  const id = await makeTicket(page, me, "セイコー商事 更新の見積を作って先方に送る");
  await walk(page, [
    "/tickets",
    "/tickets?view=all",
    `/tickets/${id}`,
    `/tickets/${id}/repeat`,
    `/tickets/${id}/versions`,
    "/records",
    "/company-model",
    "/ai",
    "/ai/talk",
    "/ai/done",
    "/ai/skills",
    "/knowledge",
    "/approvals",
    "/requests",
    "/notices",
    "/inquiry",
  ]);
});

test("K2039-UI-003 中身の入った形（下絵・本番と同じ部品）：台帳の 1 件・台帳の形・お知らせ・スレッド・くり返し・スキル・小窓で、幅 320・375・430 の頁の横はみ出しが 0", async ({
  page,
}) => {
  test.setTimeout(240_000);
  for (const path of [
    "/dev/mock/v2/v2-records?state=list",
    "/dev/mock/v2/v2-record-detail?state=default",
    "/dev/mock/v2/v2-record-detail?state=fields",
    "/dev/mock/v2/v2-ledger-def?state=default",
    "/dev/mock/v2/v2-company-model?state=default",
    "/dev/mock/v2/v2-notices",
    "/dev/mock/v2/v2-clone-thread",
    "/dev/mock/v2/v2-ticket-repeat?state=list-phone",
    "/dev/mock/v2/v2-skills?state=need-service",
    "/dev/mock/v2/v2-layers?state=default",
    "/dev/mock/v2/v2-layers?state=closed",
    "/dev/mock/v2/v2-llm-routes?state=key",
    "/dev/mock/v2/v2-app-setup?state=default",
    "/dev/mock/v2/v2-account-close",
  ]) {
    await mock(page, path, PHONE[0]);
    for (const width of PHONE) {
      await page.setViewportSize({ width, height: H });
      expect.soft(await overflowX(page), `${path} 幅 ${width}`).toBe(0);
    }
  }
});

test("K2039-UI-004 幅 320 で字が縦書きに折れない：カードの見出し（アプリと通知・AI の動かし方）は 1 行・条件の欄・カレンダーの日の小窓・前の版の小窓・メンバーのグループの頭", async ({
  page,
}) => {
  for (const path of ["/dev/mock/v2/v2-app-setup?state=default", "/dev/mock/v2/v2-llm-routes?state=default"]) {
    await mock(page, path, 320);
    const heads = page.locator(".k-set-card-head h2");
    await expect(heads.first()).toBeVisible();
    const lines = await heads.evaluateAll((es) =>
      es.map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))),
    );
    expect(Math.max(...lines), path).toBe(1);
  }
  for (const path of [
    "/dev/mock/f7/f7-filter-advanced",
    "/dev/mock/f7/f7-calendar-day",
    "/dev/mock/f9/kn-versions",
    "/dev/mock/v2/v2-layers?state=closed",
  ]) {
    await mock(page, path, 320);
    expect((await measure(page)).tall, path).toEqual([]);
  }
});

test("K2039-UI-005 書く所の字はスマホで 16px 以上（iPhone が拡大しない）：グループの小窓の「名前で探す」・チケットの本文。幅 1440 では元の大きさのまま", async ({
  page,
}) => {
  await mock(page, "/dev/mock/v2/v2-layers?state=default", 375);
  expect(await px(page, ".k-f10m-pick-input", "fontSize")).toBeGreaterThanOrEqual(16);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await px(page, ".k-f10m-pick-input", "fontSize")).toBeLessThan(16);
  const me = await owner(page);
  const id = await makeTicket(page, me, "字の大きさを見るチケット");
  await page.setViewportSize({ width: 375, height: H });
  await page.goto(`/tickets/${id}`);
  await page.getByRole("button", { name: "本文を直す", exact: true }).click();
  await expect(page.locator('.k-f4d-pm[contenteditable="true"]').first()).toBeVisible();
  expect(await px(page, '.k-f4d-pm[contenteditable="true"]', "fontSize")).toBeGreaterThanOrEqual(16);
});

test("K2039-UI-006 メンバーの並び：幅 768 で名前とメールが 1 字ずつ折れない（名前の箱が 200 以上）・役割と最後に使った日は名前の下・頁の横はみ出し 0", async ({
  page,
}) => {
  await mock(page, "/dev/mock/f10/mb-list", 768);
  const row = page.locator(".k-f10m-row:not([data-invited])").first();
  const [who, role, last] = await Promise.all(
    [".k-inv-who", ".k-inv-role-cell", ".k-f10m-last"].map((s) => row.locator(s).boundingBox()),
  );
  expect(who!.width).toBeGreaterThanOrEqual(200);
  expect(role!.y).toBeGreaterThanOrEqual(who!.y + who!.height);
  expect(last!.y).toBeGreaterThanOrEqual(who!.y + who!.height);
  expect((await measure(page)).tall).toEqual([]);
  expect(await overflowX(page)).toBe(0);
});

test("K2039-UI-007 幅 320 で中身が箱から出ない：PC をつなぐの接続コードの升・スキルの札（375）", async ({ page }) => {
  const outOf = (inner: string, outer: string) =>
    page.locator(inner).evaluateAll(
      (es, o) =>
        es.map((e) => {
          const box = e.closest(o)!.getBoundingClientRect();
          return Math.max(0, Math.round(e.getBoundingClientRect().right - box.right));
        }),
      outer,
    );
  await mock(page, "/dev/mock/f3-pc/pc-os-warning", 320);
  await expect(page.locator(".k-code-cell").first()).toBeVisible();
  expect(Math.max(...(await outOf(".k-code-cell", ".k-step-desc")))).toBe(0);
  await mock(page, "/dev/mock/v2/v2-skills?state=need-service", 375);
  await expect(page.locator("dd .k-v2-inline > .k-badge").first()).toBeVisible();
  expect(Math.max(...(await outOf("dd .k-v2-inline > .k-badge", "dd")))).toBe(0);
});

test("K2039-UI-008 iPhone のホームの棒（下 34px）がある端末：下のタブは棒の分だけ高く、押す行は棒の上に収まり、本文の末の余白も同じだけ増える。棒の無い端末では 60 のまま", async ({
  page,
}) => {
  await mock(page, "/dev/mock/v2/v2-records?state=list", 375);
  await expect(page.locator(".k-tabs")).toBeVisible();
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
  await expect(page.locator(".k-tabs .k-nav-item").first()).toBeVisible();
  await expect(page.locator(".k-body")).toBeVisible();
  const read = () =>
    page.evaluate(() => ({
      tabs: document.querySelector(".k-tabs")!.getBoundingClientRect().height,
      item: innerHeight - document.querySelector(".k-tabs .k-nav-item")!.getBoundingClientRect().bottom,
      body: parseFloat(getComputedStyle(document.querySelector(".k-body")!).paddingBottom),
    }));
  expect(await read()).toEqual({ tabs: 60, item: 0, body: 60 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  await expect.poll(read).toEqual({ tabs: 94, item: 34, body: 94 });
});

test("K2039-UI-009 スマホのメニューの引き出し（幅 320）：「チケットを作る」と行がつぶれない（行は 44 以上・作るボタンは中の字より高い）。中のメニューも画面の中に開く", async ({
  page,
}) => {
  await mock(page, "/dev/mock/v2/v2-records?state=list", 320);
  await page.locator(".k-tabs").getByRole("button", { name: "メニュー", exact: true }).click();
  const sheet = page.locator("#k-sheet");
  await expect(sheet).toBeVisible();
  const heights = await sheet
    .locator(".k-nav-item")
    .evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  expect((await sheet.locator(".k-nav-create").boundingBox())!.height).toBeGreaterThanOrEqual(30);
  await mock(page, "/dev/mock/v2/v2-app-setup?state=default", 320);
  await page
    .getByRole("button", { name: /自分の設定/ })
    .first()
    .click();
  const last = page
    .getByRole("menuitem", { name: "お知らせ", exact: true })
    .or(page.getByRole("link", { name: "お知らせ", exact: true }))
    .last();
  await expect(last).toBeInViewport();
  expect(await overflowX(page)).toBe(0);
});

test("K2039-UI-010 一覧の狭い幅の箱：種別・状態の札は字の長さのまま（最小の幅で横に伸びない）。会社モデルが読めないときの文は、画面の左の端に付かない", async ({
  page,
}) => {
  await mock(page, "/dev/mock/v2/v2-ticket-repeat?state=list-phone", 375);
  await expect(page.locator("td .k-color-tag").first()).toBeVisible();
  expect(await px(page, "td .k-color-tag", "minWidth")).toBe(0);
  await owner(page);
  await page.route(/\/api\/v1\/company-model(\?|$)/, (r) =>
    r.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: "INTERNAL", code: "E-PAGE-007" }),
    }),
  );
  await page.goto("/company-model");
  const state = page.locator(".k-main .k-state");
  await expect(state).toBeVisible();
  expect((await state.boundingBox())!.x).toBeGreaterThanOrEqual(16);
  await expect(page.getByRole("heading", { level: 1, name: "会社モデル", exact: true })).toBeVisible();
});
