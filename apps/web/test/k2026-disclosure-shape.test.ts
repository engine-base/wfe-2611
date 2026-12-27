// K-2026「運営の開示資料」の単体の試験（画面の外の、決まった形だけ）：
//   口 getOpsDisclosure の答え → 画面の props（features/V2/ops-disclosure/disclosure-shape.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-2026.md の行の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  flowOf,
  fmtAt,
  fmtDay,
  isDisclosure,
  minEffective,
  noticedOf,
  toViewProps,
  versionLabel,
} from "../features/V2/ops-disclosure/disclosure-shape";
import { DISC_A, DISC_EMPTY, DISC_NO_DRAFT, SUBS_A, TODAY } from "../tests/k/ops-disclosure-mock";

describe("K-2026 答え → 画面の形", () => {
  it("K2026-UT-001 下書きつき：hasDiff true・1 行目は第 8 版の下書きで noticedAt null・公開中の行は「12/16 送付」・サブプロセッサは「・」でつなぐ", () => {
    const p = toViewProps(DISC_A);
    expect(p.hasDiff).toBe(true);
    expect(p.versions.map((v) => [v.version, v.status])).toEqual([
      ["第 8 版", "draft"],
      ["第 7 版", "live"],
      ["第 6 版", "old"],
    ]);
    expect(p.versions[0]).toMatchObject({
      generatedAt: "12/26 11:40",
      changed: "できる操作に決済 2 件を追加",
      noticedAt: null,
    });
    expect(p.versions[1]!.noticedAt).toBe("12/16 送付");
    expect(versionLabel(12)).toBe("第 12 版");
    expect(p.subprocessors).toHaveLength(6);
    expect(p.subprocessors[2]).toEqual({
      id: SUBS_A[2]!.id,
      name: "Supabase",
      purpose: "DB・認証・ストレージ",
      place: "東京",
      data: "会社モデル・台帳・証跡（暗号化）",
      since: "2026/7/1",
      noticed: "済",
    });
    const two = toViewProps({
      ...DISC_A,
      subprocessors: [{ ...SUBS_A[0]!, data_kinds: ["請求先", "カードの参照"] }],
    });
    expect(two.subprocessors[0]!.data).toBe("請求先・カードの参照");
  });

  it("K2026-UT-002 下書き無しは hasDiff false・版 0 行は versions [] と flow undefined・dpa はどれも null", () => {
    const none = toViewProps(DISC_NO_DRAFT);
    expect([none.hasDiff, none.versions.length, none.dpa]).toEqual([false, 2, null]);
    const empty = toViewProps(DISC_EMPTY);
    expect([empty.versions, empty.subprocessors, empty.flow, empty.dpa]).toEqual([[], [], undefined, null]);
    expect(toViewProps(DISC_A).dpa).toBeNull();
  });

  it("K2026-UT-003 時刻：今年は「M/D H:mm」・今年でなければ頭に年・日本時間で日付が変わる", () => {
    expect(fmtAt("2026-12-26T02:40:00Z", TODAY)).toBe("12/26 11:40");
    expect(fmtAt("2025-12-26T02:40:00Z", TODAY)).toBe("2025/12/26 11:40");
    expect(fmtAt("2026-12-26T15:00:00Z", TODAY)).toBe("12/27 0:00");
    expect(fmtAt("2026-12-31T15:05:00Z", TODAY)).toBe("2027/1/1 0:05");
    expect(fmtDay("2026-07-01")).toBe("2026/7/1");
  });

  it("K2026-UT-004 通知の列：有効になる日が今日・昨日は「済」・明日で知らせた日が在れば「M/D 通知」・明日で無ければ「済」", () => {
    const row = SUBS_A[0]!;
    const at = "2026-12-16T02:00:00Z";
    expect(noticedOf({ ...row, effective_from: "2026-12-27", announced_at: at }, TODAY)).toBe("済");
    expect(noticedOf({ ...row, effective_from: "2026-12-26", announced_at: at }, TODAY)).toBe("済");
    expect(noticedOf({ ...row, effective_from: "2026-12-28", announced_at: at }, TODAY)).toBe("12/16 通知");
    expect(noticedOf({ ...row, effective_from: "2026-12-28", announced_at: null }, TODAY)).toBe("済");
  });

  it("K2026-UT-005 流れ：下書き在りは 3 行（いま・待ち）・下書き無しで公開中在りは 3 行（印なし）・版なしは undefined", () => {
    expect(flowOf(DISC_A)).toEqual([
      { at: "12/26 11:40", who: "運営", what: "第 8 版の下書きを入れた" },
      { at: "いま", who: "運営", what: "中身を見て出す", mark: "now" },
      { at: "出した時", who: "自動", what: "全社にお知らせを送る", mark: "wait" },
    ]);
    expect(flowOf(DISC_NO_DRAFT)).toEqual([
      { at: "12/16 10:00", who: "運営", what: "第 7 版の下書きを入れた" },
      { at: "12/16 11:00", who: "運営", what: "第 7 版を出した" },
      { at: "12/16 11:00", who: "自動", what: "全社にお知らせを送った" },
    ]);
    expect(flowOf(DISC_EMPTY)).toBeUndefined();
  });

  it("K2026-UT-006 形の確かめと日：鍵が欠けた・versions が配列でない答えは false・今日＋30 日は月と年をまたぐ", () => {
    expect(isDisclosure(DISC_A)).toBe(true);
    expect(isDisclosure(DISC_EMPTY)).toBe(true);
    const { today: _today, ...noToday } = DISC_A;
    expect(isDisclosure(noToday)).toBe(false);
    expect(isDisclosure({ ...DISC_A, versions: {} })).toBe(false);
    expect(isDisclosure({ ...DISC_A, subprocessors: null })).toBe(false);
    expect(isDisclosure(null)).toBe(false);
    expect(minEffective("2026-12-27")).toBe("2027-01-26");
    expect(minEffective("2027-01-30")).toBe("2027-03-01");
  });
});
