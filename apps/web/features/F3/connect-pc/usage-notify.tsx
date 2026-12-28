"use client";
// 「超えそうなとき」の 1 行目：N% を超えたら知らせる（K-1959）。割合は本人が選ぶ（値は口 getMyUsage の notify_at_percent・書くのは updateMyUsage）。
//   見せるだけの部品（口は use-usage.ts）。値を読む前・読めなかった時は「切」の形で押せない
import { KSelect } from "@/components/k";
import { Switch } from "@/components/k/switch";
import { RowNote } from "./pc-row-parts";
import { NOTIFY_DEFAULT, notifyChoices } from "./usage-text";

export interface NotifySetting {
  /** 知らせる割合。null＝知らせない */
  at: number | null;
  busy: boolean;
  /** 書けなかった時の文 */
  error: string | null;
  onChange: (at: number | null) => void;
}

export function NotifyRow({ notify }: { notify: NotifySetting | null }) {
  const at = notify?.at ?? null;
  const label = `${at ?? NOTIFY_DEFAULT}% を超えたら知らせる`;
  return (
    <>
      <div className="k-pc-set-row" data-notify-at={notify ? String(at ?? "off") : undefined}>
        <span className="k-pc-set-label">{label}</span>
        {notify && at !== null ? (
          <KSelect
            size="row"
            labelHidden
            label="知らせる割合"
            name="usage-notify-at"
            value={String(at)}
            options={notifyChoices(at).map((n) => ({
              value: String(n),
              label: `${n}%`,
              look: { kind: "plain", name: `${n}%` } as const,
            }))}
            disabled={notify.busy}
            onChange={(v) => (v && Number(v) !== at ? notify.onChange(Number(v)) : undefined)}
          />
        ) : null}
        <Switch
          checked={at !== null}
          label={label}
          {...(!notify
            ? { lockedNote: "いまは選べません" }
            : notify.busy
              ? { lockedNote: "保存しています" }
              : { onToggle: () => notify.onChange(at === null ? NOTIFY_DEFAULT : null) })}
        />
      </div>
      {notify?.error ? <RowNote tone="danger">{notify.error}</RowNote> : null}
    </>
  );
}
