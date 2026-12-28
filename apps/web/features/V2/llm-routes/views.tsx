"use client";
// AI の動かし方 /settings/llm（K-2009・下絵・画面の id は llm-routes）。値を受け取って描くだけ（口は呼ばない）。
//   会社が決める設定：このワークスペースの AI をどの道で動かすか（各自の PC の Bridge／会社の API キー／運営マネージド）。
//   個人の側（自分の PC をつなぐ・自分の契約でログインする）はここに置かない。「各自の Bridge」を選んだ時だけ、自分の設定への案内を 1 行。
//   作りは本体の ワークスペースの管理 › 設定（features/F10/ws/settings.tsx）と つないだ AI（features/F10/ai/ws-ai-screen.tsx）と同じ：
//   帯にしない題の行 → 白い箱（SettingCard）に項目の行（SettingRow）。中身の幅は 900 まで（components/k/me-sub.css）。
//   主な操作（道を選ぶ・保存する）を上、キーを中、参考の使用量と上限をいちばん下の箱に置く
import { KeyRound } from "lucide-react";
import type { ChangeEvent } from "react";
import { Band, Button, Callout, Dialog, PasswordField, Radio } from "@/components/k";
import { Pill, RowButton, SettingCard, SettingNote, SettingRow, type PillTone } from "@/components/k/setting-parts";
import "@/components/k/me-sub.css";
import { Meter, Stack } from "@/features/V2/parts";

export interface RouteOption {
  value: string;
  label: string;
  note: string;
  /** 行の右の札（例「運営の許可あり」） */
  pill?: string;
  /** 札の色（渡さなければ success） */
  pillTone?: PillTone;
  /** 選べない道（丸を押せない） */
  disabled?: boolean;
}

export type KeyState = "有効" | "未登録" | "無効";
const KEY_TONE: Record<KeyState, PillTone> = { 有効: "success", 未登録: "neutral", 無効: "warning" };
export const KEY_ACT: Record<KeyState, string> = { 有効: "失効させる", 未登録: "預ける", 無効: "新しいキーを預ける" };

export interface KeyView {
  provider: string;
  state: KeyState;
  /** 預けた人（未登録は無し） */
  by?: string;
  /** 預けた日（未登録は無し） */
  since?: string;
  /** 提供者に確かめた日時（未登録は無し） */
  checked?: string;
}

export interface UsageView {
  label: string;
  /** 右に出す字（例「62 万 / 100 万トークン」） */
  text: string;
  /** 名前の下の補足（上限の無い物に付ける） */
  note?: string;
  /** 上限のある物だけ棒にする */
  meter?: { value: number; max: number; tone?: "danger" | "warning" };
}

export interface RouteAlert {
  title: string;
  body: string;
  /** 主の操作（1 つ目）と戻す操作（2 つ目。無い帯もある） */
  acts: readonly [string, string?];
}

export interface LlmRoutesViewProps {
  defaults: readonly RouteOption[];
  defaultValue: string;
  /** 「各自の Bridge」の値。これを選んでいる時だけ、各自がつなぐ場所の案内を出す */
  memberRoute: string;
  offline: readonly RouteOption[];
  offlineValue: string;
  keys: readonly KeyView[];
  usage: readonly UsageView[];
  /** 上限までの見通し（無ければ出さない） */
  forecast?: string;
  /** キーが無効・上限に届いた などの注意（上に出す） */
  alerts?: readonly RouteAlert[];
  /** AI が止まっている（上に注意を出す。直すのは運営なので、直す画面への入口は置かない） */
  stopped?: boolean;
  /** 「キーを預ける」の小窓を開いた形（提供者の名前） */
  keyDialogFor?: string;
  /** 各自の側の道の並び（渡せば memberRoute の代わりに、この並びで案内の行を決める） */
  memberRoutes?: readonly string[];
  /** 口の答えを待つ間（「保存する」・帯のボタン・行の操作を押せなくする） */
  busy?: boolean;
  /** 小窓の欄の値（渡すと欄がこの値で動き、空の間は「確かめて預ける」を押せない） */
  keyValue?: string;
  /** 預ける口の答えを待つ間（小窓の 2 つのボタンと欄を押せなくする） */
  keyBusy?: boolean;
  /** 押した時の口（下絵の入れ物 flow.tsx が渡す。渡さなければ描くだけ） */
  acts?: LlmRoutesActs;
}
export interface LlmRoutesActs {
  /** 動かす道・PC が閉じているときの丸を選んだ */
  onDefault: (value: string) => void;
  onOffline: (value: string) => void;
  /** 題の帯の「保存する」 */
  onSave: () => void;
  /** 箱の頭の「キーを預ける」・行の操作（預ける・新しいキーを預ける・失効させる。提供者の名前） */
  onKeyOpen: () => void;
  onKeyAct: (provider: string) => void;
  /** 小窓の「やめる」（×・Esc）・「確かめて預ける」 */
  onKeyClose: () => void;
  onKeySave: () => void;
  /** 注意の帯の押す物（注意の題・0＝主の操作／1＝戻す操作） */
  onAlert: (title: string, act: 0 | 1) => void;
  /** 小窓の欄に字を入れた */
  onKeyInput?: (value: string) => void;
}

