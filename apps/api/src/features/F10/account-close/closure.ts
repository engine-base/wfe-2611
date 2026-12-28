// 退会する口 3 本（K-2027・D-200.6・関門 C2）：
//   getWorkspaceClosure     … GET /api/v1/workspace/closure：app.account_close_view() → 会社の名前・今の手続き・消える物と残る物・残す決まり
//   requestWorkspaceClosure … POST：app.account_close_request(名前)。申し込んだ瞬間に全員の端末・動いている PC の仕事・Claude などのつなぎを切る
//   cancelWorkspaceClosure  … DELETE：app.account_close_cancel()。取り消せる日数の内だけ（切った物は戻さない）
//   入口（op.ts）が先に確かめる：ログイン（401）・本人確認の取り直し（申し込む・取り消すは always）・上限・体の形（strict）。
//   confirm_name の必須と 1〜100 字はこの口が 422（契約の x-required-by: hooks）。判定と書き込みは DB の関数の 1 取引の中。
//   日数は DB の答えの値だけを使う（設定の表 app.account_close_settings の行。ここに日数の字を書かない）。今の時刻も DB の答えの値。
//   ログには場所と例外の種類だけを書く（会社の名前・人の id を出さない）
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import type { HookDeps } from "../../../hooks/registry.js";
import { ERASED, KEPT } from "./dispositions.js";

const DAY_MS = 86_400_000;
/** 打つ名前の上限（契約の VALUE_RANGES） */
const CONFIRM_MAX = 100;

export interface ClosurePerson {
  id: string;
  name: string;
}
export interface Closure {
  status: "none" | "pending" | "overdue";
  requested_at: string | null;
  erase_at: string | null;
  days_left: number | null;
  grace_days: number;
  requested_by: ClosurePerson | null;
}
/** DB の答えの中の、今の手続きの行 */
export interface ClosureRow {
  status_id: string;
  created_at: string;
  grace_days: number;
  erase_at: string;
  requested_by: ClosurePerson | null;
}

type Answer = Record<string, unknown> & { ok?: boolean; status?: number; code?: string };

const FORBIDDEN: HookReply = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
const CONFLICTS = new Set(["E-WS-030", "E-WS-040", "E-WS-041", "E-WS-042", "E-WS-043"]);

/** 例外の種類だけ（DB の番号か名前）。文や値はログに出さない */
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};
const down = (where: string, e: unknown): HookReply => {
  console.error(`[workspace-closure] ${where}の取引が落ちた（${kindOf(e)}）`);
  const x = kanameError("E-PAGE-003").toJSON();
  return { status: 503, body: { error: "unavailable", code: "E-PAGE-003", message: x.message, action: x.action } };
};
/** 関数の断り → 答え。409 には field・details を付けない */
const refusal = (v: Answer | undefined): HookReply => {
  if (v?.status === 409 && v.code && CONFLICTS.has(v.code)) return { status: 409, body: kanameError(v.code).toJSON() };
  if (v?.status === 403) return FORBIDDEN;
  return down("答えの形が違う", new Error("unknown answer"));
};

const isPerson = (v: unknown): v is ClosurePerson =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as ClosurePerson).id === "string" &&
  typeof (v as ClosurePerson).name === "string";
