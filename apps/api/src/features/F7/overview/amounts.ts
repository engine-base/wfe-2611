// 概要の「残りの量」と「分類ごと」（K-1958・グレー表示の残り・DEV-91）：読む文と、行 → 答えの組み立て。概要の口（overview.ts）の同じ取引の中で読む。
//   残りの量：見積（estimate_minutes）が入った生きたマイルストーンのうち、まだ残りがある物を 1 つ選ぶ（期日が今日から先でいちばん近い物 → 無ければ、過ぎた物のうちいちばん新しい物）。
//     数えるのはそのマイルストーンのチケットの見積。同じマイルストーンに見積を持つ子がいる親は数えない（子と二重にしない）。日は日本時間
//     points は残りが変わった日ごとの残り（分）。初めの日（いちばん早い開始日・無ければ作った日）と今日を必ず持つ。予定は初めの日から期日までの直線で、behind_minutes は 今の残り − 今日の予定（負なら予定より先）
//   分類ごと：会社の追加項目のうち、並びのいちばん前の「1 つ選ぶ」型の項目（D-150.46）の選択肢ごとの、全部の数と完了の数。0 件の選択肢も出す。項目が無ければ null
/** 残りの量を出すマイルストーンの選び。t は overview.ts の DOWN（見えるグループとその下のチケット） */
export const REMAINING_SQL = (down: string): string => `${down},
today as (select (now() at time zone 'Asia/Tokyo')::date as d),
own as (
  select t.milestone_id, t.estimate_minutes as est,
         coalesce(t.start_on, (t.created_at at time zone 'Asia/Tokyo')::date) as start_on,
         case when s.key = 'done' then (coalesce(t.completed_at, t.created_at) at time zone 'Asia/Tokyo')::date end as done_on
    from t
    left join ticket_stages s on s.id = t.stage_id
   where t.milestone_id is not null and t.estimate_minutes > 0
     and not exists (select 1 from t c where c.parent_ticket_id = t.id and c.milestone_id = t.milestone_id and c.estimate_minutes > 0)
),
pick as (
  select m.id, m.name, m.due_on, sum(o.est)::int as total, least(min(o.start_on), (select d from today)) as start_on
    from own o
    join ticket_milestones m on m.id = o.milestone_id and m.tenant_id = app.tenant_id() and m.deleted_at is null
   group by m.id, m.name, m.due_on, m.position
  having bool_or(o.done_on is null)
   order by (m.due_on < (select d from today)),
            case when m.due_on >= (select d from today) then m.due_on end asc,
            m.due_on desc, m.position, m.id
   limit 1
)
select p.id, p.name, to_char(p.due_on, 'YYYY-MM-DD') as due_on, to_char(p.start_on, 'YYYY-MM-DD') as start_on,
       to_char((select d from today), 'YYYY-MM-DD') as today, p.total,
       coalesce((select jsonb_agg(jsonb_build_object('day', to_char(x.done_on, 'YYYY-MM-DD'), 'minutes', x.est) order by x.done_on)
                   from (select o.done_on, sum(o.est)::int as est from own o
                          where o.milestone_id = p.id and o.done_on is not null group by o.done_on) x), '[]'::jsonb) as done
  from pick p`;

export const CLASSES_SQL = (down: string): string => `${down},
f as (
  select id, name, options from custom_fields
   where tenant_id = app.tenant_id() and deleted_at is null and field_type = 'select' and jsonb_array_length(options) > 0
   order by position, created_at, id limit 1
),
v as (
  select v.value #>> '{}' as option_id, count(*)::int as total,
         count(*) filter (where s.key is not distinct from 'done')::int as done
    from ticket_field_values v
    join f on f.id = v.field_id
    join t on t.id = v.ticket_id
    left join ticket_stages s on s.id = t.stage_id
   where v.tenant_id = app.tenant_id() and v.deleted_at is null
   group by 1
)
select f.id as field_id, f.name as field_name, o.value ->> 'id' as id, o.value ->> 'name' as name,
       coalesce(o.value ->> 'color_key', 'gray') as color_key, coalesce(v.total, 0) as total, coalesce(v.done, 0) as done
  from f
  cross join lateral jsonb_array_elements(f.options) with ordinality as o(value, ord)
  left join v on v.option_id = o.value ->> 'id'
 order by o.ord`;

export interface RemainingRow {
  id: string;
  name: string;
  due_on: string;
  start_on: string;
  today: string;
  total: number;
  done: { day: string; minutes: number }[];
}
export interface ClassRow {
  field_id: string;
  field_name: string;
  id: string;
  name: string;
  color_key: string;
  total: number;
  done: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNo = (d: string): number => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS);

/** 今日の時点の予定の残り（分）：初めの日の合計から期日の 0 までの直線。期日を過ぎたら 0 */
export function plannedLeft(r: Pick<RemainingRow, "start_on" | "due_on" | "today" | "total">): number {
  const span = dayNo(r.due_on) - dayNo(r.start_on);
  const left = dayNo(r.due_on) - dayNo(r.today);
  if (left <= 0) return 0;
  if (span <= 0 || left >= span) return r.total;
  return Math.round((r.total * left) / span);
}

export interface Remaining {
  milestone: { id: string; name: string; due_on: string };
  start_on: string;
  today: string;
  total_minutes: number;
  points: { day: string; minutes: number }[];
  behind_minutes: number;
}

/** 行 → 答え。初めの日より前に終わった分は、初めの日の残りから引く */
export function remainingOf(r: RemainingRow | undefined): Remaining | null {
  if (!r) return null;
  const early = r.done.filter((x) => x.day <= r.start_on).reduce((n, x) => n + x.minutes, 0);
  const steps = r.done
    .filter((x) => x.day > r.start_on)
    .reduce<{ day: string; minutes: number }[]>(
      (acc, x) => [...acc, { day: x.day, minutes: (acc[acc.length - 1]?.minutes ?? 0) - x.minutes }],
      [{ day: r.start_on, minutes: r.total - early }],
    );
  const last = steps[steps.length - 1] ?? { day: r.start_on, minutes: r.total };
  const points = last.day < r.today ? [...steps, { day: r.today, minutes: last.minutes }] : steps;
  return {
    milestone: { id: r.id, name: r.name, due_on: r.due_on },
    start_on: r.start_on,
    today: r.today,
    total_minutes: r.total,
    points,
    behind_minutes: last.minutes - plannedLeft(r),
  };
}

export interface Classes {
  field: { id: string; name: string };
  options: { id: string; name: string; color_key: string; total: number; done: number }[];
}
export function classesOf(rows: readonly ClassRow[]): Classes | null {
  const first = rows[0];
  if (!first) return null;
  return {
    field: { id: first.field_id, name: first.field_name },
    options: rows.map((r) => ({ id: r.id, name: r.name, color_key: r.color_key, total: r.total, done: r.done })),
  };
}
