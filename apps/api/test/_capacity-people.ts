// K-2072 人数の測り：会社と人を作り、1 人分の動き（画面 1 つ分の操作）を HTTP で流す。
import { randomUUID } from "node:crypto";
import pg from "pg";
import { createAuth } from "@kaname/auth";
import { acceptInvitationAgreeing, createInvitation, createInvitedUser, openSessionFor } from "@kaname/auth/invitations";
import { createPool } from "@kaname/db/pool";
import { createRepository } from "@kaname/db/repository";
import { jstDay } from "./jst-clock.js";
import { addTestEntry, keepAuth, verifiedUser } from "./_pending.js";

const PASSWORD = "correct-horse-battery-1";
const TIMEOUT_MS = 60_000; // Vercel の関数の上限と同じ
export const SECRET = "k2072-capacity-secret-0123456789-abcdefgh";
export const BASE_URL = "http://127.0.0.1:3011";

export interface Person {
  token: string;
  company: string;
  member: string;
  scope: string;
  kind: string;
  /** 自分が書くチケット */
  own: string[];
  /** 同じ会社の、開けるチケット */
  seen: string[];
}
export interface Hit {
  op: string;
  ms: number;
  status: number;
  /** 答えの頭から：文の時間の合計・接続を借りるまで・いちばん長い 1 文（ms） */
  db: number;
  wait: number;
  top: number;
  /** 断られた・届かなかった時の字（頭だけ） */
  why: string;
}
export interface Act {
  name: string;
  ms: number;
}
/** 今の区切りで数える所。null の間は数えない（ならし） */
export const book: { hits: Hit[] | null; acts: Act[] | null } = { hits: null, acts: null };
let apis: string[] = [];
let turn = 0;
export const useApis = (urls: string[]): void => void (apis = urls);

