// K-2014「自分の設定 › お知らせ を下絵 v2-notices の形で今ある口につなぐ」の単体の試験（画面の外の、決まった形だけ）：
//   口 getNotificationSettings の答えの出来事 → 画面の行と届け方（features/V2/notices/notices-shape.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-2014.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { EVENT_ROWS } from "../features/F10/account/notify-shape";
import {
  NOTICE_ROWS,
  asideOf,
  channelsOf,
  hasPush,
  noticePatch,
  quietWhat,
  toNoticeRows,
  type NoticeEvent,
} from "../features/V2/notices/notices-shape";

/** 今の口の答え（7 つ・push 無し）：key・ベル・メール */
const SEVEN: readonly (readonly [string, boolean, boolean])[] = [
  ["approval_waiting", true, true],
  ["mentioned", true, true],
  ["handed_over", true, true],
  ["clone_stopped", true, true],
  ["clone_finished", true, false],
  ["ticket_changed", true, false],
  ["new_device", true, true],
];
const now = (): NoticeEvent[] => SEVEN.map(([key, bell, mail]) => ({ key, bell, mail, fixed: key === "new_device" }));
/** プッシュを返す口の答え（9 つ・全部に push）。メールが偽の出来事と inquiry はプッシュも偽 */
const withPush = (): NoticeEvent[] => [
  ...now().map((e) => ({ ...e, push: e.mail })),
  { key: "notice", bell: true, mail: true, fixed: false, push: true },
  { key: "inquiry", bell: true, mail: true, fixed: false, push: false },
];

describe("K-2014 notices-shape", () => {
  it("K2014-UT-001 今の口の答え（7 つ・push 無し・逆の順）：届け方は 2 つ・7 行が決まった順・push は偽", () => {
    const events = [...now()].reverse();
    expect(hasPush(events)).toBe(false);
    const rows = toNoticeRows(events);
    expect(rows.map((r) => r.key)).toEqual(EVENT_ROWS.map((r) => r.key));
    expect(rows.map((r) => r.name)).toEqual(EVENT_ROWS.map((r) => r.name));
    expect(rows.every((r) => r.push === false)).toBe(true);
    expect(rows.find((r) => r.key === "clone_finished")).toMatchObject({ bell: true, mail: false, fixed: false });
    expect(rows.find((r) => r.key === "new_device")).toMatchObject({ bell: true, mail: true, fixed: true });
  });

  it("K2014-UT-002 9 つ・全部に push：届け方は 3 つ・9 行（7 つの後に 運営からのお知らせ・問い合わせに返答が来た）・push は答えの値", () => {
    const events = [...withPush()].reverse();
    expect(hasPush(events)).toBe(true);
    const rows = toNoticeRows(events);
    expect(rows.map((r) => r.key)).toEqual([...EVENT_ROWS.map((r) => r.key), "notice", "inquiry"]);
    expect(rows[7]).toEqual({
      key: "notice",
      name: "運営からのお知らせ",
      detail: "障害・メンテナンス",
      bell: true,
      mail: true,
      push: true,
      fixed: false,
    });
    expect(rows[8]).toEqual({
      key: "inquiry",
      name: "問い合わせに返答が来た",
      detail: "",
      bell: true,
      mail: true,
      push: false,
      fixed: false,
    });
    expect(rows.find((r) => r.key === "clone_finished")?.push).toBe(false);
    expect(rows.find((r) => r.key === "approval_waiting")?.push).toBe(true);
  });

  it("K2014-UT-003 知らない key が在る・承認を待っているが無い：6 行（答えに在って表にも在る物だけ）", () => {
    const events: NoticeEvent[] = [
      ...now().filter((e) => e.key !== "approval_waiting"),
      { key: "learning_suggested", bell: true, mail: true, fixed: false },
    ];
    const keys = toNoticeRows(events).map((r) => r.key);
    expect(keys).toHaveLength(6);
    expect(keys).not.toContain("learning_suggested");
    expect(keys).not.toContain("approval_waiting");
    expect(keys[0]).toBe("mentioned");
  });

  it("K2014-UT-004 push が一部の行にだけ在る・真偽でない・行が 0：届け方は 2 つに倒す", () => {
    const partial = now().map((e, i) => (i === 0 ? { ...e, push: true } : e));
    expect(hasPush(partial)).toBe(false);
    const text = now().map((e) => ({ ...e, push: "yes" }));
    expect(hasPush(text)).toBe(false);
    expect(toNoticeRows(text).every((r) => r.push === false)).toBe(true);
    expect(hasPush([])).toBe(false);
    expect(toNoticeRows([])).toEqual([]);
  });

  it("K2014-UT-005 noticePatch（届け方 2 つ）：メールを真に → { key, bell, mail } だけ（push の鍵が無い）", () => {
    const row = toNoticeRows(now()).find((r) => r.key === "clone_finished")!;
    const next = noticePatch(row, "mail", true, false);
    expect(next).toEqual({ key: "clone_finished", bell: true, mail: true });
    expect(Object.keys(next).sort()).toEqual(["bell", "key", "mail"]);
  });

  it("K2014-UT-006 noticePatch（届け方 3 つ）：押した 1 つだけが替わる・渡した行は書き換わらない", () => {
    const row = toNoticeRows(withPush()).find((r) => r.key === "clone_finished")!;
    const before = { ...row };
    expect(noticePatch(row, "push", true, true)).toEqual({ key: "clone_finished", bell: true, mail: false, push: true });
    expect(noticePatch(row, "bell", false, true)).toEqual({
      key: "clone_finished",
      bell: false,
      mail: false,
      push: false,
    });
    expect(row).toEqual(before);
  });

  it("K2014-UT-007 届け方の並び・静かにする時間に止める物の名前・箱の右上の字", () => {
    expect(channelsOf(false)).toEqual([
      { key: "bell", label: "ベル" },
      { key: "mail", label: "メール" },
    ]);
    expect(channelsOf(true)).toEqual([
      { key: "bell", label: "ベル" },
      { key: "mail", label: "メール" },
      { key: "push", label: "プッシュ" },
    ]);
    expect(quietWhat(false)).toBe("メール");
    expect(quietWhat(true)).toBe("メールとプッシュ");
    expect(asideOf(false)).toBe("受け箱（ベル）とメール（まとめて）");
    expect(asideOf(true)).toBe("受け箱（ベル）・メール（まとめて）・プッシュ（アプリ）");
  });

  it("K2014-UT-008 NOTICE_ROWS：key が 9 つ・重なり無し・頭の 7 つは本体の EVENT_ROWS と同じ物", () => {
    const keys = NOTICE_ROWS.map((r) => r.key);
    expect(keys).toHaveLength(9);
    expect(new Set(keys).size).toBe(9);
    expect(NOTICE_ROWS.slice(0, 7)).toEqual([...EVENT_ROWS]);
    expect(keys.slice(7)).toEqual(["notice", "inquiry"]);
  });
});
