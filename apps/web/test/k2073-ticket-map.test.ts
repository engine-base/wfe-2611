// K-2073 の単体の試験（地図の中身を出す純な関数だけ・口もブラウザも使わない）。行 ID は 11_tickets/K-2073.md の表と 1 対 1
import { describe, expect, it } from "vitest";
import { MANY_LINKS, MANY_TICKETS } from "../app/(dev)/dev/mock/v2073-map/many-data";
import { SAMPLE_LINKS, SAMPLE_TICKETS } from "../app/(dev)/dev/mock/v2073-map/sample-data";
import { bandsOf, type BandBy } from "../features/F7/map/map-bands";
import { layoutOf, meets, spanOf, type MapLayout } from "../features/F7/map/map-layout";
import { buildGraph, linkProblem, linksFromApi, type MapLink, type MapTicket } from "../features/F7/map/map-model";
import { startView } from "../features/F7/map/use-map-view";

const ticket = (id: string, stage = "todo", parent: string | null = null): MapTicket => ({
  id,
  number: id,
  title: `${id} の題`,
  stage: { id: `s-${stage}`, name: stage, key: stage },
  due_on: null,
  overdue: false,
  parent_ticket_id: parent,
});
const follows = (before: string, after: string): MapLink => ({
  id: `${before}>${after}`,
  kind: "follows",
  from_ticket_id: after,
  to_ticket_id: before,
});
const stateOf = (tickets: MapTicket[], links: MapLink[], id: string) => buildGraph(tickets, links).nodes.get(id)?.state;

describe("印", () => {
  it("K2073-UN-001 先にやる物が 1 つでも残っていれば待っている・全部終われば始められる", () => {
    const links = [follows("A", "C"), follows("B", "C")];
    expect(stateOf([ticket("A", "done"), ticket("B", "doing"), ticket("C")], links, "C")).toBe("waiting");
    expect(stateOf([ticket("A", "done"), ticket("B", "done"), ticket("C")], links, "C")).toBe("ready");
    expect(stateOf([ticket("A", "done"), ticket("B", "done"), ticket("C", "doing")], links, "C")).toBe("doing");
    expect(stateOf([ticket("C", "done")], [], "C")).toBe("done");
  });

  it("K2073-UN-002 親の待つ物は子にも当てる・地図に無い先は終わったと見なさない・保留と承認待ちと、下がどれも待つ親は待っている", () => {
    const family = [ticket("A"), ticket("P"), ticket("K", "todo", "P")];
    expect(stateOf(family, [follows("A", "P")], "K")).toBe("waiting");
    const graph = buildGraph(family, [follows("A", "P")]);
    expect(graph.nodes.get("K")?.waits.map((w) => w.via)).toEqual(["P"]);
    expect(stateOf([ticket("C")], [follows("見えない", "C")], "C")).toBe("waiting");
    expect(stateOf([ticket("C", "hold")], [], "C")).toBe("waiting");
    expect(stateOf([ticket("C", "awaiting_approval")], [], "C")).toBe("waiting");
    expect(stateOf(family, [follows("A", "K")], "P")).toBe("waiting");
  });
});

it("K2073-UN-003 自分・同じ線・輪・親と子はつなげない", () => {
  const graph = buildGraph(
    [ticket("A"), ticket("B"), ticket("C"), ticket("K", "todo", "A")],
    [follows("A", "B"), follows("B", "C")],
  );
  expect(linkProblem(graph, "A", "A")).toBe("same");
  expect(linkProblem(graph, "A", "B")).toBe("duplicate");
  expect(linkProblem(graph, "C", "A")).toBe("cycle");
  expect(linkProblem(graph, "A", "K")).toBe("family");
  expect(linkProblem(graph, "K", "A")).toBe("family");
  expect(linkProblem(graph, "A", "C")).toBeNull();
});

describe("K2073-UN-004 並び", () => {
  const cases = [
    ["見本", SAMPLE_TICKETS, SAMPLE_LINKS],
    ["300 件", MANY_TICKETS, MANY_LINKS],
  ] as const;
  const ways: readonly BandBy[] = ["parent", "milestone", "stage", "assignee"];
  it.each(cases.flatMap(([name, t, l]) => ways.map((by) => [name, by, t, l] as const)))(
    "K2073-UN-004 %s・%s：全部が 1 回ずつ出て、箱は重ならず、あとの箱は先の箱より右に在る",
    (_name, by, tickets, links) => {
      const graph = buildGraph(tickets, links);
      const layout = layoutOf(graph, bandsOf(graph, by, new Set(graph.nodes.keys())));
      expect([...layout.placed.keys()].sort()).toEqual(tickets.map((t) => t.id).sort());
      const all = [...layout.placed.values()];
      const hits = all.flatMap((a, i) =>
        all
          .slice(i + 1)
          .filter((b) => meets(a, b))
          .map((b) => `${a.id}×${b.id}`),
      );
      expect(hits).toEqual([]);
      const back = links.filter((l) => {
        const before = layout.placed.get(l.to_ticket_id);
        const after = layout.placed.get(l.from_ticket_id);
        return before?.kind === "card" && after?.kind === "card" && after.x <= before.x;
      });
      expect(back).toEqual([]);
    },
  );
});

