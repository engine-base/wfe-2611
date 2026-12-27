"use client";
// アプリと通知 /settings/app（K-2009・下絵）。値を受け取って描くだけ（口は呼ばない）。中身は個人の物（自分の端末・自分への通知）＝置き場は 自分の設定 の中。
//   作りは本体の 自分の設定 › お知らせ（features/F10/account/notify.tsx）と ログインと安全 の「入っている端末」と同じ：
//   帯にしない題の行 → 白い箱（SettingCard）に項目の行（SettingRow）。中身の幅は 900 まで（components/k/me-sub.css）。
//   箱は 3 つ：この端末のアプリ（入れてある端末と状態）／通知（何を・どこへ）／許可の状態。
//   通知の箱は、本体の お知らせ の「出来事」の箱と同じ行の形・同じ出来事（notify-shape の EVENT_ROWS）に、届け先 スマホ・PC を足した物。
//   受け箱（ベル）とメールは お知らせ の頁が持つので、ここには置かない（同じ設定を 2 か所に置かない）。印を付けたらすぐ保存（お知らせ と同じ・保存のボタンは無い）
import { Laptop, Smartphone } from "lucide-react";
import { Band, Button, Callout, Checkbox, TextLink } from "@/components/k";
import { Pill, RowButton, SettingCard, SettingNote, SettingRow, type PillTone } from "@/components/k/setting-parts";
import { soon } from "@/features/V2/soon";
import "@/components/k/me-sub.css";
import "@/features/F10/account/account.css";

export type DeviceState = "入っている" | "まだ入れていない";
export interface DeviceView {
  id: string;
  kind: "pc" | "phone";
  name: string;
  note: string;
  state: DeviceState;
  /** 行の操作の字（例「Bridge の窓で開く」「App Store で開く」） */
  acts?: readonly string[];
}

export type PermissionState = "許可あり" | "許可待ち" | "許可なし";
const PERMISSION_TONE: Record<PermissionState, PillTone> = {
  許可あり: "success",
  許可待ち: "neutral",
  許可なし: "warning",
};
export interface PermissionRow {
  id: string;
  /** どの端末の通知か（例「iPhone の通知」） */
  name: string;
  note: string;
  state: PermissionState;
  /** 行の操作の字（許可ありの行には無い） */
  act?: string;
}

export interface NotifyRow {
  id: string;
  event: string;
  detail?: string;
  phone: boolean;
  pc: boolean;
  /** 止められない（安全のため） */
  fixed?: boolean;
}

export interface PermissionNotice {
  kind: "pending" | "denied";
  title: string;
  body: string;
  act: string;
}

export interface AppSetupViewProps {
  devices: readonly DeviceView[];
  /** 通知の届け先の、スマホの名前（例「iPhone」） */
  phoneName: string;
  notify: readonly NotifyRow[];
  permissions: readonly PermissionRow[];
  /** 通知の許可を待っている・許可が無い ときの知らせ（箱の上） */
  permission?: PermissionNotice;
  /** インターネットにつながっていない（上に注意・書く操作は押せない） */
  offline?: boolean;
  /** 受け箱（ベル）とメールを決める頁（自分の設定 › お知らせ） */
  noticesHref: string;
  /** 許可待ちの「もう一度たずねる」を押した時 */
  onAsk?: () => void;
  /** 通知の届け先の印を変えた時（出来事の id・届け先・付けたか） */
  onNotify?: (id: string, to: "phone" | "pc", on: boolean) => void;
}

const TITLE_ID = "app-setup-title";
const DEVICE_ICON = { pc: Laptop, phone: Smartphone } as const;

