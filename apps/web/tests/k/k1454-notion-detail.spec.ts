// K-1454「チケットの詳細を Notion の頁の作法に組み立て直す（R15・answer=995d11b3a16a）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：/dev/mock/v104-notion の v104-notion-page・v104-notion-side・v104-notion-center（部品は K-1450 の features/F4/doc/notion）。
//   サブヘッダー：上の行（番号・コピー・作成・操作・K-2062）。本文の列：題名（h1・20px）→ 属性の並び（region「属性」）→ 帯 → 本文 → 確認項目 → 結果の場所。
//   右のパネルは外枠の物（aside#k-ai-dock・K-2062）。タブ「<見ている人>のAI」「やり取り」の 2 つ（「項目」タブは無い）。1024 以上は右に並び、1023 以下は本文に重なる。
//   窓（右・中央）は 1 列で、題名（h2）→ 属性 → 本文 → やり取り。属性の値をその場で直すのは K-1455・題名と種別とグループは K-1458。
//   口は網の手前で差し替える（tests/k/notion-detail-mock.ts・窓は tests/k/list-mock.ts）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import {
  NUMBER,
  TID,
  TITLE,
  mockNotion,
  openNotion,
  overflowX,
  panel,
  propNames,
  propValue,
  props,
  tabs,
  titleBox,
  topOf,
} from "./notion-detail-mock";
import { idOf, mockList } from "./list-mock";
import { expandBtn, expectPeek, peek } from "./peek-kit";
import { dockAiTab, dockClose, dockTalk, dockTalkTab, dockTrigger, showDock, startDock } from "../_lib/dock";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const src = (p: string): string => readFileSync(join(ROOT, p), "utf8");
const ORDER = [
  "状態",
  "担当者",
  "承認する人",
  "優先度",
  "種別",
  "期限",
  "開始日",
  "予定時間",
  "マイルストーン",
  "グループ",
  "親",
  // 会社の項目（detail-body-mock の COMPANY・並びの順）
  "支払期日",
  "PJコード",
  "請求額",
  "分類",
];
const body = (page: Page) => page.getByRole("region", { name: "本文", exact: true });
const specs = (page: Page) =>
  page.locator("section.k-detail-specs").filter({ has: page.getByRole("heading", { name: "確認項目" }) });

test("K1454-UI-001 幅 1440 の頁：サブヘッダーの上の行（番号・番号をコピー・作成）→ h1 の題名 → 属性の並び → 本文 の順。白いカード（.k-detail-card）と前の頭の行（.k-detail-meta）は無い。題名の字は正本の h1（--k-text-h1）", async ({
  page,
}) => {
  await mockNotion(page);
  await openNotion(page, 1440);
  const top = page.locator(".k-subbar .k-ntop");
  await expect(top.locator(".k-ntop-number")).toHaveText(NUMBER);
  await expect(top.getByRole("button", { name: "番号をコピー" })).toBeVisible();
  await expect(top).toContainText("作成 11/21 09:00");
  const t = titleBox(page);
  await expect(t).toHaveText(TITLE);
  await expect(t).toHaveClass(/k-ntitle/);
  expect(await topOf(top)).toBeLessThan(await topOf(t));
  expect(await topOf(t)).toBeLessThan(await topOf(props(page)));
  expect(await topOf(props(page))).toBeLessThan(await topOf(body(page)));
  await expect(page.locator(".k-detail-card")).toHaveCount(0);
  await expect(page.locator(".k-detail-meta")).toHaveCount(0);
  const size = await t.evaluate((el) => {
    const want = getComputedStyle(document.documentElement).getPropertyValue("--k-text-h1").trim();
    return { got: getComputedStyle(el).fontSize, want };
  });
  expect(size.got).toBe(size.want);
});

