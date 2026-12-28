// 上げる決まりを読む口（K-2034・契約の口 getKnowledgeUploadRules・GET /api/v1/knowledge_uploads/rules）。
//   大きさ・同時の数・断る拡張子は表 knowledge_upload_settings の行（会社の行が全体の既定より先）。ai_live＝本人の PC がつながっているか
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { unavailable } from "../knowledge/reply.js";

export interface UploadRules {
  readonly max_bytes: number;
  readonly max_files: number;
  readonly blocked_extensions: readonly string[];
  readonly ai_live: boolean;
}
export const RULES_SQL = "select app.knowledge_upload_rules() as v";

/** 名前のどこかの拡張子（最初の点より後ろの区切り全部）が断る形式か */
export function blockedName(name: string, blocked: readonly string[]): boolean {
  const no = new Set(blocked.map((x) => x.toLowerCase()));
  return name
    .toLowerCase()
    .split(".")
    .slice(1)
    .some((x) => no.has(x.trim()));
}

export function createGetKnowledgeUploadRules(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    try {
      const v = await withTenant(
        appPool,
        a.ctx,
        async (cl) => (await cl.query<{ v: UploadRules | null }>(RULES_SQL)).rows[0]?.v,
      );
      if (!v) return unavailable(); // 全体の既定の行が無い
      return { status: 200, body: { data: v } };
    } catch (e) {
      console.error(`[knowledge-upload] 決まりを読めなかった（${e instanceof Error ? e.name : "Error"}）`);
      return unavailable();
    }
  };
}
