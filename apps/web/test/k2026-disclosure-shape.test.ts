// K-2026「運営の開示資料」の単体の試験（画面の外の、決まった形だけ）：
//   口 getOpsDisclosure の答え → 画面の props（features/V2/ops-disclosure/disclosure-shape.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-2026.md の行の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  draftOf,
  flowOf,
  fmtAt,
  fmtDate,
  fmtDay,
  isDisclosure,
  minEffective,
  noticedOf,
  toViewProps,
  versionLabel,
} from "../features/V2/ops-disclosure/disclosure-shape";
import {
  DISC_A,
  DISC_DAYS_10,
  DISC_EMPTY,
  DISC_NO_DIFF,
  DISC_READONLY,
  DISC_REVERTED,
  DISC_SUB_ADDED,
  SUBS_A,
  TODAY,
} from "../tests/k/ops-disclosure-mock";

describe("K-2026 答え → 画面の形", () => {
  it("K2026-UT-001 下書きつき：hasDiff true・1 行目は第 8 版の下書き（生成は時刻つき・noticedAt null）・公開中と前の版の生成は日だけ・「12/16 送付」・サブプロセッサは足した順で 7 欄", () => {
    const p = toViewProps(DISC_A);
    expect(p.hasDiff).toBe(true);
    expect(p.versions.map((v) => [v.version, v.status, v.generatedAt, v.noticedAt])).toEqual([
      ["第 8 版", "draft", "12/26 11:40", null],
      ["第 7 版", "live", "12/16", "12/16 送付"],
      ["第 6 版", "old", "12/10", "12/10 送付"],
    ]);
    expect(p.versions[0]!.changed).toBe("できる操作に 2 件を追加");
    expect(versionLabel(12)).toBe("第 12 版");
    expect(p.subprocessors.map((s) => s.name)).toEqual(SUBS_A.map((s) => s.name));
    expect(p.subprocessors[0]).toMatchObject({
      id: SUBS_A[0]!.id,
      name: "Supabase",
      purpose: "DB・認証・ストレージ",
      place: "東京",
      data: "会社モデル・台帳・証跡（暗号化）",
      since: "2026/7/1",
      noticed: "済",
    });
    expect(p.subprocessors[4]).toMatchObject({ name: "Stripe", since: "2027/1/15", noticed: "12/16 通知" });
    expect([p.noticeDays, p.canEdit, p.dpa]).toEqual([30, true, null]);
  });

  it("K2026-UT-002 差分なし／まだ何も出していない／読むだけ／10 日：hasDiff false／版の行は 0 で hasDiff true・flow なし／canEdit false／noticeDays 10", () => {
    const none = toViewProps(DISC_NO_DIFF);
    expect([none.hasDiff, none.versions.length, none.versions[0]!.status]).toEqual([false, 2, "live"]);
    const empty = toViewProps(DISC_EMPTY);
    expect([empty.hasDiff, empty.versions, empty.flow, empty.subprocessors, empty.dpa]).toEqual([
      true,
      [],
      undefined,
      [],
      null,
    ]);
    expect(toViewProps(DISC_READONLY).canEdit).toBe(false);
    expect(toViewProps(DISC_DAYS_10).noticeDays).toBe(10);
  });

  it("K2026-UT-003 時刻：fmtAt は日本時間の「M/D H:mm」・fmtDate は「M/D」・today の年と違えば頭に年・日本時間で日と年が変わる時刻・fmtDay は「2026/7/1」", () => {
    expect(fmtAt("2026-12-26T02:40:00Z", TODAY)).toBe("12/26 11:40");
    expect(fmtAt("2025-12-26T02:40:00Z", TODAY)).toBe("2025/12/26 11:40");
    expect(fmtAt("2026-12-26T15:00:00Z", TODAY)).toBe("12/27 0:00");
    expect(fmtAt("2026-12-31T15:05:00Z", TODAY)).toBe("2027/1/1 0:05");
    expect(fmtDate("2026-12-16T01:00:00Z", TODAY)).toBe("12/16");
    expect(fmtDate("2026-12-16T15:30:00Z", TODAY)).toBe("12/17");
    expect(fmtDate("2025-12-16T01:00:00Z", TODAY)).toBe("2025/12/16");
    expect(fmtDay("2026-07-01")).toBe("2026/7/1");
  });

  it("K2026-UT-004 通知の列：知らせていない行は「未通知」（有効になる日が過去でも）・知らせて有効になる日が今日か前は「済」・先の日は「M/D 通知」", () => {
    const row = SUBS_A[4]!;
    expect(noticedOf({ ...row, announced_at: null, effective_from: "2027-02-01" }, TODAY)).toEqual({
      text: "未通知",
      announced: false,
    });
    expect(noticedOf({ ...row, announced_at: null, effective_from: "2026-07-01" }, TODAY)).toEqual({
      text: "未通知",
      announced: false,
    });
    expect(noticedOf({ ...row, effective_from: TODAY }, TODAY)).toEqual({ text: "済", announced: true });
    expect(noticedOf({ ...row, effective_from: "2026-12-26" }, TODAY)).toEqual({ text: "済", announced: true });
    expect(noticedOf({ ...row, effective_from: "2026-12-28" }, TODAY)).toEqual({ text: "12/16 通知", announced: true });
    const added = toViewProps(DISC_SUB_ADDED).subprocessors.at(-1)!;
    expect([added.name, added.noticed, added.announced]).toEqual(["Cloudflare", "未通知", false]);
  });

  it("K2026-UT-005 流れ：下書き在り／差分なし／戻した版が公開中で下書き在り／まだ何も出していない", () => {
    expect(flowOf(DISC_A)).toEqual([
      { at: "12/26 11:40", who: "自動", what: "設計から第 8 版を作った" },
      { at: "いま", who: "運営", what: "中身を見て出す", mark: "now" },
      { at: "出した時", who: "自動", what: "全社にお知らせを送る", mark: "wait" },
    ]);
    expect(flowOf(DISC_NO_DIFF)).toEqual([
      { at: "12/16", who: "自動", what: "設計から第 7 版を作った" },
      { at: "12/16", who: "運営", what: "第 7 版を出した" },
      { at: "12/16", who: "自動", what: "全社にお知らせを送った" },
    ]);
    expect(flowOf(DISC_REVERTED)?.[0]).toEqual({ at: "12/16 10:00", who: "自動", what: "設計から第 9 版を作った" });
    expect(flowOf({ ...DISC_REVERTED, versions: DISC_REVERTED.versions.slice(1), has_diff: false })?.[0]).toEqual({
      at: "12/27",
      who: "運営",
      what: "第 6 版の中身に戻した",
    });
    expect(flowOf(DISC_EMPTY)).toBeUndefined();
  });

  it("K2026-UT-006 形と日：欠けた答えは false・draftOf は下書きの行か null・minEffective は公開中が在る時だけ today＋日数（年末・月末・日数 10）", () => {
    expect(isDisclosure(DISC_A)).toBe(true);
    const { today: _today, ...noToday } = DISC_A;
    const { notice_days: _days, ...noDays } = DISC_A;
    const { dpa: _dpa, ...noDpa } = DISC_A;
    const { dpa_max_bytes: _max, ...noMax } = DISC_A;
    for (const bad of [
      null,
      {},
      noToday,
      noDays,
      noDpa,
      noMax,
      { ...DISC_A, versions: "x" },
      { ...DISC_A, has_diff: "yes" },
    ])
      expect(isDisclosure(bad), JSON.stringify(bad).slice(0, 60)).toBe(false);
    expect(draftOf(DISC_A)).toMatchObject({ version: 8, content_hash: "8".repeat(64) });
    expect(draftOf(DISC_NO_DIFF)).toBeNull();
    expect(minEffective(DISC_A)).toBe("2027-01-26");
    expect(minEffective({ ...DISC_A, today: "2027-01-30" })).toBe("2027-03-01");
    expect(minEffective(DISC_DAYS_10)).toBe("2027-01-06");
    expect(minEffective(DISC_EMPTY)).toBeUndefined();
  });
});
