"use client";
// 退会する（ワークスペースを消す）/settings/close の見た目だけの部品（K-2005・K-2027）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   退会の手続きの流れだけを出す（決める人 2026-12-27）：1 確かめる → 2 ワークスペースの名前を入れて確かめる → 3 退会した。
//   説明は「退会すると、このワークスペースのデータは削除されます」だけ。消える物の細かい一覧・先に済ませること・休止・取り消しの期間は出さない
//   段の出し方は、支払い方法を登録する（features/V2/billing-setup）と同じ：進みの棒（Meter）と手順の字（Steps）。名前を入れる所は本番の小窓（Dialog）
import { LogOut } from "lucide-react";
import { Button, Callout, Dialog, NoAccess, PageBody, PageHeader, Row, Section, TextField } from "@/components/k";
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
  /** 1 段目の「やめる」の行き先（ワークスペースの管理の最初の画面） */
  cancelHref?: string;
  /** 「退会の手続きへ進む」を押した時（名前を入れる小窓を開く） */
  onNext?: () => void;
  /** 小窓の「やめる」・×・Esc（小窓を閉じて 1 段目へ戻る） */
  onBack?: () => void;
  /** 名前の欄の字が変わった時 */
  onTyped?: (typed: string) => void;
  /** 小窓の「退会する」を押した時（名前が合った時だけ押せる） */
  onClose?: () => void;
  /** 申し込みを送っている間（「退会する」は処理中・欄は直せない） */
  busy?: boolean;
  /** 名前の欄の下に出す口の文（名前が合っていない など） */
  error?: string;
  /** 小窓の中の赤い知らせ（口が落ちた・網が切れた） */
  notice?: string;
  /** 退会の手続き中（下絵に無い形・K-2027 の書き手の決め）。在れば 1 段目の代わりに出す */
  pending?: ClosePending;
  /** 前からの「ワークスペースを消す手続き」が進んでいる（申し込めない。設定で取り消す） */
  legacy?: boolean;
  /** 1 段目の上の知らせ（取り消した後） */
  info?: string;
}

export interface ClosePending {
  /** 「（名前） は （月/日） に削除されます。それまでは取り消せます。」か、取り消せる期間を過ぎた文 */
  text: string;
  /** 「（始めた人） が （月/日 時:分） に始めました」（分からなければ出さない） */
  started: string | null;
  /** 取り消せる期間を過ぎた（取り消すボタンを出さない） */
  overdue: boolean;
  onCancel?: () => void;
  cancelBusy?: boolean;
  /** 赤い知らせ（取り消せなかった） */
  notice?: string;
}

export const LEGACY_TEXT = "ワークスペースを消す手続き中です。取り消すには 設定 を開いてください。";

const CLOSE_TITLE = "v2-account-close-title";
/** 画面の題：左のメニュー・パンくずと同じ言い方 */
const TITLE = "退会する";
const STEPS: readonly string[] = ["確かめる", "ワークスペースの名前を入れる", "退会した"];
const STEP_AT: Record<CloseStep, number> = { check: 0, confirm: 1, done: 2 };

/** 2 段目：ワークスペースの名前を入れて確かめる小窓。名前が合うまで、退会するボタンは押せない */
function ConfirmDialog({ workspace, typed, onBack, onTyped, onClose, busy, error, notice }: AccountCloseViewProps) {
  const matched = typed === workspace;
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onBack?.();
      }}
      title="退会する"
      subtitle={`${workspace} を退会する`}
      actions={
        <>
          <Button variant="outlined" onClick={onBack}>
            やめる
          </Button>
          <Button variant="danger" disabled={!matched} loading={busy === true} onClick={onClose}>
            退会する
          </Button>
        </>
      }
    >
      <Stack>
        {notice ? <Callout tone="danger">{notice}</Callout> : null}
        <Text>退会すると、このワークスペースのデータは削除されます。</Text>
        <TextField
          label="確かめのため、ワークスペースの名前を入れてください"
          name="workspace-name"
          placeholder={workspace}
          value={typed}
          readOnly={busy === true}
          onChange={(e) => onTyped?.(e.target.value)}
          description={matched ? "名前が合いました" : "名前が合うと押せる"}
          {...(error ? { error } : {})}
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
  const pending = done ? undefined : p.pending;
  // 進みの棒：いまの段までを塗る（退会したら端まで。手続き中は 2 段目）
  const at = pending ? 2 : STEP_AT[p.step] + 1;
  return (
    <PageBody labelledBy={CLOSE_TITLE}>
      <PageHeader id={CLOSE_TITLE} title={TITLE} sub="このワークスペースを退会する手続きをします" />
      {/* 頁の最初の区画：見出しの上の余白を取らない（題の帯のすぐ下から始める・account-close.css の k-v2cls-first） */}
      <div className="k-v2cls-first">
        {p.info && !done && !pending ? <Callout>{p.info}</Callout> : null}
        <Section title={done ? "退会しました" : pending ? "退会の手続き中" : "退会の手続き"}>
          <Stack>
            <Stack gap="sm">
              <Meter label="手続きの進み" value={at} max={STEPS.length} text={`${at} / ${STEPS.length}`} />
              <Steps items={STEPS} now={done ? STEPS.length : pending ? 1 : STEP_AT[p.step]} />
            </Stack>
            {done ? (
              <Text>{`${p.workspace} を退会しました。このワークスペースのデータは削除されます。`}</Text>
            ) : pending ? (
              <>
                {pending.notice ? <Callout tone="danger">{pending.notice}</Callout> : null}
                <Text>{pending.text}</Text>
                {pending.started ? <Text>{pending.started}</Text> : null}
                {pending.overdue || !pending.onCancel ? null : (
                  <Row>
                    <Button variant="outlined" loading={pending.cancelBusy === true} onClick={pending.onCancel}>
                      本人確認して取り消す
                    </Button>
                  </Row>
                )}
              </>
            ) : p.legacy ? (
              <>
                <Text>{LEGACY_TEXT}</Text>
                <Row>
                  <a className="k-btn" data-variant="outlined" data-size="md" href="/settings/company">
                    設定を開く
                  </a>
                </Row>
              </>
            ) : (
              <>
                <Text>退会すると、このワークスペースのデータは削除されます。削除したデータは元に戻せません。</Text>
                <Row>
                  <Button variant="danger" icon={<LogOut size={16} />} onClick={p.onNext}>
                    退会の手続きへ進む
                  </Button>
                  {p.cancelHref ? (
                    <a className="k-btn" data-variant="ghost" data-size="md" href={p.cancelHref}>
                      やめる
                    </a>
                  ) : (
                    <Button variant="ghost">やめる</Button>
                  )}
                </Row>
              </>
            )}
          </Stack>
        </Section>
      </div>
      {p.step === "confirm" && !pending && !p.legacy ? <ConfirmDialog {...p} /> : null}
    </PageBody>
  );
}
