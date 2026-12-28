// 逆算の案（K-2053・D-035）：上の目標値を変えた時、下の数字をいくつにすると合計が合うか。計算はここ 1 か所（画面と AI は数を作らない）。
//   決まり：
//   - 足す・変換して足す でつないだ下の目標を、今の割合のまま増減する。平均・足さない でつないだ物と、同じ持ち主の月のゴールは変えない
//   - 端数は単位の小数の桁で丸め、合計がちょうど合うように大きい端数から 1 目盛りずつ配る（変換が混じる時は切り上げる）
//   - 今の合計が 0（まだ配っていない）なら案は出さない（割合が無い）
//   - AI の案は「割合」としてだけ使う（合計はいつも上の目標値に合わせる）

export interface CascadeRow {
  id: string;
  parent_id: string | null;
  owner_kind: string;
  owner_scope_id: string | null;
  owner_member_id: string | null;
  target_value: number | null;
  decimals: number;
  rollup_kind: string | null;
  rollup_spec: { factor?: number; note?: string } | null;
  ended_at: string | null;
}
export interface CascadeStep {
  goal_id: string;
  parent_id: string;
  from: number;
  to: number;
}

const factorOf = (r: CascadeRow): number =>
  r.rollup_kind === "sum" ? 1 : r.rollup_kind === "convert" ? Number(r.rollup_spec?.factor ?? 0) : 0;
const sameOwner = (a: CascadeRow, b: CascadeRow): boolean =>
  a.owner_kind === b.owner_kind && a.owner_scope_id === b.owner_scope_id && a.owner_member_id === b.owner_member_id;

/** 合計 total を重みで分ける（step＝1 目盛り）。合計はちょうど total に合う（total が目盛りに乗る時） */
export function splitBy(total: number, weights: readonly number[], step: number): number[] {
  const all = weights.reduce((a, b) => a + b, 0);
  if (all <= 0) return weights.map(() => 0);
  const units = Math.round(total / step);
  const exact = weights.map((w) => (units * w) / all);
  const base = exact.map(Math.floor);
  const rest = units - base.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, f: x - Math.floor(x) })).sort((a, b) => b.f - a.f || a.i - b.i);
  const up = new Set(order.filter((_, n) => n < rest).map((o) => o.i));
  return base.map((b, i) => tidy((b + (up.has(i) ? 1 : 0)) * step, step));
}
/** 2 進の端数（0.30000000000000004）を落とす */
const tidy = (v: number, step: number): number => Number(v.toFixed(Math.max(0, Math.round(-Math.log10(step)))));

export function cascadeOf(
  rows: readonly CascadeRow[],
  rootId: string,
  target: number | null,
  weights: ReadonlyMap<string, number> = new Map(),
): CascadeStep[] {
  if (target === null) return [];
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  const out: CascadeStep[] = [];
  const seen = new Set<string>();
  const visit = (id: string, next: number): void => {
    const at = byId.get(id);
    if (!at || seen.has(id)) return;
    seen.add(id);
    const kids = rows.filter(
      (r) =>
        r.parent_id === id && r.ended_at === null && r.target_value !== null && factorOf(r) > 0 && !sameOwner(r, at),
    );
    const share = kids.map((k) => (weights.get(k.id) ?? Number(k.target_value)) * factorOf(k));
    const now = share.reduce((a, b) => a + b, 0);
    if (now <= 0) return;
    const step = Math.pow(10, -Math.max(0, ...kids.map((k) => k.decimals)));
    const plain = kids.every((k) => k.rollup_kind === "sum");
    const to = plain
      ? splitBy(next, share, step)
      : kids.map((k, i) => {
          const one = Math.pow(10, -k.decimals);
          const raw = ((share[i] ?? 0) * next) / now / factorOf(k);
          return tidy(Math.ceil(raw / one - 1e-9) * one, one);
        });
    kids.forEach((k, i) => {
      const v = to[i] ?? 0;
      if (v !== Number(k.target_value)) out.push({ goal_id: k.id, parent_id: id, from: Number(k.target_value), to: v });
      visit(k.id, v);
    });
  };
  visit(rootId, target);
  return out;
}

/** 根とその下の行（根が先） */
export function subtreeOf<T extends { id: string; parent_id: string | null }>(rows: readonly T[], rootId: string): T[] {
  const ids = new Set([rootId]);
  // 行は親の後に子の順で来る（app.goal_rows）ので 1 回で足りる
  for (const r of rows) if (r.parent_id !== null && ids.has(r.parent_id)) ids.add(r.id);
  return rows.filter((r) => ids.has(r.id));
}
