// K-2022「チケットのくり返し」を、本体の詳細 /tickets/<id>・一覧 /tickets・作る小窓 /tickets?new=1 に置く所の画面の試験（実 Chrome・実装より先に積む）。
//   テストの名前の頭の行 ID（K2022-UI-014〜029）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。頁 /tickets/<id>/repeat の試験は k2022-ticket-repeat.spec.ts。
//   正の絵：下絵 /dev/mock/v2/v2-ticket-repeat の default（一覧の印と絞り込み）・create（作る小窓）・detail と run（詳細の行と回の記録。本番は K-2062 から本文の列の実行の記録の下に置く）。
//   口は網の手前で差し替える：本体の詳細は mockRepeat（mockNotion ＋ くり返しの口）、一覧は mockMine、作る小窓は mockCreate の後に routeRepeat を足す。
//   くり返しの口が読めない・0 行の時は、本体の今の画面と同じ（行も列も絞り込みも出ない）。待つのは要素と口の数（固定の待ちは使わない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { kList, kPick } from "../_lib/kselect";
import { showDock } from "../_lib/dock";
import { band, field } from "./band-kit";
import { NEW_ID, fillRequired, loaded, mockCreate, openCreate, settledDetail } from "./create-mock";
import { idOf, mockMine, queryOf } from "./f7-list-mock";
import { open, rowsOf, table } from "./list-mock";
import { openNotion, props, tabs, toastOf, topOf } from "./notion-detail-mock";
import { msg } from "./test-spec-mock";
import {
  ORIGIN,
  REPORT,
  RESULT,
  SKILL_A,
  SKILL_B,
  TITLE,
  blank,
  btn,
  conflict,
  denied,
  down,
  markRow,
  mockRepeat,
  nextLine,
  originOf,
  overflowX,
  pick,
  resultBox,
  routeRepeat,
  rowOf,
  runsBox,
  skillPick,
  timeBox,
  toast,
  toggle,
  twoRuns,
  weekly,
} from "./ticket-repeat-mock";

const NO_SKILL = "使わない（人がやる）";
/** 属性の並びの行の鍵（上から） */
const propKeys = (page: Page): Promise<string[]> =>
  props(page)
    .locator(".k-prop-row")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-prop") ?? ""));
/** 本文の列（右のパネルでない所） */
const sheet = (page: Page) => page.locator("section.k-nsplit-main");
const make = (page: Page) => page.getByRole("button", { name: "作る", exact: true });
const repeatHead = (page: Page) => table(page).getByRole("columnheader", { name: "くり返し", exact: true });
const mark = (page: Page, n: number) => rowsOf(page).nth(n).locator(".k-list-repeat");
const weekday = (page: Page, name: string) =>
  page.getByRole("group", { name: "くり返す曜日" }).getByLabel(name, { exact: true });

// ---------------------------------------------------------------- 本体の詳細
test("K2022-UI-014 本体の詳細（くり返している）：属性の並びの最後に 使うスキル・くり返し〜次に動く日時・止める・やめる がこの順で出て、前からの行の並びは repeat が null の時と同じ。詳細の答えに載るので読む口は 0 回・本文の列の実行の記録の下に「これまで動いた回」（K-2062）・右のパネルのタブ「やり取り」は在るまま。下絵の補足は変わらない", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly({ runs: twoRuns() }));
  m.readReply = () => ({ status: 404, body: { error: "not_found", code: "E-PAGE-001" } });
  await openNotion(page);
  await expect.poll(() => m.carried).toBe(1);
  await expect(props(page).locator(".k-prop-row").first()).toBeVisible();
  const before = await propKeys(page);
  expect(before.filter((k) => k === "skill" || k.startsWith("repeat"))).toEqual([]);

  m.readReply = null;
  m.carried = 0;
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await expect(rowOf(page, "repeat-acts")).toBeVisible();
  expect(await propKeys(page)).toEqual([
    ...before,
    "skill",
    "repeat",
    "repeat-unit",
    "repeat-weekdays",
    "repeat-time",
    "repeat-from",
    "repeat-until",
    "repeat-holiday",
    "repeat-next",
    "repeat-acts",
  ]);
  await expect.poll(() => m.carried).toBe(1);
  expect(m.reads).toBe(0);
  await expect(sheet(page).getByRole("region", { name: "これまで動いた回", exact: true })).toBeVisible();
  expect(await topOf(runsBox(page))).toBeGreaterThan(
    await topOf(page.getByRole("region", { name: "実行の記録（最新）" })),
  );
  await expect(runsBox(page).getByRole("listitem")).toHaveCount(2);
  await showDock(page, "talk");
  await expect(tabs(page)).toContainText("やり取り");

  await page.goto("/dev/mock/v2/v2-ticket-repeat?state=detail");
  await expect(rowOf(page, "repeat-holiday")).toContainText("休みの日は、土日と祝日です");
  await expect(rowOf(page, "repeat-next")).toContainText("明日 12/28（月）6:00");
});

