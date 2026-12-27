"use client";
// 運営：配るもの の、テンプレの 1 件の中身（K-2011）。見た目だけ（値と口は props）。器は item-detail.tsx（本体のチケットの詳細と同じ部品）で、ここはテンプレの中身をその形に直すだけ。
//   上の行：種類・形式の札・下書きの版の札・いまの版 → 題名（テンプレの名前）→ 項目の行（形式・使っているスキル・版・配るプラン・使っているワークスペースの数）
//   → 本文の所に、選んだ版の実物（template-preview.tsx：PDF は紙の形のまま・メールの文は件名と文面 など）→ 右側（版の履歴：前の版と今の版を切り替える）。
//   項目の行「元のファイル」に、選んだ版のファイルの名前・大きさ・「取り出す」（実物を手元に取り出す）。版を切り替えると、その版の実物とファイルに替わる。
//   「使っているスキル」は見せるだけ（決めるのはスキルの「使えるテンプレ」。そこで足す・外すと、ここもその場で替わる）。無ければ「—」。
//   「止める」：スキルが 1 つでも使っている間は止められない（確かめに、使っているスキルの名前と「先にスキルの側で外す」を出す）。
//   題名・配るプランは、その場で直せる（次の版の下書きになる）。中身は形式ごとの形を持つので「中身を直す」の小窓（template-form.tsx）で直す。「版を出す」で配る
import { Ban, Download, FileText, Paperclip, Pencil, Sparkles, Upload, Users } from "lucide-react";
import { Badge, Button } from "@/components/k";
import { BlockRow, PropRow } from "@/features/F4/doc/notion/notion-parts";
import { Facts, type TagData } from "@/features/V2/detail";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { type PlanName } from "./abilities";
import type { ItemView } from "./item-detail";
import { ItemDoc, PlansRow, VersionChips, VersionRow, renameWith } from "./item-fields";
import { NO_SKILL, NO_SKILL_WHY, TEMPLATE_FORMAT, currentOf, draftOf } from "./template";
import { templateVersionText, versionLabel } from "./template";
import type { CatalogTemplate, TemplatePatch, TemplateVersion } from "./template";
import { blobOf, fileSizeText, type TemplateFile } from "./template-file";
import { TemplatePreview } from "./template-preview";

export interface TemplateViewActs {
  /** 配る先に選べるプラン（「プラン」の画面で決めた並びと名前） */
  plans: readonly PlanName[];
  /** いま見ている版（「v3」）。無ければいちばん新しい版 */
  shown?: string | null | undefined;
  /** 題名に受けられない名前の時の文（受けられるなら null） */
  nameError: (name: string) => string | null;
  onVersion?: ((v: string) => void) | undefined;
  /** このテンプレを使っているスキルの名前（スキルの「使えるテンプレ」で選ばれた結果） */
  used: readonly string[];
  /** 「止める」を押した時（確かめを開く） */
  onStop?: (() => void) | undefined;
  /** 題名・配るプランをその場で直した */
  onPatch?: ((patch: TemplatePatch) => void) | undefined;
  /** 「中身を直す」の小窓を開く */
  onEdit?: (() => void) | undefined;
  onRelease?: (() => void) | undefined;
}

/** 実物を手元に取り出す（ブラウザの保存の道に渡す。一時の道は、渡した後で捨てる） */
function takeOut(file: TemplateFile): void {
  const url = URL.createObjectURL(blobOf(file));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}

function Rows({
  row,
  o,
  version,
}: {
  row: CatalogTemplate;
  o: TemplateViewActs;
  version: TemplateVersion | undefined;
}) {
  const draft = draftOf(row);
  return (
    <>
      <PropRow icon={FileText} name="形式" propKey="format">
        <Badge>{TEMPLATE_FORMAT[row.format].label}</Badge>
      </PropRow>
      {version ? (
        <PropRow icon={Paperclip} name="元のファイル" propKey="file">
          <Inline>
            {`${version.file.name}（${fileSizeText(version.file.size)}）`}
            <Button
              size="sm"
              variant="outlined"
              icon={<Download size={14} />}
              aria-label={`${version.file.name} を取り出す`}
              onClick={() => takeOut(version.file)}
            >
              取り出す
            </Button>
          </Inline>
        </PropRow>
      ) : null}
      <PropRow icon={Sparkles} name="使っているスキル" propKey="used">
        {o.used.length > 0 ? (
          <Inline>
            {o.used.map((name) => (
              <Badge key={name}>{name}</Badge>
            ))}
          </Inline>
        ) : (
          [NO_SKILL, NO_SKILL_WHY[row.format]].filter(Boolean).join(" ")
        )}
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
    ...(row.stopped ? [{ label: "止めた", tone: "danger" as const }] : []),
  ];
  const releaseLabel = draft ? (currentOf(row) ? `${draft.v} を配る` : "版を出して配る") : "版を出す";
  // 止めた物は、版を出すともう一度配る
  return {
    kind: "テンプレ",
    title: row.name,
    tags,
    when: templateVersionText(row),
    rows: <Rows row={row} o={o} version={version} />,
    doc: (
      <ItemDoc
        parts={[]}
        after={
          version ? (
            <>
              <BlockRow>
                <h2>{`実物（${versionLabel(row, version)}）`}</h2>
              </BlockRow>
              <Note>{`${version.at} ・ ${version.note}`}</Note>
              <TemplatePreview file={version.file} body={version.body} />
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
            <VersionChips
              items={row.versions.map((v) => ({ key: v.v, label: versionLabel(row, v) }))}
              on={version?.v ?? ""}
              onPick={o.onVersion}
            />
            <Facts
              items={row.versions.map((v) => ({
                k: `${versionLabel(row, v)} ・ ${v.at}`,
                v: `${v.note}（${v.file.name}・${fileSizeText(v.file.size)}）`,
              }))}
            />
          </Stack>
        ),
      },
    ],
    acts: (
      <>
        {row.stopped || !currentOf(row) ? null : (
          <Button variant="outlined" size="sm" icon={<Ban size={14} />} onClick={o.onStop}>
            止める
          </Button>
        )}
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
