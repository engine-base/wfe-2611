// K-2022「チケットのくり返し」の口と DB の試験が分け合う道具（本物の Postgres）。土台は確認項目の口の試験の setupSpecs（K-434）。
//   口の形（契約は 05_flow/screen_api.d/K-2022.py で作る）:
//     getTicketRepeat    GET  /api/v1/tickets/:id/repeat         → 200 { data: TicketRepeat }（鍵はちょうど 25）
//     setTicketRepeat    PUT  /api/v1/tickets/:id/repeat         ← TicketRepeatInput（strict）→ 200 { data: TicketRepeat }
//     pauseTicketRepeat  POST /api/v1/tickets/:id/repeat/pause   ← { paused, version } → 200 { data: TicketRepeat }
//     listTicketRepeats  GET  /api/v1/ticket-repeats             → 200 { data: TicketRepeatRow[]（鍵はちょうど 12）, meta: { count, limit } }
//     setTicketSkill     PUT  /api/v1/tickets/:id/skill          ← { skill_id: uuid | null } → 200 { data: TicketRepeat }
//   DB：表 app.ticket_repeat_rules（チケット 1 つに 1 行）・app.ticket_repeat_runs（回ごとに 1 行・(ticket_id, slot_at) は 1 つだけ）・
//     app.ticket_skills（チケット 1 つに 1 行）・app.rest_days（土日のほかの休みの日）。
//     関数 app.ticket_repeat_next(jsonb, timestamptz, date[])・app.ticket_repeat_fire()。時刻は日本時間で決め、timestamptz で持つ。
//   回を作る試験は、決まりを「毎日 00:00」にして next_run_at を日本時間の今日の 0 時（か N 日前の 0 時）へ直に書き換える（時計を待たない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { withTenant, type TenantContext } from "@kaname/db/context";
import { quietWrite } from "../fixture.js";
import type { Json, Person, SpecHarness, World } from "./test-spec.harness.js";
import { jstDay } from "../../jst-clock.js";

/** この葉の口の振る舞いのファイル（apps/api/src/hooks/ticket-repeat.ts） */
export const REPEAT_HOOKS = ["ticket-repeat"] as const;
export const REPEAT_OPS = [
  "getTicketRepeat",
  "setTicketRepeat",
  "pauseTicketRepeat",
  "listTicketRepeats",
  "setTicketSkill",
] as const;

/** 口の答え TicketRepeat の鍵（ちょうど 25・名前の順） */
export const REPEAT_KEYS = [
  "can_edit",
  "from_on",
  "holiday",
  "interval_n",
  "interval_unit",
  "month_day",
  "next_kind",
  "next_run_at",
  "now_time",
  "now_ymd",
  "number",
  "on",
  "origin",
  "paused",
  "rest_days",
  "runner_name",
  "runs",
  "skill",
  "ticket_id",
  "time",
  "title",
  "unit",
  "until_on",
  "version",
  "weekdays",
];
/** 一覧の 1 行 TicketRepeatRow の鍵（ちょうど 12・名前の順） */
export const ROW_KEYS = [
  "interval_n",
  "interval_unit",
  "month_day",
  "next_kind",
  "next_run_at",
  "number",
  "paused",
  "ticket_id",
  "time",
  "title",
  "unit",
  "weekdays",
];
/** 動いた回 TicketRepeatRun の鍵（ちょうど 7・名前の順） */
export const RUN_KEYS = ["created_at", "id", "reason", "result", "run_ticket", "slot_at", "state"];
/** 動いた回のチケットの origin の鍵（ちょうど 6・名前の順） */
export const ORIGIN_KEYS = ["number", "report", "result", "slot_at", "ticket_id", "title"];

export interface RunApi {
  id: string;
  slot_at: string;
  state: "started" | "not_started";
  reason: string | null;
  run_ticket: { id: string; number: string; stage_key: string; stage_name: string } | null;
  result: string | null;
  created_at: string;
}
export interface RepeatApi {
  ticket_id: string;
  number: string;
  title: string;
  on: boolean;
  paused: boolean;
  unit: string;
  weekdays: number[];
  month_day: string;
  interval_n: number;
  interval_unit: string;
  time: string;
  from_on: string;
  until_on: string | null;
  holiday: string;
  next_kind: string;
  next_run_at: string | null;
  runner_name: string | null;
  version: number;
  can_edit: boolean;
  origin: {
    ticket_id: string;
    number: string;
    title: string;
    slot_at: string;
    result: string | null;
    report: string | null;
  } | null;
  runs: RunApi[];
  rest_days: string[];
  now_ymd: string;
  now_time: string;
  skill: { id: string; name: string } | null;
}
/** 表 app.ticket_repeat_rules の 1 行（試験が見る列） */
export interface RuleRow {
  ticket_id: string;
  enabled: boolean;
  paused: boolean;
  unit: string;
  weekdays: number[];
  run_time: string;
  until_on: string | null;
  runner_member_id: string;
  next_run_at: Date | null;
  last_tried_at: Date | null;
  version: number;
}
/** 表 app.ticket_repeat_runs の 1 行 */
export interface RunRow {
  id: string;
  slot_at: Date;
  run_ticket_id: string | null;
  state: string;
  reason: string | null;
  runner_member_id: string;
}
export interface FireResult {
  ok: boolean;
  started: number;
  not_started: number;
  stopped: number;
}