test("K2022-UI-015 本体の詳細（読むだけの人）：行 くり返し・くり返し方・止める・やめる は無い。行 使うスキル は出て選ぶ欄は押せない形・書く口は 0 回", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly({ can_edit: false, skill: { id: SKILL_A, name: "発注ナビを読む" } }));
  await openNotion(page);
  await expect(rowOf(page, "skill")).toBeVisible();
  await expect(skillPick(page)).toContainText("発注ナビを読む");
  await expectDisabled(skillPick(page));
  for (const key of ["repeat", "repeat-unit", "repeat-acts"]) await expect(rowOf(page, key)).toHaveCount(0);
  await expect(toggle(page)).toHaveCount(0);
  expect(m.puts.length + m.pauses.length + m.skillPuts.length).toBe(0);
});

test("K2022-UI-016 本体の詳細（決めた事が無い）：動いた回が無い間は「これまで動いた回」は無い。スイッチを入れると決める口が 1 回（version 0）で下の行が出る。止めると止める口が 1 回・題名の下に帯「くり返しを止めています」・次に動く日時は「止めています」", async ({
  page,
}) => {
  const m = await mockRepeat(page);
  await openNotion(page);
  await expect(toggle(page)).toHaveAttribute("aria-checked", "false");
  await expect(runsBox(page)).toHaveCount(0);
  await expect(rowOf(page, "repeat-unit")).toHaveCount(0);

  await toggle(page).click();
  await expect(rowOf(page, "repeat-unit")).toBeVisible();
  await expect.poll(() => m.puts.length).toBe(1);
  await expect.poll(() => m.puts[0]).toMatchObject({ on: true, version: 0, unit: "daily", time: "09:00" });
  await expect(nextLine(page)).toContainText("明日 12/28（月）9:00");

  await btn(page, "一時的に止める").click();
  await expect(btn(page, "再開する")).toBeVisible();
  await expect.poll(() => m.pauses).toEqual([{ paused: true, version: 1 }]);
  await expect(page.locator(".k-detail-bands").getByText("くり返しを止めています", { exact: true })).toBeVisible();
  await expect(nextLine(page)).toContainText("止めています");
});

test("K2022-UI-017 本体の詳細で、くり返しだけが読めなかった（答えの repeat が null）：題名・前からの属性の行・右のパネルのタブは出る。行 使うスキル・くり返し は無く、知らせは出ない", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly());
  m.readReply = () => down();
  await openNotion(page);
  await expect.poll(() => m.carried).toBeGreaterThanOrEqual(1);
  await expect(props(page).locator(".k-prop-row").first()).toBeVisible();
  await showDock(page, "talk");
  await expect(tabs(page)).toContainText("やり取り");
  await expect(rowOf(page, "skill")).toHaveCount(0);
  await expect(rowOf(page, "repeat")).toHaveCount(0);
  await expect(runsBox(page)).toHaveCount(0);
  await expect(toastOf(page)).toHaveCount(0);
  expect(m.puts.length + m.pauses.length + m.skillPuts.length).toBe(0);
});

test("K2022-UI-018 動いた回のチケットの本体の詳細：行「くり返しの元」に元の番号と題名のリンク（/tickets/<元>）・行 くり返し は無い・行 使うスキル は写したスキルの名前。本文の列に「この回の結果」（日時・結果の 1 行・結果の文）", async ({
  page,
}) => {
  await mockRepeat(page, blank({ origin: originOf(), skill: { id: SKILL_A, name: "発注ナビを読む" } }));
  await openNotion(page);
  await expect(
    rowOf(page, "repeat-origin").getByRole("link", { name: "EG-128 発注ナビの新着を台帳に入れる", exact: true }),
  ).toHaveAttribute("href", `/tickets/${ORIGIN}`);
  await expect(rowOf(page, "repeat")).toHaveCount(0);
  await expect(toggle(page)).toHaveCount(0);
  await expect(skillPick(page)).toContainText("発注ナビを読む");
  await expect(sheet(page).getByRole("region", { name: "この回の結果", exact: true })).toBeVisible();
  await expect(resultBox(page).getByRole("listitem")).toContainText("12/27（日）6:00");
  await expect(resultBox(page).getByRole("listitem")).toContainText(RESULT);
  await expect(resultBox(page)).toContainText(REPORT.split("\n")[1]!);
  await expect(runsBox(page)).toHaveCount(0);
});

