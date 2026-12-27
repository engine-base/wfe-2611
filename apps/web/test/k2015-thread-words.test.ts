// K-2015「会話（スレッド）/ai/thread」の単体の試験（画面の外の、決まった形だけ）：スレッドの行・始まりの知らせ・案内・稼働状況の読み
//   （features/V2/clone-thread/thread-words.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-2015.md の表。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import {
  runsDown,
  startLine,
  threadPlaceholder,
  threadRow,
  withStart,
  withThreadRow,
} from "../features/V2/clone-thread/thread-words";

type Row = ReturnType<typeof threadRow>;
type Entries = Parameters<typeof withStart>[0];

const TODAY = "2026-12-25";
const TICKET = { number: "EG-152", title: "あおば商店 請求書の作成" };
/** 日本時間 12/25 09:42 */
const AT_TODAY = "2026-12-25T00:42:00.000Z";
/** 日本時間 12/24 15:00 */
const AT_BEFORE = "2026-12-24T06:00:00.000Z";
const conv = (updated_at: string) => ({ id: "t-152", title: "請求書の下書き", updated_at });
const START = "チケット EG-152「あおば商店 請求書の作成」から始まったスレッド";
const day = { kind: "day", label: "今日 12/25（金）" } as const;
const sysOf = (text: string) => ({ kind: "sys", text }) as const;
const msgOf = (id: string) => ({ kind: "msg", msg: { id, who: "ai", time: "09:31", body: "下書きしました" } }) as const;
const status = (runs: string | null, web = "normal") => ({
  components: [
    { key: "web", label: "画面", state: web },
    ...(runs === null ? [] : [{ key: "runs", label: "分身の実行", state: runs }]),
    { key: "pc", label: "PC とのつながり", state: "normal" },
  ],
  bands: [],
  maintenance_now: null,
});

describe("K-2015 スレッドの字", () => {
  it("K2015-UT-001 threadRow：チケットが在れば題は「番号 題」・sub は「スレッド ・ いつ」・今日／それ以前のまとまり", () => {
    expect(threadRow(conv(AT_TODAY), TICKET, TODAY)).toEqual({
      id: "t-152",
      title: "EG-152 あおば商店 請求書の作成",
      sub: "スレッド ・ 今日 09:42",
      group: "今日",
    });
    expect(threadRow(conv(AT_BEFORE), TICKET, TODAY)).toEqual({
      id: "t-152",
      title: "EG-152 あおば商店 請求書の作成",
      sub: "スレッド ・ 12/24",
      group: "それ以前",
    });
  });

  it("K2015-UT-002 threadRow：チケットが読めない（null）なら題は会話の題そのまま", () => {
    expect(threadRow(conv(AT_TODAY), null, TODAY)).toEqual({
      id: "t-152",
      title: "請求書の下書き",
      sub: "スレッド ・ 今日 09:42",
      group: "今日",
    });
  });

  it("K2015-UT-003 withThreadRow：無ければ先頭に足す・同じ id が在ればその場で置き換える・渡した並びは変わらない", () => {
    const row: Row = threadRow(conv(AT_TODAY), TICKET, TODAY);
    const items: Row[] = [
      { id: "c-12", title: "来週の段取りの相談", sub: "今日 10:12", group: "今日" },
      { id: "c-11", title: "提案書の言い回し", sub: "12/23", group: "それ以前" },
    ];
    const before = structuredClone(items);
    const added = withThreadRow(items, row);
    expect(added.map((r) => r.id)).toEqual(["t-152", "c-12", "c-11"]);
    expect(added[0]).toEqual(row);
    expect(added).not.toBe(items);
    expect(items).toEqual(before);

    const has: Row[] = [items[0]!, { id: "t-152", title: "古い字", sub: "古い", group: "今日" }, items[1]!];
    const hasBefore = structuredClone(has);
    const swapped = withThreadRow(has, row);
    expect(swapped.map((r) => r.id)).toEqual(["c-12", "t-152", "c-11"]);
    expect(swapped[1]).toEqual(row);
    expect(has).toEqual(hasBefore);
    expect(withThreadRow([], row)).toEqual([row]);
  });

  it("K2015-UT-004 startLine：チケットが在る／null", () => {
    expect(startLine(TICKET)).toBe(START);
    expect(startLine(null)).toBe("チケットから始まったスレッド");
  });

  it("K2015-UT-005 withStart：日の見出しの次・空・頭が日の見出しでない・古い行が残っている（足さない）。渡した並びは変わらない", () => {
    const a: Entries = [day, msgOf("m1"), msgOf("m2")];
    const aBefore = structuredClone(a);
    expect(withStart(a, START, false)).toEqual([day, sysOf(START), msgOf("m1"), msgOf("m2")]);
    expect(a).toEqual(aBefore);

    expect(withStart([], START, false)).toEqual([sysOf(START)]);

    const b: Entries = [msgOf("m1")];
    expect(withStart(b, START, false)).toEqual([sysOf(START), msgOf("m1")]);

    const kept = withStart(a, START, true);
    expect(kept).toEqual(aBefore);
    expect(kept).not.toBe(a);
    expect(withStart([], START, true)).toEqual([]);
  });

  it("K2015-UT-006 threadPlaceholder：「このスレッドで〈名〉のAI に伝える」", () => {
    expect(threadPlaceholder("佐藤のAI")).toBe("このスレッドで佐藤のAI に伝える");
    expect(threadPlaceholder("高本のAI")).toBe("このスレッドで高本のAI に伝える");
  });

  it("K2015-UT-007 runsDown：分身の実行（runs）が down の時だけ真。ほか・形が違う物は偽（投げない）", () => {
    expect(runsDown(status("down"))).toBe(true);
    expect(runsDown(status("degraded"))).toBe(false);
    expect(runsDown(status("normal"))).toBe(false);
    expect(runsDown(status(null))).toBe(false);
    expect(runsDown(status("normal", "down"))).toBe(false);
    expect(runsDown(null)).toBe(false);
    expect(runsDown(undefined)).toBe(false);
    expect(runsDown({})).toBe(false);
    expect(runsDown({ components: "down" })).toBe(false);
    expect(runsDown({ components: [null, 1, { key: "runs" }] })).toBe(false);
  });
});
