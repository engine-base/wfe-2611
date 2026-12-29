// K-2060 のうち、分身の部屋・スレッド・チケットの右・作る画面の右の橋渡しの単体の試験（ブラウザなし）。
//   読み直しの失敗と見られない会話・送った後の欄の字・返事の「もう一度」・途中で終わった返事・チケットの右の始まり
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Entry } from "@/features/F5/room/talk";
import { rereadFailed, roomItems, roomPort, roomView, type RoomTalkInput } from "@/features/F5/room/talk-port";
import { TalkError, reached } from "@/features/F5/room/use-talk";
import { leftAfter, toEntries, type MessageView } from "@/features/F5/room/talk-words";
import { AiPanel } from "@/features/F5/room/ticket-talk";

const said = (id: string, who: "me" | "ai", body: string): Entry => ({
  kind: "msg",
  msg: { id, who, time: "9:00", body },
});
const input = (o: Partial<RoomTalkInput> = {}): RoomTalkInput => ({
  entries: [said("m1", "me", "金額を確かめて"), said("a1", "ai", "確かめました")],
  mode: "idle",
  text: "",
  onText: () => undefined,
  onSend: () => undefined,
  ...o,
});
const row = (o: Partial<MessageView>): MessageView => ({
  id: "x",
  who: "ai",
  text: "字",
  at: "2026-12-29T01:00:00Z",
  job_id: null,
  passed: [],
  proposal: null,
  took: null,
  ...o,
});

describe("読みの様子（K-2060）", () => {
  const base = { pending: false, gone: "この会話はありません", onRetry: () => undefined };
  it("K2060-UN-020 読み直しだけが落ちた時は、手元の会話を出したままにする。手元に無ければ「もう一度読む」", () => {
    for (const status of [0, 500, 503]) {
      expect(roomView({ ...base, status, has: true }), String(status)).toEqual({ kind: "ready" });
      expect(rereadFailed({ status, has: true })).toBe(true);
      expect(roomView({ ...base, status, has: false })).toMatchObject({ act: { label: "もう一度読む" } });
    }
    expect(rereadFailed({ status: null, has: true })).toBe(false);
  });
  it("K2060-UN-021 見る権限が無い（403）・もう無い（404）は、手元に会話が在っても出さない。403 に押す所は無く、404 は新しく話せる所だけボタンを出す", () => {
    const no = roomView({ ...base, status: 403, has: true });
    expect(no).toMatchObject({ kind: "stop", title: "この会話は見られません" });
    expect(no).not.toHaveProperty("act");
    const onNew = vi.fn();
    const gone = roomView({ ...base, status: 404, has: true, onNew });
    expect(gone).toMatchObject({ title: "この会話はありません", act: { label: "新しく話す", onClick: onNew } });
    expect(roomView({ ...base, status: 404 })).not.toHaveProperty("act");
    expect(rereadFailed({ status: 404, has: true })).toBe(false);
  });
});

describe("送る・もう一度（K-2060）", () => {
  it("K2060-UN-022 送れた後は、送った字の分だけ欄から取る。書き足した字と、別の字に替えた物は残す", () => {
    expect(leftAfter("頼む", "頼む")).toBe("");
    expect(leftAfter("頼む 続き", "頼む")).toBe("続き");
    expect(leftAfter("別の字", "頼む")).toBe("別の字");
  });
  it("K2060-UN-023 返事の「もう一度」は、その返事の前の自分の言葉を言う。言う言葉が無い・話せない・言う口が無い時は出さない", () => {
    const onStarter = vi.fn();
    roomPort(input({ onStarter, text: "書きかけ" })).onAgain?.("a1", { seeing: true });
    expect(onStarter.mock.calls).toEqual([["金額を確かめて", { seeing: true }]]);
    expect(roomPort(input({ onStarter, entries: [said("a1", "ai", "始めの問い")] })).onAgain).toBeUndefined();
    expect(roomPort(input({ onStarter, mode: "no-pc" })).onAgain).toBeUndefined();
    expect(roomPort(input()).onAgain).toBeUndefined();
  });
  it("K2060-UN-026 言う・止める口に通信が届かなかった時は、投げずに断りと同じ形で返す。通信でない失敗は飲み込まない", async () => {
    await expect(reached(Promise.reject(new TypeError("Failed to fetch")))).resolves.toMatchObject({
      ok: false,
      status: 0,
    });
    await expect(reached(Promise.reject(new TalkError(500, "E-PAGE-003")))).rejects.toBeInstanceOf(TalkError);
  });
  it("K2060-UN-024 止まった仕事の届いていた最後の返事だけに「ここまでの返事です」を付ける", () => {
    const rows = [
      row({ id: "a0", job_id: "j0" }),
      row({ id: "a1", job_id: "j1" }),
      row({ id: "a2", job_id: "j1" }),
      row({ id: "s1", who: "stopped", text: "あなたが止めました", job_id: "j1" }),
      row({ id: "a3" }),
      row({ id: "s2", who: "stopped", text: "止まりました" }),
    ];
    const items = roomItems(toEntries(rows, null, "2026-12-29")).filter((i) => i.kind === "ai");
    expect(items.map((i) => [i.id, i.kind === "ai" ? i.cut : null])).toEqual([
      ["a0", undefined],
      ["a1", undefined],
      ["a2", "ここまでの返事です"],
      ["a3", undefined],
    ]);
  });
});

describe("チケットの右（K-2060）", () => {
  const draw = (noPc: boolean): string =>
    renderToStaticMarkup(createElement(AiPanel, { ticket: "EG-128", entries: [], composer: {}, noPc }));
  it("K2060-UN-025 始めの題・例 2 つ・× の無い「見ている」の札。PC がまだの間は、話せるとは言わず例も出さない", () => {
    const html = draw(false);
    for (const t of [
      "このチケットのことを話せます",
      "足りない確認項目は？",
      "本文を短くして",
      "見ている：EG-128 の本文",
    ])
      expect(html).toContain(t);
    expect(html).not.toContain("見ている物を添えない");
    const off = draw(true);
    // 案内の「PC をつなぐと、このチケットのことを話せます」は出てよい。始めの題（h2）には出さない
    expect(off).not.toMatch(/<h2[^>]*>このチケットのことを話せます<\/h2>/);
    expect(off).not.toContain("足りない確認項目は？");
  });
});
