"use client";
// 運営：配るもの の、テンプレの 1 件の中身（K-2011）。見た目だけ（値と口は props）。器は item-detail.tsx（本体のチケットの詳細と同じ部品）で、ここはテンプレの中身をその形に直すだけ。
//   上の行：種類・形式の札・下書きの版の札・いまの版 → 題名（テンプレの名前）→ 項目の行（形式・使いみち・版・配るプラン・使っているワークスペースの数）
//   → 本文の所に、選んだ版の実物の見た目（template-preview.tsx）→ 右側（版の履歴：前の版と今の版を切り替える）。
//   題名・使いみち・配るプランは、その場で直せる（次の版の下書きになる）。中身は形式ごとの形を持つので「中身を直す」の小窓（template-form.tsx）で直す。「版を出す」で配る
import { FileText, NotebookPen, Pencil, Upload, Users } from "lucide-react";
import { Badge, Button } from "@/components/k";
import { Chip } from "@/features/F12/ops/ops-parts";
import { BlockRow, PropRow } from "@/features/F4/doc/notion/notion-parts";
import { Facts, type TagData } from "@/features/V2/detail";
import { Note, Stack } from "@/features/V2/parts";
import { type PlanName } from "./abilities";
import type { ItemView } from "./item-detail";
import { EditText, ItemDoc, PlansRow, VersionRow, renameWith } from "./item-fields";
import { TEMPLATE_FORMAT, currentOf, draftOf, templateVersionText, versionLabel } from "./template";
import type { CatalogTemplate, TemplatePatch } from "./template";
import { TemplatePreview } from "./template-preview";

export interface TemplateViewActs {
  /** 配る先に選べるプラン（「プラン」の画面で決めた並びと名前） */
  plans: readonly PlanName[];
  /** いま見ている版（「v3」）。無ければいちばん新しい版 */
  shown?: string | null | undefined;
  /** 題名に受けられない名前の時の文（受けられるなら null） */
  nameError: (name: string) => string | null;
  onVersion?: ((v: string) => void) | undefined;
  /** 題名・使いみち・配るプランをその場で直した */
  onPatch?: ((patch: TemplatePatch) => void) | undefined;
  /** 「中身を直す」の小窓を開く */
  onEdit?: (() => void) | undefined;
  onRelease?: (() => void) | undefined;
}

function Rows({ row, o }: { row: CatalogTemplate; o: TemplateViewActs }) {
  const draft = draftOf(row);
  return (
    <>
      <PropRow icon={FileText} name="形式" propKey="format">
        <Badge>{TEMPLATE_FORMAT[row.format].label}</Badge>
      </PropRow>
      <PropRow icon={NotebookPen} name="使いみち" propKey="use">
        <EditText label="使いみち" value={row.use} onChange={(use) => (use ? o.onPatch?.({ use }) : undefined)} />
      </PropRow>
      <VersionRow version={templateVersionText(row)} pending={draft && currentOf(row) ? draft.v : undefined} />
      <PlansRow name="template-plans" plans={o.plans} value={row.plans} onChange={(plans) => o.onPatch?.({ plans })} />
      <PropRow icon={Users} name="使っているワークスペース" propKey="using">
        {`${row.using} か所`}
      </PropRow>
    </>
  );
}

/** テンプレの行 → 1 件の中身の形 */
export function templateView(row: CatalogTemplate, o: TemplateViewActs): ItemView {
  const version = row.versions.find((v) => v.v === o.shown) ?? row.versions[0];
  const draft = draftOf(row);
  const tags: readonly TagData[] = [
    { label: TEMPLATE_FORMAT[row.format].label, tone: "neutral" },
    ...(draft && currentOf(row) ? [{ label: `${draft.v} の下書き`, tone: "neutral" as const }] : []),
  ];
  const releaseLabel = draft ? (currentOf(row) ? `${draft.v} を配る` : "版を出して配る") : "版を出す";
  return {
    kind: "テンプレ",
    title: row.name,
    tags,
    when: templateVersionText(row),
    rows: <Rows row={row} o={o} />,
    doc: (
      <ItemDoc
        parts={[]}
        after={
          version ? (
            <>
              <BlockRow>
                <h2>{`中身（${versionLabel(row, version)}）`}</h2>
              </BlockRow>
              <Note>{`${version.at} ・ ${version.note}`}</Note>
              <TemplatePreview body={version.body} />
            </>
          ) : null
        }
      />
    ),
    side: [
      {
        key: "history",
        label: "版の履歴",
        body: (
          <Stack gap="sm">
            <div className="k-op-chips" role="group" aria-label="見る版">
              {row.versions.map((v) => (
                <Chip key={v.v} on={v === version} onClick={() => o.onVersion?.(v.v)}>
                  {versionLabel(row, v)}
                </Chip>
              ))}
            </div>
            <Facts items={row.versions.map((v) => ({ k: `${versionLabel(row, v)} ・ ${v.at}`, v: v.note }))} />
          </Stack>
        ),
      },
    ],
    acts: (
      <>
        <Button variant="outlined" size="sm" icon={<Pencil size={14} />} onClick={o.onEdit}>
          中身を直す
        </Button>
        <Button size="sm" icon={<Upload size={14} />} onClick={o.onRelease}>
          {releaseLabel}
        </Button>
      </>
    ),
    onTitle: renameWith(row.name, o.nameError, (name) => o.onPatch?.({ name })),
  };
}
