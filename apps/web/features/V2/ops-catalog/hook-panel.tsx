"use client";
// 運営：配るもの の「フック」のタブの中身（K-2011）。見た目だけ（いまの条件は props・絞る計算は hook-filter.ts・口は呼ばない）。
//   頭の 1 行 → 絞り込み（状態・かける先・何をするか の札／探す欄・ワークスペース・スキルの選ぶ欄）→ 表 → 下の注。
//   ワークスペースを選ぶと、その会社で実際に効く物（全部にかかる物も含む）だけが残り、行に「全部にかかる」か「この会社だけ」かの印が出る
import { Callout, Empty } from "@/components/k";
import { Note, Stack } from "@/features/V2/parts";
import { type CatalogAbility } from "./abilities";
import { FilterList, type FilterPick } from "./filter-list";
import { FILTER_ALL, HOOK_FILTER_NONE, filterHooks, hookFilterOn, hookReach } from "./hook-filter";
import { type HookFilter, type HookPlace } from "./hook-filter";
import { hookColumns, hookFilterGroups, hookText, type CatalogHook, type HookActs } from "./hooks";

export interface HookPanelProps {
  hooks: readonly CatalogHook[];
  abilities: readonly CatalogAbility[];
  /** フックをかけられるワークスペース（選ぶ欄の中身） */
  places: readonly HookPlace[];
  filter: HookFilter;
  onFilter?: ((next: HookFilter) => void) | undefined;
  acts: HookActs;
}

const LEAD =
  "仕組みで止める物です。かけるのは運営だけで、ワークスペースの人は外せません。スキルごと・ワークスペースごと・全部 のどれかにかけます。足した物・直した物は下書きになり、版をかけた時から効きます。";
const FOOT =
  "言葉で書いた決まりは、ここには置きません。やり方・決まりの文はワークスペースがナレッジに書き、確実に止める物だけを運営がフックでかけます。止まった時は、チケットの右の詳細に「運営の決まりで止まっています」と訳が出ます。";

/** 札・選ぶ欄の鍵 → 条件のどの欄か */
const FIELD: Readonly<Record<string, "state" | "scope" | "action" | "place" | "skill">> = {
  state: "state",
  scope: "scope",
  action: "action",
  place: "place",
  skill: "skill",
};

export function HookPanel(p: HookPanelProps) {
  if (p.hooks.length === 0) return <Empty title="まだフックをかけていません">{LEAD}</Empty>;
  const f = p.filter;
  const rowsOf = (cond: HookFilter): CatalogHook[] => filterHooks(p.hooks, cond, p.places, p.abilities, hookText);
  const shown = rowsOf(f);
  const place = p.places.find((x) => x.id === f.place);
  const picks: FilterPick[] = [
    {
      key: "place",
      label: "ワークスペース",
      value: f.place,
      all: "すべてのワークスペース",
      options: p.places.map((x) => ({ value: x.id, label: x.name })),
    },
    {
      key: "skill",
      label: "スキル",
      value: f.skill,
      all: "すべてのスキル",
      options: p.abilities.map((a) => ({ value: a.name, label: a.name })),
    },
  ];
  return (
    <Stack>
      <Note>{LEAD}</Note>
      <FilterList
        caption="運営のフック"
        name="hooks"
        columns={hookColumns(p.acts, place ? (r) => hookReach(r, place, p.abilities) : undefined)}
        rows={shown}
        rowKey={(r) => r.id}
        total={p.hooks.length}
        groups={hookFilterGroups(f, (part) => rowsOf({ ...f, ...part }).length)}
        picks={picks}
        find="フックの名前・何をするか・かける先で探す"
        query={f.q}
        narrowed={hookFilterOn(f)}
        onPick={(key, value) => {
          const field = FIELD[key];
          if (field) p.onFilter?.({ ...f, [field]: value });
        }}
        onQuery={(q) => p.onFilter?.({ ...f, q })}
        onReset={() => p.onFilter?.(HOOK_FILTER_NONE)}
        note={
          place && f.place !== FILTER_ALL ? (
            <Note>
              {`${place.name} で実際に効くフックです。全部にかかる物・この会社が使えるスキルにかかる物・この会社だけにかかる物を、印つきで出しています。`}
            </Note>
          ) : null
        }
      />
      <Callout>{FOOT}</Callout>
    </Stack>
  );
}
