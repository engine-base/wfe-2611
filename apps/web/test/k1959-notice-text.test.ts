// K-1959「使った量の知らせ」の鈴の文と、割合の決まりの関数の単体の試験。行 ID は 11_tickets/K-1959.md の表。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { notifyAtOf, notifyChoices } from "../features/F3/connect-pc/usage-text";
import { noticeItemOf } from "../features/F7/notice/notice-text";

describe("K-1959 使った量の知らせ", () => {
  it("K1959-UT-001 usage.near の行：決まった字・設定の印・行き先は /setup/bridge", () => {
    const item = noticeItemOf(
      {
        id: "11111111-1111-4111-8111-111111111111",
        kind: "usage.near",
        tag: "setting",
        href: "/setup/bridge",
        number: null,
        actor: null,
        params: {},
        read: false,
        created_at: "2026-12-28T02:00:00Z",
      },
      new Date("2026-12-28T03:00:00Z"),
    );
    expect(item.text).toBe("AI の使った量が、知らせる割合を超えました。「PC と使った量」で確かめられます");
    expect(item.kind).toBe("setting");
    expect(item.href).toBe("/setup/bridge");
  });

  it("K1959-UT-002 口の答えの割合：1〜100 の整数と null はそのまま・ほかは undefined。選べる並びは今の値を足して小さい順", () => {
    expect(notifyAtOf({ notify_at_percent: 80 })).toBe(80);
    expect(notifyAtOf({ notify_at_percent: null })).toBeNull();
    for (const v of [0, 101, 80.5, "80", undefined]) expect(notifyAtOf({ notify_at_percent: v })).toBeUndefined();
    expect(notifyAtOf(null)).toBeUndefined();
    expect(notifyChoices(80)).toEqual([50, 60, 70, 80, 90, 95]);
    expect(notifyChoices(85)).toEqual([50, 60, 70, 80, 85, 90, 95]);
  });
});
