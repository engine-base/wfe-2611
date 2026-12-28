// K-2057 メンバーの 1 人の使った量（getMember の clone.usage）の口の試験（本物の DB・本物の行の守り・土台 admin.harness.ts）。
//   行 ID（K2057-API-02x）は 11_tickets/K-2057.md の表と 1 対 1。値の読み方は自分の設定の口 getMyUsage（K-1960）と同じ。
//   clone.usage は { five_hour, week }（それぞれ { percent, resets_at, observed_at }）。値がまだ 1 つも無い人は鍵ごと無い
import { describe, expect, it } from "vitest";
import { setupAdmin, type Person } from "./admin.harness.js";

const h = setupAdmin();
const EMPTY = { percent: null, resets_at: null, observed_at: null };

/** PC が届けた窓の行を入れる（K-1960 の試験と同じ列）。届けの関数 app.bridge_progress と同じく、生きた行は人と窓ごとに 1 つで、次の届けは同じ行を書き替える */
async function snap(
  p: { tenantId: string; id: string },
  window: string,
  utilization: number,
  o: { resetsInMin?: number; observedMinAgo?: number; deleted?: boolean } = {},
) {
  const resets = new Date(Date.now() + (o.resetsInMin ?? 120) * 60_000);
  const observed = new Date(Date.now() - (o.observedMinAgo ?? 1) * 60_000);
  await h.f.admin.query(
    `insert into agent_usage_snapshots (tenant_id, member_id, window_id, utilization, resets_at, observed_at, created_by, deleted_at)
     values ($1, $2, $3, $4, $5, $6, $2, $7)
     on conflict (member_id, window_id) where deleted_at is null do update set
       utilization = excluded.utilization, resets_at = excluded.resets_at, observed_at = excluded.observed_at`,
    [p.tenantId, p.id, window, utilization, resets, observed, o.deleted ? new Date() : null],
  );
  return { resets: resets.toISOString(), observed: observed.toISOString() };
}
const read = async (p: Person, id: string): Promise<Record<string, unknown>> => {
  const r = await h.call(p, "GET", `/members/${id}`);
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await h.json(r)).data as { clone: Record<string, unknown> }).clone;
};

describe("K-2057 メンバーの 1 人の使った量（getMember）", () => {
  it("K2057-API-020 管理者が開くと、窓ごとのいちばん新しい値が整数の % と、戻る時刻・最後に届いた時つきで返る。古い値も、いつの物かが observed_at で分かる", async () => {
    await h.ready();
    const w = await h.world();
    await snap(w.member, "five_hour", 0.1, { observedMinAgo: 30 });
    const five = await snap(w.member, "five_hour", 0.64, { observedMinAgo: 2 });
    const week = await snap(w.member, "week", 0.41, { observedMinAgo: 60 * 24, resetsInMin: 60 * 24 * 3 });
    const clone = await read(w.admin, w.member.id);
    expect(clone["usage"]).toEqual({
      five_hour: { percent: 64, resets_at: five.resets, observed_at: five.observed },
      week: { percent: 41, resets_at: week.resets, observed_at: week.observed },
    });
  });

  it("K2057-API-021 まだ 1 つも届いていない人・消した行だけの人は usage の鍵が無い。片方の枠だけ届いていれば、もう片方は空の値", async () => {
    await h.ready();
    const w = await h.world();
    expect(await read(w.admin, w.member.id)).not.toHaveProperty("usage");
    await snap(w.member, "week", 0.9, { deleted: true });
    expect(await read(w.admin, w.member.id)).not.toHaveProperty("usage");
    const five = await snap(w.member, "five_hour", 0.2);
    expect((await read(w.admin, w.member.id))["usage"]).toEqual({
      five_hour: { percent: 20, resets_at: five.resets, observed_at: five.observed },
      week: EMPTY,
    });
  });

  it("K2057-API-022 戻る時刻を過ぎた枠は 0% で戻る時刻なし（自分の設定と同じ読み方）。枠を超えた値は 100 を超えた整数のまま", async () => {
    await h.ready();
    const w = await h.world();
    const past = await snap(w.member, "five_hour", 0.97, { resetsInMin: -5 });
    await snap(w.member, "week", 1.2);
    const usage = (await read(w.admin, w.member.id))["usage"] as Record<string, Record<string, unknown>>;
    expect(usage["five_hour"]).toEqual({ percent: 0, resets_at: null, observed_at: past.observed });
    expect(usage["week"]?.["percent"]).toBe(120);
  });

  it("K2057-API-023 守り：管理者でない人は 403、別の会社の人は 404 で、どちらの答えにも使った量は出ない。ほかの人の値・別の会社の値も混ざらない", async () => {
    await h.ready();
    const w = await h.world();
    await snap(w.member, "five_hour", 0.64);
    await snap(w.outsider, "week", 0.8);
    const denied = await h.call(w.mgr, "GET", `/members/${w.member.id}`);
    expect(denied.status).toBe(403);
    expect(await denied.text()).not.toMatch(/usage|percent/);
    const far = await h.call(w.admin, "GET", `/members/${w.outsider.id}`);
    expect(far.status).toBe(404);
    expect(await far.text()).not.toMatch(/usage|percent/);
    expect(await read(w.admin, w.mgr.id)).not.toHaveProperty("usage");
  });

  it("K2057-API-024 同じログインの人が別のワークスペースで届けた値は、ここの管理者には出ない（会社の区切り）。DB の関数も管理者でない人には {} を返す", async () => {
    await h.ready();
    const w = await h.world();
    const login = (
      await h.one<{ a: string }>("select auth_user_id as a from tenant_memberships where member_id = $1", [w.member.id])
    ).a;
    // 2 つ目の会社の人の行はログインを持たず、所属（tenant_memberships.auth_user_id）でつなぐ（K-1960 の試験と同じ）
    const there = await h.f.person(w.other.tenantId, w.other.rootScope, { name: "同じログインの人" });
    await h.f.admin.query(
      "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'active')",
      [w.other.tenantId, there.id, login],
    );
    await snap({ tenantId: w.other.tenantId, id: there.id }, "five_hour", 0.77);
    expect(await read(w.admin, w.member.id)).not.toHaveProperty("usage");
    await snap(w.member, "five_hour", 0.64);
    const [row] = await h.asOwner<{ v: unknown }>(w.mgr, "select app.member_usage($1::uuid) as v", [w.member.id]);
    expect(row?.v).toEqual({});
  });
});
