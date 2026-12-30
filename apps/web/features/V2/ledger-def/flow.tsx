"use client";
// 台帳の形 の下絵の入れ物（K-2004）：選んでいるグループ・台帳と、段階・項目の並びを持つ。views は描くだけ。
//   「どのグループの台帳か」を選ぶと、そのグループの台帳の段階と項目に替わる（見本の無い組は選べない形）。台帳のタブも同じ。
//   段階の行・項目の行の × を押すと行が消える →「保存する」で知らせが出る・「やめる」で消す前の並びに戻る。
//   段階を足す・名前を変える・追加項目を足す・台帳を足す は小窓（dialogs.tsx・本体と同じ物・K-2064）。段階と項目は並びに入り「保存する」で決まる。台帳は足すとすぐ開く（段階と項目は空）。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { setKey, type LedgerEntry, type RecordsStage } from "@/features/V2/records/ledgers";
import { GROUP_ACCT, GROUP_DEV, GROUP_SALES } from "@/features/V2/records/sample";
import { followLedger } from "@/features/V2/records/mock-ledgers";
import { mockHref } from "@/features/V2/soon";
import { FieldDialog, LedgerAddDialog, StageDialog } from "./dialogs";
import { FIELD_TYPES, LIMITS } from "./sample";
import { typeText } from "./to-view";
import { LedgerDefView, type LedgerDefViewProps } from "./views";

/** 開いた小窓（stage の name は、名前を変える段階。無ければ足す） */
export type LedgerDefOpen = { form: "ledger" } | { form: "stage"; name?: string } | { form: "field" };
const GROUPS = [GROUP_SALES, GROUP_DEV, GROUP_ACCT];

export function LedgerDefFlow({
  init,
  others,
  openAt,
}: {
  init: LedgerDefViewProps;
  /** 選び直せる、ほかのグループの台帳の形（init と同じグループは使わない） */
  others: readonly LedgerDefViewProps[];
  /** 渡すと、その小窓を開いた形 */
  openAt?: LedgerDefOpen;
}) {
  const [cur, setCur] = useState<LedgerDefViewProps>(init);
  /** 最後に保存した形（「やめる」で戻る先） */
  const [saved, setSaved] = useState<LedgerDefViewProps>(init);
  const [dialog, setDialog] = useState<LedgerDefOpen | undefined>(openAt);
  const [made, setMade] = useState(0);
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
  /** いま見ている台帳の段階の並びを替える */
  const putStages = (stages: readonly RecordsStage[]): void =>
    setCur({
      ...cur,
      sets: cur.sets.map((s) =>
        s === set ? { ...s, ledgers: s.ledgers.map((l) => (l === ledger ? { ...l, stages } : l)) } : s,
      ),
    });
  const close = (): void => setDialog(undefined);
  const stages = ledger?.stages ?? [];
  const editing = dialog?.form === "stage" ? stages.find((s) => s.name === dialog.name) : undefined;
  const addLedger = (name: string, groupId: string | null): void => {
    const entry: LedgerEntry = { id: `new-${made}`, name, count: 0, stages: [] };
    const key = groupId ?? "all";
    const group = GROUPS.find((g) => g.id === groupId);
    const sets = cur.sets.some((s) => setKey(s) === key)
      ? cur.sets.map((s) => (setKey(s) === key ? { ...s, ledgers: [...s.ledgers, entry] } : s))
      : [...cur.sets, { ...(group ? { group } : {}), ledgers: [entry] }];
    const next: LedgerDefViewProps = { sets, group: key, current: entry.id, fields: [] };
    setCur(next);
    setSaved(next);
    setMade(made + 1);
    close();
    notify(`台帳「${name}」を足しました`, { description: "段階と項目を決めて保存すると、台帳で使えます" });
  };
  return (
    <>
      <LedgerDefView
        {...cur}
        recordsHref={mockHref("records")}
        onAskManager={() => notify("マネージャーに頼みました")}
        acts={{
          onGroup: (key) => open(pool.find((x) => x.group === key)),
          onLedger: (id) => open(pool.find((x) => x.current === id)),
          groupOff: init.sets.map(setKey).filter((key) => !pool.some((x) => x.group === key)),
          onStageRemove: (name) => putStages(stages.filter((s) => s.name !== name)),
          onLedgerAdd: () => setDialog({ form: "ledger" }),
          onStageAdd: () => setDialog({ form: "stage" }),
          onStageEdit: (name) => setDialog({ form: "stage", name }),
          onFieldAdd: () => setDialog({ form: "field" }),
          onFieldRemove: (id) => setCur({ ...cur, fields: cur.fields.filter((f) => f.id !== id) }),
          onSave: () => {
            setSaved(cur);
            notify("台帳の形を保存しました");
          },
          onCancel: () => setCur(saved),
        }}
      />
      {dialog?.form === "ledger" ? (
        <LedgerAddDialog
          groups={GROUPS}
          group={set?.group?.id ?? null}
          nameMax={LIMITS.name}
          unsaved={cur !== saved}
          onAdd={(v) => addLedger(v.name, v.group)}
          onClose={close}
        />
      ) : null}
      {dialog?.form === "stage" ? (
        <StageDialog
          {...(editing ? { init: { name: editing.name, color: editing.color, done: editing.done === true } } : {})}
          taken={stages.filter((s) => s !== editing).map((s) => s.name)}
          nameMax={LIMITS.name}
          onDone={(v) => {
            putStages(editing ? stages.map((s) => (s === editing ? v : s)) : [...stages, v]);
            close();
          }}
          onClose={close}
        />
      ) : null}
      {dialog?.form === "field" ? (
        <FieldDialog
          types={FIELD_TYPES}
          taken={cur.fields.map((f) => f.name)}
          nameMax={LIMITS.name}
          optionMax={LIMITS.options}
          optionChars={LIMITS.optionChars}
          onDone={(v) => {
            const added = { id: `new-${made}`, name: v.name, type: typeText(v, FIELD_TYPES), required: v.required };
            setCur({ ...cur, fields: [...cur.fields, added] });
            setMade(made + 1);
            close();
          }}
          onClose={close}
        />
      ) : null}
    </>
  );
}