function DeviceRow({ d }: { d: DeviceView }) {
  const Icon = DEVICE_ICON[d.kind];
  const installed = d.state === "入っている";
  return (
    <SettingRow
      icon={<Icon size={16} />}
      name={d.name}
      detail={d.note}
      pill={<Pill tone={installed ? "success" : "neutral"}>{d.state}</Pill>}
      // 行の操作は Kaname の外（Bridge の窓・アプリの店）を開く物：下絵の中に行き先が無いので準備中の形
      actions={d.acts?.map((a) => (
        <RowButton key={a} {...soon(a)}>
          {a}
        </RowButton>
      ))}
    />
  );
}

export function AppSetupView(p: AppSetupViewProps) {
  const offline = p.offline === true;
  return (
    <section className="k-root k-page k-me-page" aria-labelledby={TITLE_ID}>
      <header className="k-page-head">
        <h1 id={TITLE_ID}>アプリと通知</h1>
        <p className="k-desc">自分の端末と、そこに届く通知</p>
      </header>
      {offline ? (
        <Callout tone="warn" title="つながっていません">
          インターネットにつながっていません。最後に見た「今日」「タスク」「承認待ち」は読めます。書くのはつながってからです。
        </Callout>
      ) : null}
      {p.permission ? (
        <Band
          tone={p.permission.kind === "denied" ? "danger" : "wait"}
          title={p.permission.title}
          sub={p.permission.body}
          acts={
            p.permission.kind === "pending" ? (
              <Button variant="primary" size="sm" onClick={p.onAsk}>
                {p.permission.act}
              </Button>
            ) : (
              // 端末の設定の開き方の頁はまだ無い（準備中の形）
              <Button variant="outlined" size="sm" {...soon(p.permission.act)}>
                {p.permission.act}
              </Button>
            )
          }
        />
      ) : null}
      <SettingCard title="この端末のアプリ" aside="同じアカウントでログインすると加わる" labelledBy="app-devices">
        {p.devices.map((d) => (
          <DeviceRow key={d.id} d={d} />
        ))}
        <SettingNote>
          PC は Bridge の窓で開く（画面はブラウザと同じ）。スマホは App Store／Google Play のアプリ「Kaname」
        </SettingNote>
      </SettingCard>
      <SettingCard title="通知" aside={`${p.phoneName} と PC に届けるもの`} labelledBy="app-notify">
        {p.notify.map((r) => (
          <SettingRow
            key={r.id}
            name={r.event}
            detail={r.detail}
            actions={
              <span className="k-f10a-ev">
                <Checkbox
                  size="sm"
                  defaultChecked={r.phone}
                  disabled={offline || r.fixed}
                  data-choice="v2-app-setup"
                  onChange={(e) => p.onNotify?.(r.id, "phone", e.target.checked)}
                >
                  {p.phoneName}
                </Checkbox>
                <Checkbox
                  size="sm"
                  defaultChecked={r.pc}
                  disabled={offline || r.fixed}
                  data-choice="v2-app-setup"
                  onChange={(e) => p.onNotify?.(r.id, "pc", e.target.checked)}
                >
                  PC
                </Checkbox>
              </span>
            }
          />
        ))}
        <SettingNote>
          受け箱（ベル）とメール、静かにする時間は <TextLink href={p.noticesHref}>お知らせ</TextLink>{" "}
          で決める。ここは端末に出す通知だけ
        </SettingNote>
      </SettingCard>
      <SettingCard title="許可の状態" aside="端末の側で通知を許可しているか" labelledBy="app-permission">
        {p.permissions.map((r) => (
          <SettingRow
            key={r.id}
            name={r.name}
            detail={r.note}
            pill={<Pill tone={PERMISSION_TONE[r.state]}>{r.state}</Pill>}
            actions={
              r.act ? (
                r.state === "許可待ち" ? (
                  <RowButton onClick={p.onAsk}>{r.act}</RowButton>
                ) : (
                  <RowButton {...soon(r.act)}>{r.act}</RowButton>
                )
              ) : undefined
            }
          />
        ))}
        <SettingNote>許可が無い端末には通知が出ない。受け箱とメールには届く</SettingNote>
      </SettingCard>
    </section>
  );
}