const dur = (head: string, k: string): number => Number(new RegExp(`(?:^|, )${k};dur=([\\d.]+)`).exec(head)?.[1] ?? 0);
async function call(p: Person, op: string, method: string, path: string, body?: unknown): Promise<{ ok: boolean; data: unknown; text: string; status: number }> {
  const hits = book.hits;
  const t0 = performance.now();
  let status = 0;
  let head = "";
  let text = "";
  try {
    const r = await fetch(`${apis[(turn += 1) % apis.length]}/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${p.token}`,
        "user-agent": "k2072-capacity",
        ...(method === "GET" ? {} : { "content-type": "application/json", "idempotency-key": randomUUID() }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = r.status;
    head = r.headers.get("server-timing") ?? "";
    text = await r.text();
  } catch (e) {
    text = (e as Error).message; // 届かない・60 秒を超えた（状態 0 として数える）
  }
  const ok = status >= 200 && status < 300;
  const why = ok ? "" : `${op} ${status} ${text.slice(0, 120)}`;
  hits?.push({ op, ms: performance.now() - t0, status, db: dur(head, "db"), wait: dur(head, "wait"), top: dur(head, "top"), why });
  return { ok, data: ok ? (JSON.parse(text || "{}") as { data?: unknown }).data : null, text, status };
}
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
const doc = (text: string) => ({ doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } });
type Answer = Awaited<ReturnType<typeof call>>;

const openTicket = (p: Person, id: string): Promise<Answer[]> =>
  Promise.all([
    call(p, "開く", "GET", `/tickets/${id}`),
    call(p, "話の並び", "GET", `/tickets/${id}/timeline`),
    call(p, "決めの並び", "GET", `/tickets/${id}/decisions`),
  ]);
const create = async (p: Person): Promise<Answer> => {
  const r = await call(p, "作る", "POST", "/tickets", {
    scope_id: p.scope,
    kind_id: p.kind,
    title: `測る ${randomUUID().slice(0, 8)}`,
    assignee_member_id: p.member,
    due_on: jstDay(3),
    body: doc("人数の測りの本文。".repeat(20)),
  });
  const id = (r.data as { id?: string } | null)?.id;
  if (id) p.own.push(id);
  return r;
};
/** 操作 1 回＝画面 1 つ分の口を同時に呼ぶ（書いた後は、画面と同じく読み直す）。重みは仮の決め：読む 6・書く 4 */
const ACTS: [string, number, (p: Person) => Promise<Answer[]>][] = [
  ["一覧", 25, (p) => Promise.all([call(p, "外枠", "GET", "/shell"), call(p, "一覧", "GET", "/tickets?limit=50"), call(p, "層", "GET", "/scopes"), call(p, "知らせ", "GET", "/notifications")])],
  ["開く", 30, (p) => openTicket(p, pick(p.seen))],
  ["承認待ち", 5, (p) => Promise.all([call(p, "承認待ち", "GET", "/approvals/queue"), call(p, "人", "GET", "/members?limit=200")])],
  ["話す", 15, async (p) => {
    const id = pick(p.own);
    return [await call(p, "話す", "POST", `/tickets/${id}/messages`, { body: "測る字" }), await call(p, "話の並び", "GET", `/tickets/${id}/timeline`)];
  }],
  ["直す", 12, async (p) => {
    const id = pick(p.own);
    return [await call(p, "直す", "PATCH", `/tickets/${id}`, { title: `測る ${randomUUID().slice(0, 8)}` }), await call(p, "開く", "GET", `/tickets/${id}`)];
  }],
  ["決める", 5, async (p) => {
    const id = pick(p.own);
    return [await call(p, "決める", "POST", `/tickets/${id}/decisions`, { text: "測る決め" }), await call(p, "決めの並び", "GET", `/tickets/${id}/decisions`)];
  }],
  ["作る", 8, async (p) => {
    const made = await create(p);
    return [made, ...(await openTicket(p, p.own.at(-1)!))];
  }],
];
const total = (): number => ACTS.reduce((a, x) => a + x[1], 0);

/** 契約の読む口のうち、この人で 200 が 5 秒以内に返る物を全部探し、操作の 2 割に混ぜる（重み 25）。返すのは混ぜた口の数 */
export async function addWide(p: Person, paths: readonly string[]): Promise<number> {
  const good: string[] = [];
  for (const path of paths) {
    const r = await fetch(`${apis[0]}${path.replace(":id", p.own[0]!)}`, {
      headers: { authorization: `Bearer ${p.token}`, "user-agent": "k2072-capacity" },
      signal: AbortSignal.timeout(5_000),
    }).then(
      async (x) => (await x.text(), x.status),
      () => 0,
    );
    if (r === 200) good.push(path.replace("/api/v1", ""));
  }
  ACTS.push(["広く読む", 25, async (x) => [await call(x, "広く読む", "GET", pick(good).replace(":id", pick(x.own)))]]);
  return good.length;
}

/** 1 人が、stop まで操作を続ける。think は操作と操作の間（ms）。null なら間を置かない */
export async function live(p: Person, think: readonly [number, number] | null, stopped: () => boolean): Promise<void> {
  const pause = (from: number, to: number) => new Promise((r) => setTimeout(r, from + Math.random() * (to - from)));
  if (think) await pause(0, think[1]); // 始まりをばらす
  while (!stopped()) {
    let at = Math.random() * total();
    const [name, , act] = ACTS.find((x) => (at -= x[1]) < 0) ?? ACTS[0]!;
    const acts = book.acts;
    const t0 = performance.now();
    await act(p);
    acts?.push({ name, ms: performance.now() - t0 });
    for (let left = think ? think[0] + Math.random() * (think[1] - think[0]) : 0; left > 0 && !stopped(); left -= 500)
      await pause(Math.min(left, 500), Math.min(left, 500));
  }
}

/** 全部の操作を 1 回ずつ。200 番台でない答えを返す（測る前の確かめ） */
async function refused(p: Person): Promise<string[]> {
  const bad: string[] = [];
  for (const [name, , act] of ACTS) for (const r of await act(p)) if (!r.ok) bad.push(`${name} ${r.status} ${r.text.slice(0, 200)}`);
  return bad;
}

async function inTurns<T>(items: readonly T[], width: number, fn: (x: T, i: number) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (next < items.length) {
        const i = next++;
        await fn(items[i]!, i);
      }
    }),
  );
}

