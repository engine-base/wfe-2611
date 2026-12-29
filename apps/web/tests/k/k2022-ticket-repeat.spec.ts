// K-2022「チケットのくり返しの頁 /tickets/<id>/repeat（決める・止める・やめる・これまで動いた回）」の画面の試験（実 Chrome・実装より先に積む）。
//   テストの名前の頭の行 ID（K2022-UI-…）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。口は ticket-repeat-mock.ts が網の手前で差し替える。
//   正の絵：下絵 /dev/mock/v2/v2-ticket-repeat の detail・detail-off・detail-paused・detail-stop・detail-invalid（属性の並びの終わりの行・帯・右の「これまで動いた回」）。
//   頁は本体の器（NotionDetailPage）に、使うスキルとくり返しの行だけを置く（器の見本の字とボタンは出さない）。
//   本体の詳細・一覧・作る小窓に置く所の試験は k2022-ticket-repeat-places.spec.ts（K2022-UI-014〜029）。
//   待つのは要素と口の数（固定の待ちは使わない）。「今」は口の答えの now_ymd・now_time（2026-12-27 日曜 10:00）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { msg } from "./test-spec-mock";
import {
  HERE,
  NUMBER,
  ORIGIN,
  REPORT,
  RESULT,
  RUN_TICKET,
  TID,
  TITLE,
  blank,
  btn,
  conflict,
  denied,
  down,
  missing,
  mockRepeat,
  nextLine,
  openRepeat,
  originOf,
  overflowX,
  pick,
  resultBox,
  rowOf,
  runsBox,
  skillPick,
  stopDialog,
  timeBox,
  toast,
  toggle,
  twoRuns,
  weekly,
} from "./ticket-repeat-mock";

const FORBIDDEN_TEXT = "この操作をする権限がありません。権限が変わったかもしれません。画面を読み直してください";
const last = <T>(xs: readonly T[]): T => xs[xs.length - 1]!;

test("K2022-UI-001 決めた事が無いチケットの頁を直に開く：題名・切れたスイッチ・下の行は無い・「まだ動いた回はありません。」・詳細へのリンク・器の見本の字とボタンは無い・読む口 1 回・書く口 0 回", async ({
  page,
}) => {
  const m = await mockRepeat(page);
  await openRepeat(page);
  await expect(toggle(page)).toHaveAttribute("aria-checked", "false");
  await expect(rowOf(page, "repeat")).toContainText("くり返さない");
  await expect(rowOf(page, "repeat-unit")).toHaveCount(0);
  await expect(rowOf(page, "repeat-acts")).toHaveCount(0);
  await expect(runsBox(page)).toContainText("まだ動いた回はありません。");
  await expect(page.getByRole("link", { name: "チケットの詳細を開く", exact: true })).toHaveAttribute(
    "href",
    `/tickets/${TID}`,
  );
  await expect(page.getByText(NUMBER, { exact: true }).first()).toBeVisible();
  // 器（NotionDetailPage）の見本の字とボタンは、本物の頁に出さない（左のメニューの「高本のAI」は外枠の物なので、本文だけを見る）
  await expect(page.locator("#k-main")).toHaveCount(1);
  // サブヘッダーの右端の「高本のAI」（パネルの引き金・K-2062）は外枠の物なので除く
  await expect(
    page.locator("#k-main").getByText("高本のAI").and(page.locator(":not(.k-dock-open, .k-dock-open *)")),
  ).toHaveCount(0);
  for (const name of ["複製", "AI に任せる", "完了にする"]) await expect(btn(page, name)).toHaveCount(0);
  await expect.poll(() => m.reads).toBe(1);
  expect(m.puts.length + m.pauses.length + m.skillPuts.length).toBe(0);
});

test("K2022-UI-002 スイッチを入れる：決める口が 1 回（on true・version 0・毎日 09:00・明日から・終わりなし・そのまま動く）。答えの後に下の行が出て、次に動く日時は「明日 12/28（月）9:00」・補足は「休みの日は、土日です」", async ({
  page,
}) => {
  const m = await mockRepeat(page);
  await openRepeat(page);
  await toggle(page).click();
  await expect(rowOf(page, "repeat-unit")).toBeVisible();
  await expect
    .poll(() => m.puts)
    .toEqual([
      {
        on: true,
        version: 0,
        unit: "daily",
        weekdays: [1],
        month_day: "1",
        interval_n: 3,
        interval_unit: "day",
        time: "09:00",
        from_on: "2026-12-28",
        until_on: null,
        holiday: "run",
      },
    ]);
  await expect(toggle(page)).toHaveAttribute("aria-checked", "true");
  for (const key of ["repeat-time", "repeat-from", "repeat-until", "repeat-holiday", "repeat-acts"])
    await expect(rowOf(page, key), key).toBeVisible();
  await expect(nextLine(page)).toContainText("明日 12/28（月）9:00");
  await expect(rowOf(page, "repeat-holiday")).toContainText("休みの日は、土日です");
  await expect(rowOf(page, "repeat-holiday")).not.toContainText("祝日");
  await expect.poll(() => m.reads).toBe(1);
});

