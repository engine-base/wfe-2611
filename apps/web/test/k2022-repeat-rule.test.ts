// K-2022「チケットのくり返し」の、画面の側の形の変換（features/V2/ticket-repeat/api-shape.ts）と次に動く日時の計算（rule.ts）の試験。
//   テストの名前の頭の行 ID（K2022-UT-…）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。
//   K2022-UT-003 の 22 組は、DB の関数 app.ticket_repeat_next の試験（apps/api/test/features/F4/ticket-repeat.test.ts の K2022-API-013）と同じ組。
//   画面は打っている途中の見込みを rule.ts で出し、回を作るのは DB の関数。2 つの答えがずれないように、同じ組を両方で見る（組を足す時は両方に足す）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  markText,
  runText,
  skillOptions,
  slotParts,
  toBody,
  toRule,
  type TicketRepeatApi,
  type TicketRepeatRow,
} from "../features/V2/ticket-repeat/api-shape";
import { nextRun, type NextRun, type RepeatNow, type RepeatRule } from "../features/V2/ticket-repeat/rule";

/** 口の答え（毎日 06:00・12/1 から・終わりなし・休みの日もそのまま） */
const API: TicketRepeatApi = {
  ticket_id: "0193c5a0-0000-7000-8000-00000000c222",
  number: "EG-128",
  title: "発注ナビの新着を台帳に入れる",
  on: true,
  paused: false,
  unit: "daily",
  weekdays: [1],
  month_day: "1",
  interval_n: 3,
  interval_unit: "day",
  time: "06:00",
  from_on: "2026-12-01",
  until_on: null,
  holiday: "run",
  next_kind: "at",
  next_run_at: "2026-12-27T21:00:00.000Z",
  runner_name: "高本",
  version: 4,
  can_edit: true,
  origin: null,
  runs: [],
  rest_days: [],
  now_ymd: "2026-12-27",
  now_time: "10:00",
  skill: null,
};
/** 画面の決まり（下絵と同じ形）：毎日 6:00 */
const RULE: RepeatRule = {
  on: true,
  paused: false,
  unit: "daily",
  weekdays: [1],
  monthDay: "1",
  intervalN: "3",
  intervalUnit: "day",
  time: "6:00",
  from: "2026-12-01",
  until: null,
  holiday: "run",
};
const SUN: RepeatNow = { ymd: "2026-12-27", time: "10:00" };
const FRI: RepeatNow = { ymd: "2026-12-25", time: "10:00" };
const LEAP: RepeatNow = { ymd: "2028-02-01", time: "10:00" };
/** 「次に動く日時の表」の「祝」：土日のほかの休みの日 */
const REST = ["2027-01-01", "2027-01-11"];
const at = (ymd: string, time: string): NextRun => ({ kind: "at", ymd, time });
/** 一覧の 1 行（毎日 06:00） */
const ROW: TicketRepeatRow = {
  ticket_id: API.ticket_id,
  number: "EG-128",
  title: "発注ナビの新着を台帳に入れる",
  paused: false,
  unit: "daily",
  weekdays: [1],
  month_day: "1",
  interval_n: 3,
  interval_unit: "day",
  time: "06:00",
  next_kind: "at",
  next_run_at: "2026-12-27T21:00:00.000Z",
};

