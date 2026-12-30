// K-2065：iPhone の形（WebKit・402 の幅・指で触る端末）で、ログインから代表の画面までを本物の口・本物の DB で押す。
//   台に WebKit が無いので beforeAll で入れる。入れられなければ赤（飛ばさない）。手つきと、http の台で開くための越え方は _lib/webkit-phone.ts。
//   本物の iPhone ではない：ホームの棒の高さ（safe-area）は 0 で返るので CSS で見る。鍵盤・勝手な拡大・Safari の帯の伸び縮みは出ない。行は 11_tickets/K-2065.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge, PW, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { dock, dockBox, dockClose, dockTrigger } from "../_lib/dock";
import { makeTicket } from "../_lib/f4-flow";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { btn, disclosureNow, fillDpa, openedPdf, placeDpa, recordOpened } from "../_lib/ops-dpa";
import { dropOps, enterOps, opsPerson } from "../_lib/ops-person";
import { pairedPc } from "../_lib/prep";
import { openScreen, sideways, watchPage, type Watch } from "../_lib/screen-watch";
import { testPdf } from "../_lib/test-pdf";
import { INSTALL_MS, PHONE, openHttp, readyWebkit } from "../_lib/webkit-phone";
import { expandBtn, moveLink } from "./peek-kit";

test.use(PHONE);
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
let watch: Watch;

test.beforeAll(async ({ browserName }) => {
  test.setTimeout(INSTALL_MS + 60_000);
  expect(browserName, "iPhone の形は WebKit で流す").toBe("webkit");
  await readyWebkit();
  await box.open();
});
test.afterAll(() => box.close());
test.beforeEach(async ({ page, baseURL }) => {
  await openHttp(page.context(), baseURL ?? "http://127.0.0.1:3124");
  await ownIp(page.context(), 69);
  await hideRealBridge(page);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

const tabs = (page: Page) => page.getByRole("navigation", { name: "下のタブ", exact: true });

/** 見えている入力欄のうち、字が 16px より小さい物（iPhone の Safari は触ると画面を勝手に拡大する） */
const smallInputs = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll<HTMLElement>('input, textarea, select, [contenteditable="true"]')];
    return (
      boxes
        .filter((el) => !(el instanceof HTMLInputElement && /^(checkbox|radio|file|hidden)$/.test(el.type)))
        // 選ぶ欄の部品が form へ値を渡すために置く、人に見えず触れない 1px の欄は数えない（押すのはボタンで、鍵盤も拡大も出ない）
        .filter((el) => !(el.getAttribute("aria-hidden") === "true" && el.tabIndex === -1))
        .filter((el) => el.getClientRects().length > 0 && parseFloat(getComputedStyle(el).fontSize) < 16)
        .map(
          (el) =>
            `${el.tagName} ${el.getAttribute("name") ?? el.getAttribute("aria-label") ?? ""} ${getComputedStyle(el).fontSize}`,
        )
    );
  });
async function inputsAreBig(page: Page, where: string): Promise<void> {
  await expect.poll(() => smallInputs(page), { message: `${where} の入力欄の字は 16px 以上` }).toEqual([]);
}

test("K2065-UI-009 iPhone の形で登録した人が、ログインの画面からメールとパスワードで入れる。入力欄の字は 16px 以上", async ({
  page,
}) => {
  const me = await newcomer(page, box, "電話で入る");
  await page.evaluate(() => window.localStorage.removeItem("kaname.token"));
  await openScreen(page, { path: "/login", h1: "ログイン" });
  await inputsAreBig(page, "ログイン");
  await page.getByLabel("メールアドレス", { exact: true }).fill(me.email);
  await page.getByLabel("パスワード", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "次へ", exact: true }).tap();
  await expectArrived(page, /\/tickets$/, { message: "入るとチケットの画面に着く" });
  await expect(tabs(page)).toBeVisible();
});