test("K2022-UI-003 直す：くり返し方を毎週にして 水 を足すと 1 回ずつ送り、最後の体は weekly・[1,3]。何時に「６：００」は欄を出た時に 1 回だけ送り、体は 06:00・欄の字は 6:00", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly({ unit: "daily" }));
  await openRepeat(page);
  await pick(page, "くり返し方").click();
  await page.getByRole("option", { name: "毎週", exact: true }).click();
  await expect(rowOf(page, "repeat-weekdays")).toBeVisible();
  await expect.poll(() => m.puts.length).toBe(1);
  await expect.poll(() => last(m.puts)).toMatchObject({ on: true, version: 3, unit: "weekly", weekdays: [1] });

  await page.getByRole("group", { name: "くり返す曜日" }).getByLabel("水", { exact: true }).check();
  await expect.poll(() => m.puts.length).toBe(2);
  await expect.poll(() => last(m.puts)).toMatchObject({ version: 4, unit: "weekly", weekdays: [1, 3] });
  await expect(nextLine(page)).toContainText("明日 12/28（月）9:00");

  await timeBox(page).fill("６：００");
  await expect.poll(() => m.puts.length).toBe(2); // 打っている間は送らない
  await timeBox(page).blur();
  await expect.poll(() => m.puts.length).toBe(3);
  await expect.poll(() => last(m.puts)).toMatchObject({ version: 5, time: "06:00" });
  await expect(timeBox(page)).toHaveValue("6:00");
  await expect(nextLine(page)).toContainText("明日 12/28（月）6:00");
});

test("K2022-UI-004 誤り：何時に「25:00」は欄の下に誤りの文・曜日を全部外すと「曜日を 1 つ以上選んでください」・次に動く日時は「上の欄を直すと出ます」・決める口は送らない", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly());
  await openRepeat(page);
  await timeBox(page).fill("25:00");
  await timeBox(page).blur();
  await expect(rowOf(page, "repeat-time")).toContainText("時刻は 6:00 の形で入れてください（0:00〜23:59）");
  await expect(nextLine(page)).toContainText("上の欄を直すと出ます");
  await timeBox(page).fill("9:00");
  await timeBox(page).blur();
  await expect(nextLine(page)).toContainText("明日 12/28（月）9:00");
  // 9:00 は保存してある値と同じなので送らない
  await page.getByRole("group", { name: "くり返す曜日" }).getByLabel("月", { exact: true }).uncheck();
  await expect(rowOf(page, "repeat-weekdays").getByRole("alert")).toHaveText("曜日を 1 つ以上選んでください");
  await expect(nextLine(page)).toContainText("上の欄を直すと出ます");
  expect(m.puts.length).toBe(0);
  await expect.poll(() => m.reads).toBe(1);
});

test("K2022-UI-005 止める・再開：止める口が 1 回（paused true・今の version）で帯と「止めています」と「再開する」と知らせ。再開は paused false で帯が消え、知らせ「くり返しを再開しました」", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly());
  await openRepeat(page);
  await expect(page.getByText("くり返しを止めています")).toHaveCount(0);
  await btn(page, "一時的に止める").click();
  await expect(btn(page, "再開する")).toBeVisible();
  await expect.poll(() => m.pauses).toEqual([{ paused: true, version: 3 }]);
  await expect(page.getByText("くり返しを止めています", { exact: true })).toBeVisible();
  await expect(
    page.getByText("「再開する」を押すまで、このチケットは決まった時に動きません。決めた中身は残っています。"),
  ).toBeVisible();
  await expect(nextLine(page)).toContainText("止めています");
  await expect(toast(page, "くり返しを止めました")).toBeVisible();
  await expect(btn(page, "一時的に止める")).toHaveCount(0);

  await btn(page, "再開する").click();
  await expect(btn(page, "一時的に止める")).toBeVisible();
  await expect
    .poll(() => m.pauses)
    .toEqual([
      { paused: true, version: 3 },
      { paused: false, version: 4 },
    ]);
  await expect(page.getByText("くり返しを止めています", { exact: true })).toHaveCount(0);
  await expect(toast(page, "くり返しを再開しました")).toBeVisible();
  await expect(nextLine(page)).toContainText("明日 12/28（月）9:00");
  expect(m.puts.length).toBe(0);
});