describe("K-2022 くり返しの形の変換と次に動く日時", () => {
  it("K2022-UT-001 toRule：口の答えを画面の決まりに。time は頭の 0 を落とし、interval_n は字、ほかは同じ値", () => {
    expect(toRule(API)).toEqual(RULE);
    expect(
      toRule({
        ...API,
        paused: true,
        unit: "weekly",
        weekdays: [1, 3, 5],
        month_day: "last",
        interval_n: 12,
        interval_unit: "week",
        time: "17:05",
        until_on: "2027-03-31",
        holiday: "prev",
      }),
    ).toEqual({
      on: true,
      paused: true,
      unit: "weekly",
      weekdays: [1, 3, 5],
      monthDay: "last",
      intervalN: "12",
      intervalUnit: "week",
      time: "17:05",
      from: "2026-12-01",
      until: "2027-03-31",
      holiday: "prev",
    });
    expect(toRule({ ...API, on: false, next_kind: "off", next_run_at: null }).on).toBe(false);
  });

  it("K2022-UT-002 toBody：全角で入れた時刻と数は半角にそろえて送る体に（鍵は 11）。誤りの在る決まりは null。on false は on と version だけ。毎日で読めない間隔の字は interval_n 1 で送る", () => {
    const wide = toBody({ ...RULE, unit: "interval", intervalN: "３", time: "６：００", weekdays: [5, 1] }, 4);
    expect(wide).toEqual({
      on: true,
      version: 4,
      unit: "interval",
      weekdays: [1, 5],
      month_day: "1",
      interval_n: 3,
      interval_unit: "day",
      time: "06:00",
      from_on: "2026-12-01",
      until_on: null,
      holiday: "run",
    });
    expect(Object.keys(wide ?? {}).length).toBe(11);
    // 決まった間隔でない時は、読めない間隔の字が在っても送れる（interval_n は 1 にする）
    expect(toBody({ ...RULE, intervalN: "x" }, 0)).toMatchObject({ unit: "daily", interval_n: 1, time: "06:00" });
    expect(toBody({ ...RULE, time: "25:00" }, 4)).toBeNull();
    expect(toBody({ ...RULE, unit: "weekly", weekdays: [] }, 4)).toBeNull();
    expect(toBody({ ...RULE, unit: "interval", intervalN: "0" }, 4)).toBeNull();
    expect(toBody({ ...RULE, until: "2026-11-30" }, 4)).toBeNull();
    expect(toBody({ ...RULE, on: false, time: "25:00" }, 4)).toEqual({ on: false, version: 4 });
  });

  it("K2022-UT-003 nextRun：チケットの「次に動く日時の表」の 22 組（c21・c22 は休みの日に祝日を足す）が DB の関数と同じ日と時刻。過ぎた決まりは ended", () => {
    const month31: RepeatRule = { ...RULE, unit: "monthly", monthDay: "31", time: "9:00", from: "2027-01-15" };
    const cases: { name: string; rule: RepeatRule; now: RepeatNow; want: NextRun; rest?: string[] }[] = [
      { name: "c01", rule: RULE, now: SUN, want: at("2026-12-28", "06:00") },
      { name: "c02", rule: { ...RULE, time: "18:00" }, now: SUN, want: at("2026-12-27", "18:00") },
      {
        name: "c03",
        rule: { ...RULE, unit: "weekly", weekdays: [1, 3, 5], time: "9:00", from: "2026-12-28", until: "2027-03-31", holiday: "next" },
        now: SUN,
        want: at("2026-12-28", "09:00"),
      },
      {
        name: "c04",
        rule: { ...RULE, unit: "monthly", monthDay: "last", time: "17:00", holiday: "prev" },
        now: SUN,
        want: at("2026-12-31", "17:00"),
      },
      { name: "c05", rule: month31, now: SUN, want: at("2027-01-31", "09:00") },
      { name: "c06", rule: month31, now: { ymd: "2027-02-01", time: "10:00" }, want: at("2027-02-28", "09:00") },
      { name: "c07", rule: { ...RULE, unit: "interval", holiday: "skip" }, now: SUN, want: at("2026-12-28", "06:00") },
      { name: "c08", rule: { ...RULE, holiday: "skip" }, now: FRI, want: at("2026-12-28", "06:00") },
      { name: "c09", rule: { ...RULE, holiday: "next" }, now: FRI, want: at("2026-12-28", "06:00") },
      { name: "c10", rule: { ...RULE, holiday: "prev" }, now: FRI, want: at("2026-12-28", "06:00") },
      { name: "c11", rule: { ...RULE, holiday: "prev", time: "18:00" }, now: FRI, want: at("2026-12-25", "18:00") },
      { name: "c12", rule: { ...RULE, until: "2026-12-26" }, now: SUN, want: { kind: "ended" } },
      { name: "c13", rule: { ...RULE, time: "9:00", from: "2027-01-04" }, now: SUN, want: at("2027-01-04", "09:00") },
      {
        name: "c14",
        rule: { ...RULE, unit: "interval", intervalN: "2", intervalUnit: "week", time: "9:00" },
        now: SUN,
        want: at("2026-12-29", "09:00"),
      },
      {
        name: "c15",
        rule: { ...RULE, unit: "weekly", weekdays: [0], time: "9:00", holiday: "next" },
        now: SUN,
        want: at("2026-12-28", "09:00"),
      },
      {
        name: "c16",
        rule: { ...RULE, unit: "weekly", weekdays: [6], time: "9:00", holiday: "prev", from: "2027-01-02" },
        now: SUN,
        want: at("2027-01-08", "09:00"),
      },
      { name: "c17", rule: RULE, now: { ymd: "2026-12-31", time: "23:30" }, want: at("2027-01-01", "06:00") },
      {
        name: "c18",
        rule: { ...RULE, unit: "monthly", monthDay: "31", time: "9:00", holiday: "next", from: "2027-01-01" },
        now: SUN,
        want: at("2027-02-01", "09:00"),
      },
      { name: "c19", rule: { ...month31, monthDay: "30" }, now: LEAP, want: at("2028-02-29", "09:00") },
      {
        name: "c20",
        rule: { ...RULE, unit: "monthly", monthDay: "last", time: "17:00", holiday: "prev" },
        now: LEAP,
        want: at("2028-02-29", "17:00"),
      },
      {
        name: "c21",
        rule: { ...RULE, holiday: "next" },
        now: { ymd: "2026-12-31", time: "23:30" },
        want: at("2027-01-04", "06:00"),
        rest: REST,
      },
      {
        name: "c22",
        rule: { ...RULE, unit: "weekly", weekdays: [1], time: "9:00", holiday: "prev" },
        now: { ymd: "2027-01-05", time: "10:00" },
        want: at("2027-01-08", "09:00"),
        rest: REST,
      },
    ];
    expect(cases.length).toBe(22);
    for (const c of cases) expect(nextRun(c.rule, c.now, c.rest ?? []), c.name).toEqual(c.want);
  });

  it("K2022-UT-004 runText：任せられた回は回のチケットの段の名前（結果が在れば「段の名前 ・ 結果」）、任せられなかった回は訳つきの文", () => {
    const run = {
      id: "r1",
      slot_at: "2026-12-26T21:00:00.000Z",
      created_at: "2026-12-26T21:00:05.000Z",
      reason: null,
      run_ticket: { id: "t1", number: "EG-149", stage_key: "done", stage_name: "完了" },
      result: null,
    };
    expect(runText({ ...run, state: "started" })).toBe("完了");
    expect(runText({ ...run, state: "started", result: "新着 3 件を台帳に入れた" })).toBe(
      "完了 ・ 新着 3 件を台帳に入れた",
    );
    expect(runText({ ...run, state: "not_started", reason: "NO_PC" })).toBe(
      "動かせませんでした（PC がつながっていません）",
    );
    expect(runText({ ...run, state: "not_started", reason: "FORBIDDEN", run_ticket: null })).toBe(
      "動かせませんでした（動かす人がこのチケットを書けません）",
    );
    expect(runText({ ...run, state: "not_started", reason: "NOT_DELEGABLE" })).toBe(
      "動かせませんでした（AI に任せられませんでした）",
    );
    expect(runText({ ...run, state: "started", run_ticket: null })).toBe("動きました");
  });

  it("K2022-UT-005 slotParts：UTC の時刻を日本時間の日と時刻に（日付と年の変わり目）", () => {
    expect(slotParts("2026-12-26T21:00:00.000Z")).toEqual({ ymd: "2026-12-27", time: "06:00" });
    expect(slotParts("2026-12-31T15:30:00Z")).toEqual({ ymd: "2027-01-01", time: "00:30" });
  });

  it("K2022-UT-006 markText：一覧の印の字。毎日 6:00／毎週 月・水・金 9:00（止めています）／毎月 月末 17:00／3 日ごと 6:00", () => {
    expect(markText(ROW)).toBe("毎日 6:00");
    expect(markText({ ...ROW, unit: "weekly", weekdays: [1, 3, 5], time: "09:00", paused: true, next_kind: "paused" })).toBe(
      "毎週 月・水・金 9:00（止めています）",
    );
    expect(markText({ ...ROW, unit: "monthly", month_day: "last", time: "17:00" })).toBe("毎月 月末 17:00");
    expect(markText({ ...ROW, unit: "interval" })).toBe("3 日ごと 6:00");
  });

  it("K2022-UT-007 skillOptions：先頭は「使わない（人がやる）」（value none）で workspace_off の行は入らない。一覧に無い今の値は末に足す。0 件は「使わない（人がやる）」だけ", () => {
    const items = [
      { id: "s1", name: "発注ナビを読む", workspace_off: false },
      { id: "s2", name: "請求書を作る", workspace_off: true },
      { id: "s3", name: "議事録をまとめる", workspace_off: false },
    ];
    const pick = (o: readonly { value: string; label: string }[]) => o.map((x) => [x.value, x.label]);
    expect(pick(skillOptions(items, null))).toEqual([
      ["none", "使わない（人がやる）"],
      ["s1", "発注ナビを読む"],
      ["s3", "議事録をまとめる"],
    ]);
    expect(pick(skillOptions(items, { id: "s3", name: "議事録をまとめる" })).length).toBe(3);
    expect(pick(skillOptions(items, { id: "s9", name: "前に選んだスキル" }))).toEqual([
      ["none", "使わない（人がやる）"],
      ["s1", "発注ナビを読む"],
      ["s3", "議事録をまとめる"],
      ["s9", "前に選んだスキル"],
    ]);
    expect(pick(skillOptions([], null))).toEqual([["none", "使わない（人がやる）"]]);
  });
});
