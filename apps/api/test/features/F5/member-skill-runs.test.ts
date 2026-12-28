// K-2021「自分のAI がスキルを使った記録を残す・最近使ったチケットを読む」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K2021-API-029〜040・K2021-DB-004）は 11_tickets/K-2021.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 土台は member-skills.harness.ts（会社・人・配ったスキル・チケットを DB に直に置く。口は本物の入口）。
// 試験が決める口の形（契約は 05_flow/screen_api.d/K-2021.py で作る）:
//   recordMySkillRun  POST /api/v1/me/skills/:id/runs  体 { ticket_id: uuid, note: 1〜200 字 }（strict・どちらも必須）  201 { data: SkillRun }
//   listMySkillRuns   GET  /api/v1/me/skills/:id/runs?limit=1〜100                                                  200 { data: SkillRun[] }（新しい順）
//   SkillRun の鍵はちょうど 5：id・ticket_id・ticket_title・note・used_at
//   断り：401／403 FORBIDDEN（閲覧のみ・ゲスト）／404 NOT_FOUND（今の会社に配られたスキルでない・今の会社の見えるチケットでない）／
//         409 E-SKILL-001（全員に使わせない）／409 E-SKILL-002（ログイン情報を預けていない）／409 E-SKILL-003（本人が使うにしていない）／
//         422（ticket_id・note・limit の形・知らない欄・:id が uuid でない）／429／503 E-PAGE-003（DB が落ちた。何も残らない）
//   記録は表 member_skill_runs（tenant_id・member_id・distribution_id・ticket_id・note・used_at）。証跡は skill.used（相手は tickets の行）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import type { Fixture } from "../fixture.js";
import {
  BARE,
  RUN_KEYS,
  type Json,
  type World,
  audits,
  breakAudit,
  call,
  count,
  credential,
  ctxOf,
  dealt,
  fieldsOf,
  json,
  off,
  record,
  runRows,
  runs,
  startSkills,
  ticket,
  use,
  withService,
  world,
} from "./member-skills.harness.js";

interface Run {
  id: string;
  ticket_id: string;
  ticket_title: string;
  note: string;
  used_at: string;
}

let f: Fixture;
let wb: World; // 別の会社

/** 使うにしたスキルを 1 つ持つ会社 */
async function using(label: string): Promise<{ x: World; id: string }> {
  const x = await world(label);
  const id = await dealt(x, { name: "メールを送る" });
  expect((await use(x.member, id, { use: true })).status).toBe(200);
  return { x, id };
}
const listed = async (who: World["member"], id: string, query = ""): Promise<Run[]> => {
  const r = await runs(who, id, query);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await json(r))["data"] as Run[]) ?? [];
};

beforeAll(async () => {
  f = await startSkills();
  wb = await world("K2021 記録 別の会社");
}, 60_000);

afterAll(async () => {
  await f?.close();
});

