"use client";
// 台帳 の下絵の入れ物（K-2004）：いま見ている台帳・自分のAI の案を配ったか・「リストを取り込む」の小窓の段を持つ。views は描くだけ。
//   「台帳を切り替える」の箱で台帳を選ぶと、その台帳（案件・制作の進み・請求）の中身に替わる。見本の無い台帳（問い合わせ）は選べない形。
//   カード・行の題を押すと台帳の 1 件の下絵へ移る。台帳の形へは題の下のタブで移る。
//   「リストを取り込む」→ 小窓（顧客リストを入れる → 入れる台帳を選ぶ〔いま見ている台帳が最初から選ばれている〕→ 台帳の下書き）
//     →「台帳に入れる」で小窓が閉じ、選んだ台帳に行が増えて知らせが出る（別の台帳を選んだ時は、その台帳に替わる）。やめる・×・Esc は閉じるだけ。
//   「〈台帳の名前〉を足す」→ 小窓（record-form.tsx・本体と同じ物・K-2064）→「足す」で一番上に行が増えて知らせが出る。
//   止まっているものの案の「配る」「私がやる」を押すと、案の箱が消えて知らせが出る。
//   見え方（カンバン／リスト）・絞り込みの札・探す欄は views の中で替わる。状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { mockHref } from "@/features/V2/soon";
import { ADD_FORMS, FORM_PEOPLE, rowOfForm } from "./form-sample";
import { setName } from "./ledgers";
import { followLedger } from "./mock-ledgers";
import { ListImportDialog, type ListImportDraft, type ListImportStep } from "./list-import";
import { RecordFormDialog } from "./record-form";
import { initValues } from "./record-form-shape";
import { RecordsView, type RecordsRow, type RecordsViewProps } from "./views";

/** 小窓の中の今（開いていない時は undefined） */
interface ImportNow {
  step: ListImportStep;
  picked: boolean;
  /** 入れる台帳の id */
  target: string;
}

export function RecordsFlow({
  init,
  others,
  listImport,
  importAt,
  addOpen = false,
}: {
  init: RecordsViewProps;
  /** 切り替えられる、ほかの台帳の中身（init と同じ台帳は使わない） */
  others: readonly RecordsViewProps[];
  /** 「リストを取り込む」の見本（自分のAI が読んだ台帳の下書き） */
  listImport: ListImportDraft;
  /** 渡すと「リストを取り込む」の小窓を、その段で開いた形 */
  importAt?: ListImportStep;
  /** 「〈台帳の名前〉を足す」の小窓を開いた形 */
  addOpen?: boolean;
}) {
  const [cur, setCur] = useState<RecordsViewProps>(init);
  const [dealt, setDealt] = useState(false);
  const [imp, setImp] = useState<ImportNow | undefined>(
    importAt ? { step: importAt, picked: importAt !== "file", target: init.ledgerId ?? "" } : undefined,
  );
  const [adding, setAdding] = useState(addOpen);
  /** 取り込んで・足して増えた行（台帳の id ごと） */
  const [added, setAdded] = useState<Readonly<Record<string, readonly RecordsRow[]>>>({});
  const pool = [init, ...others.filter((o) => o.ledgerId !== init.ledgerId)];
  const off = (init.ledgerSets ?? [])
    .flatMap((s) => s.ledgers.map((l) => l.id))
    .filter((id) => !pool.some((x) => x.ledgerId === id));
  const done = (title: string): void => {
    setDealt(true);
    notify(title);
  };
  const targets = (init.ledgerSets ?? []).flatMap((s) =>
    s.ledgers.map((l) => ({
      value: l.id,
      label: `${setName(s.group)} › ${l.name}`,
      ...(off.includes(l.id) ? { disabled: true } : {}),
    })),
  );
  const target = pool.find((x) => x.ledgerId === imp?.target);
  const importDone = (): void => {
    if (!target?.ledgerId) return;
    const first = target.stages[0]?.name ?? "";
    const rows: RecordsRow[] = listImport.rows.map((r) => ({ id: r.id, title: r.title, stage: first, cells: {} }));
    setAdded({ ...added, [target.ledgerId]: [...rows, ...(added[target.ledgerId] ?? [])] });
    // 入れた台帳を、箱を閉じた形で出す（別の台帳に入れた時は、その台帳に替わる）
    setCur(target === init ? { ...init, switchOpen: false } : target);
    if (target.ledgerId !== cur.ledgerId) followLedger("records", target.ledgerId);
    setImp(undefined);
    notify(`台帳「${target.ledgerName}」に ${rows.length} 件入れました`, {
      description: `段階は「${first}」です。担当と金額は、1 件ずつ開いて入れます`,
    });
  };
  const { stuckAdvice, ...rest } = cur;
  const extra = added[cur.ledgerId ?? ""] ?? [];
  const form = ADD_FORMS[cur.ledgerId ?? ""];
  return (
    <>
      <RecordsView
        key={cur.ledgerId ?? "one"}
        {...rest}
        rows={[...extra, ...cur.rows]}
        {...(extra.length > 0 ? { summary: `${cur.summary}・増えた ${extra.length} 件` } : {})}
        {...(stuckAdvice && !dealt ? { stuckAdvice } : {})}
        switchOpen={cur === init && (init.switchOpen ?? false)}
        recordHref={() => mockHref("record-detail")}
        onImport={() => setImp({ step: "file", picked: false, target: cur.ledgerId ?? "" })}
        onAdd={() => setAdding(true)}
        ledgerOff={off}
        onSwitch={(id) => {
          const next = pool.find((x) => x.ledgerId === id);
          // 選び直した台帳は、箱を閉じた形で出す（最初の値の「箱を開いた形」は引き継がない）
          if (!next) return;
          setCur(next === init ? { ...init, switchOpen: false } : next);
          followLedger("records", id);
        }}
        onDeal={() => done(`${stuckAdvice?.ai ?? "自分のAI"}の案のとおりに配りました`)}
        onSelf={() => done("あなたのチケットにしました")}
      />
      {adding && form ? (
        <RecordFormDialog
          title={`${cur.ledgerName}を足す`}
          spec={form}
          init={initValues(form)}
          people={FORM_PEOPLE}
          onClose={() => setAdding(false)}
          onDone={(v) => {
            const key = cur.ledgerId ?? "";
            setAdded({ ...added, [key]: [rowOfForm(form, v, `made-${extra.length}`), ...extra] });
            setAdding(false);
            notify(`${cur.ledgerName}を足しました`);
          }}
        />
      ) : null}
      {imp ? (
        <ListImportDialog
          step={imp.step}
          picked={imp.picked}
          draft={listImport}
          targets={targets}
          target={imp.target}
          targetName={target?.ledgerName ?? ""}
          knowledgeHref={mockHref("knowledge-upload", "add")}
          onPick={() => setImp({ ...imp, picked: true })}
          onUnpick={() => setImp({ ...imp, picked: false })}
          onTarget={(id) => setImp({ ...imp, target: id })}
          onStep={(step) => setImp({ ...imp, step })}
          onClose={() => setImp(undefined)}
          onDone={importDone}
        />
      ) : null}
    </>
  );
}
