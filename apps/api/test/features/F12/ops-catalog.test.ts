// K-2032「運営の配るもの：スキル・フック・テンプレ・タグの口 6 本と、フックを効かせる」の統合の試験
//   （本物の DB・本物の入口・偽のログイン（本人確認の取り直しの秒）・土台 ops-plans.harness.ts）。
// テストの名前の頭の行 ID（K2032-API-…）は 11_tickets/K-2032.md の表の行に 1 対 1 で結ぶ。
//   口：GET・POST /ops/catalog、PATCH /ops/catalog/:id、POST /ops/catalog/:id/release、PUT /ops/catalog/:id/state、PUT /ops/catalog-tags
//   どの口も一覧の全部 { items, tags, plans, workspaces, changed_id } を返す。
// この試験が作ったプラン・配るもの・タグは afterAll で消す（共用の DB・G-10）。フックは、この試験のスキルだけにかける（ほかの試験の会社を止めない）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Person } from "../fixture.js";
import { OPS_TENANT, STEP, startOpsPlans, type OpsPlans } from "./ops-plans.harness.js";
import type { Ws } from "./ops-ws.harness.js";

type Json = Record<string, unknown>;
interface Item extends Json {
  id: string;
  name: string;
  state: string;
  version: number;
  plan_ids: string[];
  tag_ids: string[];
  using: number;
  rev: number;
  draft: (Json & { content: Json }) | null;
  versions: { version: number; note: string; content: Json }[];
}
interface Tag {
  id: string;
  mark: string | null;
  name: string;
  color_key: string;
}
interface Catalog {
  items: Item[];
  tags: Tag[];
  plans: { id: string; name: string }[];
  workspaces: { id: string; plan_id: string | null }[];
  changed_id: string | null;
}

const PATH = "/ops/catalog";
const RUN = randomUUID().slice(0, 8);
const STEPPED = { stepUpAgoSec: STEP };

let t: OpsPlans;
let dealer: Person; // 配るものを持つ運営の人
let noCap: Person; // 配るものを持たない運営の人
let plan: string; // この試験だけのプラン
let other: string;
let ws: Ws;
let seq = 0;

const label = (what: string): string => `${what} ${RUN}-${++seq}`;
const skillContent = (o: Json = {}): Json => ({
  summary: "チケットの中身からメールを書く",
  body: { what: "相手へのメールを書く", steps: ["読む", "書く"], checks: ["宛先が合っている"], done: "下書きが在る" },
  folder: {
    slug: "write-mail",
    description: "メールを書く時に使う",
    refs: [],
    scripts: [],
    tries: [],
    tried: false,
  },
  out: "inside",
  templates: [],
  ...o,
});
const hookContent = (o: Json): Json => ({
  action: "block",
  scope: "skill",
  target_id: null,
  message: "運営が止めています",
  why: "確かめのため",
  cond: "",
  ...o,
});
const templateContent = (): Json => ({
  base: "mail",
  design: { kind: "mail", subject: "お礼", paragraphs: ["ありがとうございました"] },
});

const send = (who: Person | null, method: string, path: string, body?: unknown, o = STEPPED) =>
  t.act(who, method, path, body, o);
const okOf = async (r: Response, status = 200): Promise<Catalog> => {
  expect(r.status, await r.clone().text()).toBe(status);
  return (await t.json(r)).data as unknown as Catalog;
};
const read = async (): Promise<Catalog> => okOf(await send(dealer, "GET", PATH));
const itemOf = (c: Catalog, id: string): Item => {
  const row = c.items.find((i) => i.id === id);
  if (!row) throw new Error(`一覧に無い：${id}`);
  return row;
};
const add = async (kind: string, content: Json, o: Json = {}): Promise<Item> => {
  const body = { kind, name: label(kind), plan_ids: kind === "hook" ? [] : [plan], content, note: "作り始めた", ...o };
  const c = await okOf(await send(dealer, "POST", PATH, body), 201);
  return itemOf(c, String(c.changed_id));
};
const edit = async (it: Item, patch: Json): Promise<Item> =>
  itemOf(await okOf(await send(dealer, "PATCH", `${PATH}/${it.id}`, { rev: it.rev, ...patch })), it.id);
