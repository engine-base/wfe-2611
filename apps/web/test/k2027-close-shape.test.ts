// K-2027「退会する /settings/close」の単体の試験（画面の外の、決まった形だけ）：
//   口 getWorkspaceClosure の答え → 画面の段と字（features/V2/account-close/close-shape.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-2027.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  eraseOnText,
  pendingText,
  stageOf,
  startedText,
  type ClosureAnswer,
} from "../features/V2/account-close/close-shape";

const NONE: ClosureAnswer["closure"] = {
  status: "none",
  requested_at: null,
  erase_at: null,
  days_left: null,
  grace_days: 30,
  requested_by: null,
};
const PENDING: ClosureAnswer["closure"] = {
  status: "pending",
  requested_at: "2026-12-27T01:30:00.000Z",
  erase_at: "2027-01-26T01:30:00.000Z",
  days_left: 30,
  grace_days: 30,
  requested_by: { id: "0193c5a0-0000-7000-8000-00000000c001", name: "高本 聖斗" },
};
const answer = (closure: ClosureAnswer["closure"], legacy = false): ClosureAnswer => ({
  workspace: { id: "0193c5a0-0000-7000-8000-00000000f001", name: "ENGINE BASE" },
  closure,
  legacy_deletion: legacy,
  erased: [],
  kept: [],
  holds: [],
});

describe("K-2027 退会の画面の形", () => {
  it("K2027-UT-001 段：手続き無しは check・手続き中は pending・取り消せる日数を過ぎたは overdue。前からの消す手続き中（legacy_deletion 真・status none）は legacy。両方が立っていたら退会の手続き（pending）を先に出す", () => {
    expect(stageOf(answer(NONE))).toBe("check");
    expect(stageOf(answer(PENDING))).toBe("pending");
    expect(stageOf(answer({ ...PENDING, status: "overdue", days_left: 0 }))).toBe("overdue");
    expect(stageOf(answer(NONE, true))).toBe("legacy");
    expect(stageOf(answer(PENDING, true))).toBe("pending");
  });

  it("K2027-UT-002 消す日の字は日本時間の MM/DD：2027-01-26T01:30Z は 01/26・2027-01-25T15:00Z（日本時間の日付が変わった瞬間）は 01/26・2027-01-25T14:59:59Z は 01/25・年をまたぐ 2026-12-31T15:00Z は 01/01", () => {
    expect(eraseOnText("2027-01-26T01:30:00.000Z")).toBe("01/26");
    expect(eraseOnText("2027-01-25T15:00:00.000Z")).toBe("01/26");
    expect(eraseOnText("2027-01-25T14:59:59.000Z")).toBe("01/25");
    expect(eraseOnText("2026-12-31T15:00:00.000Z")).toBe("01/01");
  });

  it("K2027-UT-003 手続き中の文：「<名前> は <MM/DD> に削除されます。それまでは取り消せます。」。名前に記号や空白があってもそのまま出す", () => {
    expect(pendingText("ENGINE BASE", PENDING.erase_at!)).toBe("ENGINE BASE は 01/26 に削除されます。それまでは取り消せます。");
    expect(pendingText("A & B <株>", PENDING.erase_at!)).toBe("A & B <株> は 01/26 に削除されます。それまでは取り消せます。");
  });

  it("K2027-UT-004 始めた人の文：人と時刻が在れば「高本 聖斗 が 12/27 10:30 に始めました」。人が分からなければ「12/27 10:30 に始めました」。時刻が無ければ null（行を出さない）", () => {
    expect(startedText("高本 聖斗", PENDING.requested_at)).toBe("高本 聖斗 が 12/27 10:30 に始めました");
    expect(startedText(null, PENDING.requested_at)).toBe("12/27 10:30 に始めました");
    expect(startedText("高本 聖斗", null)).toBeNull();
  });
});