test("K2022-UI-025 本体の詳細で使うスキルを選ぶ：スキルの一覧の口は欄を開くまで 0 回・開くと 1 回。選ぶ中身は「使わない（人がやる）」と、全員に使わせない設定でない 2 つ。選ぶとスキルの口が 1 回（skill_id はその id）で欄の字はスキルの名前。「使わない（人がやる）」に戻すと skill_id null", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly());
  await openNotion(page);
  await expect(skillPick(page)).toContainText(NO_SKILL);
  expect(m.skillReads).toBe(0);
  await skillPick(page).click();
  await expect(kList(page).getByRole("option")).toHaveText([NO_SKILL, "発注ナビを読む", "議事録をまとめる"]);
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  await expect.poll(() => m.skillReads).toBe(1);

  await kPick(page, skillPick(page), "発注ナビを読む");
  await expect.poll(() => m.skillPuts.length).toBe(1);
  await expect.poll(() => m.skillPuts[0]).toEqual({ skill_id: SKILL_A });
  await expect(skillPick(page)).toContainText("発注ナビを読む");

  await kPick(page, skillPick(page), NO_SKILL);
  await expect.poll(() => m.skillPuts.length).toBe(2);
  await expect.poll(() => m.skillPuts[1]).toEqual({ skill_id: null });
  await expect(skillPick(page)).toContainText(NO_SKILL);
  expect(m.puts.length + m.pauses.length).toBe(0);
});

test("K2022-UI-026 使うスキルの断り：スキルの一覧の口が 403 なら、欄を開いた時に一覧は閉じ、欄は今のスキルの名前を出して押せない形。スキルの口が 409 E-RPT-005 なら正本の文の知らせを出し、欄は読み直した値", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly({ skill: { id: SKILL_A, name: "発注ナビを読む" } }));
  m.skillsReply = () => denied();
  await openNotion(page);
  await expect(skillPick(page)).toContainText("発注ナビを読む");
  await skillPick(page).click();
  await expectDisabled(skillPick(page));
  await expect(kList(page)).toHaveCount(0);
  await expect(skillPick(page)).toContainText("発注ナビを読む");
  expect(m.skillPuts.length).toBe(0);

  m.skillsReply = null;
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await expect(skillPick(page)).toBeEnabled();
  const reads = m.reads;
  // 先にほかの人が別のスキルに替えていて、選んだスキルは使えなくなっていた
  m.writeReply = () => {
    m.rep = weekly({ skill: { id: SKILL_B, name: "議事録をまとめる" } });
    return conflict("E-RPT-005", msg("E-RPT-005"));
  };
  await kPick(page, skillPick(page), NO_SKILL);
  await expect(toast(page, msg("E-RPT-005"))).toBeVisible();
  await expect.poll(() => m.reads).toBe(reads + 1);
  await expect(skillPick(page)).toContainText("議事録をまとめる");
});

// ---------------------------------------------------------------- 一覧
test("K2022-UI-019 一覧の印：列の見出し「くり返し」が題名の列の次に出て、1 行目の印は「くり返す（毎日 6:00）」・2 行目は「くり返す（毎週 月 9:00（止めています））」・3 行目の升は空。印の口は 1 回", async ({
  page,
}) => {
  await mockMine(page);
  const r = await routeRepeat(page);
  r.rows = [
    markRow(idOf(1)),
    markRow(idOf(2), {
      unit: "weekly",
      weekdays: [1],
      time: "09:00",
      paused: true,
      next_kind: "paused",
      next_run_at: null,
    }),
  ];
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(repeatHead(page)).toBeVisible();
  const heads = (await table(page).getByRole("columnheader").allInnerTexts()).map((x) => x.trim());
  expect(heads.indexOf("くり返し")).toBe(heads.indexOf("題名") + 1);
  await expect(mark(page, 0)).toHaveAttribute("aria-label", "くり返す（毎日 6:00）");
  await expect(mark(page, 0)).toContainText("毎日 6:00");
  await expect(mark(page, 1)).toHaveAttribute("aria-label", "くり返す（毎週 月 9:00（止めています））");
  await expect(mark(page, 2)).toHaveCount(0);
  await expect.poll(() => r.rowReads).toBe(1);
});