const release = async (it: Item): Promise<Item> =>
  itemOf(await okOf(await send(dealer, "POST", `${PATH}/${it.id}/release`, { rev: it.rev })), it.id);
const turn = async (it: Item, on: boolean): Promise<Item> =>
  itemOf(await okOf(await send(dealer, "PUT", `${PATH}/${it.id}/state`, { rev: it.rev, on })), it.id);
const refused = async (r: Response, status: number, code?: string): Promise<void> => {
  expect(r.status, await r.clone().text()).toBe(status);
  if (code) expect((await t.json(r))["code"]).toBe(code);
};
/** 会社の人が見る、配られたスキル（無ければ undefined） */
const mine = async (id: string): Promise<Json | undefined> => {
  const r = await t.call(ws.admin, "GET", "/me/skills");
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await t.json(r)).data as Json[]).find((s) => s["id"] === id);
};
const use = (id: string, on: boolean) => t.call(ws.admin, "PATCH", `/me/skills/${id}`, { use: on });
const tagsBody = (tags: readonly Tag[]): Json[] =>
  tags.map(({ id, name, color_key }) => ({ id, name, color_key }));

beforeAll(async () => {
  t = await startOpsPlans("k2032", ["ops-catalog", "member-skills"]);
  dealer = await t.ops("配る高本", ["distribute"]);
  noCap = await t.ops("問い合わせの湊", ["inquiry"]);
  const planOf = async (key: string): Promise<string> =>
    (await t.row<{ id: string }>(
      "insert into plans (tenant_id, key, name, price_monthly, limits) values ($1, $2, $3, 0, '{}'::jsonb) returning id",
      [OPS_TENANT, `k2032-${RUN}-${key}`, `K2032 ${key} ${RUN}`],
    ))!.id;
  plan = await planOf("a");
  other = await planOf("b");
  ws = await t.ws("配られる会社");
  await t.f.admin.query("update subscriptions set plan_id = $1 where tenant_id = $2", [plan, ws.tenantId]);
}, 60_000);

afterAll(async () => {
  if (!t) return;
  const rows = await t.f.admin.query<{ id: string }>(
    `select d.id from distributions d where d.tenant_id = $1 and d.kind_id in ('skill', 'hook', 'template') and d.name like $2`,
    [OPS_TENANT, `%${RUN}-%`],
  );
  const ids = rows.rows.map((r) => r.id);
  await t.f.admin.query("delete from member_skill_uses where distribution_id = any($1::uuid[])", [ids]);
  await t.f.admin.query("delete from tenant_distributions where distribution_id = any($1::uuid[])", [ids]);
  await t.f.admin.query("delete from distribution_versions where distribution_id = any($1::uuid[])", [ids]);
  await t.f.admin.query("delete from distributions where id = any($1::uuid[])", [ids]);
  await t.f.admin.query("delete from app.ops_skill_tags where name like $1", [`%${RUN}%`]);
  await t.f.admin.query("delete from subscriptions where plan_id = any($1::uuid[])", [[plan, other]]);
  await t.f.admin.query("delete from plans where id = any($1::uuid[])", [[plan, other]]);
  await t.close();
});

