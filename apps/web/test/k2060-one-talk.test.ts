// K-2060「AI と会話する所を 1 つの共通の部品 AiTalk に差し替える」の単体の試験（ブラウザなし）。差し替えで足した受け口の値だけを見る
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ownImage } from "@/components/ai/markdown";
import { ReplyText } from "@/components/ai/reply-text";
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

describe("返事の中の画像（K-2060）", () => {
  it("K2060-UN-004 よその住所の画像は開いただけで取りに行かず、押すリンクで出す。Kaname の中の道だけ絵で出す", () => {
    const html = (text: string) => renderToStaticMarkup(createElement(ReplyText, { text }));
    for (const src of ["https://example.com/a.png?q=secret", "//example.com/a.png", "/\\example.com/a.png"])
      expect(ownImage(src), src).toBe(false);
    // ブラウザはタブ・改行を落として読むので、よその住所になる
    for (const gap of ["\t", "\n", "\r", "\u0000", "\u007f"]) {
      expect(ownImage(`/${gap}/example.com/a.png`), JSON.stringify(gap)).toBe(false);
      expect(ownImage(`/${gap}\\example.com/a.png`), JSON.stringify(gap)).toBe(false);
      expect(ownImage(`/files/a${gap}.png`), JSON.stringify(gap)).toBe(false);
    }
    expect(ownImage("files/a.png")).toBe(false);
    expect(ownImage("/files/a.png")).toBe(true);
    expect(ownImage("/files/a.png?v=1#x")).toBe(true);
    const out = html("![図](https://example.com/a.png?q=secret)");
    expect(out).not.toContain("<img");
    expect(out).toMatch(/<a href="https:\/\/example\.com\/a\.png\?q=secret"[^>]*>図<\/a>/);
    expect(html("<img src=https://example.com/a.png>")).not.toContain("<img");
    expect(html("![図](/files/a.png)")).toContain('<img src="/files/a.png"');
  });
});
