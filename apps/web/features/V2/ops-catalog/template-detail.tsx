"use client";
// 運営：配るもの の、テンプレの 1 行を開いた中身の小窓（K-2011）。見た目だけ（値と口は props）。
//   上から：形式・使いみち・版・配るプラン・使っているワークスペース → 版を選ぶ札（前の版と今の版を切り替える）→ 選んだ版の実物の見た目（template-preview.tsx）。
//   押す物は下（閉じる・直す・版を出す）。スキルの中身の小窓（abilities.tsx の AbilityDialog）と同じ部品（本体の Dialog・DetailSection・Facts）
import { Pencil, Upload } from "lucide-react";
import { Badge, Button, Dialog } from "@/components/k";
import { Chip } from "@/features/F12/ops/ops-parts";
import { DetailSection, Facts } from "@/features/V2/detail";
import { Note, Stack } from "@/features/V2/parts";
import { onClosed } from "@/features/V2/soon";
import { planLabel, type PlanName } from "./abilities";
import {
  TEMPLATE_FORMAT,
  currentOf,
  draftOf,
  templateVersionText,
  versionLabel,
  type CatalogTemplate,
} from "./template";
import { TemplatePreview } from "./template-preview";

export interface TemplateDialogProps {
  row: CatalogTemplate;
  plans: readonly PlanName[];
  /** いま見ている版（「v3」）。無ければいちばん新しい版 */
  shown?: string | null | undefined;
  onVersion?: ((v: string) => void) | undefined;
  onEdit?: ((id: string) => void) | undefined;
  onRelease?: ((id: string) => void) | undefined;
  onClose: (() => void) | undefined;
}

const noop = () => undefined;

export function TemplateDialog({ row, plans, shown, onVersion, onEdit, onRelease, onClose }: TemplateDialogProps) {
  const version = row.versions.find((v) => v.v === shown) ?? row.versions[0];
  const draft = draftOf(row);
  const close = onClose ?? noop;
  const releaseLabel = draft ? (currentOf(row) ? `${draft.v} を配る` : "版を出して配る") : "版を出す";
  return (
    <Dialog
      open
      size="connect"
      title={row.name}
      target={`${TEMPLATE_FORMAT[row.format].label} ・ ${templateVersionText(row)}${draft && currentOf(row) ? ` ・ ${draft.v} の下書きあり` : ""}`}
      onOpenChange={onClosed(close)}
      actions={
        <>
          <Button variant="outlined" onClick={close}>
            閉じる
          </Button>
          <Button variant="outlined" icon={<Pencil size={14} />} onClick={() => onEdit?.(row.id)}>
            直す
          </Button>
          <Button icon={<Upload size={14} />} onClick={() => onRelease?.(row.id)}>
            {releaseLabel}
          </Button>
        </>
      }
    >
      <Stack>
        <Facts
          items={[
            { k: "形式", v: <Badge>{TEMPLATE_FORMAT[row.format].label}</Badge> },
            { k: "使いみち", v: row.use },
            { k: "版", v: templateVersionText(row) },
            { k: "配るプラン", v: row.plans.map((k) => planLabel(plans, k)).join("・") },
            { k: "使っているワークスペース", v: `${row.using} か所` },
          ]}
        />
        <DetailSection title="中身">
          <div className="k-op-chips" role="group" aria-label="見る版">
            {row.versions.map((v) => (
              <Chip key={v.v} on={v === version} onClick={() => onVersion?.(v.v)}>
                {versionLabel(row, v)}
              </Chip>
            ))}
          </div>
          {version ? (
            <>
              <Note>{`${versionLabel(row, version)} ・ ${version.at} ・ ${version.note}`}</Note>
              <TemplatePreview body={version.body} />
            </>
          ) : null}
        </DetailSection>
      </Stack>
    </Dialog>
  );
}
