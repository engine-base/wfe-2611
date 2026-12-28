"use client";
// 設定の区画「期限と詰まりの印」（K-1957・D-125.97「日数は会社が決める」）：3 つの日数を選ぶだけの部品（口は use-signals.ts）。
//   値を渡さない呼び方（下絵）は初めの値で描く。管理者でない人・送っている間は選べない
import type { ReactNode } from "react";
import { Callout, KSelect } from "@/components/k";
import { SettingCard, SettingRow } from "@/components/k/setting-parts";
import { SIGNAL_ROWS, signalChoices, type SignalKey, type Signals } from "./settings-shape";

const FIRST: Signals = { due_soon_days: 2, stuck_hold_days: 7, stuck_reply_days: 3 };

export interface SignalsCardProps {
  signals?: Signals | undefined;
  disabled?: boolean;
  notice?: ReactNode;
  onPick?: ((key: SignalKey, days: number) => void) | undefined;
}

export function SignalsCard({ signals = FIRST, disabled = false, notice, onPick }: SignalsCardProps) {
  return (
    <SettingCard title="期限と詰まりの印" aside="変えられるのは管理者だけ" labelledBy="ws-signals">
      {notice ? (
        <li className="k-f10w-fieldrow">
          <Callout tone="danger">{notice}</Callout>
        </li>
      ) : null}
      {SIGNAL_ROWS.map((r) => {
        const now = signals[r.key];
        return (
          <SettingRow
            key={r.key}
            name={r.name}
            detail={r.detail}
            actions={
              <KSelect
                size="row"
                labelHidden
                label={`${r.name}の日数`}
                name={`ws-${r.key}`}
                value={String(now)}
                options={signalChoices(now).map((n) => ({
                  value: String(n),
                  label: `${n} 日`,
                  look: { kind: "plain", name: `${n} 日` } as const,
                }))}
                disabled={disabled}
                onChange={(v) => (v && Number(v) !== now ? onPick?.(r.key, Number(v)) : undefined)}
              />
            }
          />
        );
      })}
    </SettingCard>
  );
}
