"use client";
// 台帳の 1 件 の下絵の入れ物（K-2004）：いまの段階・開いている小窓・項目の並びを持ち、押したら実際に開く・進む。views は描くだけ。
//   「次の段階へ（受注）」→ 小窓 →「受注にする」で小窓が閉じ、頭の段階の札が変わり、知らせが出る（止まっている札と次の一手は消える）。
//   「追加項目を足す」「並べ替える」→ 小窓 → 名前と種類を入れて「足す」で並びに入る・× で消える →「決める」で「この件について」に項目が増える。
//   「直接編集」→ 小窓（records/record-form.tsx・本体と同じ物・K-2064）→「保存する」で題と「この件について」と本文が替わる。
//   小窓の「やめる」・×・Esc は閉じるだけ（小窓の中で変えた物は捨てる）。状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { mockHref } from "@/features/V2/soon";
import { DEAL_FORM, DEAL_NOW, FORM_PEOPLE, PEOPLE, shownText } from "@/features/V2/records/form-sample";
import { RecordFormDialog } from "@/features/V2/records/record-form";
import type { FormValues } from "@/features/V2/records/record-form-shape";
import { RecordDetailView } from "./views";
import type { RecordDetailViewProps, RecordField, RecordFieldsEdit, RecordMove } from "./views";

type FieldDefs = RecordFieldsEdit["defs"];

export function RecordDetailFlow({
  init,
  move,
  edit,
  editOpen = false,
}: {
  init: RecordDetailViewProps;
  /** 「次の段階へ」の小窓の見本（行き先の段階の名前は、いまの次の段階に替える） */
  move: RecordMove;
  /** 「追加項目を足す・並べ替える」の小窓の見本 */
  edit: RecordFieldsEdit;
  /** 「直接編集」の小窓を開いた形 */
  editOpen?: boolean;
}) {
  const [stage, setStage] = useState(init.stage);
  const [moved, setMoved] = useState(false);
  const [moveOpen, setMoveOpen] = useState(init.move !== undefined);
  const [fields, setFields] = useState<readonly RecordField[]>(init.fields);
  /** 決めた項目の並び（台帳の形）と、小窓の中で直している並び（開いている間だけ） */
  const [defs, setDefs] = useState<FieldDefs>((init.editFields ?? edit).defs);
  const [draft, setDraft] = useState<FieldDefs | undefined>(init.editFields?.defs);
  const [made, setMade] = useState(0);
  const [editing, setEditing] = useState(editOpen);
  const [now, setNow] = useState<FormValues>({ ...DEAL_NOW, body: init.body ?? "" });
  /** 直した値を「この件について」に写す（小窓に無い項目はそのまま） */
  const onEdited = (v: FormValues): void => {
    const changed = DEAL_FORM.fields.filter((f) => v.fields[f.id] !== now.fields[f.id]);
    setFields(
      fields.map((row): RecordField => {
        const f = changed.find((x) => x.name === row.label);
        if (!f) return row;
        const raw = v.fields[f.id] ?? "";
        const text = shownText(f, raw);
        const person = f.column === "owner" ? PEOPLE.find((p) => p.id === raw) : undefined;
        const unit = text && f.type === "money" ? " 円" : "";
        return { label: row.label, value: text ? `${text}${unit}` : "—", ...(person ? { person } : {}) };
      }),
    );
    setNow({ ...v, title: v.title.trim() });
    setEditing(false);
    notify("中身を直しました");
  };

  const at = init.stages.findIndex((s) => s.name === stage);
  const here = init.stages[at];
  const next = moved ? (here?.done ? undefined : init.stages[at + 1]?.name) : init.nextStage;

  return (
    <RecordDetailView
      {...init}
      title={now.title}
      {...(init.body === undefined ? {} : { body: now.body })}
      siblings={init.siblings.map((s) => (s.id === init.id ? { ...s, title: now.title } : s))}
      extra={
        editing ? (
          <RecordFormDialog
            title="直接編集"
            submitLabel="保存する"
            edit
            spec={DEAL_FORM}
            init={now}
            people={FORM_PEOPLE}
            onDone={onEdited}
            onClose={() => setEditing(false)}
          />
        ) : null
      }
      stage={stage}
      fields={fields}
      nextStage={next}
      {...(moved ? { stuck: false, stageNote: "今日 動かしました", ask: undefined } : {})}
      move={moveOpen && next ? { ...move, to: next } : undefined}
      editFields={draft ? { ...edit, defs: draft } : undefined}
      siblingHref={() => mockHref("record-detail")}
      backHref={mockHref("records")}
      acts={{
        onMoveOpen: () => setMoveOpen(true),
        onMoveClose: () => setMoveOpen(false),
        onMoveDone: () => {
          if (!next) return;
          setStage(next);
          setMoved(true);
          setMoveOpen(false);
          notify(`段階を「${next}」にしました`, { description: `${move.ai}が次の仕事を配ります` });
        },
        onEditOpen: () => setEditing(true),
        onFieldsOpen: () => setDraft(defs),
        onFieldsClose: () => setDraft(undefined),
        onFieldsDone: () => {
          if (!draft) return;
          // 足した項目は値がまだ無い行として増え、消した項目は行ごと消える（もとから在る行の値はそのまま）
          const gone = defs.filter((d) => !draft.some((x) => x.id === d.id)).map((d) => d.name);
          const added = draft
            .filter((d) => !defs.some((x) => x.id === d.id))
            .map((d) => ({ label: d.name, value: "—" }));
          setFields([...fields.filter((f) => !gone.includes(f.label)), ...added]);
          setDefs(draft);
          setDraft(undefined);
          notify("項目の並びを決めました");
        },
        onFieldAdd: (name, type, options) => {
          if (!draft) return;
          const text = options ? `${type}（${options.join("／")}）` : type;
          setDraft([...draft, { id: `new-${made}`, name, type: text, required: false }]);
          setMade(made + 1);
        },
        onFieldRemove: (id) => {
          if (draft) setDraft(draft.filter((d) => d.id !== id));
        },
      }}
    />
  );
}
