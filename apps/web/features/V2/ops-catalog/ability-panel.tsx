"use client";
// 運営：配るもの の「スキル」のタブの中身（K-2011）。見た目だけ（いまの条件は props・絞る／まとめる計算は ability-filter.ts・口は呼ばない）。
//   頭の 1 行 → 押す物（タグを管理する・タグごとにまとめる切り替え）→ 絞り込み（状態・タグ の札／探す欄）→ 表（列にタグ）→ 下の注。
//   絞り込みの部品は、フック・テンプレの一覧と同じ filter-list.tsx。タグごとにまとめると、タグの区切りごとに同じ表が並ぶ
import { Tags } from "lucide-react";
import { Button, Callout, ColorFace, Empty } from "@/components/k";
import { Switch } from "@/components/k/switch";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { ABILITY_STATE, abilityColumns, abilityText } from "./abilities";
import type { AbilityActs, AbilityState, CatalogAbility, PlanName } from "./abilities";
import { ABILITY_FILTER_NONE, TAG_NONE, abilityFilterOn, filterAbilities, groupAbilities } from "./ability-filter";
import type { AbilityFilter } from "./ability-filter";
import { FilterList, type FilterGroup } from "./filter-list";
import { FILTER_ALL } from "./hook-filter";
import { goalTagName, tagLook, type CatalogTag } from "./tags";

export interface AbilityPanelProps {
  abilities: readonly CatalogAbility[];
  /** 配るプランの並びと名前 */
  plans: readonly PlanName[];
  /** タグのマスター（並びの順） */
  tags: readonly CatalogTag[];
  filter: AbilityFilter;
  onFilter?: ((next: AbilityFilter) => void) | undefined;
  /** 「タグを管理する」の小窓を開く */
  onTagManage?: (() => void) | undefined;
  acts: AbilityActs;
}

const STATES: readonly AbilityState[] = ["live", "broken", "draft", "stopped"];
const NO_TAG = "タグなし";

/** 絞り込みの札の組（状態・タグ）。札の数は、ほかの条件を今のままにしてその札に替えた時に残る行の数 */
function groups(p: AbilityPanelProps, count: (part: Partial<AbilityFilter>) => number): FilterGroup[] {
  const none = count({ tag: TAG_NONE });
  return [
    {
      key: "state",
      label: "状態",
      value: p.filter.state,
      all: count({ state: FILTER_ALL }),
      options: STATES.map((s) => ({ value: s, label: ABILITY_STATE[s].label, count: count({ state: s }) })),
    },
    {
      key: "tag",
      label: "タグ",
      value: p.filter.tag,
      all: count({ tag: FILTER_ALL }),
      options: [
        ...p.tags.map((t) => ({ value: t.id, label: t.name, count: count({ tag: t.id }) })),
        ...(none > 0 || p.filter.tag === TAG_NONE ? [{ value: TAG_NONE, label: NO_TAG, count: none }] : []),
      ],
    },
  ];
}

export function AbilityPanel(p: AbilityPanelProps) {
  const goal = goalTagName(p.tags);
  if (p.abilities.length === 0) {
    return (
      <Empty title="まだ配るスキルがありません">
        作って配ると、選んだプランのワークスペースの人が、自分のAIで使えるようになります。
      </Empty>
    );
  }
  const f = p.filter;
  const text = (a: CatalogAbility): string => abilityText(a, p.tags);
  const rowsOf = (cond: AbilityFilter): CatalogAbility[] => filterAbilities(p.abilities, cond, text);
  const shown = rowsOf(f);
  return (
    <Stack>
      <Note>
        {`自分のAIが、チケットに対して実行できる事です（チケットを作る・メールを送る など）。運営が作って配り、ワークスペースの人が自分のAIで使います。中身を直せるのは運営だけです。タグ「${goal}」が付いたスキルは、目標の立て方の型です（業種ごとの工程・数・ふりかえりの観点）。チケットは実行せず、ワークスペースの人が目標を組む時に自分のAIが読みます。`}
      </Note>
      <Inline>
        <Button size="sm" variant="outlined" icon={<Tags size={14} />} onClick={p.onTagManage}>
          タグを管理する
        </Button>
        <Switch
          checked={f.grouped}
          label="タグごとにまとめる"
          text={{ on: "タグごとにまとめている", off: "タグごとにまとめる" }}
          onToggle={() => p.onFilter?.({ ...f, grouped: !f.grouped })}
        />
      </Inline>
      <FilterList
        caption="運営が配るスキル"
        name="abilities"
        columns={abilityColumns(p.acts, p.plans, p.tags)}
        rows={shown}
        rowKey={(r) => r.id}
        total={p.abilities.length}
        groups={groups(p, (part) => rowsOf({ ...f, ...part }).length)}
        find="スキルの名前・すること・タグ・要るログイン情報で探す"
        query={f.q}
        narrowed={abilityFilterOn(f)}
        onPick={(key, value) => p.onFilter?.(key === "state" ? { ...f, state: value } : { ...f, tag: value })}
        onQuery={(q) => p.onFilter?.({ ...f, q })}
        onReset={() => p.onFilter?.({ ...ABILITY_FILTER_NONE, grouped: f.grouped })}
        {...(f.grouped
          ? {
              sections: groupAbilities(shown, p.tags, f.tag).map((g) => ({
                key: g.key,
                label: g.tag?.name ?? NO_TAG,
                head: (
                  <Inline>
                    {g.tag ? <ColorFace look={tagLook(g.tag)} /> : <Note>{NO_TAG}</Note>}
                    <Note>{`${g.rows.length} 個`}</Note>
                  </Inline>
                ),
                rows: g.rows,
              })),
              note: (
                <Note>タグごとにまとめています。タグを 2 つ以上持つスキルは、付いているタグそれぞれの所に出ます。</Note>
              ),
            }
          : {})}
      />
      <Callout>
        外に出るスキル（メールを送る・請求書を作る・X に投稿する
        など）は、実行の前に人の承認を挟みます。外に出ないスキル（チケットを作る・台帳に入れる
        など）は、承認なしで実行できます。
      </Callout>
      <Callout>
        {`ワークスペースの目標の画面には「どのスキルで組んだか」が出ます。タグ「${goal}」のスキルを直しても、ワークスペースの目標は版を上げるまで変わりません。`}
      </Callout>
    </Stack>
  );
}