test("K2022-UI-006 やめる：確かめの小窓を「やめる」で閉じただけでは送らない。小窓の「くり返しをやめる」で決める口が 1 回（on false と version だけ）・下の行が消えスイッチが切れる・知らせ「くり返しをやめました」", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly());
  await openRepeat(page);
  await btn(page, "くり返しをやめる").click();
  await expect(stopDialog(page)).toBeVisible();
  await expect(stopDialog(page)).toContainText(
    "このチケットは、これからは決まった時に動きません。これまで動いた回の記録は残ります。もう一度くり返す時は、行「くり返し」を入れ直します。",
  );
  await stopDialog(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(stopDialog(page)).toHaveCount(0);
  expect(m.puts.length).toBe(0);

  await btn(page, "くり返しをやめる").click();
  await stopDialog(page).getByRole("button", { name: "くり返しをやめる", exact: true }).click();
  await expect(rowOf(page, "repeat-unit")).toHaveCount(0);
  await expect.poll(() => m.puts).toEqual([{ on: false, version: 3 }]);
  await expect(toggle(page)).toHaveAttribute("aria-checked", "false");
  await expect(rowOf(page, "repeat-acts")).toHaveCount(0);
  await expect(toast(page, "くり返しをやめました")).toBeVisible();
});

test("K2022-UI-007 これまで動いた回：任せられた回は日時・回のチケットの段の名前と結果の 1 行・番号のリンク、任せられなかった回は訳つきの文", async ({
  page,
}) => {
  await mockRepeat(page, weekly({ runs: twoRuns() }));
  await openRepeat(page);
  const items = runsBox(page).getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("12/27（日）6:00");
  await expect(items.nth(0)).toContainText(`完了 ・ ${RESULT}`);
  await expect(items.nth(0).getByRole("link", { name: "EG-149", exact: true })).toHaveAttribute(
    "href",
    `/tickets/${RUN_TICKET}`,
  );
  await expect(items.nth(1)).toContainText("12/26（土）6:00");
  await expect(items.nth(1)).toContainText("動かせませんでした（PC がつながっていません）");
  await expect(runsBox(page)).not.toContainText("まだ動いた回はありません。");
});

test("K2022-UI-008 断り：409 E-RPT-002 は正本の文の知らせを出して読み直し、欄は読み直した値。503 と 403 は欄が送る前の値に戻り、知らせが出る", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly({ unit: "daily" }));
  await openRepeat(page);
  const choose = async (name: string): Promise<void> => {
    await pick(page, "くり返し方").click();
    await page.getByRole("option", { name, exact: true }).click();
  };

  // 先にほかの人が毎月に変えていた
  m.writeReply = () => {
    m.rep = weekly({ unit: "monthly", month_day: "last", version: 4 });
    return conflict("E-RPT-002", msg("E-RPT-002"));
  };
  await choose("毎週");
  await expect(toast(page, msg("E-RPT-002"))).toBeVisible();
  await expect.poll(() => m.reads).toBe(2);
  await expect(pick(page, "くり返し方")).toContainText("毎月");
  await expect(pick(page, "毎月の日にち")).toContainText("月末");

  m.writeReply = () => down();
  await choose("毎日");
  await expect(toast(page, msg("E-PAGE-003"))).toBeVisible();
  await expect(pick(page, "くり返し方")).toContainText("毎月");

  m.writeReply = () => denied();
  await choose("決まった間隔");
  await expect(toast(page, FORBIDDEN_TEXT)).toBeVisible();
  await expect(pick(page, "くり返し方")).toContainText("毎月");
  await expect.poll(() => m.puts.length).toBe(3);
});

test("K2022-UI-009 読むだけの人：スイッチ・使うスキル・くり返し方・何時に・「一時的に止める」「くり返しをやめる」は押せない形で、書く口は 0 回", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly({ can_edit: false }));
  await openRepeat(page);
  await expect(toggle(page)).toHaveAttribute("aria-disabled", "true");
  await expect(toggle(page)).toHaveAttribute("aria-checked", "true");
  await expectDisabled(skillPick(page));
  await expectDisabled(pick(page, "くり返し方"));
  await expectDisabled(timeBox(page));
  await expectDisabled(btn(page, "一時的に止める"));
  await expectDisabled(btn(page, "くり返しをやめる"));
  await toggle(page).click({ force: true });
  await expect(nextLine(page)).toContainText("明日 12/28（月）9:00");
  expect(m.puts.length + m.pauses.length + m.skillPuts.length).toBe(0);
});

