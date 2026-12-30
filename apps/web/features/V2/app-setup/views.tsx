"use client";
// アプリと通知 /settings/app（K-2009・下絵）。値を受け取って描くだけ（口は呼ばない）。中身は個人の物（自分の端末・自分への通知）＝置き場は 自分の設定 の中。
//   作りは本体の 自分の設定 › お知らせ（features/F10/account/notify.tsx）と ログインと安全 の「入っている端末」と同じ：
//   帯にしない題の行 → 白い箱（SettingCard）に項目の行（SettingRow）。中身の幅は 900 まで（components/k/me-sub.css）。
//   箱は 3 つ：この端末のアプリ（アプリが入っているか）／許可の状態（端末の側で通知を許可しているか）／通知の受け方（お知らせ への入口だけ）。
//   ここは見せるだけ：通知を端末ごとに選ぶ物は置かない（決める人 2026-12-27「PC と iPhone でやるというよりかは、メールか、プッシュか」）。
//   通知の種類ごとの表は 1 つだけ、自分の設定 › お知らせ の「出来事」の箱に在る（ベル・メール・プッシュ：別の画面の下絵 features/V2/notices）
import { Laptop, Smartphone } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Band, Button, Callout, TextLink } from "@/components/k";
import { Pill, RowButton, SettingCard, SettingNote, SettingRow, type PillTone } from "@/components/k/setting-parts";
import { soon } from "@/features/V2/soon";
import { HowDialog } from "./how-dialog";
import type { AppPlatform } from "./shape";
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
  /** 行の操作の字 → 行き先（在る字はリンクで出す。K-2023） */
  actHrefs?: Readonly<Record<string, string>>;
  /** 押せる操作（actHrefs に無い字は、これが在れば押せるボタン。どちらも無ければ準備中の形） */
  onAct?: (act: string) => void;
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
  /** 許可なしの端末の種類（「設定の開き方を見る」の手順を選ぶ・K-2064） */
  how?: AppPlatform;
}

export interface PermissionNotice {
  /** どの端末の知らせか（「もう一度たずねる」に渡す。下絵は渡さない） */
  id?: string;
  kind: "pending" | "denied";
  title: string;
  body: string;
  act: string;
  /** 許可なしの端末の種類（K-2064） */
  how?: AppPlatform;
}

export interface AppSetupViewProps {
  devices: readonly DeviceView[];
  /** 許可をたずね直す端末の名前（例「iPhone」） */
  phoneName: string;
  permissions: readonly PermissionRow[];
  /** 通知の許可を待っている・許可が無い ときの知らせ（箱の上） */
  permission?: PermissionNotice;
  /** インターネットにつながっていない（上に注意・書く操作は押せない） */
  offline?: boolean;
  /** 通知の種類ごとの受け方（ベル・メール・プッシュ）を決める頁（自分の設定 › お知らせ） */
  noticesHref: string;
  /** 許可待ちの「もう一度たずねる」を押した時（本物の頁は端末の id を受ける。下絵は受けない） */
  onAsk?: (id?: string) => void;
  /** 答えを待っている間（「もう一度たずねる」は押せない形） */
  busy?: boolean;
  /** 許可の行が 1 つも無い時に出す 1 行（札なし）。渡さなければ何も出さない */
  emptyPermission?: { name: string; detail: string };
  /** 真なら箱「許可の状態」と帯を出さない（通知の端末の口がまだ無い本物の頁・K-2023） */
  noPermissions?: boolean;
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
      // 行の操作は Kaname の外（Bridge の窓・アプリの店）を開く物：行き先も押した時の動きも渡されなければ準備中の形
      actions={d.acts?.map((a) => {
        const href = d.actHrefs?.[a];
        if (href !== undefined)
          return (
            <TextLink key={a} href={href}>
              {a}
            </TextLink>
          );
        const onAct = d.onAct;
        return onAct ? (
          <RowButton key={a} onClick={() => onAct(a)}>
            {a}
          </RowButton>
        ) : (
          <RowButton key={a} {...soon(a)}>
            {a}
          </RowButton>
        );
      })}
    />
  );
}

/** 頁の外側と題（読んでいる間・読めない時も同じ題を出す） */
export function AppSetupFrame({ children }: { children: ReactNode }) {
  return (
    <section className="k-root k-page k-me-page" aria-labelledby={TITLE_ID}>
      <header className="k-page-head">
        <h1 id={TITLE_ID}>アプリと通知</h1>
        <p className="k-desc">アプリを入れた端末と、通知の許可の状態</p>
      </header>
      {children}
    </section>
  );
}

/** 「もう一度たずねる」を押せない形にする訳（つながっていない時は訳を読める） */
const ASK_OFFLINE = "つながってから押せます";

export function AppSetupView(p: AppSetupViewProps) {
  const offline = p.offline === true;
  const permissions = p.noPermissions !== true;
  // 押せない間（つながっていない・答えを待っている）は、押しても何も起きない形にする
  const askOff = offline || p.busy === true;
  const askProps = askOff
    ? ({ "aria-disabled": true, ...(offline ? { title: ASK_OFFLINE } : {}) } as const)
    : ({} as const);
  const ask = (id?: string) => {
    if (!askOff) p.onAsk?.(id);
  };
  const noticeId = p.permission?.id;
  const [how, setHow] = useState<AppPlatform | null>(null);
  const howButton = (platform: AppPlatform | undefined) => ({ onClick: () => setHow(platform ?? null) });
  return (
    <AppSetupFrame>
      {offline ? (
        <Callout tone="warn" title="つながっていません">
          インターネットにつながっていません。最後に見たチケットと承認待ちは読めます。書くのはつながってからです。
        </Callout>
      ) : null}
      {permissions && p.permission ? (
        <Band
          tone={p.permission.kind === "denied" ? "danger" : "wait"}
          title={p.permission.title}
          sub={p.permission.body}
          acts={
            p.permission.kind === "pending" ? (
              <Button variant="primary" size="sm" onClick={() => ask(noticeId)} {...askProps}>
                {p.permission.act}
              </Button>
            ) : (
              <Button variant="outlined" size="sm" {...howButton(p.permission.how)}>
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
      {permissions ? (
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
                    <RowButton onClick={() => ask(r.id)} {...askProps}>
                      {r.act}
                    </RowButton>
                  ) : (
                    <RowButton {...howButton(r.how)}>{r.act}</RowButton>
                  )
                ) : undefined
              }
            />
          ))}
          {p.permissions.length === 0 && p.emptyPermission ? (
            <SettingRow name={p.emptyPermission.name} detail={p.emptyPermission.detail} />
          ) : null}
          <SettingNote>許可が無い端末にはプッシュが出ない。受け箱とメールには届く</SettingNote>
        </SettingCard>
      ) : null}
      <SettingCard title="通知の受け方" labelledBy="app-notify">
        <SettingRow
          name="通知の種類ごとに、メールとプッシュを選ぶ"
          detail="受け箱（ベル）と静かにする時間も同じ所。端末ごとには選ばない"
          actions={<TextLink href={p.noticesHref}>お知らせ で決める</TextLink>}
        />
      </SettingCard>
      <HowDialog platform={how} onClose={() => setHow(null)} />
    </AppSetupFrame>
  );
}
