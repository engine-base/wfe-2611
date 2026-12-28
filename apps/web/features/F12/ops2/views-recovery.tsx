"use client";
// 2 段階認証で入れなくなった人の本人確認と、2 段階認証を外す（K-2045・運営の受信箱の 1 件の中）。値を受け取って描くだけ（口は呼ばない）。
//   順：だれの分か → ① 登録のメールの番号 → ② 会社への確かめ → ③ 理由を書いて外す（断る）。要る確かめがそろうまで外すは押せない。
//   番号・鍵・リカバリーコードの中身は出さない。問い合わせに書かれた連絡先は、選ぶ所に出さない
import type { ReactNode } from "react";
import { Button, Callout, Dialog, Select, TextArea, TextField } from "@/components/k";
import { SettingRow } from "@/components/k/setting-parts";
import { Switch } from "@/components/k/switch";
import { Bullets, Card, Facts, Note, StatusBadge } from "@/features/F12/ops/ops-parts";
import { isReasonEmpty, ReasonField } from "@/features/F12/ops/reason-field";
import {
  atText,
  codeBadge,
  contactLabel,
  methodLabel,
  METHODS,
  missingText,
  NOTE_MAX,
  type ContactMethod,
  type TwoFactorHelp,
} from "./recovery-shape";
import "./recovery.css";

/** 書きかけ（呼ぶ側が持つ） */
export interface RecoveryDraft {
  code: string;
  contactId: string | null;
  method: ContactMethod | null;
  note: string;
  reason: string;
}
export const EMPTY_DRAFT: RecoveryDraft = { code: "", contactId: null, method: null, note: "", reason: "" };

export interface RecoveryPanelProps {
  help: TwoFactorHelp;
  draft: RecoveryDraft;
  onDraft?: (next: RecoveryDraft) => void;
  /** ほかの人が担当：確かめは進められない */
  taken?: boolean;
  busy?: boolean;
  /** 番号を送れなかった・違った など（赤い箱） */
  error?: string | null;
  /** 知らせのメールが送れなかった（外した・断った事は済んでいる） */
  mailFailed?: boolean;
  onSendCode?: () => void;
  onCheckCode?: () => void;
  onSaveContact?: () => void;
  onReset?: () => void;
  onRefuse?: () => void;
  onSettings?: () => void;
}

const NEEDS = (required: boolean) => (required ? "必須" : "任意");
/** 押せない形（押しても何もしない）か、押したときの関数 */
const act = (ok: boolean, fn: (() => void) | undefined) =>
  ok ? { onClick: () => fn?.() } : ({ "aria-disabled": true, tabIndex: -1 } as const);

function Step({
  no,
  title,
  required,
  badge,
  children,
}: {
  no: string;
  title: string;
  required: boolean;
  badge: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="k-rc-step" aria-label={title}>
      <div className="k-rc-step-head">
        <b>
          {no} {title}
        </b>
        <span className="k-rc-need">{NEEDS(required)}</span>
        {badge}
      </div>
      {children}
    </section>
  );
}

