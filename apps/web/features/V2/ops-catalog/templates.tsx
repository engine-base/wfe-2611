"use client";
// 運営：配るもの の「テンプレ」のタブ（K-2011）。見た目だけ（値といまの条件は props・口は呼ばない）
//   一覧：テンプレ・形式・使っているスキル・版・配るプラン・使っているワークスペース。
//   「使っているスキル」は決める所ではなく結果（スキルの「使えるテンプレ」で選ばれたスキルの名前。無ければ「—」）。配るプランと形式の札を重ねて絞れる（絞る計算は template.ts）。
//   行の名前か「中身」を押すと、そのテンプレの実物の見た目が小窓に開く（template-detail.tsx）。そこから「直す」「版を出す」
import { Eye } from "lucide-react";
import { Badge, Button, Empty } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { RowTitle } from "@/features/V2/list-table";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { planLabel, type PlanName } from "./abilities";
import { FilterList, type FilterGroup } from "./filter-list";
import { FILTER_ALL } from "./hook-filter";
import { TEMPLATE_FILTER_NONE, TEMPLATE_FORMAT, TEMPLATE_FORMAT_ORDER, draftOf, filterTemplates } from "./template";
import { NO_SKILL, currentOf, templateFilterOn, templateVersionText, usedBy } from "./template";
import { type CatalogTemplate, type TemplateFilter } from "./template";

export interface TemplatePanelProps {
  templates: readonly CatalogTemplate[];
  /** スキル（「使っているスキル」の列を、スキルの側の「使えるテンプレ」から作る） */
  skills: readonly { name: string; templates: readonly string[] }[];
  /** 配るプランの並びと名前 */
  plans: readonly PlanName[];
  filter: TemplateFilter;
  onFilter?: ((next: TemplateFilter) => void) | undefined;
  /** 行を押した時（中身の小窓を開く） */
  onOpen?: ((id: string) => void) | undefined;
}

const LEAD =
  "スキルが作る物の書式です（請求書の並び・メールの文の形 など）。書類・メールの文・表・スライド・PDF などの形式で作れます。運営が配り、スキルが実行の時に読みます。どのスキルで使えるかは、スキルの中身の「使えるテンプレ」で選びます（ここの「使っているスキル」は、その結果です）。ワークスペースは写して自分用に直せます。決めるのは「どんな形で作るか」だけで、いつ・何の仕事をするかは持ちません。";

/** そのテンプレを使っているスキルの名前 */
const usedOf = (p: TemplatePanelProps) => (t: CatalogTemplate) => usedBy(t.id, p.skills);

function columns(p: TemplatePanelProps): RespColumn<CatalogTemplate>[] {
  return [
    {
      key: "name",
      header: "テンプレ",
      card: "title",
      cell: (r) => <RowTitle onPick={() => p.onOpen?.(r.id)}>{r.name}</RowTitle>,
    },
    { key: "format", header: "形式", nowrap: true, cell: (r) => <Badge>{TEMPLATE_FORMAT[r.format].label}</Badge> },
    { key: "used", header: "使っているスキル", cell: (r) => usedBy(r.id, p.skills).join("・") || NO_SKILL },
    {
      key: "version",
      header: "版",
      nowrap: true,
      cell: (r) => {
        const draft = draftOf(r);
        return (draft && currentOf(r)) || r.stopped ? (
          <Inline>
            {templateVersionText(r)}
            {draft && currentOf(r) ? <Badge tone="neutral">{`${draft.v} の下書き`}</Badge> : null}
            {r.stopped ? <Badge tone="danger">止めた</Badge> : null}
          </Inline>
        ) : (
          templateVersionText(r)
        );
      },
    },
    {
      key: "plans",
      header: "配るプラン",
      nowrap: true,
      cell: (r) => r.plans.map((k) => planLabel(p.plans, k)).join("・"),
    },
    { key: "using", header: "使っているワークスペース", num: true, cell: (r) => r.using },
    {
      key: "act",
      header: "操作",
      card: "action",
      cell: (r) => (
        <Button
          size="sm"
          variant="outlined"
          icon={<Eye size={14} />}
          aria-label={`${r.name} の中身を見る`}
          onClick={() => p.onOpen?.(r.id)}
        >
          中身
        </Button>
      ),
    },
  ];
}

/** 絞り込みの札の組（配るプラン・形式）。形式の札は、いまの一覧に在る形式だけを出す */
function groups(p: TemplatePanelProps): FilterGroup[] {
  const f = p.filter;
  const count = (part: Partial<TemplateFilter>): number =>
    filterTemplates(p.templates, { ...f, ...part }, usedOf(p)).length;
  return [
    {
      key: "plan",
      label: "配るプラン",
      value: f.plan,
      all: count({ plan: FILTER_ALL }),
      options: p.plans.map((d) => ({ value: d.key, label: d.name, count: count({ plan: d.key }) })),
    },
    {
      key: "format",
      label: "形式",
      value: f.format,
      all: count({ format: FILTER_ALL }),
      options: TEMPLATE_FORMAT_ORDER.filter((k) => p.templates.some((t) => t.format === k)).map((k) => ({
        value: k,
        label: TEMPLATE_FORMAT[k].label,
        count: count({ format: k }),
      })),
    },
  ];
}

export function TemplatePanel(p: TemplatePanelProps) {
  if (p.templates.length === 0) return <Empty title="まだ配るテンプレがありません">{LEAD}</Empty>;
  const f = p.filter;
  return (
    <Stack>
      <Note>{LEAD}</Note>
      <FilterList
        caption="運営が配るテンプレ"
        name="templates"
        columns={columns(p)}
        rows={filterTemplates(p.templates, f, usedOf(p))}
        rowKey={(r) => r.id}
        total={p.templates.length}
        groups={groups(p)}
        find="テンプレ・形式・使っているスキルで探す"
        query={f.q}
        narrowed={templateFilterOn(f)}
        onPick={(key, value) => p.onFilter?.(key === "plan" ? { ...f, plan: value } : { ...f, format: value })}
        onQuery={(q) => p.onFilter?.({ ...f, q })}
        onReset={() => p.onFilter?.(TEMPLATE_FILTER_NONE)}
      />
    </Stack>
  );
}