test("K1454-UI-002 属性の並び：行の名前の順（状態・担当者・承認する人・優先度・種別・期限・開始日・予定時間・節目・グループ・親・会社の項目 4 つ）と値（未着手・高本・中・タスク・12/01（火）・11/21（土）・営業（EG）・節目の行は在る〔値は K-1458〕）。実績時間は答えに時間が無ければ行ごと出さない", async ({
  page,
}) => {
  await mockNotion(page);
  await openNotion(page, 1440);
  // グループの行は外枠の口の答えの後に出る（h1 より遅れ得る）ので、1 回読みでなく揃うまで待つ
  await expect.poll(() => propNames(page)).toEqual(ORDER);
  await expect(propValue(page, "状態")).toContainText("未着手");
  await expect(propValue(page, "担当者")).toContainText("高本");
  await expect(propValue(page, "優先度")).toContainText("中");
  await expect(propValue(page, "種別")).toContainText("タスク");
  await expect(propValue(page, "期限")).toContainText("12/01（火）");
  await expect(propValue(page, "開始日")).toContainText("11/21（土）");
  // 値の欄が選ぶ欄（K-1458）になると欄の隠した名前も値の所の字に入るので、含むかで見る
  await expect(propValue(page, "グループ")).toContainText("営業（EG）");
  // 節目は K-1458 の選ぶ欄（CS-H の節目・answer=64c4dc682019）。値の字は節目の葉が決めるので、行が在ることだけを見る
  await expect(propValue(page, "マイルストーン")).toHaveCount(1);
  await expect(props(page).getByText("実績時間", { exact: true })).toHaveCount(0);
});

test("K1454-UI-003 幅 1440 の右のパネル：本文の列の右に在り、タブは「高本のAI」「やり取り」の 2 つ（「項目」は無い）。前に「やり取り」を選んだ人は「やり取り」が今いるタブで始まり、やり取りの区画が見える。パネルの中に属性（担当者・期限）は無い", async ({
  page,
}) => {
  await startDock(page, "talk");
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  const p = panel(page);
  await expect(p.locator("#ticket-talk")).toBeVisible();
  const pb = await p.boundingBox();
  const mb = await page.locator(".k-nsplit-main").boundingBox();
  expect(pb && mb && pb.x >= mb.x + mb.width - 1).toBe(true);
  const names = (await tabs(page).getByRole("button").allTextContents()).map((s) => s.trim());
  expect(names).toEqual(["高本のAI", "やり取り"]);
  await expect(dockTalkTab(page)).toHaveAttribute("aria-current", "true");
  await expect(p.getByText("担当者", { exact: true })).toHaveCount(0);
  await expect(p.getByText("期限", { exact: true })).toHaveCount(0);
  // 1 つ目の poll は 1 に届いた時点で通るので、落ち着いてから（やり取りの区画が見えた後・網が静まった後）もう一度見る（後の 2 回目なら 2 のまま落ちる・読むのは K-1379 の決まりで poll）
  await expect.poll(() => m.timelineReads).toBe(1);
  await page.waitForLoadState("networkidle");
  await expect.poll(() => m.timelineReads).toBe(1);
});

test("K1454-UI-004 幅 1023・768・375 は 1 列：題名 → 属性 → 本文 の順に縦に並び、右のパネルは閉じて始まって、開くと本文に重なる。閉じても開いても横溢れ 0。375 は上の行の操作が番号の下に回る", async ({
  page,
}) => {
  await mockNotion(page);
  for (const w of [1023, 768, 375] as const) {
    await openNotion(page, w);
    expect(await topOf(props(page))).toBeLessThan(await topOf(body(page)));
    await expect(panel(page)).toBeHidden();
    expect(await overflowX(page)).toBe(0);
    const before = await page.locator(".k-nsplit-main").boundingBox();
    await showDock(page, "talk");
    await expect(panel(page).locator("#ticket-talk")).toBeVisible();
    expect((await page.locator(".k-nsplit-main").boundingBox())?.width).toBe(before?.width);
    const pb = await panel(page).boundingBox();
    expect(pb && Math.round(pb.x + pb.width)).toBe(w);
    expect(await overflowX(page)).toBe(0);
  }
  await dockClose(page).click();
  const num = await topOf(page.locator(".k-ntop-number"));
  const acts = page.locator(".k-ntop-acts");
  expect(await topOf(acts)).toBeGreaterThan(num);
});

