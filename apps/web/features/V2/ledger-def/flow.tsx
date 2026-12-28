"use client";
// 台帳の形 の下絵の入れ物（K-2004）：選んでいるグループ・台帳と、段階・項目の並びを持つ。views は描くだけ。
//   「どのグループの台帳か」を選ぶと、そのグループの台帳の段階と項目に替わる（見本の無い組は選べない形）。台帳のタブも同じ。
//   段階の行・項目の行の × を押すと行が消える →「保存する」で知らせが出る・「やめる」で消す前の並びに戻る。
//   段階を足す・名前を変える・追加項目を足す・台帳を足す は、入れる欄の形がまだ無いので準備中の形（views）。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { setKey } from "@/features/V2/records/ledgers";
import { followLedger } from "@/features/V2/records/mock-ledgers";
import { mockHref } from "@/features/V2/soon";
import { LedgerDefView, type LedgerDefViewProps } from "./views";

export function LedgerDefFlow({
  init,
  others,
}: {
  init: LedgerDefViewProps;
  /** 選び直せる、ほかのグループの台帳の形（init と同じグループは使わない） */
  others: readonly LedgerDefViewProps[];
}) {
  const [cur, setCur] = useState<LedgerDefViewProps>(init);
  /** 最後に保存した形（「やめる」で戻る先） */
  const [saved, setSaved] = useState<LedgerDefViewProps>(init);
  const pool = [init, ...others.filter((o) => o.group !== init.group)];
  const set = cur.sets.find((s) => setKey(s) === cur.group) ?? cur.sets[0];
  const ledger = set?.ledgers.find((l) => l.id === cur.current) ?? set?.ledgers[0];
  const open = (next: LedgerDefViewProps | undefined): void => {
    if (!next) return;
    // 断る形・AI が止まっている形は、最初の値のまま引き継ぐ
    const shown = { ...next, forbidden: init.forbidden, aiStopped: init.aiStopped };
    setCur(shown);
    setSaved(shown);
    if (next.current) followLedger("ledger-def", next.current);
  };
  return (
    <LedgerDefView
      {...cur}
      recordsHref={mockHref("records")}
      onAskManager={() => notify("マネージャーに頼みました")}
      acts={{
        onGroup: (key) => open(pool.find((x) => x.group === key)),
        onLedger: (id) => open(pool.find((x) => x.current === id)),
        groupOff: init.sets.map(setKey).filter((key) => !pool.some((x) => x.group === key)),
        onStageRemove: (name) => {
          if (!set || !ledger) return;
          const stages = ledger.stages.filter((s) => s.name !== name);
          setCur({
            ...cur,
            sets: cur.sets.map((s) =>
              s === set ? { ...s, ledgers: s.ledgers.map((l) => (l === ledger ? { ...l, stages } : l)) } : s,
            ),
          });
        },
        onFieldRemove: (id) => setCur({ ...cur, fields: cur.fields.filter((f) => f.id !== id) }),
        onSave: () => {
          setSaved(cur);
          notify("台帳の形を保存しました");
        },
        onCancel: () => setCur(saved),
      }}
    />
  );
}
