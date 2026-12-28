// 上げ先を求める口（K-2034・契約の口 uploadKnowledgeFile・POST /api/v1/knowledge_uploads・201）。
//   体は口を通さない：行と 1 回だけの印を作り、関門 C4 が大きさと種類を署名した上げ先（upload_url）と、上げ終わりの受け口（done_url）を返す。
//   確かめる順：形（422）→ 大きさ（E-KNW-130）・断る拡張子（E-KNW-131）→ 棚（404・403）→ フォルダ（404）→ 同時の数（409 E-KNW-133）。
//   ページは上げ終わるまで作らない。印はここで 1 回だけ返す（冪等の器に残さない）。ログに名前・印を出さない
import { randomBytes } from "node:crypto";
import type pg from "pg";
import type { ObjectStore } from "@kaname/storage";
import { withTenant } from "@kaname/db/context";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import { cleanName, tokenHash, UPLOAD_TTL_SEC } from "../../F12/inquiries/upload.js";
import { checkKnowledgeInput } from "../knowledge/input.js";
import { folderFits, WRITABLE_SQL } from "../knowledge/page-create.js";
import { forbidden, notFound, unavailable } from "../knowledge/reply.js";
import type { ShelfKind } from "../knowledge/shape.js";
import { resolveShelf } from "../knowledge/shelf.js";
import { refusal } from "./refuse.js";
import { blockedName, RULES_SQL, type UploadRules } from "./rules.js";

export interface KnowledgeUploadDeps {
  appPool: pg.Pool;
  objects: Pick<ObjectStore, "presignPut">;
  /** 口の住所の頭（config.baseUrl） */
  baseUrl: string;
}
interface Input {
  shelf: ShelfKind;
  group_id?: string | null;
  folder_id?: string | null;
  name: string;
  content_type: string;
  size: number;
}
interface Started {
  data?: { id: string; upload_ref: string; expires_at: string };
  error?: "forbidden" | "busy";
}
const START_SQL = "select app.knowledge_upload_start($1, $2, $3, $4, $5, $6, $7) as v";
const kindOf = (e: unknown): string => (e instanceof Error ? e.name : "Error");

async function begin(cl: pg.PoolClient, a: HookArgs, hash: string): Promise<HookReply | Required<Started>["data"]> {
  const input = a.input as unknown as Input;
  const rules = (await cl.query<{ v: UploadRules | null }>(RULES_SQL)).rows[0]?.v;
  if (!rules) return unavailable();
  if (input.size > rules.max_bytes) return { status: 422, body: refusal("E-KNW-130") };
  const name = cleanName(input.name);
  if (blockedName(name, rules.blocked_extensions)) return { status: 422, body: refusal("E-KNW-131") };
  const shelf = await resolveShelf(cl, { shelf: input.shelf, group_id: input.group_id ?? null });
  if (!shelf) return notFound();
  const ok = (await cl.query<{ ok: boolean }>(WRITABLE_SQL, [shelf.scopeId, shelf.isPersonal])).rows[0]?.ok;
  if (ok !== true) return forbidden();
  const folderId = input.folder_id ?? null;
  if (folderId && !(await folderFits(cl, shelf, folderId, a.ctx.userId ?? ""))) return notFound();
  const v = (
    await cl.query<{ v: Started }>(START_SQL, [
      shelf.scopeId,
      shelf.isPersonal,
      folderId,
      name,
      input.content_type,
      input.size,
      hash,
    ])
  ).rows[0]?.v;
  if (v?.error === "forbidden") return forbidden();
  if (v?.error === "busy") return { status: 409, body: refusal("E-KNW-133") };
  return v?.data ?? unavailable();
}

export function uploadKnowledgeFileHook(d: KnowledgeUploadDeps): Hook {
  const base = d.baseUrl.replace(/\/+$/, "");
  return {
    noIdempotency: true, // 答えに 1 回だけの印（done_url）が入る。器に残さない
    before: async (a: HookArgs): Promise<HookReply> => {
      const bad = checkKnowledgeInput("uploadKnowledgeFile", a.input);
      if (bad) return bad;
      const token = randomBytes(32).toString("base64url");
      let v: Awaited<ReturnType<typeof begin>>;
      try {
        v = await withTenant(d.appPool, a.ctx, (cl) => begin(cl, a, tokenHash(token)));
      } catch (e) {
        console.error(`[knowledge-upload] 上げる行を作れなかった（${kindOf(e)}）`);
        return unavailable();
      }
      if ("status" in v) return v;
      const size = Number(a.input["size"]);
      const s = await d.objects.presignPut(a.ctx, v.upload_ref, {
        contentType: String(a.input["content_type"]),
        size,
        ttlSec: UPLOAD_TTL_SEC,
        localBase: `${base}/api/uploads/local`,
      });
      // 署名が作れない：行は消さない（印が期限で使えなくなる）
      if (s.status !== "done") {
        console.error(`[knowledge-upload] 上げ先を作れなかった（${v.id}・${s.status}）`);
        return unavailable();
      }
      return {
        status: 201,
        body: {
          data: {
            id: v.id,
            upload_url: s.value.url,
            done_url: `${base}/api/uploads/knowledge/${token}/done`,
            expires_at: new Date(v.expires_at).toISOString(),
          },
        },
      };
    },
  };
}
