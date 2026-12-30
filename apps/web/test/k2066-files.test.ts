// K-2066「ファイルを付ける」の単体の試験（ブラウザなし）。行 ID は 11_tickets/K-2066.md の表と 1 対 1。数はどれも試験の中だけの見本
import { describe, expect, it } from "vitest";
import type { TalkFileRule } from "@/components/k/talk/model";
import { pickFiles } from "@/components/k/talk/rules";
import { filesWhy } from "@/components/k/talk/use-files";
import { filesIn } from "@/components/k/talk/files";
import { listedFiles } from "@/features/F4/body-edit/body-files";
import { newFileIds } from "@/features/F4/body-edit/use-body-edit";
import type { Detail } from "@/features/F4/create-ticket/detail-types";
import { readDraftBody } from "@/features/F4/create-ticket/draft-shape";
import { createFileIds } from "@/features/F4/create-ticket/use-create-files";
import { imageIds } from "@/features/F4/doc/editor/image-node";
import { toPortalTicket } from "@/features/F11/portal/use-portal-ticket";
import { toEntries, type MessageView } from "@/features/F5/room/talk-words";
import { fileRefs, refusedUpload, ruleOf, uploadedId, type AttachmentView } from "@/lib/attachments";

const MB = 1024 * 1024;
const RULES = {
  max_bytes: MB,
  max_files: 3,
  blocked_extensions: ["exe"],
  total_bytes_limit: null,
  total_bytes_used: 5,
};
const f = (name: string, size = 100) => ({ name, size });
const at = (id: string, name: string, image = false): AttachmentView => ({
  id,
  name,
  mime: image ? "image/png" : "application/pdf",
  size: 10,
  is_image: image,
});
const image = (id: string | null) => ({ type: "image", attrs: { caption: "図", attachment_id: id } });
const docOf = (...content: object[]) => ({ type: "doc", content }) as never;
const P = { type: "paragraph", content: [{ type: "text", text: "字" }] };

describe("決まりと断り", () => {
  it("K2066-UN-001 口の決まりをそのまま使う：合計の上限が無ければ残りは決めない。使い過ぎていても残りは 0 より下がらない", () => {
    expect(ruleOf(RULES)).toEqual({ accept: [], blocked: ["exe"], maxBytes: MB, maxCount: 3, room: null });
    expect(ruleOf({ ...RULES, total_bytes_limit: 8 }).room).toBe(3);
    expect(ruleOf({ ...RULES, total_bytes_limit: 4 }).room).toBe(0);
  });

  it("K2066-UN-002 断る種類は、点の有り無し・大文字に依らない。大きさはちょうどまで通り、1 バイト多いと断る。空は断る", () => {
    const rule: TalkFileRule = { ...ruleOf(RULES), blocked: ["exe", ".JS"] };
    const names = (list: ReturnType<typeof f>[]) => pickFiles(list, 0, rule).take.map((x) => x.name);
    expect(names([f("a.EXE"), f("b.js"), f("c.pdf")])).toEqual(["c.pdf"]);
    expect(names([f("d.pdf", MB), f("e.pdf", MB + 1), f("g.pdf", 0)])).toEqual(["d.pdf"]);
  });

  it("K2066-UN-003 数は今付いている物も数え、合計は選んだ順に収まる物だけを取る。残りが 0 と、足りないだけでは訳が違う", () => {
    const rule: TalkFileRule = ruleOf(RULES);
    const many = pickFiles([f("a.pdf"), f("b.pdf")], 2, rule);
    expect(many.take).toHaveLength(1);
    expect(many.refused[0]).toContain("付けられるのは 3 個までです");
    const tight = pickFiles([f("a.pdf", 600), f("b.pdf", 500), f("c.pdf", 400)], 0, { ...rule, room: 1000 });
    expect(tight.take.map((x) => x.name)).toEqual(["a.pdf", "c.pdf"]);
    expect(tight.refused).toHaveLength(1);
    expect(tight.refused[0]).toContain("合計の量を超えます");
    expect(pickFiles([f("a.pdf")], 0, { ...rule, room: 0 }).refused[0]).toContain("合計の量に届いています");
  });

  it("K2066-UN-004 口の断り：上げ直しても通らない 409・422 は「もう一度」を出さず口の訳を出す。期限切れ・混み合い・置き場の都合は出す", () => {
    for (const status of [400, 403, 409, 413, 422])
      expect(refusedUpload(status, "口の訳"), String(status)).toEqual({ ok: false, reason: "口の訳", retry: false });
    for (const status of [0, 404, 408, 410, 429, 500, 503])
      expect(refusedUpload(status, null), String(status)).toEqual({
        ok: false,
        reason: "上げられませんでした。もう一度上げてください",
        retry: true,
      });
  });

  it("K2066-UN-005 上げ終わりの答えから id を読む。包みが無くても読め、形が違えば null", () => {
    expect(uploadedId({ data: { attachment: { id: "x" } } })).toBe("x");
    expect(uploadedId({ attachment: { id: "x" } })).toBe("x");
    for (const bad of [{}, { data: null }, { data: {} }, { data: { attachment: { id: 1 } } }])
      expect(uploadedId(bad as Record<string, unknown>)).toBeNull();
  });

  it("K2066-UN-006 待つ訳：上げている途中が先・次に失敗・どちらも無ければ null", () => {
    expect(filesWhy([{ state: "error" }, { state: "up" }], "書き込め")).toBe(
      "ファイルを上げています。終わると書き込めます",
    );
    expect(filesWhy([{ state: "error" }], "書き込め")).toContain("もう一度上げると書き込めます");
    expect(filesWhy([{ state: "ok" }], "書き込め")).toBeNull();
  });

  it("K2066-UN-007 貼り付け：表計算などから写した字には画像も入っているので、字のほうを使う。画像だけ・ファイルだけなら付ける", () => {
    const data = (text: string, html: string) =>
      ({
        files: [f("image.png")],
        getData: (k: string) => (k === "text/html" ? html : text),
      }) as unknown as DataTransfer;
    expect(filesIn(data("A\tB", "<table></table>"))).toEqual([]);
    expect(filesIn(data("", "<img>"))).toHaveLength(1);
    expect(filesIn(data("", ""))).toHaveLength(1);
  });
});