describe("K-2032 配るものを読む・作る・直す・版を出す", () => {
  it("K2032-API-001 読む：3 つの種類の行・タグ・プラン・ワークスペースが出る。ログイン無しは 401・配るものを持たない運営の人は 403（書く口も同じ）", async () => {
    const skill = await add("skill", skillContent());
    const hook = await add("hook", hookContent({ target_id: skill.id }));
    const template = await add("template", templateContent());
    const c = await read();
    expect(Object.keys(c).sort()).toEqual(["changed_id", "items", "plans", "tags", "workspaces"]);
    expect([skill, hook, template].map((i) => itemOf(c, i.id)["kind"])).toEqual(["skill", "hook", "template"]);
    expect(c.changed_id).toBeNull();
    expect(c.tags.filter((x) => x.mark === "goal")).toHaveLength(1);
    expect(c.plans.map((p) => p.id)).toEqual(expect.arrayContaining([plan, other]));
    expect(c.workspaces.find((w) => w.id === ws.tenantId)?.plan_id).toBe(plan);
    const calls: [string, string, unknown?][] = [
      ["GET", PATH],
      ["POST", PATH, { kind: "skill", name: label("断る"), plan_ids: [plan], content: skillContent() }],
      ["PATCH", `${PATH}/${skill.id}`, { rev: skill.rev, name: label("断る") }],
      ["POST", `${PATH}/${skill.id}/release`, { rev: skill.rev }],
      ["PUT", `${PATH}/${skill.id}/state`, { rev: skill.rev, on: false }],
      ["PUT", `${PATH}-tags`, { tags: tagsBody(c.tags) }],
    ];
    for (const [method, path, body] of calls) {
      await refused(await send(null, method, path, body), 401);
      await refused(await send(noCap, method, path, body), 403);
    }
    expect(itemOf(await read(), skill.id)).toEqual(itemOf(c, skill.id));
  });

  it("K2032-API-002 スキルを作ると下書き（版 0・配る先は下書きの中）で、会社の一覧に出ない。版を出すと、配るプランの会社に版 1 の中身で出る", async () => {
    const made = await add("skill", skillContent());
    expect([made.state, made.version, made.using, made.versions]).toEqual(["draft", 0, 0, []]);
    expect(made.draft?.["plan_ids"]).toEqual([plan]);
    expect(await mine(made.id)).toBeUndefined();
    const out = await release(made);
    expect([out.state, out.version, out.plan_ids, out.using, out.draft]).toEqual(["live", 1, [plan], 1, null]);
    expect(out.versions[0]!.content["body"]).toEqual(skillContent()["body"]);
    const seen = await mine(made.id);
    expect([seen?.["name"], seen?.["summary"], seen?.["version"], seen?.["out"]]).toEqual([
      made.name,
      "チケットの中身からメールを書く",
      1,
      "none",
    ]);
    expect(String(seen?.["does"])).toContain("相手へのメールを書く");
    expect(
      await t.n("select count(*) as n from ops_audit_events where action = 'catalog.release' and target_id = $1", [
        made.id,
      ]),
    ).toBe(1);
  });

  it("K2032-API-003 配った後に直すと下書きだけが変わり、会社の側は前の版のまま。もう一度出すと版 2 になり、配る先も替わる", async () => {
    const live = await release(await add("skill", skillContent()));
    const name = label("直した名前");
    const edited = await edit(live, { name, content: skillContent({ summary: "直した説明" }) });
    expect([edited.state, edited.version, edited.name]).toEqual(["live", 1, live.name]);
    expect([edited.draft?.["name"], edited.draft?.content["summary"]]).toEqual([name, "直した説明"]);
    expect((await mine(live.id))?.["summary"]).toBe("チケットの中身からメールを書く");
    const again = await release(edited);
    expect([again.version, again.name, again.draft, again.versions.map((v) => v.version)]).toEqual([
      2,
      name,
      null,
      [2, 1],
    ]);
    expect((await mine(live.id))?.["summary"]).toBe("直した説明");
    const moved = await release(await edit(again, { plan_ids: [other] }));
    expect(moved.using).toBe(0);
    expect(await mine(live.id)).toBeUndefined();
  });

  it("K2032-API-004 古い rev で直す・出す・止めるは 409 E-CAT-002、同じ種類の同じ名前は 409 E-CAT-001 で、何も変わらない", async () => {
    const a = await release(await add("skill", skillContent()));
    const now = await edit(a, { note: "先に直した" });
    const at = `${PATH}/${a.id}`;
    await refused(await send(dealer, "PATCH", at, { rev: a.rev, name: label("遅れた") }), 409, "E-CAT-002");
    await refused(await send(dealer, "POST", `${at}/release`, { rev: a.rev }), 409, "E-CAT-002");
    await refused(await send(dealer, "PUT", `${at}/state`, { rev: a.rev, on: false }), 409, "E-CAT-002");
    const b = await add("skill", skillContent());
    const same = { kind: "skill", name: a.name, plan_ids: [plan], content: skillContent() };
    await refused(await send(dealer, "POST", PATH, same), 409, "E-CAT-001");
    await refused(await send(dealer, "PATCH", `${PATH}/${b.id}`, { rev: b.rev, name: a.name }), 409, "E-CAT-001");
    const c = await read();
    expect([itemOf(c, a.id), itemOf(c, b.id)]).toEqual([now, b]);
  });

  it("K2032-API-005 SKILL.md の頭（name・description）が無い物・配るプランが 0 の物の版は 409 E-CAT-004。まだ出していない物は止められない（E-CAT-005）", async () => {
    const folder = skillContent()["folder"] as Json;
    const bare = await add("skill", skillContent({ folder: { ...folder, slug: "", description: "" } }));
    await refused(await send(dealer, "POST", `${PATH}/${bare.id}/release`, { rev: bare.rev }), 409, "E-CAT-004");
    const nowhere = await add("template", templateContent(), { plan_ids: [] });
    await refused(await send(dealer, "POST", `${PATH}/${nowhere.id}/release`, { rev: nowhere.rev }), 409, "E-CAT-004");
    await refused(
      await send(dealer, "PUT", `${PATH}/${bare.id}/state`, { rev: bare.rev, on: false }),
      409,
      "E-CAT-005",
    );
    expect(itemOf(await read(), bare.id)).toEqual(bare);
  });

  it("K2032-API-006 スキルが使うテンプレは止められない（409 E-CAT-003）。外して版を出すと止められ、もう一度版を出すと配り直す", async () => {
    const template = await release(await add("template", templateContent()));
    const skill = await release(await add("skill", skillContent({ templates: [template.id] })));
    const stop = { rev: template.rev, on: false };
    await refused(await send(dealer, "PUT", `${PATH}/${template.id}/state`, stop), 409, "E-CAT-003");
    await release(await edit(skill, { content: skillContent() }));
    const stopped = await turn(template, false);
    expect([stopped.state, stopped.using, stopped.plan_ids]).toEqual(["stopped", 0, []]);
    // 配っていたプランは下書きに残り、次の版で同じ所へ配る
    expect(stopped.draft?.["plan_ids"]).toEqual([plan]);
    const back = await release(stopped);
    expect([back.state, back.version, back.using, back["stopped_at"]]).toEqual(["live", 2, 1, null]);
  });
});

