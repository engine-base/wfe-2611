// ファイルを受ける MCP の道具（問い合わせの添付 K-1537・ナレッジのアップロード K-2034）が同じ形で使う小さな部品
import type { ApiReply, ToolResult } from "./types.js";

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

/** 口を呼ぶ前の断り */
export const refuse = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });
export const isOk = (r: ApiReply): boolean => r.status >= 200 && r.status < 300;

/** base64 の字を解く。base64 でない・解いて 0 バイトなら null */
export function decodeBase64(s: unknown): Buffer | null {
  if (typeof s !== "string") return null;
  const t = s.replace(/\s+/g, "");
  if (t.length === 0 || t.length % 4 !== 0 || !BASE64_RE.test(t)) return null;
  const b = Buffer.from(t, "base64");
  return b.length > 0 ? b : null;
}