const isRow = (v: unknown): v is ClosureRow => {
  const r = v as ClosureRow | null;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.status_id === "string" &&
    typeof r.created_at === "string" &&
    typeof r.erase_at === "string" &&
    Number.isInteger(r.grace_days)
  );
};
const posInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
const timeOf = (v: unknown): Date | null => {
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/** 手続きの今。row が無ければ全部 null で、日数は今の設定の値。残りの日は切り上げ（申し込んだ直後は日数と同じ） */
export function closureOf(row: ClosureRow | null, graceDays: number, now: Date): Closure {
  if (row === null)
    return {
      status: "none",
      requested_at: null,
      erase_at: null,
      days_left: null,
      grace_days: graceDays,
      requested_by: null,
    };
  const left = new Date(row.erase_at).getTime() - now.getTime();
  return {
    status: row.status_id === "erasing" || left < 0 ? "overdue" : "pending",
    requested_at: row.created_at,
    erase_at: row.erase_at,
    days_left: Math.max(0, Math.ceil(left / DAY_MS)),
    grace_days: row.grace_days,
    requested_by: isPerson(row.requested_by) ? { id: row.requested_by.id, name: row.requested_by.name } : null,
  };
}

async function run(d: Pick<HookDeps, "appPool">, a: HookArgs, sql: string, params: unknown[]): Promise<Answer> {
  return withTenant(d.appPool, a.ctx, async (cl) => (await cl.query<{ v: Answer }>(sql, params)).rows[0]!.v);
}

export function createGetWorkspaceClosure(d: Pick<HookDeps, "appPool">) {
  return async (a: HookArgs): Promise<HookReply> => {
    let v: Answer;
    try {
      v = await run(d, a, "select app.account_close_view() as v", []);
    } catch (e) {
      return down("退会の今を読む", e);
    }
    // 読む関数の断りは「権限が無い」だけ（409 は返さない）
    if (v.ok !== true) return v.status === 403 ? FORBIDDEN : down("答えの形が違う", new Error("unknown answer"));
    const now = timeOf(v["now"]);
    const ws = v["workspace"];
    const days = v["grace_days"];
    const event = v["event"] ?? null;
    const row = event === null ? null : isRow(event) ? event : undefined;
    if (!now || !isPerson(ws) || !posInt(days) || row === undefined || !Array.isArray(v["holds"]))
      return down("答えの形が違う", new Error("unknown answer"));
    return {
      status: 200,
      body: {
        data: {
          workspace: { id: ws.id, name: ws.name },
          closure: closureOf(row, days, now),
          legacy_deletion: v["legacy_deletion"] === true,
          erased: ERASED.map((x) => ({ ...x })),
          kept: KEPT.map((x) => ({ ...x })),
          holds: v["holds"],
        },
      },
    };
  };
}

export function createRequestWorkspaceClosure(d: Pick<HookDeps, "appPool">) {
  return async (a: HookArgs): Promise<HookReply> => {
    // 名前は打ったとおりに比べる：入口の正規化（NFKC・前後の空白を落とす）の前の値を読む（全角・空白の打ち間違いを 409 にする）。
    //   NUL・知らない欄・型の誤りは入口が正規化の後の値で先に断っている
    const raw = (await a.c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const confirm = typeof raw["confirm_name"] === "string" ? raw["confirm_name"] : a.input["confirm_name"];
    if (typeof confirm !== "string" || confirm.length < 1 || [...confirm].length > CONFIRM_MAX)
      return {
        status: 422,
        body: {
          error: "validation_failed",
          code: "VALIDATION_ERROR",
          details: [{ field: "confirm_name", message: `1〜${CONFIRM_MAX} 字` }],
        },
      };
    let v: Answer;
    try {
      v = await run(d, a, "select app.account_close_request($1) as v", [confirm]);
    } catch (e) {
      return down("退会を申し込む", e);
    }
    if (v.ok !== true) return refusal(v);
    const now = timeOf(v["now"]);
    const cut = v["cut"] as Record<string, unknown> | null | undefined;
    const row = {
      status_id: "pending",
      created_at: v["requested_at"],
      erase_at: v["erase_at"],
      grace_days: v["grace_days"],
      requested_by: v["requested_by"] ?? null,
    };
    const counts = [cut?.["sessions"], cut?.["pc_jobs"], cut?.["ai_connections"]];
    if (!now || !isRow(row) || !counts.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0))
      return down("答えの形が違う", new Error("unknown answer"));
    return {
      status: 200,
      body: {
        data: {
          closure: closureOf(row, row.grace_days, now),
          cut: { sessions: counts[0], pc_jobs: counts[1], ai_connections: counts[2] },
        },
      },
    };
  };
}

export function createCancelWorkspaceClosure(d: Pick<HookDeps, "appPool">) {
  return async (a: HookArgs): Promise<HookReply> => {
    let v: Answer;
    try {
      v = await run(d, a, "select app.account_close_cancel() as v", []);
    } catch (e) {
      return down("退会を取り消す", e);
    }
    if (v.ok !== true) return refusal(v);
    const days = v["grace_days"];
    if (!posInt(days)) return down("答えの形が違う", new Error("unknown answer"));
    return { status: 200, body: { data: { closure: closureOf(null, days, new Date(0)) } } };
  };
}
