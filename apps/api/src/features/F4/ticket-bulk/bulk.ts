// まとめて変える口（bulkUpdateTickets・POST /api/v1/tickets/bulk・K-2055・D-211・関門 C2）。
//   選んだチケットを、届いた順に 1 件ずつ・1 件ごとの取引で変える。一部が通らなくても、通った物は変わったまま残し、
//   通った物（updated）と通らなかった物（skipped・訳つき）を分けて返す。
//   守りは 1 件ずつの口の物をそのまま通る（ここに判定の写しを作らない）：
//     期限・親  ＝ チケットを直す口（updateTicket）と同じ処理（見える・書ける・完了・親子の期限・輪・理由・証跡・知らせ）
//     担当者    ＝ 渡す口（createTicketHandover）と同じ処理。その人ができる渡し方は DB の app.ticket_handover_kinds が決める：
//                 配れる人（管理する人）はすぐ担当者が替わる（state changed）／担当者本人は引き継いでもらう頼みを出す（state asked・相手が受けるまで担当者は変わらない）
//   見えない・別の会社・消した・無いチケットは、どれも同じ「見つかりませんでした」で、番号も題名も返さない（在るかを答えない）。
//   ログに番号・題名・理由を出さない（場所と種類だけ）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import { ticketUpdateHooks } from "../../ticket-update/update.js";
import { createHandover } from "../../F8/handovers/create/index.js";
import type { HandoverDeps } from "../../F8/handovers/deps.js";
import { fromCatalog, kindOf, notFound } from "../../F8/handovers/errors.js";
import { isReply } from "../../F8/handovers/input.js";
import { parseBulk, type BulkChange } from "./input.js";

interface Seen {
  id: string;
  number: string;
  title: string;
  assignee: string | null;
  kinds: string[];
}
type State = "changed" | "same" | "asked";
export interface BulkUpdated {
  id: string;
  number: string;
  title: string;
  state: State;
}
export interface BulkSkipped {
  id: string;
  number: string | null;
  title: string | null;
  code: string;
  message: string;
}
type Step = { state: State } | { reply: HookReply };

/** この口で書けない人への断り（1 件ずつの口の 403 は文を持たないので、渡す口の文を使う） */
const NOT_ALLOWED = "E-HND-002";
const FAILED = "E-PAGE-003";
/** もう担当者の人を選んだ（読んだ後に替わった時）。望みどおりなので「同じ」と数える */
const ALREADY = "E-HND-131";

/** 選んだチケットのうち見える物を、番号・題名・今の担当者・できる渡し方つきで読む（行の守りの中） */
async function look(pool: pg.Pool, a: HookArgs, ids: readonly string[]): Promise<Map<string, Seen>> {
  const rows = await withTenant(
    pool,
    a.ctx,
    async (cl) =>
      (
        await cl.query<Seen>(
          `select t.id, t.number, t.title, t.assignee_member_id as assignee, app.ticket_handover_kinds(t.id) as kinds
             from tickets t
            where t.id = any($1::uuid[]) and t.tenant_id = app.tenant_id() and t.deleted_at is null and app.ticket_visible(t.id)`,
          [ids],
        )
      ).rows,
  );
  return new Map(rows.map((r) => [r.id, r]));
}

/** 正本の文の {名前} などに、答えの detail の値を入れる */
function fill(message: string, detail: unknown): string {
  const values = (typeof detail === "object" && detail !== null ? detail : {}) as Record<string, unknown>;
  return message.replace(/\{([^{}]+)\}/g, (whole, key: string) => {
    const value = values[key];
    return typeof value === "string" ? value : whole;
  });
}

const codeOf = (r: HookReply): string => String((r.body as { code?: unknown } | null)?.code ?? "");

/** 1 件の断り → 番号と文 */
function reasonOf(r: HookReply): { code: string; message: string } {
  const body = (r.body ?? {}) as { code?: unknown; message?: unknown; detail?: unknown };
  if (typeof body.code === "string" && typeof body.message === "string")
    return { code: body.code, message: fill(body.message, body.detail) };
  const code = r.status === 403 ? NOT_ALLOWED : FAILED;
  return { code, message: kanameError(code).entry.message };
}

export function bulkUpdateHook(d: HandoverDeps): Hook {
  const update = ticketUpdateHooks(d.appPool)["updateTicket"]!.before!;
  const handover = createHandover(d);

  const assign = async (a: HookArgs, t: Seen, change: Extract<BulkChange, { kind: "assignee" }>): Promise<Step> => {
    if (t.assignee === change.memberId) return { state: "same" };
    const kind = t.kinds.includes("distribute") ? "distribute" : t.kinds.includes("pass") ? "pass" : null;
    if (kind === null) return { reply: fromCatalog(NOT_ALLOWED, 403) };
    const input = { kind, to_member_id: change.memberId, reason: change.reason };
    const reply = await handover({ ...a, id: t.id, input });
    if (codeOf(reply) === ALREADY) return { state: "same" };
    if (reply.status !== 201) return { reply };
    return { state: kind === "distribute" ? "changed" : "asked" };
  };

  const apply = async (a: HookArgs, t: Seen, change: BulkChange): Promise<Step> => {
    if (change.kind === "assignee") return assign(a, t, change);
    const reply = (await update({ ...a, id: t.id, input: change.body })) as HookReply;
    if (reply.status !== 200) return { reply };
    const data = (reply.body as { data: { changed?: unknown } }).data;
    return { state: data.changed === true ? "changed" : "same" };
  };

  return {
    before: async (a: HookArgs): Promise<HookReply> => {
      const p = parseBulk(a.input);
      if (isReply(p)) return p;
      let seen: Map<string, Seen>;
      try {
        seen = await look(d.appPool, a, p.ids);
      } catch (e) {
        console.error(`[ticket-bulk] 選んだチケットを読む：失敗した（${kindOf(e)}）`);
        return fromCatalog(FAILED, 503);
      }
      const updated: BulkUpdated[] = [];
      const skipped: BulkSkipped[] = [];
      for (const id of p.ids) {
        const t = seen.get(id);
        const step: Step = t ? await apply(a, t, p.change) : { reply: notFound() };
        if ("state" in step) {
          updated.push({ id, number: t!.number, title: t!.title, state: step.state });
          continue;
        }
        const why = reasonOf(step.reply);
        skipped.push({ id, number: t?.number ?? null, title: t?.title ?? null, ...why });
      }
      // 1 件も通らず、全部が Kaname の側の失敗なら、口の失敗として返す（画面は押し直せる）
      if (!updated.length && skipped.every((s) => s.code === FAILED)) return fromCatalog(FAILED, 503);
      return { status: 201, body: { data: { updated, skipped } } };
    },
  };
}
