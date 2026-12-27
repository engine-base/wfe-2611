"use client";
// 台帳の「リストを取り込む」の小窓（K-2004・下絵）。見た目だけ（口を呼ばない・ファイルは開かない）。段は入れ物 flow.tsx が持つ。
//   入れられるのは顧客リスト（CSV・Excel）だけ。1 入れる → 2 どの台帳に入れるか（いま見ている台帳が最初から選ばれている）
//   → 3 台帳の下書き（自分のAI が読んだ案。同じ会社の行をまとめる）→「台帳に入れる」で行が増える。人が押すまで台帳には入らない。
//   ほかのファイル（請求書・提案書・メール・画像）はナレッジの作成の中の「ファイルをアップロードする」から入れる（決める人 2026-12-27）
import { onClosed } from "@/features/V2/soon";
import { Bot } from "lucide-react";
import { Button, Dialog, Select, TextLink } from "@/components/k";
import { DropZone } from "@/features/V2/drop-zone";
import { Card, Item, KV, List, Note, Stack, Steps, Text } from "@/features/V2/parts";

export type ListImportStep = "file" | "target" | "draft";

/** 自分のAI が読んだ、台帳の下書き */
export interface ListImportDraft {
  /** 自分のAIの名前（「高本のAI」） */
  ai: string;
  /** 入れたファイル（名前と行の数） */
  file: string;
  /** 読んで分かったこと（列の名前） */
  found: string;
  /** 下書きになる行（題＝会社の名前・補足＝担当と最後に連絡した日） */
  rows: readonly { id: string; title: string; note: string }[];
  /** 同じ会社としてまとめた行（下書きの 1 行になる） */
  merged: readonly { id: string; into: string; lines: string }[];
  /** 自分のAI のひとこと */
  aiNote: string;
}

export interface ListImportProps {
  step: ListImportStep;
  /** ファイルを選んだ */
  picked: boolean;
  draft: ListImportDraft;
  /** 入れられる台帳（見本の無い台帳は選べない形） */
  targets: readonly { value: string; label: string; disabled?: boolean }[];
  /** いま選んでいる台帳の id と名前 */
  target: string;
  targetName: string;
  /** ナレッジの「ファイルをアップロードする」の行き先 */
  knowledgeHref: string;
  onPick: () => void;
  onUnpick: () => void;
  onTarget: (id: string) => void;
  onStep: (step: ListImportStep) => void;
  onClose: () => void;
  onDone: () => void;
}

const STEPS: readonly ListImportStep[] = ["file", "target", "draft"];
const STEP_NAMES = ["顧客リストを入れる", "入れる台帳を選ぶ", "下書きを確かめる"] as const;

function FileStep(p: ListImportProps) {
  return (
    <>
      <DropZone title="ここに顧客リストを落とす、または選ぶ" note="入れられるのは CSV・Excel の顧客リストです">
        {p.picked ? (
          <Button variant="outlined" onClick={p.onUnpick}>
            選び直す
          </Button>
        ) : (
          <Button onClick={p.onPick}>ファイルを選ぶ</Button>
        )}
      </DropZone>
      {p.picked ? <KV items={[{ k: "入れるファイル", v: p.draft.file }]} /> : null}
      <Note>
        請求書・提案書・メール・画像など、顧客リストでないファイルは{" "}
        <TextLink href={p.knowledgeHref}>ナレッジの「ファイルをアップロードする」</TextLink> から入れます。
      </Note>
    </>
  );
}

function TargetStep(p: ListImportProps) {
  return (
    <>
      <KV items={[{ k: "入れるファイル", v: p.draft.file }]} />
      <Select
        label="入れる台帳"
        name="import_ledger"
        options={p.targets.map((t) => ({ ...t }))}
        value={p.target}
        onValueChange={(v) => {
          if (v) p.onTarget(v);
        }}
        description="いま見ている台帳が最初から選ばれています"
      />
      <Note>{`${p.draft.ai}が読んで、台帳の下書きを作ります。確かめて「台帳に入れる」を押すまで、台帳には入りません。`}</Note>
    </>
  );
}

function DraftStep(p: ListImportProps) {
  const d = p.draft;
  return (
    <>
      <KV
        items={[
          { k: "入れたもの", v: d.file },
          { k: "読んで分かったこと", v: d.found },
          {
            k: "案",
            v: `台帳「${p.targetName}」に ${d.rows.length} 件の下書き（同じ会社の ${d.merged.length} 組はまとめる）`,
          },
        ]}
      />
      <Card
        tone="ai"
        title={
          <>
            <Bot size={16} aria-hidden="true" /> {p.draft.ai}
          </>
        }
      >
        <Text>{d.aiNote}</Text>
      </Card>
      <List label="まとめる行">
        {d.merged.map((m) => (
          <Item key={m.id} title={m.into} note={m.lines} tone="warning" />
        ))}
      </List>
      <List label="台帳の下書き">
        {d.rows.map((r) => (
          <Item key={r.id} title={r.title} note={r.note} />
        ))}
      </List>
    </>
  );
}

export function ListImportDialog(p: ListImportProps) {
  const at = STEPS.indexOf(p.step);
  const back = STEPS[at - 1];
  const next = STEPS[at + 1];
  return (
    <Dialog
      open
      onOpenChange={onClosed(p.onClose)}
      size="connect"
      title="リストを取り込む"
      subtitle="顧客リストを台帳の下書きにして、確かめてから入れます"
      actions={
        <>
          <Button variant="outlined" onClick={back ? () => p.onStep(back) : p.onClose}>
            {back ? "戻る" : "やめる"}
          </Button>
          {next ? (
            <Button disabled={!p.picked} onClick={() => p.onStep(next)}>
              {p.step === "target" ? `${p.draft.ai}に読ませる` : "次へ"}
            </Button>
          ) : (
            <Button onClick={p.onDone}>台帳に入れる</Button>
          )}
        </>
      }
    >
      <Stack>
        <Steps items={STEP_NAMES} now={at} />
        {p.step === "file" ? <FileStep {...p} /> : p.step === "target" ? <TargetStep {...p} /> : <DraftStep {...p} />}
      </Stack>
    </Dialog>
  );
}