test("K2022-UI-020 一覧で印の口が 503・0 行：どちらも一覧の 3 行は出て、列の見出し「くり返し」と絞り込み「くり返し」は無い。知らせは出ない", async ({
  page,
}) => {
  await mockMine(page);
  const r = await routeRepeat(page);
  r.rowsReply = () => down();
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => r.rowReads).toBeGreaterThanOrEqual(1);
  await expect(repeatHead(page)).toHaveCount(0);
  await expect(field(page, "くり返し")).toHaveCount(0);
  await expect(toastOf(page)).toHaveCount(0);

  r.rowsReply = null;
  r.rows = [];
  const reads = r.rowReads;
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => r.rowReads).toBeGreaterThan(reads);
  await expect(band(page)).toBeVisible();
  await expect(repeatHead(page)).toHaveCount(0);
  await expect(field(page, "くり返し")).toHaveCount(0);
  await expect(toastOf(page)).toHaveCount(0);
});

test("K2022-UI-027 一覧の絞り込み「くり返し」：くり返す＝repeat=true・くり返さない＝repeat=false（URL も同じ）。URL に repeat=yes を手で打って開くと、最初の口の前に落とす", async ({
  page,
}) => {
  const m = await mockMine(page);
  const r = await routeRepeat(page);
  r.rows = [markRow(idOf(1))];
  const lastQuery = () => queryOf(m.listCalls[m.listCalls.length - 1] ?? new URLSearchParams());
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await kPick(page, field(page, "くり返し"), "くり返す");
  await expect.poll(() => lastQuery()["repeat"]).toBe("true");
  await kPick(page, field(page, "くり返し"), "くり返さない");
  await expect.poll(() => lastQuery()["repeat"]).toBe("false");
  await expectArrived(page, (u) => u.searchParams.get("repeat") === "false");

  m.listCalls.length = 0;
  await page.goto("/tickets?view=all&repeat=yes");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => m.listCalls.length).toBeGreaterThanOrEqual(1);
  for (const q of m.listCalls) expect(q.has("repeat"), q.toString()).toBe(false);
  await expectArrived(page, (u) => !u.searchParams.has("repeat"));
});

test("K2022-UI-029 幅：幅 375 で /tickets?repeat=true を開くと最初の一覧の口に repeat=true・行に印の字「毎日 6:00」が見えて横のはみ出しが 0。幅 375・768・1440 の本体の詳細（くり返している）は行「次に動く日時」が見えて横のはみ出しが 0", async ({
  page,
}) => {
  const m = await mockMine(page);
  const r = await routeRepeat(page, weekly({ runs: twoRuns(), until_on: "2027-03-31", holiday: "next" }));
  r.rows = [markRow(idOf(1))];
  await open(page, "/tickets?view=all&repeat=true", 375);
  await expect.poll(() => m.listCalls.length).toBeGreaterThanOrEqual(1);
  await expect.poll(() => queryOf(m.listCalls[0]!)["repeat"]).toBe("true");
  await expect(page.getByText("毎日 6:00").first()).toBeVisible();
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
});