/** companies 社に count 人を均して作る。1 人目は会社を作った人、ほかは招待で入った人（本物の登録・招待の関数を通す） */
export async function makePeople(db: string, companies: number, count: number): Promise<Person[]> {
  const as = (user: string) => db.replace(/\/\/[^@]*@/, `//${user}:${user}@`);
  const admin = new pg.Pool({ connectionString: db, max: 4 });
  const appPool = createPool({ databaseUrl: as("kaname_app"), max: 6 });
  const login = keepAuth(createAuth({ authDatabaseUrl: as("kaname_auth"), appPool, secret: SECRET, baseURL: BASE_URL, poolMax: 6 }));
  const repo = await createRepository(appPool);
  const tag = randomUUID().slice(0, 8);
  const people: Person[] = [];
  try {
    for (let c = 0; c < companies; c += 1) {
      const boss = await verifiedUser(as("kaname_auth"), { email: `cap-${tag}-${c}@example.com`, password: PASSWORD, companyName: `測る会社 ${c}` });
      const row = (
        await admin.query<{ id: string; tenant_id: string; scope: string; kind: string }>(
          `select m.id, m.tenant_id,
                  (select s.id from scopes s where s.tenant_id = m.tenant_id and s.deleted_at is null order by s.created_at limit 1) as scope,
                  (select k.id from ticket_kinds k where k.tenant_id = m.tenant_id and k.deleted_at is null order by k.created_at, k.id limit 1) as kind
             from members m where m.auth_user_id = $1 and m.deleted_at is null`,
          [boss.userId],
        )
      ).rows[0]!;
      const base = { company: row.tenant_id, scope: row.scope, kind: row.kind };
      people[c] = { ...base, token: boss.token, member: row.id, own: [], seen: [] };
    }
    const rest = Array.from({ length: count - companies }, (_, i) => companies + i);
    await inTurns(rest, 4, async (i) => {
      const boss = people[i % companies]!;
      const email = `cap-${tag}-${i}@example.com`;
      const inv = await createInvitation(repo, { tenantId: boss.company, userId: boss.member, role: "member" }, { email, roleId: "admin" });
      const made = await createInvitedUser(login.auth, login.pool, { email, name: `測る人 ${i}`, password: PASSWORD });
      if (made.kind !== "made") throw new Error("同じメールの人がいる");
      const member = await acceptInvitationAgreeing(appPool, inv.token, made.userId, `測る人 ${i}`);
      const token = await openSessionFor(login.auth, made.userId);
      await addTestEntry(made.userId);
      people[i] = { ...boss, token, member, own: [], seen: [] };
    });
    return people;
  } finally {
    await login.pool.end();
    await appPool.end();
    await admin.end();
  }
}

/** 1 人 each 件のチケットと、その半分に話を 1 つ入れ、操作の全部が通ることを確かめる */
export async function seedTickets(people: readonly Person[], each: number): Promise<void> {
  const jobs = people.flatMap((p) => Array.from({ length: each }, () => p));
  await inTurns(jobs, 8, async (p, i) => {
    const r = await create(p);
    if (!r.ok) throw new Error(`種のチケットを作れない ${r.status} ${r.text.slice(0, 300)}`);
    if (i % 2 === 0) await call(p, "話す", "POST", `/tickets/${p.own.at(-1)!}/messages`, { body: "種の字" });
  });
  for (const p of people) p.seen = people.filter((x) => x.company === p.company).flatMap((x) => x.own).slice(0, 200);
  const bad = [...(await refused(people[0]!)), ...(await refused(people.at(-1)!))];
  if (bad.length) throw new Error(`測る前の確かめで断られた\n${bad.join("\n")}`);
}
