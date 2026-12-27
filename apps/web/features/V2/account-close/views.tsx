"use client";
// 退会する（ワークスペースを消す）/settings/close の見た目だけの部品（K-2005）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   退会の手続きの流れだけを出す（決める人 2026-12-27）：1 確かめる → 2 ワークスペースの名前を入れて確かめる → 3 退会した。
//   説明は「退会すると、このワークスペースのデータは削除されます」だけ。消える物の細かい一覧・先に済ませること・休止・取り消しの期間は出さない
//   段の出し方は、支払い方法を登録する（features/V2/billing-setup）と同じ：進みの棒（Meter）と手順の字（Steps）。名前を入れる所は本番の小窓（Dialog）
import { LogOut } from "lucide-react";
import { Button, Dialog, NoAccess, PageBody, PageHeader, Row, Section, TextField } from "@/components/k";
import { Meter, Stack, Steps, Text } from "@/features/V2/parts";
import "./account-close.css";

/** 手続きの段：確かめる・名前を入れる・退会した */
export type CloseStep = "check" | "confirm" | "done";

export interface AccountCloseViewProps {
  step: CloseStep;
  /** ワークスペースの名前（名前を入れて確かめる） */
  workspace: string;
  /** 名前の欄に入れた字（名前と合うまで、退会するボタンは押せない） */
  typed: string;
  /** 見る権限が無い役 */
  denied?: boolean;
}

const CLOSE_TITLE = "v2-account-close-title";
/** 画面の題：左のメニュー・パンくずと同じ言い方 */
const TITLE = "退会する";
const STEPS: readonly string[] = ["確かめる", "ワークスペースの名前を入れる", "退会した"];
const STEP_AT: Record<CloseStep, number> = { check: 0, confirm: 1, done: 2 };

/** 2 段目：ワークスペースの名前を入れて確かめる小窓。名前が合うまで、退会するボタンは押せない */
function ConfirmDialog({ workspace, typed }: { workspace: string; typed: string }) {
  const matched = typed === workspace;
  return (
    <Dialog
      open
      title="退会する"
      subtitle={`${workspace} を退会する`}
      actions={
        <>
          <Button variant="outlined">やめる</Button>
          <Button variant="danger" disabled={!matched}>
            退会する
          </Button>
        </>
      }
    >
      <Stack>
        <Text>退会すると、このワークスペースのデータは削除されます。</Text>
        <TextField
          label="確かめのため、ワークスペースの名前を入れてください"
          name="workspace-name"
          placeholder={workspace}
          defaultValue={typed}
          description={matched ? "名前が合いました" : "名前が合うと押せる"}
        />
      </Stack>
    </Dialog>
  );
}

export function AccountCloseView(p: AccountCloseViewProps) {
  if (p.denied)
    return (
      <PageBody labelledBy={CLOSE_TITLE}>
        <PageHeader id={CLOSE_TITLE} title={TITLE} />
        <NoAccess />
      </PageBody>
    );
  const done = p.step === "done";
  // 進みの棒：いまの段までを塗る（退会したら端まで）
  const at = STEP_AT[p.step] + 1;
  return (
    <PageBody labelledBy={CLOSE_TITLE}>
      <PageHeader id={CLOSE_TITLE} title={TITLE} sub="このワークスペースを退会する手続きをします" />
      {/* 頁の最初の区画：見出しの上の余白を取らない（題の帯のすぐ下から始める・account-close.css の k-v2cls-first） */}
      <div className="k-v2cls-first">
        <Section title={done ? "退会しました" : "退会の手続き"}>
          <Stack>
            <Stack gap="sm">
              <Meter label="手続きの進み" value={at} max={STEPS.length} text={`${at} / ${STEPS.length}`} />
              <Steps items={STEPS} now={done ? STEPS.length : STEP_AT[p.step]} />
            </Stack>
            {done ? (
              <Text>{`${p.workspace} を退会しました。このワークスペースのデータは削除されます。`}</Text>
            ) : (
              <>
                <Text>退会すると、このワークスペースのデータは削除されます。削除したデータは元に戻せません。</Text>
                <Row>
                  <Button variant="danger" icon={<LogOut size={16} />}>
                    退会の手続きへ進む
                  </Button>
                  <Button variant="ghost">やめる</Button>
                </Row>
              </>
            )}
          </Stack>
        </Section>
      </div>
      {p.step === "confirm" ? <ConfirmDialog workspace={p.workspace} typed={p.typed} /> : null}
    </PageBody>
  );
}