test("K1454-UI-005 375 で「高本のAI」のタブを押すと AI と話す区画に替わり、「やり取り」のタブで戻る。「閉じる」で本文に戻り、キーボードの場所は「高本のAIを開く」に戻る", async ({
  page,
}) => {
  await mockNotion(page);
  await openNotion(page, 375);
  await showDock(page, "talk");
  await dockAiTab(page).click();
  await expect(dockTalk(page)).toBeVisible();
  await expect(panel(page).locator("#ticket-talk")).toBeHidden();
  await dockTalkTab(page).click();
  await expect(dockTalkTab(page)).toHaveAttribute("aria-current", "true");
  await expect(panel(page).locator("#ticket-talk")).toBeVisible();
  await dockClose(page).click();
  await expect(panel(page)).toBeHidden();
  await expect(dockTrigger(page)).toBeFocused();
});

test("K1454-UI-014 375 で「高本のAI」を開くとパネルが画面の幅いっぱいに出て、下の本文は触れない（main が inert）。「閉じる」で本文が触れる形に戻る", async ({
  page,
}) => {
  await mockNotion(page);
  await openNotion(page, 375);
  const main = page.locator("main#k-main");
  await expect(page.locator(".k-detail > section.k-nsplit-main")).toBeVisible();
  await expect(main).not.toHaveAttribute("inert");
  await showDock(page, "ai");
  await expect(dockTalk(page)).toBeVisible();
  const pb = await panel(page).boundingBox();
  expect(pb && [Math.round(pb.x), Math.round(pb.width)]).toEqual([0, 375]);
  await expect(main).toHaveAttribute("inert");
  await dockClose(page).click();
  await expect(panel(page)).toBeHidden();
  await expect(main).not.toHaveAttribute("inert");
});

test("K1454-UI-006 確認項目：本文の下・結果の場所の上に区画「確認項目」（h2）が在り、閉じた形は「3 件 ・ 開く」。右のパネルの中には無い", async ({
  page,
}) => {
  await mockNotion(page);
  await openNotion(page, 1440);
  const s = specs(page);
  await expect(s).toBeVisible();
  await expect(s).toContainText("3 件");
  expect(await topOf(s)).toBeGreaterThan(await topOf(body(page)));
  await showDock(page, "talk");
  await expect(panel(page).locator("#ticket-talk")).toBeVisible();
  await expect(panel(page).getByText("確認項目", { exact: true })).toHaveCount(0);
});

test("K1454-UI-007 「確認項目を足す」の合図（kaname:f4:open-spec-add）で足す小窓が開き、パネルのタブは替わらない（「やり取り」のまま）", async ({
  page,
}) => {
  await startDock(page, "talk");
  await mockNotion(page);
  await openNotion(page, 1440);
  await expect(dockTalkTab(page)).toHaveAttribute("aria-current", "true");
  await page.evaluate(
    (id) => window.dispatchEvent(new CustomEvent("kaname:f4:open-spec-add", { detail: { ticketId: id } })),
    TID,
  );
  await expect(page.getByRole("dialog", { name: "確認項目を足す" })).toBeVisible();
  // 小窓は modal（components/k/dialog.tsx）で、開いている間ほかは aria-hidden。今いるタブは役でなく的で見る
  await expect(page.locator('#k-ai-dock .k-dock-tabs button[aria-current="true"]')).toHaveText("やり取り");
});