describe("K-2021 スキルを使った記録を残す（recordMySkillRun）", () => {
  it("K2021-API-029 使うにしたスキルを、見えるチケットに使ったと残す：201・鍵はちょうど 5・ticket_title はチケットの題名・note は前後の空白を落とした字・行が 1 つ・証跡 skill.used が 1（相手はチケット）・読む口の先頭に同じ行", async () => {
    const { x, id } = await using("K2021 記録");
    const t = await ticket(x, x.member, "みなと工業 商談の後のお礼");
    const r = await record(x.member, id, { ticket_id: t, note: "  承認されて送った  " });
    expect(r.status, await r.clone().text()).toBe(201);
    const d = (await json(r))["data"] as unknown as Run;
    expect(Object.keys(d).sort()).toEqual(RUN_KEYS);
    expect([d.ticket_id, d.ticket_title, d.note]).toEqual([t, "みなと工業 商談の後のお礼", "承認されて送った"]);
    expect(Number.isNaN(Date.parse(d.used_at))).toBe(false);
    expect(await runRows(x.tenantId, id)).toBe(1);
    expect(await audits(x.tenantId, "skill.used", t)).toBe(1);
    expect((await listed(x.member, id))[0]).toEqual(d);
  });

  it("K2021-API-030 使えない状態で残そうとする：本人が使うにしていない → 409 E-SKILL-003／全員に使わせない → 409 E-SKILL-001／ログイン情報が失効した → 409 E-SKILL-002・体は error と code だけ・行も証跡も増えない", async () => {
    const x = await world("K2021 記録 断り");
    const t = await ticket(x, x.member, "断りを見るチケット");
    const notUsing = await dealt(x, { name: "使うにしていない" });
    const stopped = await dealt(x, { name: "後から使わせないにした" });
    expect((await use(x.member, stopped, { use: true })).status).toBe(200);
    expect((await off(x.admin, stopped, { off: true })).status).toBe(200);
    const needs = await dealt(x, { name: "X に投稿する", snapshot: withService("K2021_RUN_LOGIN") });
    const cred = await credential(x, "K2021_RUN_LOGIN");
    expect((await use(x.member, needs, { use: true })).status).toBe(200);
    await f.admin.query("update credentials set revoked_at = now() where id = $1", [cred]);
    for (const [skillId, code] of [
      [notUsing, "E-SKILL-003"],
      [stopped, "E-SKILL-001"],
      [needs, "E-SKILL-002"],
    ] as const) {
      const r = await record(x.member, skillId, { ticket_id: t, note: "使った" });
      expect(r.status, `${code} ${await r.clone().text()}`).toBe(409);
      const j = await json(r);
      expect(Object.keys(j).sort()).toEqual(BARE);
      expect(j["code"]).toBe(code);
      expect(await runRows(x.tenantId, skillId)).toBe(0);
    }
    expect(await audits(x.tenantId, "skill.used")).toBe(0);
  });

  it("K2021-API-031 指す物が今の会社の物でない：配られていないスキル・別の会社のチケット・無いチケット・消したチケットはどれも 404・体は error と code（NOT_FOUND）だけ・行は増えない", async () => {
    const { x, id } = await using("K2021 記録 境");
    const mine = await ticket(x, x.member, "今の会社のチケット");
    const theirs = await ticket(wb, wb.member, "別の会社のチケット");
    const gone = await ticket(x, x.member, "消したチケット");
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [gone]);
    const elsewhere = await dealt(wb, { name: "別の会社にだけ配った" });
    const cases: [string, string][] = [
      [elsewhere, mine],
      [randomUUID(), mine],
      [id, theirs],
      [id, randomUUID()],
      [id, gone],
    ];
    for (const [skillId, ticketId] of cases) {
      const r = await record(x.member, skillId, { ticket_id: ticketId, note: "使った" });
      expect(r.status, `${skillId} ${ticketId} ${await r.clone().text()}`).toBe(404);
      const j = await json(r);
      expect(Object.keys(j).sort()).toEqual(BARE);
      expect(j["code"]).toBe("NOT_FOUND");
    }
    expect(await count("select count(*) as n from member_skill_runs where tenant_id = $1", [x.tenantId])).toBe(0);
    expect(await count("select count(*) as n from member_skill_runs where tenant_id = $1", [wb.tenantId])).toBe(0);
  });

  it("K2021-API-032 入力の形：ticket_id が無い・uuid でない／note が無い・空・空白だけ・201 字・数／知らない欄／:id が uuid でない はどれも 422（details に欄）・行は増えない。note がちょうど 200 字は 201", async () => {
    const { x, id } = await using("K2021 記録 入力");
    const t = await ticket(x, x.member, "入力を見るチケット");
    const bad: [Json, string][] = [
      [{ note: "使った" }, "ticket_id"],
      [{ ticket_id: "abc", note: "使った" }, "ticket_id"],
      [{ ticket_id: t }, "note"],
      [{ ticket_id: t, note: "" }, "note"],
      [{ ticket_id: t, note: "   " }, "note"],
      [{ ticket_id: t, note: "あ".repeat(201) }, "note"],
      [{ ticket_id: t, note: 5 }, "note"],
      [{ ticket_id: t, note: "使った", member_id: x.other.id }, "member_id"],
    ];
    for (const [body, field] of bad) {
      const r = await record(x.member, id, body);
      expect(r.status, `${JSON.stringify(body).slice(0, 80)} ${await r.clone().text()}`).toBe(422);
      expect(fieldsOf(await json(r))).toContain(field);
    }
    const badId = await record(x.member, "not-a-uuid", { ticket_id: t, note: "使った" });
    expect(badId.status).toBe(422);
    expect(fieldsOf(await json(badId))).toContain("id");
    expect(await runRows(x.tenantId, id)).toBe(0);
    const edge = await record(x.member, id, { ticket_id: t, note: "あ".repeat(200) });
    expect(edge.status, await edge.clone().text()).toBe(201);
    expect(await runRows(x.tenantId, id)).toBe(1);
  });

  it("K2021-API-033 ログインなしは 401・閲覧のみの人は 403・ゲストの役の頭は 403（残す口も読む口も）・行は増えない", async () => {
    const { x, id } = await using("K2021 記録 役");
    const t = await ticket(x, x.member, "役を見るチケット");
    const body = { ticket_id: t, note: "使った" };
    expect((await record(null, id, body)).status).toBe(401);
    expect((await runs(null, id)).status).toBe(401);
    const set = await record(x.viewer, id, body);
    expect(set.status, await set.clone().text()).toBe(403);
    expect((await json(set))["code"]).toBe("FORBIDDEN");
    expect((await runs(x.viewer, id)).status).toBe(403);
    const guest = f.as(x.member, "client");
    expect((await call(null, "POST", `/me/skills/${id}/runs`, body, guest)).status).toBe(403);
    expect((await call(null, "GET", `/me/skills/${id}/runs`, undefined, guest)).status).toBe(403);
    expect(await runRows(x.tenantId, id)).toBe(0);
  });

  it("K2021-API-038 証跡を書く所で DB が落ちる：503・E-PAGE-003・使った記録の行が残らない", async () => {
    const { x, id } = await using("K2021 記録 失敗");
    const t = await ticket(x, x.member, "失敗を見るチケット");
    const restore = await breakAudit(x.tenantId, "skill.used");
    try {
      const r = await record(x.member, id, { ticket_id: t, note: "使った" });
      expect(r.status, await r.clone().text()).toBe(503);
      expect((await json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await restore();
    }
    expect(await runRows(x.tenantId, id)).toBe(0);
  });

  it("K2021-API-039 同じチケットに 2 回残す・2 本同時に残す：どれも 201・行は残した数だけ（まとめない）・読む口にも同じ数", async () => {
    const { x, id } = await using("K2021 記録 重ね");
    const t = await ticket(x, x.member, "何度も使うチケット");
    expect((await record(x.member, id, { ticket_id: t, note: "下書きを作った" })).status).toBe(201);
    expect((await record(x.member, id, { ticket_id: t, note: "承認されて送った" })).status).toBe(201);
    const both = await Promise.all([
      record(x.member, id, { ticket_id: t, note: "同時 1" }),
      record(x.member, id, { ticket_id: t, note: "同時 2" }),
    ]);
    expect(both.map((r) => r.status)).toEqual([201, 201]);
    expect(await runRows(x.tenantId, id)).toBe(4);
    expect((await listed(x.member, id)).length).toBe(4);
  });

  it("K2021-API-040 上限 2 で 3 回残す：3 回目が 429・体に retry_after_sec（数）・行は 2 つ", async () => {
    const { x, id } = await using("K2021 記録 上限");
    const t = await ticket(x, x.member, "上限を見るチケット");
    f.limits["recordMySkillRun"] = 2;
    try {
      const got: number[] = [];
      let last: Response | null = null;
      for (const n of [1, 2, 3]) {
        last = await record(x.member, id, { ticket_id: t, note: `使った ${n}` });
        got.push(last.status);
      }
      expect(got).toEqual([201, 201, 429]);
      expect(typeof (await json(last!))["retry_after_sec"]).toBe("number");
    } finally {
      f.limits["recordMySkillRun"] = 100_000;
    }
    expect(await runRows(x.tenantId, id)).toBe(2);
  });
});

describe("K-2021 スキルを最近使ったチケットを読む（listMySkillRuns）", () => {
  it("K2021-API-034 3 回残した後に読む：200・新しい順・どの行も鍵はちょうど 5／limit=1 は一番新しい 1 行だけ／1 回も使っていないスキルは data が []", async () => {
    const { x, id } = await using("K2021 読む");
    const fresh = await dealt(x, { name: "まだ使っていない" });
    const titles = ["1 つ目のチケット", "2 つ目のチケット", "3 つ目のチケット"];
    for (const title of titles) {
      const t = await ticket(x, x.member, title);
      expect((await record(x.member, id, { ticket_id: t, note: `${title}で使った` })).status).toBe(201);
    }
    const all = await listed(x.member, id);
    expect(all.map((r) => r.ticket_title)).toEqual([...titles].reverse());
    for (const r of all) expect(Object.keys(r).sort()).toEqual(RUN_KEYS);
    expect(all.map((r) => Date.parse(r.used_at))).toEqual([...all.map((r) => Date.parse(r.used_at))].sort((a, b) => b - a));
    const top = await listed(x.member, id, "?limit=1");
    expect(top.map((r) => r.ticket_title)).toEqual(["3 つ目のチケット"]);
    expect(await listed(x.member, fresh)).toEqual([]);
  });

  it("K2021-API-035 境：同じ会社のほかの人が残した記録・別の会社で同じスキルに残した記録は出ない／今の会社に配られていないスキルは 404", async () => {
    const xa = await world("K2021 読む 境 A");
    const id = await dealt(xa, { name: "2 人が使う" });
    expect((await use(xa.member, id, { use: true })).status).toBe(200);
    expect((await use(xa.other, id, { use: true })).status).toBe(200);
    const mine = await ticket(xa, xa.member, "自分のチケット");
    const theirs = await ticket(xa, xa.other, "ほかの人のチケット");
    expect((await record(xa.member, id, { ticket_id: mine, note: "自分が使った" })).status).toBe(201);
    expect((await record(xa.other, id, { ticket_id: theirs, note: "ほかの人が使った" })).status).toBe(201);
    expect((await listed(xa.member, id)).map((r) => r.note)).toEqual(["自分が使った"]);
    expect((await listed(xa.other, id)).map((r) => r.note)).toEqual(["ほかの人が使った"]);
    const r = await runs(wb.member, id);
    expect(r.status, await r.clone().text()).toBe(404);
    expect(Object.keys(await json(r)).sort()).toEqual(BARE);
  });

  it("K2021-API-036 残した後にチケットが変わる：題名を直すと新しい題名で出る／チケットを消すとその行は出ない（記録の行は残る）／使わないに戻しても前の記録は出る", async () => {
    const { x, id } = await using("K2021 読む 後から");
    const kept = await ticket(x, x.member, "前の題名");
    const gone = await ticket(x, x.member, "後で消すチケット");
    expect((await record(x.member, id, { ticket_id: kept, note: "残る" })).status).toBe(201);
    expect((await record(x.member, id, { ticket_id: gone, note: "消える" })).status).toBe(201);
    await f.admin.query("update tickets set title = '直した題名' where id = $1", [kept]);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [gone]);
    expect((await use(x.member, id, { use: false })).status).toBe(200);
    const got = await listed(x.member, id);
    expect(got.map((r) => [r.ticket_title, r.note])).toEqual([["直した題名", "残る"]]);
    expect(await runRows(x.tenantId, id)).toBe(2);
  });

  it("K2021-API-037 入力の形：limit が 0・101・数でない字は 422（欄 limit）・:id が uuid でないは 422（欄 id）／limit=100 は 200", async () => {
    const { x, id } = await using("K2021 読む 入力");
    for (const q of ["?limit=0", "?limit=101", "?limit=abc"]) {
      const r = await runs(x.member, id, q);
      expect(r.status, `${q} ${await r.clone().text()}`).toBe(422);
      expect(fieldsOf(await json(r))).toContain("limit");
    }
    const badId = await runs(x.member, "not-a-uuid");
    expect(badId.status).toBe(422);
    expect(fieldsOf(await json(badId))).toContain("id");
    expect((await runs(x.member, id, "?limit=100")).status).toBe(200);
  });
});