const TITLE_ID = "llm-routes-title";

/** 1 つ選ぶ行（丸・名前・説明・右に札）。同じ name の丸は 1 つだけ選べる */
function ChoiceRows({
  name,
  options,
  value,
  onPick,
}: {
  name: string;
  options: readonly RouteOption[];
  value: string;
  onPick: ((value: string) => void) | undefined;
}) {
  return (
    <>
      {options.map((o) => (
        <li key={o.value} className="k-set-row">
          <span className="k-set-main">
            <Radio
              name={name}
              value={o.value}
              description={o.note}
              {...(o.disabled ? { disabled: true } : {})}
              {...(onPick
                ? { checked: o.value === value, onChange: () => onPick(o.value) }
                : { defaultChecked: o.value === value })}
            >
              {o.label}
            </Radio>
          </span>
          {o.pill ? (
            <span className="k-set-acts">
              <Pill tone={o.pillTone ?? "success"}>{o.pill}</Pill>
            </span>
          ) : null}
        </li>
      ))}
    </>
  );
}

const keyDetail = (k: KeyView): string =>
  k.state === "未登録"
    ? "まだ預けていません"
    : [`預けた人 ${k.by ?? "—"}`, `預けた日 ${k.since ?? "—"}`, `最終確認 ${k.checked ?? "—"}`].join(" ・ ");

function KeyDialog({
  provider,
  acts,
  value,
  busy,
}: {
  provider: string;
  acts: LlmRoutesActs | undefined;
  value: string | undefined;
  busy: boolean;
}) {
  const controlled = value !== undefined;
  return (
    <Dialog
      title="会社の API キーを預ける"
      subtitle={provider}
      open
      onOpenChange={(o) => {
        if (!o) acts?.onKeyClose();
      }}
      actions={
        <>
          <Button variant="ghost" onClick={acts?.onKeyClose} disabled={busy}>
            やめる
          </Button>
          <Button onClick={acts?.onKeySave} disabled={busy || (controlled && value.trim() === "")}>
            確かめて預ける
          </Button>
        </>
      }
    >
      <Stack gap="sm">
        <PasswordField
          label="API キー"
          name="llm-api-key"
          autoComplete="off"
          disabled={busy}
          {...(controlled
            ? { value, onChange: (e: ChangeEvent<HTMLInputElement>) => acts?.onKeyInput?.(e.target.value) }
            : {})}
          description="貼り付けた瞬間に暗号化して保管され、画面には二度と出ません。提供者に 1 回だけ確かめます。"
        />
        <Callout tone="info">
          キーは AI にも運営にも渡りません。使うのは、Kaname のサーバーでこのワークスペースの AI を動かすときだけです。
        </Callout>
      </Stack>
    </Dialog>
  );
}

