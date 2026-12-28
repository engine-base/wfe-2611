// K-2034「ナレッジのアップロード」の画面の決まり（純粋な関数）の単体の試験。行 ID は 11_tickets/K-2034.md の表と 1 対 1。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  addPicks,
  blockedText,
  sizeText,
  statusOf,
  stillReading,
  uploadedNotice,
  readNotice,
} from "../features/F9/knowledge/upload-shape";

const rules = { max_bytes: 20 * 1024 * 1024, max_files: 2, blocked_extensions: ["exe"], ai_live: true };
const f = (name: string, size = 10) => ({ name, size }) as File;

describe("K-2034 アップロードの決まり", () => {
  it("K2034-UT-001 選んだファイルを足す：大きすぎ・空・実行できる形式・多すぎる物は足さずに訳を返し、足せる物は残る", () => {
    const a = addPicks([], [f("a.pdf"), f("b.exe"), f("c.mov", 21 * 1024 * 1024), f("d.txt", 0)], rules);
    expect(a.picks.map((p) => p.file.name)).toEqual(["a.pdf"]);
    expect(a.errors).toHaveLength(3);
    expect(a.errors[1]).toContain("20MB");
    const b = addPicks(a.picks, [f("e.pdf"), f("g.pdf")], rules);
    expect(b.picks.map((p) => p.file.name)).toEqual(["a.pdf", "e.pdf"]);
    expect(b.errors[0]).toContain("2 個");
    expect(new Set(b.picks.map((p) => p.id)).size).toBe(2);
    expect(a.picks).toHaveLength(1); // 渡した並びは変えない
    expect(blockedText("b.exe")).toContain("b.exe");
    expect([sizeText(20 * 1024 * 1024), sizeText(1536)]).toEqual(["20MB", "1.5KB"]);
  });

  it("K2034-UT-002 答えの upload → 下書きの上の 1 行の値。無い・知らない値は blank。読むのを待つのは reading と queued", () => {
    expect(statusOf(undefined)).toBe("blank");
    expect(statusOf({ file_name: "a", status: "ready" })).toBe("ready");
    expect(statusOf({ file_name: "a", status: "未知" })).toBe("blank");
    expect(["reading", "queued", "ready", "failed", "mismatch", "blank"].map((s) => stillReading(s as never))).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it("K2034-UT-003 知らせの字：アップロードした時（動いている・止まっている）と、読み終わりの 3 つ", () => {
    expect(uploadedNotice("高本のAI", true).description).toBe("ページの下書きができました。高本のAIが読んでいます");
    expect(uploadedNotice("高本のAI", false).description).toBe(
      "ページの下書きができました。AI が動き出してから読みます",
    );
    expect(readNotice("高本のAI", "a.pdf", "ready")?.title).toBe("高本のAIが読み終わりました");
    expect(readNotice("高本のAI", "a.pdf", "failed")).toMatchObject({
      title: "「a.pdf」は読めませんでした",
      error: true,
    });
    expect(readNotice("高本のAI", "a.pdf", "mismatch")?.title).toBe("「a.pdf」は形式が合いません");
    expect(readNotice("高本のAI", "a.pdf", "reading")).toBeNull();
  });
});