describe("K-2021 使った記録の表の守り", () => {
  it("K2021-DB-004 kaname_app の文脈で member_skill_runs に直に insert・update・delete はできない／ほかの人の行は読めない／実行できる関数は app.member_skill_runs と app.member_skill_run_add の 2 つで、どちらも search_path に pg_temp が在る", async () => {
    const x = await world("K2021 記録 行の守り");
    const id = await dealt(x);
    expect((await use(x.member, id, { use: true })).status).toBe(200);
    expect((await use(x.other, id, { use: true })).status).toBe(200);
    const t = await ticket(x, x.member, "行の守りを見るチケット");
    expect((await record(x.member, id, { ticket_id: t, note: "自分が使った" })).status).toBe(201);
    expect((await record(x.other, id, { ticket_id: t, note: "ほかの人が使った" })).status).toBe(201);
    const asMember = <R>(sql: string, args: unknown[]): Promise<R[]> =>
      withTenant(f.pool, ctxOf(x.member), async (cl) => (await cl.query(sql, args)).rows as R[]);
    await expect(
      asMember(
        "insert into member_skill_runs (tenant_id, member_id, distribution_id, ticket_id, note) values ($1, $2, $3, $4, '直に')",
        [x.tenantId, x.member.id, id, t],
      ),
    ).rejects.toThrow();
    await expect(asMember("update member_skill_runs set note = '書き換え' where distribution_id = $1", [id])).rejects.toThrow();
    await expect(asMember("delete from member_skill_runs where distribution_id = $1", [id])).rejects.toThrow();
    const seen = await asMember<{ member_id: string }>(
      "select member_id from member_skill_runs where distribution_id = $1",
      [id],
    );
    expect(seen.map((r) => r.member_id)).toEqual([x.member.id]);
    const fns = (
      await f.admin.query<{ name: string; can: boolean; config: string[] | null }>(
        `select p.proname as name, has_function_privilege('kaname_app', p.oid, 'execute') as can, p.proconfig as config
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'app' and p.proname in ('member_skill_runs', 'member_skill_run_add')
          order by p.proname`,
      )
    ).rows;
    expect(fns.map((r) => [r.name, r.can])).toEqual([
      ["member_skill_run_add", true],
      ["member_skill_runs", true],
    ]);
    for (const r of fns) expect((r.config ?? []).join(" "), r.name).toContain("pg_temp");
  });
});
