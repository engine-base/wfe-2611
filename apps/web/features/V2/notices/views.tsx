"use client";
// 自分の設定 › お知らせ /notifications に「プッシュ」を足した形の下絵（K-2009）。値を受け取って描くだけ（口は呼ばない）。
//   通知の種類ごとの表は、ここに 1 つだけ（決める人 2026-12-27「PC と iPhone でやるというよりかは、メールか、プッシュか」）。
//   土台は本体の お知らせ（features/F10/account/notify.tsx）そのまま：頁の外側とワークスペースごとのタブ（NotifyBody）・静かにする時間（QuietCard）は本体の部品。
//   「出来事」の箱だけ、本体の EventRows と同じ部品・同じ行の形（SettingCard・SettingRow・Checkbox size sm・k-f10a-ev）で、
//   届け方を ベル・メール・プッシュ の 3 つにして描く（本体の EventRows は届け方が ベル・メール で固定・props で足せない。本体は書き換えていない）。
//   印を付けたらすぐ保存（本体と同じ・保存のボタンは無い）。止められない通知（新しい端末で入った）は本体と同じく押せない形
import { Checkbox, TextLink } from "@/components/k";
import { SettingCard, SettingNote, SettingRow } from "@/components/k/setting-parts";
import { NotifyBody, QuietCard } from "@/features/F10/account/notify";

/** 届け方：受け箱（ベル）・メール・プッシュ（アプリ） */
export type NotifyChannel = "bell" | "mail" | "push";
export const CHANNELS: readonly { key: NotifyChannel; label: string }[] = [
  { key: "bell", label: "ベル" },
  { key: "mail", label: "メール" },
  { key: "push", label: "プッシュ" },
];

export interface NotifyRow {
  id: string;
  event: string;
  detail?: string;
  bell: boolean;
  mail: boolean;
  push: boolean;
  /** 止められない（安全のため） */
  fixed?: boolean;
}

export interface NoticesViewProps {
  /** タブに並べるワークスペースの名前 */
  workspaces: readonly string[];
  notify: readonly NotifyRow[];
  /** 端末の状態（アプリが入っているか・通知を許可しているか）を見る頁（自分の設定 › アプリと通知） */
  appHref: string;
  /** 届け方の印を変えた時（出来事の id・届け方・付けたか） */
  onNotify?: (id: string, channel: NotifyChannel, on: boolean) => void;
}

function EventCard(p: NoticesViewProps) {
  return (
    <SettingCard title="出来事" aside="受け箱（ベル）・メール（まとめて）・プッシュ（アプリ）" labelledBy="nt-events">
      {p.notify.map((r) => (
        <SettingRow
          key={r.id}
          name={r.event}
          detail={r.detail}
          actions={
            <span className="k-f10a-ev">
              {CHANNELS.map((c) => (
                <Checkbox
                  key={c.key}
                  size="sm"
                  defaultChecked={r[c.key]}
                  disabled={r.fixed}
                  data-choice="v2-notices"
                  onChange={(e) => p.onNotify?.(r.id, c.key, e.target.checked)}
                >
                  {c.label}
                </Checkbox>
              ))}
            </span>
          }
        />
      ))}
      <SettingNote>
        メールは、受け箱で読んでいないものを 30
        分ごとにまとめて送る。プッシュは、アプリを入れて通知を許可した端末に届く（端末の状態は{" "}
        <TextLink href={p.appHref}>アプリと通知</TextLink> で見る）
      </SettingNote>
    </SettingCard>
  );
}

export function NoticesView(p: NoticesViewProps) {
  return (
    <NotifyBody
      // 入っているワークスペースが 1 つだけなら、タブも「ワークスペースごとに決める」の字も写すボタンも出さない（決める人 2026-12-27）
      single={p.workspaces.length === 1}
      // 写す先を選ぶ小窓は本体に在る物（この下絵では開かない）：準備中の形
      copyDisabled={{ title: "この設定をほかのワークスペースにも写す（準備中）" }}
      tabs={p.workspaces.map((w, i) => ({
        value: String(i),
        label: w,
        panel: (
          <div className="k-f10a-panel">
            <EventCard {...p} />
            {/* 静かにする時間は、メールとプッシュの両方を止める（決める人 2026-12-27）。ベルは本体の今の動きのまま貯まる */}
            <QuietCard what="メールとプッシュ" />
          </div>
        ),
      }))}
    />
  );
}
