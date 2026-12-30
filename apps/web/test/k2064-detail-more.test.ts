// K-2064 詳細の「…」の「ひな形にする」：押せるか・訳・送る物を決める純粋な関数の単体の試験（行 ID は 11_tickets/K-2064.md）
import { describe, expect, it } from "vitest";
import { TEMPLATE_OFF, templateState } from "../features/F4/detail-more/template";

const text = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
const detail = (o: Record<string, unknown> = {}): Record<string, unknown> => ({
  ticket: { id: "t1", kind_id: "k1" },
  kind: { id: "k1", name: "請求" },
  body: { doc: { type: "doc", content: [text("目的を書く")] }, text: "目的を書く", version: 3 },
  ...o,
});

describe("templateState", () => {
  it("K2064-UN-101 管理者・本文あり・種別あり：押せる。送る物は種別の id と、type と content だけの文書の木（元の答えは変えない）", () => {
    const d = detail({
      body: { doc: { type: "doc", content: [text("目的を書く")], extra: 1 }, text: "", version: 1 },
    });
    const before = JSON.stringify(d);
    expect(templateState(d, true)).toEqual({
      ok: true,
      source: { kindId: "k1", kindName: "請求", doc: { type: "doc", content: [text("目的を書く")] } },
    });
    expect(JSON.stringify(d)).toBe(before);
  });

  it("K2064-UN-102 押せない訳：管理者でない → 本文が空・種別なしより先に「管理者です」。種別なし・本文が空（無い・段落だけ・空白だけ）はそれぞれの訳", () => {
    expect(templateState(detail({ body: null, kind: null }), false)).toEqual({
      ok: false,
      reason: TEMPLATE_OFF.notAdmin,
    });
    expect(templateState(detail({ ticket: { id: "t1" }, kind: null }), true)).toEqual({
      ok: false,
      reason: TEMPLATE_OFF.noKind,
    });
    const empties = [
      null,
      { doc: null },
      { doc: { type: "doc", content: [] } },
      { doc: { type: "doc", content: [text(" ")] } },
    ];
    for (const body of empties) {
      expect(templateState(detail({ body }), true)).toEqual({ ok: false, reason: TEMPLATE_OFF.empty });
    }
  });
});
