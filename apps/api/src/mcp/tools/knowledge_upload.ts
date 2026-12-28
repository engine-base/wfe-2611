// K-2034 MCP の道具（2 個）：ナレッジのファイルのアップロード。
//   契約の口 getKnowledgeUploadRules・uploadKnowledgeFile と、上げ終わりの受け口を `api` と `ctx.send` で呼ぶだけ。
//   判定（認証・役・棚の権限・大きさ・種類・同時の数・字の上限）は口が持つ。道具は口の答えを toResult に通して返す。
//   中身は base64 で受け、解いて上げ先へ置く（ctx.send・関門 C1・K-1537 の添付と同じ形）。ログ・答えの文に名前を出さない。
//   PC が結果を返す口 submitKnowledgeUploadResult は道具にしない（PC の印の口）
import type { ApiReply, McpTool, ToolResult } from "../types.js";
import { toResult } from "../gate.js";

/** 解いた中身の上限（/mcp の体の上限 4.5MB に base64 の 4/3 倍で収まる大きさ） */
const MAX_BYTES = 3 * 1024 * 1024;
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

const refuse = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });
const isOk = (r: ApiReply): boolean => r.status >= 200 && r.status < 300;
const dataOf = (r: ApiReply): Record<string, unknown> =>
  (((r.body ?? {}) as Record<string, unknown>)["data"] ?? {}) as Record<string, unknown>;

/** base64 の字を解く。base64 でない・解いて 0 バイトなら null */
function decode(s: unknown): Buffer | null {
  if (typeof s !== "string") return null;
  const t = s.replace(/\s+/g, "");
  if (t.length === 0 || t.length % 4 !== 0 || !BASE64_RE.test(t)) return null;
  const b = Buffer.from(t, "base64");
  return b.length > 0 ? b : null;
}

export const tools: readonly McpTool[] = [
  {
    name: "get_knowledge_upload_rules",
    title: "ナレッジのアップロードの決まりを読む",
    description:
      "ナレッジにアップロードできるファイルの大きさ（バイト）・同時の数・受けない拡張子と、本人の PC の AI がつながっているか（ai_live）を読みます。",
    operationIds: ["getKnowledgeUploadRules"],
    readOnly: true,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    run: async (_input, api, ctx) => toResult(await api("getKnowledgeUploadRules", {}), ctx.openLink("/")),
  },
  {
    name: "upload_knowledge_file",
    title: "ファイルからナレッジの下書きを作る",
    description:
      "ファイルを 1 つアップロードし、ナレッジのページの下書きを 1 つ作ります（自分だけに見えます）。本人の PC の AI が読み、題名・説明・本文の案を入れます。答えの id はできたページの uuid です。" +
      "読み終わったかは get_knowledge_page の upload.status で分かります。中身は解いて 3MB まで。大きいファイルは Kaname の画面でアップロードしてください。" +
      "文がもう手元に在る時は、この道具ではなく create_knowledge_page と save_knowledge_draft を使ってください。",
    operationIds: ["uploadKnowledgeFile"],
    readOnly: false,
    destructive: false,
    group: "knowledge",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        shelf: {
          type: "string",
          description: "棚（company＝会社・group＝グループ・me＝自分）",
          enum: ["company", "group", "me"],
        },
        group_id: { type: "string", description: "棚が group のときのグループの uuid" },
        folder_id: { type: "string", description: "置くフォルダの uuid（無ければ棚の直下）" },
        name: { type: "string", description: "ファイルの名前（拡張子つき）" },
        content_type: { type: "string", description: "種類（application/pdf・text/plain など）" },
        content_base64: { type: "string", description: "中身を base64 にした字（解いて 3MB まで）" },
      },
      required: ["shelf", "name", "content_type", "content_base64"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) => {
      const { content_base64, ...rest } = input as Record<string, unknown>;
      const bytes = decode(content_base64);
      if (!bytes) return refuse("ファイルの中身を読めません（base64 で渡してください）");
      if (bytes.length > MAX_BYTES)
        return refuse(
          `Claude からのアップロードは 3MB までです。大きいファイルは Kaname の画面でアップロードしてください：${ctx.openLink("/knowledge")}`,
        );
      const web = ctx.openLink("/").replace(/\/+$/, "");
      const asked = await api("uploadKnowledgeFile", { body: { ...rest, size: bytes.length } });
      if (!isOk(asked)) return toResult(asked, web);
      const { upload_url: upload, done_url: done } = dataOf(asked);
      if (typeof upload !== "string" || typeof done !== "string")
        throw new Error("uploadKnowledgeFile の答えの形が違う");
      const put = await ctx.send(upload, {
        method: "PUT",
        headers: { "content-type": String(rest["content_type"]) },
        body: bytes,
      });
      if (!isOk(put)) return toResult(put, web);
      return toResult(await ctx.send(done, { method: "POST" }), web);
    },
  },
];