/** 日本時間の暦の日（days 日後） */
export const jstYmd = (days = 0): string => jstDay(days);

/** 決める体：毎日・休みの日もそのまま動く。time と from_on は呼び手が上書きする */
export const dailyBody = (version: number, o: Record<string, unknown> = {}): Record<string, unknown> => ({
  on: true,
  version,
  unit: "daily",
  time: "06:00",
  from_on: jstYmd(-30),
  until_on: null,
  holiday: "run",
  ...o,
});

const ctxOf = (p: Person): TenantContext => ({ tenantId: p.tenantId, userId: p.id, role: "member" });

let seq = 0;

export function repeatKit(h: SpecHarness) {
  const admin = <R extends object>(sql: string, args: unknown[] = []) => h.f.admin.query<R>(sql, args);
  const dataOf = async (r: Response): Promise<RepeatApi> => (await h.json(r)).data as RepeatApi;
  const kit = {
    get: (who: Person | null, id: string) => h.call(who, "GET", `/tickets/${id}/repeat`),
    put: (who: Person | null, id: string, body: unknown) => h.call(who, "PUT", `/tickets/${id}/repeat`, { body }),
    pause: (who: Person | null, id: string, body: unknown) =>
      h.call(who, "POST", `/tickets/${id}/repeat/pause`, { body }),
    list: (who: Person | null) => h.call(who, "GET", "/ticket-repeats"),
    skill: (who: Person | null, id: string, body: unknown) => h.call(who, "PUT", `/tickets/${id}/skill`, { body }),
    dataOf,
    /** 通るはずの決める口：200 を確かめて答えを返す */
    set: async (who: Person, id: string, body: unknown): Promise<RepeatApi> => {
      const r = await kit.put(who, id, body);
      if (r.status !== 200) throw new Error(`setTicketRepeat が ${r.status}：${await r.text()}`);
      return dataOf(r);
    },
    read: async (who: Person, id: string): Promise<RepeatApi> => dataOf(await kit.get(who, id)),
    rule: async (ticketId: string): Promise<RuleRow | undefined> =>
      (
        await admin<RuleRow>(
          `select ticket_id, enabled, paused, unit, weekdays, to_char(run_time, 'HH24:MI') as run_time,
                  to_char(until_on, 'YYYY-MM-DD') as until_on, runner_member_id, next_run_at, last_tried_at, version
             from app.ticket_repeat_rules where ticket_id = $1`,
          [ticketId],
        )
      ).rows[0],
    runs: async (ticketId: string): Promise<RunRow[]> =>
      (
        await admin<RunRow>(
          "select id, slot_at, run_ticket_id, state, reason, runner_member_id from app.ticket_repeat_runs where ticket_id = $1 order by slot_at, id",
          [ticketId],
        )
      ).rows,
    /** その元から出来た回のチケット（作った順） */
    runTickets: async (ticketId: string) =>
      (
        await admin<{
          id: string;
          title: string;
          assignee_member_id: string;
          scope_id: string;
          kind_id: string;
          start_on: string;
          due_on: string;
          stage: string;
          no_spec_reason: string | null;
        }>(
          `select t.id, t.title, t.assignee_member_id, t.scope_id, t.kind_id, to_char(t.start_on, 'YYYY-MM-DD') as start_on,
                  to_char(t.due_on, 'YYYY-MM-DD') as due_on, s.key as stage, t.no_spec_reason
             from app.ticket_repeat_runs r join tickets t on t.id = r.run_ticket_id
             join ticket_stages s on s.id = t.stage_id
            where r.ticket_id = $1 order by t.created_at, t.id`,
          [ticketId],
        )
      ).rows,
    /** 毎日 00:00 の決まりを書ける人として入れる（回を作る試験の出発点）。o で体を上書きする */
    midnight: (who: Person, ticketId: string, o: Record<string, unknown> = {}): Promise<RepeatApi> =>
      kit.set(who, ticketId, dailyBody(0, { time: "00:00", ...o })),
    /** next_run_at を、日本時間の今日の 0 時から daysAgo 日前へ書き換える（決めた時刻を過ぎた形） */
    due: async (ticketId: string, daysAgo = 0): Promise<void> => {
      await admin(
        `update app.ticket_repeat_rules
            set next_run_at = ((date_trunc('day', now() at time zone 'Asia/Tokyo') - make_interval(days => $2)) at time zone 'Asia/Tokyo')
          where ticket_id = $1`,
        [ticketId, daysAgo],
      );
    },
    /** 日本時間の今日の 0 時（ISO）。回を作る試験の slot_at の期待値 */
    midnightToday: async (): Promise<string> =>
      (
        await admin<{ t: Date }>(
          "select (date_trunc('day', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo') as t",
        )
      ).rows[0]!.t.toISOString(),
    /** その人の PC の行（Bridge のセッション）を入れる。AI に任せられるのは会社に入っている人だけなので（K-699）、会社の席の行も入れる */
    pc: async (p: Person): Promise<void> => {
      await quietWrite(
        h.f,
        "insert into tenant_memberships (tenant_id, member_id, role, status) values ($1, $2, 'member', 'active') on conflict (tenant_id, member_id) do nothing",
        [p.tenantId, p.id],
      );
      await admin(
        "insert into sessions (tenant_id, member_id, kind_id, device_label) values ($1, $2, 'bridge', 'K-2022 の PC')",
        [p.tenantId, p.id],
      );
    },
    /** 回を作る関数を、その人の会社の文脈で呼ぶ */
    fire: (p: Person): Promise<FireResult> =>
      withTenant(
        h.f.pool,
        ctxOf(p),
        async (cl) => (await cl.query<{ v: FireResult }>("select app.ticket_repeat_fire() as v")).rows[0]!.v,
      ),
    /** 動かす人を直に書き換える（決まりを保存した後で動かす人だけ替える） */
    runner: async (ticketId: string, p: Person): Promise<void> => {
      await admin("update app.ticket_repeat_rules set runner_member_id = $2 where ticket_id = $1", [ticketId, p.id]);
    },
    /** 運営が配るスキルを 1 つ作る（配るもの distributions の kind_id skill と、その版）。deal が偽なら会社には配らない。返すのは id */
    skillSeed: async (
      w: World,
      o: { name?: string; does?: string; deal?: boolean; enabled?: boolean; kind?: string } = {},
    ): Promise<string> => {
      seq += 1;
      const made = await admin<{ id: string }>(
        `insert into distributions (tenant_id, kind_id, key, name, current_version, is_locked)
         values (app.ops_tenant_id(), $1, $2, $3, 1, false) returning id`,
        [o.kind ?? "skill", `k2022-${seq}-${Date.now()}`, o.name ?? `スキル ${seq}`],
      );
      const id = made.rows[0]!.id;
      await admin(
        "insert into distribution_versions (distribution_id, version, snapshot, released_at, change_reason) values ($1, 1, $2, now(), 'K-2022 の試験')",
        [id, JSON.stringify({ summary: "説明", does: o.does ?? "", out: "none" })],
      );
      if (o.deal !== false)
        await admin(
          "insert into tenant_distributions (tenant_id, distribution_id, version_in_use, enabled) values ($1, $2, 1, $3)",
          [w.tenantId, id, o.enabled ?? true],
        );
      return id;
    },
    /** チケットの使うスキルの行（app.ticket_skills） */
    skillRows: async (ticketId: string): Promise<{ distribution_id: string }[]> =>
      (await admin<{ distribution_id: string }>("select distribution_id from app.ticket_skills where ticket_id = $1", [ticketId]))
        .rows,
    /** AI への頼みの文の「項目」（app.ticket_brief_items） */
    brief: async (ticketId: string): Promise<string> =>
      (await admin<{ v: string }>("select app.ticket_brief_items($1) as v", [ticketId])).rows[0]!.v,
    skillAudits: (w: World, ticketId?: string) => h.audits(w.tenantId, "ticket_skill.set", ticketId),
    audits: (w: World, action: string, ticketId?: string) => h.audits(w.tenantId, `ticket_repeat.${action}`, ticketId),
    ruleCount: (w: World) =>
      h.count("select count(*) as n from app.ticket_repeat_rules where tenant_id = $1", [w.tenantId]),
  };
  return kit;
}

export const fieldsOf = (j: Json): string[] =>
  ((j["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