function CodeStep(p: RecoveryPanelProps) {
  const { code } = p.help;
  const can = !p.taken && !p.busy;
  const b = codeBadge(code);
  return (
    <Step
      no="①"
      title="登録のメールへ番号を送る"
      required={code.required}
      badge={<StatusBadge tone={b.tone}>{b.text}</StatusBadge>}
    >
      {code.state === "ok" ? (
        <Note>{atText(code.checked_at)} に、返ってきた番号が合いました</Note>
      ) : (
        <>
          <Note>
            {p.help.person.email} に番号を送り、本人から返ってきた番号を入れます。番号は運営の画面には出ません
            {code.state === "sent" ? ` ・ ${atText(code.sent_at)} に送った ・ あと ${code.tries_left} 回まで` : ""}
          </Note>
          <div className="k-rc-line">
            <Button variant="outlined" {...act(can, p.onSendCode)}>
              {code.state === "none" ? "番号を送る" : "新しい番号を送る"}
            </Button>
          </div>
          {code.state === "sent" ? (
            <div className="k-rc-line">
              <TextField
                label="返ってきた番号"
                name="recovery_code"
                inputMode="numeric"
                autoComplete="off"
                value={p.draft.code}
                readOnly={!can}
                onChange={(e) => p.onDraft?.({ ...p.draft, code: e.target.value })}
              />
              <Button variant="outlined" {...act(can && p.draft.code.trim() !== "", p.onCheckCode)}>
                確かめる
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Step>
  );
}

function ContactStep(p: RecoveryPanelProps) {
  const { contact } = p.help;
  const can = !p.taken && !p.busy;
  const d = p.draft;
  const done = contact.done;
  const filled = d.contactId !== null && d.method !== null && d.note.trim() !== "";
  return (
    <Step
      no="②"
      title="会社に確かめる"
      required={contact.required}
      badge={
        done ? (
          <StatusBadge tone="success">確かめた</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">まだ確かめていない</StatusBadge>
        )
      }
    >
      {done ? (
        <Facts
          rows={[
            ["確かめた相手", `${done.name}（${done.kind === "admin" ? "会社の管理者" : "請求先"}）`],
            ["確かめ方", methodLabel(done.method)],
            ["確かめた事", done.note],
            ["残した人", `${done.by_name} ・ ${atText(done.at)}`],
          ]}
        />
      ) : contact.candidates.length === 0 ? (
        <Callout tone="warn" title="登録済みの連絡先がありません">
          ほかの管理者も請求先のメールも登録されていません。この確かめが必須の間は外せません
        </Callout>
      ) : (
        <>
          <Note>
            登録済みの連絡先に、こちらから連絡して確かめます。問い合わせに書かれた連絡先は使わないでください（なりすましを防ぐため）
          </Note>
          <Select
            label="確かめた相手"
            name="recovery_contact"
            placeholder="相手を選ぶ"
            value={d.contactId}
            onValueChange={(v) => p.onDraft?.({ ...d, contactId: v })}
            disabled={!can}
            options={contact.candidates.map((c) => ({ value: c.id, label: contactLabel(c) }))}
          />
          <Select
            label="確かめ方"
            name="recovery_method"
            placeholder="選ぶ"
            value={d.method}
            onValueChange={(v) => p.onDraft?.({ ...d, method: METHODS.find((m) => m.value === v)?.value ?? null })}
            disabled={!can}
            options={METHODS.map((m) => ({ value: m.value, label: m.label }))}
          />
          <TextArea
            label="確かめた事"
            name="recovery_note"
            rows={2}
            maxLength={NOTE_MAX}
            description="記録に残る ・ パスワードやコードは書かない"
            value={d.note}
            readOnly={!can}
            onChange={(e) => p.onDraft?.({ ...d, note: e.target.value })}
          />
          <div className="k-rc-line">
            <Button variant="outlined" {...act(can && filled, p.onSaveContact)}>
              確かめた事を残す
            </Button>
          </div>
        </>
      )}
    </Step>
  );
}

function FinishStep(p: RecoveryPanelProps) {
  const { help } = p;
  const missing = missingText(help);
  const reasonOk = !isReasonEmpty(p.draft.reason);
  const why = !help.can_reset ? "外せるのは、できることに「運営の人」を持つ人だけです" : missing;
  return (
    <section className="k-rc-step" aria-label="2 段階認証を外す">
      <div className="k-rc-step-head">
        <b>③ 2 段階認証を外す</b>
      </div>
      <Bullets
        label="外すと"
        items={[
          "この人の全部のログインが切れ、残りのリカバリーコードも使えなくなる",
          "本人のメールと、会社の管理者に知らせる",
          "パスワードだけで入る人は、次に入った時に付け直すまで先へ進めない",
        ]}
      />
      <ReasonField value={p.draft.reason} readOnly={p.busy} onValue={(reason) => p.onDraft?.({ ...p.draft, reason })} />
      {why ? <Note>{why}</Note> : null}
      <div className="k-oq-end">
        <Button variant="outlined" {...act(!p.busy && !p.taken && reasonOk, p.onRefuse)}>
          確かめられないので断る
        </Button>
        <Button
          variant="danger"
          {...act(!p.busy && reasonOk && why === null, p.onReset)}
          {...(why ? { title: why } : {})}
        >
          2 段階認証を外す
        </Button>
      </div>
    </section>
  );
}

/** 済んだ後：だれが・いつ・どう確かめて・理由（運営の記録と会社の記録にも同じ事が残る） */
function Closed({ help, mailFailed }: { help: TwoFactorHelp; mailFailed: boolean }) {
  const reset = help.state === "reset";
  const c = help.closed;
  const how = [
    ...(help.code.state === "ok" ? [`登録のメールの番号が合った（${atText(help.code.checked_at)}）`] : []),
    ...(help.contact.done
      ? [`${help.contact.done.name} に${methodLabel(help.contact.done.method)}で確かめた：${help.contact.done.note}`]
      : []),
  ];
  return (
    <>
      <Callout tone="info" title={reset ? "2 段階認証を外しました" : "断りました（2 段階認証はそのままです）"}>
        {reset
          ? "全部のログインを切りました。本人は、メールとパスワードで入って付け直します"
          : "本人の登録のメールに、外さなかった事を知らせました"}
      </Callout>
      {mailFailed ? (
        <Callout tone="danger" title="知らせのメールを送れなかった宛先があります">
          {reset ? "外した事" : "断った事"}は済んでいます。登録済みの連絡先に、運営から直接知らせてください
        </Callout>
      ) : null}
      <Facts
        rows={[
          ["だれが・いつ", `${c?.by_name ?? "—"} ・ ${atText(c?.at ?? null)}`],
          ["だれの分", `${help.person.name}（${help.person.email}）`],
          ["どう確かめたか", how.length ? how.join(" ／ ") : "確かめはそろわなかった"],
          ["理由", c?.reason ?? "—"],
        ]}
      />
      <Note>運営の記録と、会社の記録の両方に残りました。どちらも消せません</Note>
    </>
  );
}

/** 本人確認と 2 段階認証を外す（受信箱の 1 件の中） */
export function RecoveryPanel(p: RecoveryPanelProps) {
  const { help } = p;
  const badge =
    help.state === "reset" ? (
      <StatusBadge tone="success">外した</StatusBadge>
    ) : help.state === "refused" ? (
      <StatusBadge tone="neutral">断った</StatusBadge>
    ) : help.ready ? (
      <StatusBadge tone="success">確かめがそろった</StatusBadge>
    ) : (
      <StatusBadge tone="warning">本人確認の途中</StatusBadge>
    );
  return (
    <Card title="本人確認と 2 段階認証" aside={badge}>
      {help.state === "open" ? (
        <>
          <Facts
            rows={[
              ["名前", help.person.name],
              ["登録のメール", help.person.email],
              ["入っているワークスペース", help.person.workspaces.join("・")],
            ]}
          />
          <CodeStep {...p} />
          <ContactStep {...p} />
          {p.error ? (
            <Callout tone="danger" title={p.error}>
              {""}
            </Callout>
          ) : null}
          <FinishStep {...p} />
          {help.can_settings ? (
            <div className="k-rc-line">
              <Button variant="ghost" size="sm" {...act(!p.busy, p.onSettings)}>
                要る確かめを変える
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <Closed help={help} mailFailed={p.mailFailed ?? false} />
      )}
    </Card>
  );
}

export interface RecoverySettings {
  code_required: boolean;
  contact_required: boolean;
}
const LAST_ONE = "少なくとも 1 つは必須にします";

/** 要る確かめの設定（運営の全体で 1 つ）。どちらも切る事はできない */
export function RecoverySettingsDialog({
  value,
  onValue,
  busy = false,
  error,
  onSave,
  onClose,
}: {
  value: RecoverySettings;
  onValue?: (v: RecoverySettings) => void;
  busy?: boolean;
  error?: string | null;
  onSave?: () => void;
  onClose?: () => void;
}) {
  const row = (key: keyof RecoverySettings, name: string, detail: string) => {
    const last = value[key] && Object.values(value).filter(Boolean).length === 1;
    return (
      <SettingRow
        name={name}
        detail={detail}
        actions={
          <Switch
            checked={value[key]}
            label={`${name}を必須にする`}
            text={{ on: "必須", off: "任意" }}
            lockedNote={last ? LAST_ONE : undefined}
            onToggle={() => onValue?.({ ...value, [key]: !value[key] })}
          />
        }
      />
    );
  };
  return (
    <Dialog
      open
      title="2 段階認証を外す前に要る確かめ"
      subtitle="全部の問い合わせに効きます。変えた事は運営の記録に残ります"
      onOpenChange={(o) => {
        if (!o && !busy) onClose?.();
      }}
      actions={
        <>
          <Button variant="outlined" onClick={onClose} disabled={busy}>
            やめる
          </Button>
          <Button onClick={onSave} loading={busy}>
            保存する
          </Button>
        </>
      }
    >
      <ul className="k-rc-rows">
        {row("code_required", "登録のメールの番号", "登録のメールへ送った番号が合う")}
        {row("contact_required", "会社への確かめ", "会社の管理者（居なければ請求先）に、登録済みの連絡先から確かめる")}
      </ul>
      <Note>{LAST_ONE}</Note>
      {error ? (
        <Callout tone="danger" title={error}>
          {""}
        </Callout>
      ) : null}
    </Dialog>
  );
}