test("K1454-UI-008 期限の行は日付の欄（段 8 の差し込み口・can.due・K-1455 の形）：欄を開いて早見の「今日」を選ぶと、小窓「期限を変える」が属性の並びの中に重なって開き、Esc で閉じて焦点は日付の欄に戻る", async ({
  page,
}) => {
  await mockNotion(page);
  await openNotion(page, 1440);
  const box = propValue(page, "期限").locator(".k-datefield-trigger");
  await box.click();
  const cal = page.getByRole("dialog", { name: "期限を選ぶ" });
  // 早見の「今日」で選ぶ（今の期限 2026-12-01 より後の今日はいつも選べる。固定の日を押すと日がたつと押せなくなる）
  await cal.getByRole("group", { name: "すぐ決める" }).getByRole("button", { name: /^今日/ }).click();
  await expect(cal).toHaveCount(0);
  const pop = page.getByRole("dialog", { name: "期限を変える", exact: true });
  await expect(pop).toBeVisible();
  await expect(props(page).getByRole("dialog", { name: "期限を変える", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(box).toBeFocused();
});

test("K1454-UI-009 パネルを閉じる → パネルは隠れ「高本のAIを開く」に焦点・本文の列が広がる。開くと戻り、焦点はパネルの中に移る", async ({
  page,
}) => {
  await startDock(page, "talk");
  await mockNotion(page);
  await openNotion(page, 1440);
  await expect(panel(page)).toBeVisible();
  const before = (await page.locator(".k-nsplit-main").boundingBox())?.width ?? 0;
  await dockClose(page).click();
  await expect(panel(page)).toBeHidden();
  const reopen = dockTrigger(page);
  await expect(reopen).toBeFocused();
  expect((await page.locator(".k-nsplit-main").boundingBox())?.width ?? 0).toBeGreaterThan(before);
  await reopen.click();
  await expect(panel(page)).toBeVisible();
  await expect(page.locator("#k-ai-dock:focus, #k-ai-dock :focus")).toHaveCount(1);
});

test("K1454-UI-010 375 で書き込みが 2 件あるとき、題名の下の「やり取り 2」を押すと右のパネルが「やり取り」のタブで開き、やり取りの区画（#ticket-talk）が見える", async ({
  page,
}) => {
  await mockNotion(page, { t: { posts: 2 } });
  await openNotion(page, 375);
  // 「やり取り 2」は link（features/F6/thread/views.tsx TalkJump・k392 の K392-UI-017 と同じ役）
  await page.getByRole("link", { name: /やり取り 2/ }).click();
  await expect(dockTalkTab(page)).toHaveAttribute("aria-current", "true");
  await expect(page.locator("#ticket-talk")).toBeInViewport();
});

test("K1454-UI-011 右の窓（① 一覧から開く）：1 列で h2 の題名 → 属性 → 本文 → やり取り（region「やり取り」）。右のパネル・パネルのタブ・パネルを開くボタン・h1 は窓の中に無い。窓を開いた後の口は詳細 1 回・やり取り（timeline）1 回（詳細と同時に先読み・二重にしない）", async ({
  page,
}) => {
  await mockList(page);
  let timeline = 0;
  let detailReads = 0;
  // 一覧の道具はやり取りの口を置かないので、窓の先読みの口を空の答えで置いて数える（後に付けた差し替えが先に当たる）
  await page.route(/\/api\/v1\/tickets\/[^/?]+\/timeline(\?|$)/, (route) => {
    timeline += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [], meta: { post_count: 0, new_count: 0, mine_count: 0, older_count: 0 } }),
    });
  });
  page.on("request", (r) => {
    if (r.method() === "GET" && new URL(r.url()).pathname === `/api/v1/tickets/${idOf(1)}`) detailReads += 1;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tickets?view=all&sort=-due_on");
  await page.getByRole("link", { name: "EG-101" }).first().click();
  await expectPeek(page, "side");
  const w = peek(page);
  const h2 = w.getByRole("heading", { level: 2 }).first();
  await expect(h2).toHaveClass(/k-ntitle/);
  await expect(props(w)).toBeVisible();
  const talk = w.getByRole("region", { name: "やり取り", exact: true });
  await expect(talk).toBeVisible();
  expect(await topOf(h2)).toBeLessThan(await topOf(props(w)));
  expect(await topOf(props(w))).toBeLessThan(await topOf(talk));
  await expect(w.locator("#k-ai-dock, .k-dock-open")).toHaveCount(0);
  await expect(w.getByRole("navigation", { name: "右のパネルの切り替え" })).toHaveCount(0);
  await expect(w.getByRole("heading", { level: 1 })).toHaveCount(0);
  await expect.poll(() => timeline).toBe(1);
  await expect.poll(() => detailReads).toBe(1);
  // 落ち着いた後（やり取りの区画が見えた後・網が静まった後）にもう一度見る（後の 2 回目なら落ちる・読むのは K-1379 の決まりで poll）
  await page.waitForLoadState("networkidle");
  await expect.poll(() => timeline).toBe(1);
  expect(detailReads).toBe(1);
});

test("K1454-UI-012 中央の窓（②）も 1 列で 属性 → やり取り の順。窓の中の横溢れ 0（幅 1440・375）", async ({ page }) => {
  await mockList(page);
  for (const width of [1440, 375] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tickets?view=all&sort=-due_on");
    await page.getByRole("link", { name: "EG-101" }).first().click();
    await expectPeek(page, "side");
    await expandBtn(page).click();
    await expectPeek(page, "center");
    const w = peek(page);
    expect(await topOf(props(w))).toBeLessThan(await topOf(w.getByRole("region", { name: "やり取り", exact: true })));
    const over = await w.locator(".k-peek-body").evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(over).toBe(0);
  }
});

test("K1454-PF-001 頁の口：詳細・やり取り（timeline）・実行（runs）・決定ログ（decisions）はどれも 1 回ずつで二重にならない（やり取りを開くのに口を足さない）。タブ「高本のAI」に替えても詳細を読み直さない", async ({
  page,
}) => {
  await startDock(page, "talk");
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await expect.poll(() => m.timelineReads).toBe(1);
  await expect.poll(() => m.reads).toBe(1);
  const once = (path: string) => m.d.seen.filter((x) => x === `GET /api/v1/tickets/${TID}/${path}`).length;
  await expect.poll(() => once("runs")).toBe(1);
  await expect.poll(() => once("decisions")).toBe(1);
  // 1 つ目の poll は 1 に届いた時点で通るので、落ち着いた後（やり取りの区画が見えた後・網が静まった後）にもう一度見る（後の 2 回目なら落ちる・読むのは K-1379 の決まりで poll）
  await expect(panel(page).locator("#ticket-talk")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect.poll(() => m.timelineReads).toBe(1);
  await expect.poll(() => m.reads).toBe(1);
  await expect.poll(() => once("runs")).toBe(1);
  await expect.poll(() => once("decisions")).toBe(1);
  await dockAiTab(page).click();
  await expect(dockTalk(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect.poll(() => m.reads).toBe(1);
  await expect.poll(() => m.timelineReads).toBe(1);
});

test("K1454-MK-001 形：詳細は自分の右のパネルを持たない（detail-panel.tsx は無く、ticket-detail.tsx は aside を描かずに F6.TalkTabSlot を置く）。やり取りは外枠のパネルのタブ（thread/panel.tsx の AiDockTab）で、会社の項目の部品（ItemsPanel）も「項目」の分かれ道（tab === attr）も無い。属性の行は notion-parts の PropRow を items-panel.tsx が使い、行の作りを写さない（items-panel.tsx・detail-props.tsx に k-prop-row の字が無い）", () => {
  expect(existsSync(join(ROOT, "features/F4/create-ticket/detail-panel.tsx"))).toBe(false);
  const detail = src("features/F4/create-ticket/ticket-detail.tsx");
  expect(detail).toMatch(/<F6\.TalkTabSlot/);
  expect(detail).not.toMatch(/<aside/);
  expect(src("features/F4/items/items-panel.tsx")).toMatch(/PropRow/);
  for (const f of ["features/F4/items/items-panel.tsx", "features/F4/create-ticket/detail-props.tsx"])
    expect(src(f), f).not.toMatch(/k-prop-row/);
  const tabsSrc = src("features/F6/thread/panel.tsx");
  expect(tabsSrc).toMatch(/<AiDockTab label="やり取り"/);
  expect(tabsSrc).not.toMatch(/ItemsPanel/);
  expect(tabsSrc).not.toMatch(/tab === "attr"/);
});
