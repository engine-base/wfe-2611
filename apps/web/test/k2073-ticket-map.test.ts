// K-2073 の単体の試験（地図の中身を出す純な関数だけ・口もブラウザも使わない）。行 ID は 11_tickets/K-2073.md の表と 1 対 1
import { describe, expect, it } from "vitest";
import { MANY_LINKS, MANY_TICKETS } from "../app/(dev)/dev/mock/v2073-map/many-data";
import { SAMPLE_LINKS, SAMPLE_TICKETS } from "../app/(dev)/dev/mock/v2073-map/sample-data";
import { bandsOf, type BandBy } from "../features/F7/map/map-bands";
import { flowBand, flowGraph, flowOf, nearSteps, sizeOf } from "../features/F7/map/map-flow";
import { CARD, flowLayout, layoutOf, meets, spanOf, type MapLayout } from "../features/F7/map/map-layout";
import {
  buildGraph,
  linkProblem,
  linksFromApi,
  nextStepOf,
  type MapLink,
  type MapTicket,
} from "../features/F7/map/map-model";
import { K_MIN, fitView, startView } from "../features/F7/map/use-map-view";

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

describe("K2073-UN-008 動線の段", () => {
  const stepsOf = (tickets: readonly MapTicket[], links: readonly MapLink[], id: string) =>
    flowOf(buildGraph(tickets, links), id).map(
      (s) => `${s.next ? "次:" : ""}${s.items.map((x) => x.number).join("+")}`,
    );

  it("K2073-UN-008 前から後ろまでを段に分け、先の物は必ず上の段に来る。終わっていない最初の段が「次に動かす段」", () => {
    expect(stepsOf(SAMPLE_TICKETS, SAMPLE_LINKS, "YS-32")).toEqual([
      "YS-61",
      "YS-11",
      "YS-12",
      "次:YS-13+YS-31",
      "YS-32",
      "YS-23+YS-33+YS-34+YS-37",
      "YS-38",
    ]);
    const graph = buildGraph(SAMPLE_TICKETS, SAMPLE_LINKS);
    for (const id of graph.nodes.keys()) {
      const steps = flowOf(graph, id);
      const at = new Map(steps.flatMap((s, i) => s.items.map((x) => [x.id, i] as const)));
      const back = [...at].flatMap(([x, i]) =>
        (graph.nodes.get(x)?.waits ?? []).filter((w) => (at.get(w.id) ?? -1) >= i).map((w) => `${w.id}→${x}`),
      );
      expect(back, id).toEqual([]);
    }
  });

  it("K2073-UN-008 つながりが無ければ自分だけ・地図の外の物も段に入る・輪が在っても止まる", () => {
    expect(stepsOf(SAMPLE_TICKETS, SAMPLE_LINKS, "YS-25")).toEqual(["次:YS-25"]);
    expect(stepsOf(SAMPLE_TICKETS, SAMPLE_LINKS, "YS-51")).toEqual(["次:KR-12", "YS-51", "YS-53", "YS-60"]);
    const ring = [follows("A", "B"), follows("B", "C"), follows("C", "A")];
    expect(
      stepsOf([ticket("A"), ticket("B"), ticket("C")], ring, "A")
        .join("+")
        .match(/[ABC]/g)
        ?.sort(),
    ).toEqual(["A", "B", "C"]);
  });

  it("K2073-UN-008 長い動線は自分に近い段だけを先に出す", () => {
    const ids = Array.from({ length: 30 }, (_, i) => `N-${i + 1}`);
    const links = ids.slice(1).map((id, i) => follows(ids[i] ?? "", id));
    const steps = flowOf(
      buildGraph(
        ids.map((id) => ticket(id)),
        links,
      ),
      "N-15",
    );
    const { from, to } = nearSteps(steps, 14);
    expect(sizeOf(steps.slice(from, to + 1))).toBe(14);
    expect(from).toBeLessThan(14);
    expect(to).toBeGreaterThan(14);
  });

  it("K2073-UN-008 動線だけの地図：動線の箱だけが左から並び、親に付いた線も切れず、箱と線が重ならない", () => {
    const graph = buildGraph(SAMPLE_TICKETS, SAMPLE_LINKS);
    for (const id of graph.nodes.keys()) {
      const only = flowGraph(graph, flowOf(graph, id));
      const layout = layoutOf(only, [flowBand(only, "動線")], true);
      expect([...layout.placed.keys()].sort(), id).toEqual([...only.nodes.keys()].sort());
      expect(layout.bands, id).toEqual([]);
      expect(through(layout), id).toEqual([]);
      expect(stacked(layout), id).toEqual([]);
      const size = { w: 840, h: 480 };
      const view = fitView(size, layout);
      expect(view.x, id).toBeGreaterThanOrEqual(0);
      expect(view.x + layout.w * view.k, id).toBeLessThanOrEqual(size.w);
      expect(view.y + layout.h * view.k, id).toBeLessThanOrEqual(size.h);
    }
    // 引かないと収まらない長い道は、引き具合を替えずに箱だけを高くする。短い道は替えない
    const shown = (id: string) => {
      const only = flowGraph(graph, flowOf(graph, id));
      const bands = [flowBand(only, "動線")];
      return { plain: layoutOf(only, bands, true), flow: flowLayout(only, bands) };
    };
    const size = { w: 840, h: 480 };
    const long = shown("YS-32");
    expect(long.flow.cardH).toBeGreaterThan(CARD.h);
    expect(through(long.flow)).toEqual([]);
    expect(stacked(long.flow)).toEqual([]);
    expect(fitView(size, long.flow).k).toBeCloseTo(fitView(size, long.plain).k, 1);
    expect(shown("YS-26").flow.cardH).toBe(CARD.h);
    const child = flowGraph(graph, flowOf(graph, "YS-41"));
    expect(child.links.filter((l) => l.from_ticket_id === "YS-41").map((l) => l.to_ticket_id)).toEqual([
      "YS-20",
      "YS-30",
    ]);
  });
});

