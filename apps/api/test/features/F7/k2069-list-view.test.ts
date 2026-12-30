// K-2069「グループの一覧の既定の見え方」の口の試験（setScopeListView PUT /scopes/:id/list_view・本物の Postgres・D-220.3）。
//   行 ID（K2069-API-008〜012）は 11_tickets/K-2069.md の表の行と 1 対 1。決めた物は外枠の口（getShell の groups[].list_view）で読み直して確かめる
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupMe, type P } from "../F10/me.harness.js";

const h = setupMe("scope-list-view.ts", { extraHooks: ["shell.ts"] });
const VIEW = { group_by: "stage", density: "tight", sort: "due_on", columns: ["number", "title", "due"] };
const ON = { on: true, ...VIEW };

const put = (p: P, id: string, body: unknown) => h.call(p, "PUT", `/scopes/${id}/list_view`, { body });
interface Group {
  id: string;
  list_view: Record<string, unknown> | null;
  can_set_list_view: boolean;
}
async function groupOf(p: P, id: string): Promise<Group> {
  const r = await h.call(p, "GET", "/shell");
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await h.json(r)).data!["groups"] as Group[]).find((g) => g.id === id)!;
}
const audits = async (tenantId: string) =>
  (
    await h.f.admin.query<{ payload: unknown }>(
      "select payload from audit_events where tenant_id = $1 and action = 'scope.list_view' order by occurred_at",
      [tenantId],
    )
  ).rows.length;

describe("グループの一覧の既定の見え方", () => {
  it("K2069-API-008 マネージャーが決めると、グループの全員の外枠の答えに同じ見え方が出る。ほかのグループ（上のグループも）には出ない。やめると null に戻る。証跡は変わった回だけ残る", async () => {
    await h.ready();
    const w = await h.world();
    const boss = await h.make(w, "jdboss", "受託のマネージャー", { scope: w.jd, groupRole: "manager" });
    expect(await groupOf(boss, w.jd)).toMatchObject({ list_view: null, can_set_list_view: true });
    const r = await put(boss, w.jd, ON);
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await h.json(r)).data).toEqual({ list_view: VIEW });
    expect(await groupOf(w.member, w.jd)).toMatchObject({ list_view: VIEW, can_set_list_view: false });
    expect((await groupOf(w.admin, w.eg)).list_view).toBeNull();
    expect((await put(boss, w.jd, ON)).status).toBe(200); // 同じ物をもう一度：何も変わらない
    expect(await audits(w.tenantId)).toBe(1);
    const off = await put(boss, w.jd, { on: false });
    expect((await h.json(off)).data).toEqual({ list_view: null });
    expect((await groupOf(w.member, w.jd)).list_view).toBeNull();
    expect(await audits(w.tenantId)).toBe(2);
  });

  it("K2069-API-009 マネージャーでない人は 403・何も変わらない。管理者は決められる。下のグループだけのマネージャーは上のグループを決められない", async () => {
    await h.ready();
    const w = await h.world();
    const no = await put(w.member, w.jd, ON);
    expect(no.status).toBe(403);
    expect((await groupOf(w.admin, w.jd)).list_view).toBeNull();
    expect((await put(w.admin, w.jd, ON)).status).toBe(200);
    const boss = await h.make(w, "jdboss", "受託のマネージャー", { scope: w.jd, groupRole: "manager" });
    expect([403, 404]).toContain((await put(boss, w.eg, ON)).status);
    expect((await groupOf(w.admin, w.eg)).list_view).toBeNull();
  });

  it("K2069-API-010 ほかの会社のグループ・無い id は 404 で、相手の会社も変わらない", async () => {
    await h.ready();
    const w = await h.world();
    for (const id of [w.other.eg, randomUUID()]) expect((await put(w.admin, id, ON)).status).toBe(404);
    expect((await groupOf(w.outsider, w.other.eg)).list_view).toBeNull();
  });

  it("K2069-API-011 入口：ログインなしは 401。on が無い・見え方の欄が足りない・決めた言葉の外・知らない欄・uuid でない道は 422 で、何も変わらない", async () => {
    await h.ready();
    const w = await h.world();
    expect((await h.f.req("PUT", `/scopes/${w.jd}/list_view`, { body: ON })).status).toBe(401);
    const bad: unknown[] = [
      {},
      { on: true },
      { ...ON, group_by: "client" },
      { ...ON, density: "compact" },
      { ...ON, sort: "title" },
      { ...ON, columns: ["DROP TABLE"] },
      { ...ON, columns: Array.from({ length: 51 }, () => "title") },
      { ...ON, member_id: w.admin.id },
    ];
    for (const body of bad) expect((await put(w.admin, w.jd, body)).status, JSON.stringify(body)).toBe(422);
    expect((await put(w.admin, "not-a-uuid", ON)).status).toBe(422);
    expect((await groupOf(w.admin, w.jd)).list_view).toBeNull();
  });

  it("K2069-API-012 書く所で DB が落ちたら 503・E-PAGE-003 で、前の見え方のまま", async () => {
    await h.ready();
    const w = await h.world();
    expect((await put(w.admin, w.jd, ON)).status).toBe(200);
    const log = await h.captureLogs(() =>
      h.breakPool(["setScopeListView"], async () => {
        const r = await put(w.admin, w.jd, { on: false });
        expect(r.status).toBe(503);
        expect(JSON.stringify(await h.json(r))).toContain("E-PAGE-003");
      }),
    );
    expect(log).toContain("scope-list-view");
    expect((await groupOf(w.admin, w.jd)).list_view).toEqual(VIEW);
  });
});