test("K2065-UI-010 下のタブで 3 つの画面へ移れ、メニューが開く。タブはホームの棒の分だけ高くなり、本文がその下に隠れない", async ({
  page,
}) => {
  await newcomer(page, box, "電話のタブ");
  await openScreen(page, { path: "/tickets", h1: "チケット" });
  const links = tabs(page).locator("a[href]");
  await expect(links).toHaveCount(3);
  const paths = await links.evaluateAll((all) => all.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
  for (const path of [...paths.slice(1), paths[0]!]) {
    await tabs(page).locator(`a[href^="${path}"]`).first().tap();
    await expectArrived(page, (u) => u.pathname === path, { message: `下のタブで ${path} に着く` });
    await expect(page.getByRole("heading", { level: 1 }).first(), `${path} に見出し 1 が在る`).toBeVisible();
    await expect.poll(() => sideways(page), { message: `${path} が横にはみ出さない` }).toBeLessThanOrEqual(0);
  }
  await tabs(page).getByRole("button", { name: "メニュー", exact: true }).tap();
  await expect(page.getByRole("navigation", { name: "メニュー（全部）", exact: true })).toBeVisible();
  await tabs(page).getByRole("button", { name: "メニュー", exact: true }).tap();
  await expect(page.getByRole("navigation", { name: "メニュー（全部）", exact: true })).toBeHidden();

  // ホームの棒：頁が端まで使う形（viewport-fit=cover）で、足す分は端末の値から取る
  await expect(page.locator('meta[name="viewport"]').first()).toHaveAttribute("content", /viewport-fit=cover/);
  const rule = await page.evaluate(() => {
    const found: string[] = [];
    const walk = (rules: CSSRuleList): void => {
      for (const r of rules) {
        if (r instanceof CSSStyleRule) found.push(r.style.getPropertyValue("--shell-safe-bottom"));
        else if ("cssRules" in r) walk(r.cssRules as CSSRuleList);
      }
    };
    for (const s of document.styleSheets) walk(s.cssRules);
    return found.filter(Boolean).join(" ");
  });
  expect(rule, "足す分は端末の safe-area から取る").toMatch(/env\(\s*safe-area-inset-bottom/);
  const measure = () =>
    page.evaluate(() => {
      const nav = document.querySelector<HTMLElement>(".k-tabs")!;
      const px = (el: Element) => parseFloat(getComputedStyle(el).paddingBottom);
      return { height: nav.offsetHeight, pad: px(nav), body: px(document.querySelector(".k-body")!) };
    });
  const flat = await measure();
  await page.evaluate(() => document.documentElement.style.setProperty("--shell-safe-bottom", "34px"));
  await expect
    .poll(measure, { message: "棒が 34 の端末では、タブの高さ・タブの下の空き・本文の下の空きが 34 ずつ増える" })
    .toEqual({ height: flat.height + 34, pad: flat.pad + 34, body: flat.body + 34 });
});

/** 次に届く click の形を残し、頁が移った後でも読めるようにする（窓が開かずに移った時、赤の字に訳を出す） */
async function notePress(page: Page): Promise<() => Promise<string>> {
  await page.evaluate(() => {
    window.addEventListener("click", (e) => {
      const { button, detail, metaKey, ctrlKey, shiftKey, altKey } = e;
      const what = { button, detail, metaKey, ctrlKey, shiftKey, altKey, stopped: e.defaultPrevented };
      const before = window.sessionStorage.getItem("k2065.press") ?? "";
      window.sessionStorage.setItem("k2065.press", `${before}${JSON.stringify(what)}`);
    });
  });
  return () => page.evaluate(() => window.sessionStorage.getItem("k2065.press") ?? "届いていない");
}

/** 一覧から指で押して詳細を開く */
async function openFromList(page: Page, me: Newcomer): Promise<void> {
  const title = `電話で見る ${uniq()}`;
  const id = await makeTicket(page, me, title);
  await openScreen(page, { path: "/tickets", h1: "チケット" });
  const pressed = await notePress(page);
  await page.locator("#k-main").getByRole("link", { name: title }).first().tap();
  await expectArrived(page, (u) => u.pathname === "/tickets" && Boolean(u.searchParams.get("open")), {
    message: "一覧の題名を押すと、一覧の上に窓が開く",
  }).catch(async (e: unknown) => {
    throw new Error(`${String(e)}\n届いた押し方：${await pressed()}\n画面の誤り：${watch.take().join(" / ")}`);
  });
  await expandBtn(page).tap();
  await moveLink(page).tap();
  await expectArrived(page, (u) => u.pathname === `/tickets/${id}`, { message: "窓から詳細へ移る" });
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  await expect.poll(() => sideways(page), { message: "詳細が横にはみ出さない" }).toBeLessThanOrEqual(0);
}

test("K2065-UI-011 チケットの一覧から詳細を開き、読み直しても同じ詳細が出る", async ({ page }) => {
  const me = await newcomer(page, box, "電話の詳細");
  await openFromList(page, me);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /^電話で見る / })).toBeVisible();
  await inputsAreBig(page, "チケットの詳細");
});