it("K2073-UN-009 見出しどうしの線は、左の端から出て左の余白の筋を通り、相手の左の端に入る。線ごとに筋が分かれ、重ならない", () => {
  const heads = Array.from({ length: 11 }, (_, p) => follows(`MN-${p * 100 + 100}`, `MN-${p * 100 + 200}`));
  const far = [follows("MN-100", "MN-500"), follows("MN-200", "MN-1200"), follows("MN-300", "MN-900")];
  for (const [tickets, links] of [
    [SAMPLE_TICKETS, SAMPLE_LINKS],
    [MANY_TICKETS, [...MANY_LINKS, ...heads, ...far]],
  ] as const) {
    const graph = buildGraph(tickets, links);
    const layout = layoutOf(graph, bandsOf(graph, "parent", new Set(graph.nodes.keys())));
    const isHead = (id: string): boolean => layout.placed.get(id)?.kind !== "card";
    const between = links.filter((l) => layout.routes.has(l.id) && isHead(l.from_ticket_id) && isHead(l.to_ticket_id));
    expect(between.length).toBeGreaterThan(1);
    for (const l of between) {
      const points = layout.routes.get(l.id) ?? [];
      const left = layout.placed.get(l.to_ticket_id)?.x ?? 0;
      expect([points[0]?.x, points.at(-1)?.x], l.id).toEqual([left, left]);
      expect(Math.max(...points.slice(1, -1).map((p) => p.x)), l.id).toBeLessThan(left);
      expect(Math.min(...points.map((p) => p.x)), l.id).toBeGreaterThan(0);
    }
    expect(through(layout)).toEqual([]);
    expect(stacked(layout)).toEqual([]);
  }
});

describe("K2073-UN-010 矢印の出どころ", () => {
  const guess = (before: string, after: string): MapLink => ({ ...follows(before, after), source: "guess" });

  it("K2073-UN-010 推測の矢印だけなら「始められる」のまま。次にやる事で確かめを促し、はっきりした矢印なら待つ", () => {
    const tickets = [ticket("A"), ticket("B"), ticket("C")];
    const maybe = buildGraph(tickets, [guess("A", "C"), guess("B", "C")]).nodes.get("C");
    expect([maybe?.state, maybe?.open, maybe?.waits.length]).toEqual(["ready", 0, 2]);
    expect(maybe ? nextStepOf(maybe) : "").toContain("A など 2 件が先と読めます");
    const sure = buildGraph(tickets, [guess("A", "C"), { ...follows("B", "C"), source: "text" }]).nodes.get("C");
    expect([sure?.state, sure?.open]).toEqual(["waiting", 1]);
    expect(sure ? nextStepOf(sure) : "").toContain("先に B");
  });

  it("K2073-UN-010 同じ相手に推測とはっきりした矢印が在れば、はっきりした方で決める", () => {
    const family = [ticket("A"), ticket("P"), ticket("K", "todo", "P")];
    const graph = buildGraph(family, [guess("A", "K"), { ...follows("A", "P"), source: "text" }]);
    expect(graph.nodes.get("K")?.waits.map((w) => w.guess)).toEqual([false]);
    expect(graph.nodes.get("K")?.state).toBe("waiting");
  });

  it("K2073-UN-010 見本の矢印は全部、あとか先のチケットの一文を持ち、推測には訳が付く。動線だけの地図は遠回りで分かる推測を引かない", () => {
    for (const l of [...SAMPLE_LINKS, ...MANY_LINKS]) {
      expect(l.basis?.quote, l.id).toBeTruthy();
      expect([l.from_ticket_id, l.to_ticket_id], l.id).toContain(l.basis?.number);
      expect(l.source === "guess", l.id).toBe(l.basis?.why !== undefined);
    }
    const graph = buildGraph(
      [ticket("A"), ticket("B"), ticket("C")],
      [follows("A", "B"), follows("B", "C"), guess("A", "C")],
    );
    expect(flowGraph(graph, flowOf(graph, "B")).links.map((l) => l.id)).toEqual(["A>B", "B>C"]);
  });
});

it("K2073-UN-011 全体を見る時も、題名の消える大きさまでは引かない。入り切らない地図は左上から出す", () => {
  const view = fitView({ w: 1200, h: 600 }, { w: 9000, h: 9000 });
  expect(view).toEqual({ x: 16, y: 16, k: K_MIN });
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