for (const width of [375, 768, 1440] as const) {
  test(`K2022-UI-029 幅 ${width}：本体の詳細（くり返している）で行「次に動く日時」が見えて横のはみ出しが 0`, async ({
    page,
  }) => {
    await mockRepeat(page, weekly({ runs: twoRuns(), until_on: "2027-03-31", holiday: "next" }));
    await openNotion(page, width);
    await expect(nextLine(page)).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
}

// ---------------------------------------------------------------- 作る小窓
/** 作る小窓を開いて必須の欄を埋める。返すのは作る口とくり返しの口の差し替え */
async function setupCreate(page: Page) {
  const c = await mockCreate(page);
  const r = await routeRepeat(page);
  await openCreate(page);
  await loaded(page);
  await fillRequired(page);
  return { c, r };
}
/** 小窓のくり返しを 毎週 月・水・金 9:00 にする */
async function weeklyMonWedFri(page: Page): Promise<void> {
  await toggle(page).click();
  await pick(page, "くり返し方").click();
  await page.getByRole("option", { name: "毎週", exact: true }).click();
  await weekday(page, "水").check();
  await weekday(page, "金").check();
}

test("K2022-UI-021 作る小窓でくり返しを入れて作る：作る口が 1 回の後に決める口が 1 回（道は作ったチケットの id・version 0・毎週・[1,3,5]・09:00）。知らせ「チケット EG-133 を作りました」と、くり返しの字と「自分のAI がこのチケットの詳細をそのまま実行します。」", async ({
  page,
}) => {
  const { c, r } = await setupCreate(page);
  await weeklyMonWedFri(page);
  expect(r.puts.length).toBe(0); // 作る前は送らない
  await make(page).click();
  await expect.poll(() => r.puts.length).toBe(1);
  await expect.poll(() => c.creates.length).toBe(1);
  await expect.poll(() => r.calls).toEqual([`repeat ${NEW_ID}`]);
  await expect
    .poll(() => r.puts[0])
    .toMatchObject({ on: true, version: 0, unit: "weekly", weekdays: [1, 3, 5], time: "09:00" });
  await expect(toast(page, "チケット EG-133 を作りました")).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "知らせ" })
      .getByText("毎週 月・水・金 9:00 に、自分のAI がこのチケットの詳細をそのまま実行します。", { exact: false }),
  ).toBeVisible();
  expect(r.skillPuts.length).toBe(0);
});

test("K2022-UI-022 作る小窓で使うスキルもくり返しも入れずに作る：行 使うスキル と行 くり返し（くり返さない）は出ている。作る口が 1 回・決める口とスキルの口は 0 回", async ({
  page,
}) => {
  const { c, r } = await setupCreate(page);
  await expect(rowOf(page, "skill")).toBeVisible();
  await expect(rowOf(page, "repeat")).toContainText("くり返さない");
  await expect(rowOf(page, "repeat-unit")).toHaveCount(0);
  await make(page).click();
  await settledDetail(page);
  await expect.poll(() => c.creates.length).toBe(1);
  expect(r.puts.length + r.skillPuts.length + r.pauses.length).toBe(0);
});

test("K2022-UI-023 作る小窓でくり返しを入れて作り、決める口が 503：作る口は 1 回のまま（作り直さない）・知らせ「チケットは作りましたが、使うスキル・くり返しは入れられませんでした」", async ({
  page,
}) => {
  const { c, r } = await setupCreate(page);
  r.writeReply = () => down();
  await toggle(page).click();
  await make(page).click();
  await expect(toast(page, "チケットは作りましたが、使うスキル・くり返しは入れられませんでした")).toBeVisible();
  await expect(toast(page, "チケットの詳細で入れ直してください")).toBeVisible();
  await expect.poll(() => c.creates.length).toBe(1);
  await expect.poll(() => r.puts.length).toBe(1);
});

test("K2022-UI-024 作る小窓でくり返しの時刻が「25:00」のまま「作る」：作る口は 0 回・欄の下に誤りの文・知らせ「くり返しの欄に、直す所があります」・小窓は開いたまま", async ({
  page,
}) => {
  const { c, r } = await setupCreate(page);
  await toggle(page).click();
  await timeBox(page).fill("25:00");
  await timeBox(page).blur();
  await make(page).click();
  await expect(toast(page, "くり返しの欄に、直す所があります")).toBeVisible();
  await expect(rowOf(page, "repeat-time")).toContainText("時刻は 6:00 の形で入れてください（0:00〜23:59）");
  await expect(make(page)).toBeVisible();
  await expectArrived(page, /[?&]new=1/);
  expect(c.creates.length).toBe(0);
  expect(r.puts.length + r.skillPuts.length).toBe(0);
});

test("K2022-UI-028 作る小窓で使うスキルを選び、くり返しも入れて作る：作る口 1 回 → スキルの口 1 回（skill_id）→ 決める口 1 回の順", async ({
  page,
}) => {
  const { c, r } = await setupCreate(page);
  await kPick(page, skillPick(page), "議事録をまとめる");
  await toggle(page).click();
  expect(r.calls).toEqual([]); // 作る前は送らない
  await make(page).click();
  await expect.poll(() => r.calls.length).toBe(2);
  await expect.poll(() => c.creates.length).toBe(1);
  await expect.poll(() => r.calls).toEqual([`skill ${NEW_ID}`, `repeat ${NEW_ID}`]);
  await expect.poll(() => r.skillPuts).toEqual([{ skill_id: SKILL_B }]);
  await expect.poll(() => r.puts[0]).toMatchObject({ on: true, version: 0, unit: "daily" });
});