describe("K-2032 フックを効かせる", () => {
  it("K2032-API-007 「実行させない」：下書きの間は効かず、かけると会社の人が「使う」にできず使った記録も残せない（409 E-SKILL-006）。止めると戻る", async () => {
    const skill = await release(await add("skill", skillContent()));
    const draft = await add("hook", hookContent({ target_id: skill.id }));
    await refused(await use(skill.id, true), 200);
    await refused(await use(skill.id, false), 200);
    const live = await release(draft);
    expect(live.state).toBe("live");
    await refused(await use(skill.id, true), 409, "E-SKILL-006");
    expect((await mine(skill.id))?.["in_use"]).toBe(false);
    expect(String((await mine(skill.id))?.["does"])).toContain("運営が止めています");
    const ticket = await t.row<{ id: string }>(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by)
       values ($1, $2, $3,
         (select id from ticket_kinds where tenant_id = $1 and deleted_at is null order by id limit 1),
         (select id from ticket_stages where tenant_id = $1 and deleted_at is null order by position, id limit 1),
         'メールを送る', $4, $4) returning id`,
      [ws.tenantId, ws.rootScope, `KC-${++seq}`, ws.admin.id],
    );
    const run = { ticket_id: ticket!.id, note: "使った" };
    await refused(await t.call(ws.admin, "POST", `/me/skills/${skill.id}/runs`, run), 409, "E-SKILL-006");
    const off = await turn(live, false);
    expect(off.state).toBe("stopped");
    await refused(await use(skill.id, true), 200);
    const on = await turn(off, true);
    expect([on.state, on["stopped_at"]]).toEqual(["live", null]);
  });

  it("K2032-API-008 「承認が要る」：かけるとスキルの out が approval になり、中身の頭に決まりの文が出る。ほかのスキルは変わらない", async () => {
    const skill = await release(await add("skill", skillContent()));
    const free = await release(await add("skill", skillContent()));
    expect((await mine(skill.id))?.["out"]).toBe("none");
    await release(await add("hook", hookContent({ action: "approve", target_id: skill.id, message: "上長に見せる" })));
    const seen = await mine(skill.id);
    expect(seen?.["out"]).toBe("approval");
    expect(String(seen?.["does"]).startsWith("運営の決まり：実行の前に人の承認が要ります。上長に見せる")).toBe(true);
    expect((await mine(free.id))?.["out"]).toBe("none");
  });
});

describe("K-2032 タグのマスターと入力の形", () => {
  it("K2032-API-009 タグを足す・名前と色を変える・並べ替える・消す。消すとスキルから外れる。印「目標」は消せない（422）", async () => {
    const save = (tags: unknown) => send(dealer, "PUT", `${PATH}-tags`, { tags });
    const before = (await read()).tags;
    const name = `建設 ${RUN}`;
    const added = await okOf(await save([...tagsBody(before), { name, color_key: "green" }]));
    const id = String(added.changed_id);
    expect(added.tags.at(-1)).toMatchObject({ id, name, color_key: "green", mark: null });
    const skill = await add("skill", skillContent(), { tag_ids: [id] });
    expect(skill.tag_ids).toEqual([id]);
    // 先頭へ動かして、名前と色も変える
    const moved = await okOf(await save([{ id, name: `工務 ${RUN}`, color_key: "blue" }, ...tagsBody(before)]));
    expect(moved.tags[0]).toMatchObject({ id, name: `工務 ${RUN}`, color_key: "blue" });
    const gone = await okOf(await save(tagsBody(before)));
    expect(gone.tags.map((x) => x.id)).toEqual(before.map((x) => x.id));
    expect(itemOf(gone, skill.id).tag_ids).toEqual([]);
    await refused(await save(tagsBody(before.filter((x) => x.mark === null))), 422);
    expect((await read()).tags).toEqual(gone.tags);
  });

  it("K2032-API-010 形が違う体・知らない欄・無いプランは 422、無い id は 404、本人確認の取り直しが無い版出しは 403。何も増えない", async () => {
    const skill = await add("skill", skillContent());
    const count = (await read()).items.length;
    const ok = { kind: "skill", name: label("形"), plan_ids: [plan], content: skillContent() };
    const bodies: Json[] = [
      { ...ok, kind: "rule" },
      { ...ok, name: "  " },
      { ...ok, plan_ids: [randomUUID()] },
      { ...ok, tag_ids: [randomUUID()] },
      { ...ok, content: { ...skillContent(), extra: 1 } },
      { ...ok, content: skillContent({ templates: [randomUUID()] }) },
      { ...ok, content: skillContent({ login: "日本語だけ" }) },
      { ...ok, unknown: true },
      { ...ok, kind: "hook", content: hookContent({ target_id: randomUUID() }) },
      { ...ok, kind: "template", content: { base: "x", design: { kind: "slide" } } },
    ];
    for (const body of bodies) await refused(await send(dealer, "POST", PATH, body), 422);
    const at = `${PATH}/${skill.id}`;
    await refused(await send(dealer, "PATCH", at, { rev: skill.rev }), 422);
    await refused(await send(dealer, "PATCH", at, { rev: skill.rev, content: templateContent() }), 422);
    await refused(await send(dealer, "PUT", `${at}/state`, { rev: skill.rev, on: "no" }), 422);
    await refused(await send(dealer, "POST", `${at}/release`, {}), 422);
    const none = `${PATH}/${randomUUID()}`;
    await refused(await send(dealer, "PATCH", none, { rev: 0, name: label("無い") }), 404);
    await refused(await send(dealer, "POST", `${none}/release`, { rev: 0 }), 404);
    await refused(await send(dealer, "PUT", `${none}/state`, { rev: 0, on: false }), 404);
    const late = await t.act(dealer, "POST", `${at}/release`, { rev: skill.rev });
    expect(late.status).toBe(403);
    const c = await read();
    expect([c.items.length, itemOf(c, skill.id)]).toEqual([count, skill]);
  });
});