test("K2065-UI-012 AI の右のパネルは画面の幅いっぱいに開き、書く欄に入れられ、閉じると本文に戻る。開き直すと書きかけが残る", async ({
  page,
}) => {
  const me = await newcomer(page, box, "電話の AI");
  const pc = await pairedPc(page, me.token, "試験の PC");
  await openScreen(page, { path: "/approvals", h1: "承認待ち" });
  const main = page.locator("main#k-main");
  await dockTrigger(page).tap();
  await expect(dock(page)).toBeVisible();
  const width = page.viewportSize()!.width;
  await expect
    .poll(async () => {
      const b = await dock(page).boundingBox();
      return b && [Math.round(b.x), Math.round(b.width)];
    }, "パネルは左端から幅いっぱい")
    .toEqual([0, width]);
  await expect(main, "開いている間、下の本文は触れない").toHaveAttribute("inert", /.*/);
  const write = dockBox(page, `${me.name}のAI`);
  await expect(write, "PC をつないだ人は書ける").toBeEnabled();
  await inputsAreBig(page, "右のパネル");
  await write.tap();
  await write.fill("今日やることは？");
  await dockClose(page).tap();
  await expect(dock(page)).toBeHidden();
  await expect(main).not.toHaveAttribute("inert", /.*/);
  await dockTrigger(page).tap();
  await expect(write, "書きかけが残る").toHaveValue("今日やることは？");
  await expect.poll(() => sideways(page), { message: "横にはみ出さない" }).toBeLessThanOrEqual(0);
  await pc.close();
});

test("K2065-UI-013 会社の設定で名前を直すと残り、「DPA の雛形」の行が在る。入力欄の字は 16px 以上", async ({
  page,
}) => {
  await newcomer(page, box, "電話の設定");
  await openScreen(page, { path: "/settings/company", h1: "設定" });
  await inputsAreBig(page, "会社の設定");
  await expect(page.locator("li.k-set-row").filter({ hasText: "DPA の雛形" })).toBeVisible();
  const next = `電話で直した会社 ${uniq()}`;
  const name = page.locator('input[name="ws-name"]');
  await name.fill(next);
  await name.press("Enter");
  await expect(page.getByText(/^✓ 保存しました/)).toBeVisible();
  await page.reload();
  await expect(name, "読み直しても残る").toHaveValue(next);
});

test("K2065-UI-014 運営が iPhone の形で開示資料を開き、雛形の PDF を置いて開ける。横にはみ出さず、小窓の入力欄の字は 16px 以上", async ({
  page,
}) => {
  const ops = await opsPerson("電話の開示");
  try {
    const pdf = testPdf(`試験用-電話-${uniq()}.pdf`, "phone");
    await recordOpened(page);
    const token = await enterOps(page, ops);
    await expect.poll(() => sideways(page), { message: "開示資料が横にはみ出さない" }).toBeLessThanOrEqual(0);
    const now = await disclosureNow(page, token);
    const d = await fillDpa(page, now, pdf, "やめる方");
    await inputsAreBig(page, "雛形を置く小窓");
    await btn(d, "やめる").tap();
    await expect(d, "やめると閉じ、何も置かない").toHaveCount(0);
    await placeDpa(page, now, pdf, `試験用に電話で確かめた ${uniq()}`);
    const got = await openedPdf(page, btn(page, "PDF を開く"));
    expect(got.equals(pdf.buffer), "開いた PDF は置いた物と同じ").toBe(true);
    await expect.poll(() => sideways(page), { message: "置いた後も横にはみ出さない" }).toBeLessThanOrEqual(0);
  } finally {
    await dropOps(ops);
  }
});