describe("本文とチケット", () => {
  it("K2066-UN-010 本文の画像の id：深い所の物も、出てくる順に、重ねずに拾う。id の無い前からの画像は拾わない", () => {
    const list = { type: "bulletList", content: [{ type: "listItem", content: [image("b"), image("a")] }] };
    expect(imageIds(docOf(P, image("a"), image(null), list))).toEqual(["a", "b"]);
    expect(imageIds(null)).toEqual([]);
  });

  it("K2066-UN-011 作る口に渡す id：枠に付けた物 → 本文の画像。同じ物は 1 つ。何も無ければ空", () => {
    const body = { doc: docOf(image("i"), image("a")), edited: true, dismissed: false };
    const files = [{ id: "a", name: "a.pdf", size: 1 }];
    expect(createFileIds({ files, body })).toEqual(["a", "i"]);
    expect(createFileIds({})).toEqual([]);
  });

  it("K2066-UN-012 書き終える時に足す id：もう付いている物は送らない。本文を変えていなければ画像は数えない", () => {
    const detail = { attachments: [at("have", "x.pdf")] } as unknown as Detail;
    const doc = docOf(image("have"), image("new"));
    expect(newFileIds({ doc, baseDoc: docOf(P) }, ["up", "have"], detail)).toEqual(["up", "new"]);
    expect(newFileIds({ doc, baseDoc: doc }, [], detail)).toEqual([]);
  });

  it("K2066-UN-013 一覧に並べる物：本文の中に出ている画像は並べない。無い時は空", () => {
    const list = [at("a", "a.pdf"), at("i", "i.png", true), at("j", "j.png", true)];
    expect(listedFiles(list, docOf(image("i"))).map((x) => x.id)).toEqual(["a", "j"]);
    expect(listedFiles(null, docOf())).toEqual([]);
  });

  it("K2066-UN-014 下書き：形の正しいファイルだけを戻し、1 つも無ければ鍵を持たない", () => {
    const ok = { id: "a", name: "a.pdf", size: 1 };
    expect(readDraftBody({ files: [ok, { id: 1 }, null, { ...ok, size: "1" }] }).files).toEqual([ok]);
    expect(readDraftBody({ files: "x" }).files).toBeUndefined();
    expect(readDraftBody({ files: [] })).not.toHaveProperty("files");
  });
});

describe("付いた物の読み方", () => {
  const REFS = [
    { id: "a", name: "a.pdf", image: false },
    { id: "i", name: "i.png", image: true },
  ];
  const LIST = [at("a", "a.pdf"), at("i", "i.png", true)];

  it("K2066-UN-020 札の形：id・名前・画像か、だけにする。無い時は空", () => {
    expect(fileRefs(LIST)).toEqual(REFS);
    expect([fileRefs(null), fileRefs(undefined)]).toEqual([[], []]);
  });

  it("K2066-UN-021 会話の行：付いた物が在る行だけが files を持つ", () => {
    const row = (id: string, attachments?: AttachmentView[]) =>
      ({
        id,
        who: "me",
        text: "字",
        at: "2026-12-30T01:00:00Z",
        job_id: null,
        passed: [],
        proposal: null,
        took: null,
        ...(attachments ? { attachments } : {}),
      }) as unknown as MessageView;
    const said = toEntries([row("1", LIST), row("2"), row("3", [])], null, "2026-12-30").filter(
      (e) => e.kind === "msg",
    );
    expect(said.map((e) => e.msg.files)).toEqual([REFS, undefined, undefined]);
  });

  it("K2066-UN-022 ゲスト：id と名前の在る物だけを拾い、ほかの欄（大きさ・種類）は画面に渡さない", () => {
    const message = (attachments: unknown) => ({ id: "m", side: "we", name: "高本", at: "", text: "字", attachments });
    const read = (attachments: unknown) =>
      toPortalTicket({ ticket: {}, messages: [message(attachments)] }).messages[0]!;
    expect(read([...LIST, { id: "", name: "x" }, { id: "y" }, null]).files).toEqual(REFS);
    for (const none of [[], null, "x", undefined]) expect(read(none)).not.toHaveProperty("files");
  });
});