test("K2022-UI-010 動いた回のチケットと動かす人が使えない決まり：回のチケットは行「くり返しの元」に元へのリンク（/tickets/<元>）でスイッチは無く、右は「この回の結果」に日時・結果の 1 行・結果の文。動かす人が使えない時の次に動く日時は訳の文", async ({
  page,
}) => {
  const m = await mockRepeat(page, blank({ origin: originOf() }));
  await openRepeat(page);
  const origin = rowOf(page, "repeat-origin");
  await expect(origin.getByRole("link", { name: "EG-128 発注ナビの新着を台帳に入れる", exact: true })).toHaveAttribute(
    "href",
    `/tickets/${ORIGIN}`,
  );
  await expect(origin).toContainText(`${NUMBER} は、このチケットが 12/27（日）6:00 に動いた回です`);
  await expect(toggle(page)).toHaveCount(0);
  await expect(rowOf(page, "repeat")).toHaveCount(0);
  await expect(runsBox(page)).toHaveCount(0);
  await expect(resultBox(page).getByRole("listitem")).toContainText("12/27（日）6:00");
  await expect(resultBox(page).getByRole("listitem")).toContainText(RESULT);
  await expect(resultBox(page)).toContainText(REPORT.split("\n")[1]!);

  m.rep = weekly({ next_kind: "no_runner", next_run_at: null });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await expect(nextLine(page)).toContainText("動かす人（高本）が使えないので動きません");
  await expect(nextLine(page)).not.toContainText("12/28");
});

test("K2022-UI-011 読めない：404 は E-PAGE-001 の文・503 は E-PAGE-003 の文で、どちらもスイッチは出ない", async ({
  page,
}) => {
  const m = await mockRepeat(page);
  m.readReply = () => missing();
  await page.goto(HERE);
  await expect(page.getByText(msg("E-PAGE-001"))).toBeVisible();
  await expect(toggle(page)).toHaveCount(0);

  m.readReply = () => down();
  await page.reload();
  await expect(page.getByText(msg("E-PAGE-003"))).toBeVisible();
  await expect(toggle(page)).toHaveCount(0);
  expect(m.puts.length + m.pauses.length).toBe(0);
});

for (const width of [375, 768, 1440] as const) {
  test(`K2022-UI-012 幅 ${width}：くり返している形で横のはみ出しが 0・行「次に動く日時」が見える`, async ({ page }) => {
    await mockRepeat(page, weekly({ runs: twoRuns(), until_on: "2027-03-31", holiday: "next" }));
    await openRepeat(page, width);
    await expect(nextLine(page)).toBeVisible();
    await expect(runsBox(page)).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
}

test("K2022-UI-013 答えを待つ間：「一時的に止める」とスイッチは押せない形で、口は 1 回だけ。答えの後は押せる", async ({
  page,
}) => {
  const m = await mockRepeat(page, weekly());
  await openRepeat(page);
  const release = m.hold();
  await btn(page, "一時的に止める").click();
  await expect.poll(() => m.pauses.length).toBe(1);
  await expectDisabled(btn(page, "一時的に止める"));
  await expect(toggle(page)).toHaveAttribute("aria-disabled", "true");
  await btn(page, "一時的に止める").click({ force: true });
  await toggle(page).click({ force: true });
  await expect.poll(() => m.pauses.length).toBe(1);
  expect(m.puts.length).toBe(0);
  release();
  await expect(btn(page, "再開する")).toBeEnabled();
  await expect(toggle(page)).not.toHaveAttribute("aria-disabled", "true");
  await expect.poll(() => m.pauses.length).toBe(1);
});

test("K2022-UI-030 休みの日の表に行が在る：補足は「休みの日は、土日と祝日です」・次に動く日時は元日と土日を飛ばした「2027/1/4（月）6:00」", async ({
  page,
}) => {
  await mockRepeat(
    page,
    weekly({
      unit: "daily",
      time: "06:00",
      holiday: "next",
      rest_days: ["2027-01-01", "2027-01-11"],
      now_ymd: "2026-12-31",
      now_time: "23:30",
      next_run_at: "2027-01-03T21:00:00.000Z",
    }),
  );
  await openRepeat(page);
  await expect(rowOf(page, "repeat-holiday")).toContainText("休みの日は、土日と祝日です");
  await expect(nextLine(page)).toContainText("2027/1/4（月）6:00");
});
