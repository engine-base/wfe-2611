// K-2062「AI の右のパネルを本体の全画面につなぐ」の単体の試験（ブラウザなし）。行 ID（K2062-UN-…）は 11_tickets/K-2062.md の表と 1 対 1
import { describe, expect, it, vi } from "vitest";
import { isTalkPath, seeingOf } from "@/features/F5/room/dock-seeing";
import { roomPort } from "@/features/F5/room/talk-port";
import { navRoleOfRoleId } from "@/lib/auth/role";
import { canTalk } from "@/features/F4/create-ticket/shell-ai";

const ID = "11111111-1111-4111-8111-111111111111";
const at = (...labels: string[]) => labels.map((label) => ({ label }));

describe("右のパネルの「見ている物」", () => {
  it("K2062-UN-001 道といまの場所から決まる。会話の画面では無し", () => {
    expect(seeingOf(`/tickets/${ID}`, at("チケット", "EG-128"), "請求書を送る")).toEqual({
      label: "EG-128 請求書を送る",
      ticket_id: ID,
    });
    expect(seeingOf(`/tickets/${ID}/versions`, at("チケット", "EG-128", "版と差分"))).toEqual({
      label: "EG-128 › 版と差分",
      ticket_id: ID,
    });
    expect(seeingOf(`/knowledge/${ID}`, at("ナレッジ", "会社", "請求の締め"))).toEqual({
      label: "ナレッジ「請求の締め」",
      page_id: ID,
    });
    expect(seeingOf("/members", at("ワークスペースの管理", "メンバー"))).toEqual({
      label: "ワークスペースの管理 › メンバー",
    });
    // 形の違う id は渡さない（口が 422 にする）
    expect(seeingOf("/tickets/abc", at("チケット"))).toEqual({ label: "チケット" });
    expect(seeingOf("/members", at("あ".repeat(300)))?.label).toHaveLength(200);
    expect(seeingOf("/members", [])).toBeNull();
    for (const path of ["/ai/talk", "/ai/thread", "/ai/talk/"]) {
      expect(isTalkPath(path)).toBe(true);
      expect(seeingOf(path, at("高本のAI", "話す"))).toBeNull();
    }
    expect(isTalkPath("/ai/done")).toBe(false);
  });

  it("K2062-UN-002 × で外したかどうかが、書く欄・例のどちらから送っても画面へ届く", () => {
    const onSend = vi.fn();
    const onStarter = vi.fn();
    const port = roomPort({ entries: [], mode: "idle", text: "欄の字", onText: vi.fn(), onSend, onStarter });
    void port.onSend("欄の字", { files: [], seeing: false });
    expect(onSend).toHaveBeenCalledWith({ files: [], seeing: false });
    void port.onSend("例の字", { files: [], seeing: true });
    expect(onStarter).toHaveBeenCalledWith("例の字", { files: [], seeing: true });
  });

  it("K2062-UN-003 AI の部屋を開けない役と、役が分からない間は、パネルを渡さない", () => {
    expect(canTalk(undefined)).toBe(false);
    expect(canTalk("R4")).toBe(false);
    expect(canTalk("R1")).toBe(true);
    expect(canTalk("R3")).toBe(true);
    expect(navRoleOfRoleId(null)).toBeUndefined();
  });
});