/** 線の 1 区間ずつ */
const partsOf = (layout: MapLayout) =>
  [...layout.routes].flatMap(([id, points]) =>
    points.slice(1).map((p, i) => {
      const r = spanOf([points[i] ?? p, p]);
      return { id, ...r, flat: r.h === 0 };
    }),
  );
/** 線が箱か見出しの中を通る所 */
const through = (layout: MapLayout): string[] => {
  const boxes = [...layout.placed.values(), ...layout.bands.map((b) => ({ id: `見出し ${b.band.key}`, ...b.head }))];
  return partsOf(layout).flatMap((s) => boxes.filter((b) => meets(s, b)).map((b) => `${s.id}×${b.id}`));
};
/** 別の線どうしが同じ所に重なって、1 本に見える所 */
const stacked = (layout: MapLayout): string[] => {
  const parts = partsOf(layout);
  return parts.flatMap((a, i) =>
    parts.slice(i + 1).flatMap((b) => {
      if (a.id === b.id || a.flat !== b.flat) return [];
      const apart = a.flat ? Math.abs(a.y - b.y) : Math.abs(a.x - b.x);
      const shared = a.flat
        ? Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
        : Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      return apart < 1 && shared > 0.5 ? [`${a.id}＝${b.id}`] : [];
    }),
  );
};

describe("K2073-UN-006 線の道", () => {
  // 300 件の見本は 1 列の並びだけなので、帯をまたぐ線を 100 本足した形でも見る
  const across = Array.from({ length: 100 }, (_, i) => {
    const p = i % 11;
    const q = p + 1 + ((i * 5) % (11 - p));
    return follows(`MN-${p * 100 + 101 + ((i * 7) % 24)}`, `MN-${q * 100 + 101 + ((i * 13) % 24)}`);
  });
  const cases = [
    ["見本", SAMPLE_TICKETS, SAMPLE_LINKS],
    ["300 件", MANY_TICKETS, MANY_LINKS],
    ["300 件と帯をまたぐ線", MANY_TICKETS, [...MANY_LINKS, ...across]],
  ] as const;
  const ways: readonly BandBy[] = ["parent", "milestone", "stage", "assignee"];
  it.each(cases.flatMap(([name, t, l]) => ways.map((by) => [name, by, t, l] as const)))(
    "K2073-UN-006 %s・%s：線は全部引かれ、箱と見出しの中を通らず、別の線と重ならない",
    (_name, by, tickets, links) => {
      const graph = buildGraph(tickets, links);
      const layout = layoutOf(graph, bandsOf(graph, by, new Set(graph.nodes.keys())));
      const both = links.filter((l) => layout.placed.has(l.from_ticket_id) && layout.placed.has(l.to_ticket_id));
      expect([...layout.routes.keys()].sort()).toEqual(both.map((l) => l.id).sort());
      expect(through(layout)).toEqual([]);
      expect(stacked(layout)).toEqual([]);
    },
  );
});

it("K2073-UN-007 開いた時は実寸で左上から。始められる・進めている箱が見えなければ、いちばん近い物が見える所から", () => {
  const size = { w: 1200, h: 600 };
  const card = (x: number, y: number) => ({ x, y, w: 216, h: 92 });
  expect(startView(size, [])).toEqual({ x: 16, y: 16, k: 1 });
  expect(startView(size, [card(300, 20), card(300, 3000)])).toEqual({ x: 16, y: 16, k: 1 });
  const moved = startView(size, [card(2000, 20), card(300, 3000), card(300, 1000)]);
  expect([moved.x, moved.k]).toEqual([16, 1]);
  expect(1000 + 92 + moved.y).toBeLessThanOrEqual(size.h);
  expect(1000 + moved.y).toBeGreaterThanOrEqual(0);
});

it("K2073-UN-005 今ある口の答えを、先と後に直す（after＝このチケットがあと・before＝相手があと）", () => {
  const other = (id: string | null, key: string) => ({
    id,
    number: `N-${id}`,
    title: null,
    stage: { id: "s", name: key, key },
    scope: null,
    visible: id !== null,
  });
  const links = linksFromApi("ME", [
    { id: "1", kind: "follows", side: "after", other: other("A", "done"), can_remove: true },
    { id: "2", kind: "follows", side: "before", other: other("B", "todo"), can_remove: true },
    { id: "3", kind: "related", side: null, other: other("C", "todo"), can_remove: true },
  ]);
  expect(links.map((l) => [l.to_ticket_id, l.from_ticket_id, l.outside?.done])).toEqual([
    ["A", "ME", true],
    ["ME", "B", false],
  ]);
});
