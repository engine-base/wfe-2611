// K-2022「チケットのくり返し」の、画面の側の形の変換（features/V2/ticket-repeat/api-shape.ts）と次に動く日時の計算（rule.ts）の試験。
//   テストの名前の頭の行 ID（K2022-UT-…）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。
//   K2022-UT-003 の 18 組は、DB の関数 app.ticket_repeat_next の試験（apps/api/test/features/F4/ticket-repeat.test.ts の K2022-API-013）と同じ組。
//   画面は打っている途中の見込みを rule.ts で出し、回を作るのは DB の関数。2 つの答えがずれないように、同じ組を両方で見る（組を足す時は両方に足す）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { runText, slotParts, toBody, toRule, type TicketRepeatApi } from "../features/V2/ticket-repeat/api-shape";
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
const at = (ymd: string, time: string): NextRun => ({ kind: "at", ymd, time });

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

  it("K2022-UT-002 toBody：全角で入れた時刻と数は半角にそろえて送る体に（鍵は 11）。誤りの在る決まりは null。on false は on と version だけ", () => {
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

  it("K2022-UT-003 nextRun：チケットの「次に動く日時の表」の 18 組（休みの日は土日だけ）が DB の関数と同じ日と時刻。過ぎた決まりは ended", () => {
    const month31: RepeatRule = { ...RULE, unit: "monthly", monthDay: "31", time: "9:00", from: "2027-01-15" };
    const cases: { name: string; rule: RepeatRule; now: RepeatNow; want: NextRun }[] = [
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
    ];
    expect(cases.length).toBe(18);
    for (const c of cases) expect(nextRun(c.rule, c.now, []), c.name).toEqual(c.want);
  });

  it("K2022-UT-004 runText：任せられた回は回のチケットの段の名前、任せられなかった回は訳つきの文", () => {
    const run = {
      id: "r1",
      slot_at: "2026-12-26T21:00:00.000Z",
      created_at: "2026-12-26T21:00:05.000Z",
      reason: null,
      run_ticket: { id: "t1", number: "EG-149", stage_key: "done", stage_name: "完了" },
    };
    expect(runText({ ...run, state: "started" })).toBe("完了");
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
});
