// K-2060「AI と会話する所を 1 つの共通の部品 AiTalk に差し替える」の単体の試験（ブラウザなし）。差し替えで足した受け口の値だけを見る
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AiTalk, type TalkChoice, type TalkPort, type TalkTools } from "@/components/k/talk";
import { aiTool, roomItems } from "@/features/F5/room/talk-port";
import { toEntries } from "@/features/F5/room/talk-words";

const draw = (port: Partial<TalkPort>, tools?: TalkTools) =>
  renderToStaticMarkup(
    createElement(AiTalk, {
      port: { items: [], phase: "idle", onSend: () => undefined, ...port },
      label: "高本のAI に話す",
      start: { title: "何から始めますか" },
      ...(tools ? { tools } : {}),
    }),
  );
const model: TalkChoice = {
  value: "claude",
  options: [{ id: "claude", label: "Claude" }],
  onPick: () => undefined,
};

describe("AiTalk の受け口（K-2060）", () => {
  it("K2060-UN-001 書けない間は選びを出さない。書けない間も選べる物（PC の要らない AI に替える）だけは出す", () => {
    const off = { off: "PC をつなぐと話せます" };
    expect(draw({}, { model })).toContain("モデル：Claude");
    expect(draw(off, { model })).not.toContain("モデル：Claude");
    expect(draw(off, { model: { ...model, whileOff: true } })).toContain("モデル：Claude");
    expect(aiTool({ canPick: true, value: "claude", pick: () => undefined })?.whileOff).toBe(true);
  });
  it("K2060-UN-002 古い行のボタン：続きが無ければ出ず、読めなかった時はそう言う", () => {
    const older = { more: true, busy: false, onLoad: () => undefined };
    expect(draw({ older })).toContain("前のやりとりを読む");
    expect(draw({ older: { ...older, failed: true } })).toContain("読めませんでした。もう一度読む");
    expect(draw({ older: { ...older, more: false } })).not.toContain("前のやりとりを読む");
  });
  it("K2060-UN-003 考え中の行に、口が返した経った時間を渡す", () => {
    const work = {
      job_id: "j",
      state: "running",
      status: "見ています",
      partial: null,
      elapsed_ms: 68_000,
      stopping: false,
      last_at: null,
    };
    const items = roomItems(toEntries([], work, "2026-12-29"));
    expect(items).toEqual([{ kind: "work", id: "live", text: "見ています", ms: 68_000 }]);
    expect(draw({ items, phase: "running" })).toContain("1分08秒");
  });
});