export function LlmRoutesView(p: LlmRoutesViewProps) {
  const busy = p.busy ?? false;
  const memberNote = p.memberRoutes ? p.memberRoutes.includes(p.defaultValue) : p.defaultValue === p.memberRoute;
  return (
    <section className="k-root k-page k-me-page" aria-labelledby={TITLE_ID}>
      <header className="k-page-head">
        <h1 id={TITLE_ID}>AI の動かし方</h1>
        <p className="k-page-sub">このワークスペースの AI をどの道で動かすかを、会社で決める</p>
        <div className="k-page-acts">
          <Button size="sm" onClick={p.acts?.onSave} disabled={busy}>
            保存する
          </Button>
        </div>
      </header>
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          人が見る・押すものはそのままです。AI が拾う・配る・一次確認する部分だけ止まっています。運営が直しています。
        </Callout>
      ) : null}
      {(p.alerts ?? []).map((a) => (
        <Band
          key={a.title}
          tone="danger"
          title={a.title}
          sub={a.body}
          acts={
            <>
              {a.acts[1] ? (
                <Button variant="outlined" size="sm" onClick={() => p.acts?.onAlert(a.title, 1)} disabled={busy}>
                  {a.acts[1]}
                </Button>
              ) : null}
              <Button size="sm" onClick={() => p.acts?.onAlert(a.title, 0)} disabled={busy}>
                {a.acts[0]}
              </Button>
            </>
          }
        />
      ))}
      <SettingCard title="このワークスペースの AI を動かす道" aside="1 つ選ぶ" labelledBy="llm-route">
        <ChoiceRows name="llm-default" options={p.defaults} value={p.defaultValue} onPick={p.acts?.onDefault} />
        {memberNote ? <SettingNote>各自は 自分の設定 › つないだ AI でつなぎます</SettingNote> : null}
        <SettingNote>使える機能はどの道でも同じです。1 社でも使えない機能は、どの道でも出しません</SettingNote>
      </SettingCard>
      <SettingCard title="PC が閉じているとき" aside="各自の Bridge が止まっている間" labelledBy="llm-offline">
        <ChoiceRows name="llm-offline" options={p.offline} value={p.offlineValue} onPick={p.acts?.onOffline} />
      </SettingCard>
      <SettingCard
        title="会社の API キー"
        aside={
          <RowButton icon={<KeyRound size={14} />} onClick={p.acts?.onKeyOpen}>
            キーを預ける
          </RowButton>
        }
        labelledBy="llm-keys"
      >
        {p.keys.map((k) => (
          <SettingRow
            key={k.provider}
            icon={<KeyRound size={16} />}
            name={k.provider}
            detail={keyDetail(k)}
            pill={<Pill tone={KEY_TONE[k.state]}>{k.state}</Pill>}
            actions={
              <RowButton
                aria-label={`${k.provider}：${KEY_ACT[k.state]}`}
                onClick={() => p.acts?.onKeyAct(k.provider)}
                disabled={busy}
              >
                {KEY_ACT[k.state]}
              </RowButton>
            }
          />
        ))}
        <SettingNote>
          キーは預けるだけで、画面にも記録にも出ません。預けたときに 1
          回だけ提供者に確かめます。失効はすぐに効き、そのキーで動いている仕事は止まります
        </SettingNote>
      </SettingCard>
      <SettingCard title="今月の使用量と上限" aside="運営マネージドはプランの上限に含む" labelledBy="llm-usage">
        {p.usage.map((u) =>
          u.meter ? (
            <li key={u.label} className="k-set-row">
              <div className="k-set-main">
                <Meter
                  label={u.label}
                  value={u.meter.value}
                  max={u.meter.max}
                  text={u.text}
                  {...(u.meter.tone ? { tone: u.meter.tone } : {})}
                />
              </div>
            </li>
          ) : (
            <SettingRow key={u.label} name={u.label} detail={u.note} pill={<Pill>{u.text}</Pill>} />
          ),
        )}
        {p.forecast ? <SettingNote>{p.forecast}</SettingNote> : null}
      </SettingCard>
      {p.keyDialogFor ? (
        <KeyDialog provider={p.keyDialogFor} acts={p.acts} value={p.keyValue} busy={p.keyBusy ?? false} />
      ) : null}
    </section>
  );
}
