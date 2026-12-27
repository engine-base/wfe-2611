"use client";
// 台帳の 1 件 の下絵の入れ物（K-2004）：いまの段階・開いている小窓・項目の並びを持ち、押したら実際に開く・進む。views は描くだけ。
//   「次の段階へ（受注）」→ 小窓 →「受注にする」で小窓が閉じ、頭の段階の札が変わり、知らせが出る（止まっている札と次の一手は消える）。
//   「追加項目を足す」「並べ替える」→ 小窓 → 名前と種類を入れて「足す」で並びに入る・× で消える →「決める」で「この件について」に項目が増える。
//   小窓の「やめる」・×・Esc は閉じるだけ（小窓の中で変えた物は捨てる）。状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { mockHref } from "@/features/V2/soon";
import { RecordDetailView } from "./views";
import type { RecordDetailViewProps, RecordField, RecordFieldsEdit, RecordMove } from "./views";

type FieldDefs = RecordFieldsEdit["defs"];

export function RecordDetailFlow({
  init,
  move,
  edit,
}: {
  init: RecordDetailViewProps;
  /** 「次の段階へ」の小窓の見本（行き先の段階の名前は、いまの次の段階に替える） */
  move: RecordMove;
  /** 「追加項目を足す・並べ替える」の小窓の見本 */
  edit: RecordFieldsEdit;
}) {
  const [stage, setStage] = useState(init.stage);
  const [moved, setMoved] = useState(false);
  const [moveOpen, setMoveOpen] = useState(init.move !== undefined);
  const [fields, setFields] = useState<readonly RecordField[]>(init.fields);
  /** 決めた項目の並び（台帳の形）と、小窓の中で直している並び（開いている間だけ） */
  const [defs, setDefs] = useState<FieldDefs>((init.editFields ?? edit).defs);
  const [draft, setDraft] = useState<FieldDefs | undefined>(init.editFields?.defs);
  const [made, setMade] = useState(0);

  const at = init.stages.findIndex((s) => s.name === stage);
  const here = init.stages[at];
  const next = moved ? (here?.done ? undefined : init.stages[at + 1]?.name) : init.nextStage;

  return (
    <RecordDetailView
      {...init}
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
        onFieldAdd: (name, type) => {
          if (!draft) return;
          setDraft([...draft, { id: `new-${made}`, name, type, required: false }]);
          setMade(made + 1);
        },
        onFieldRemove: (id) => {
          if (draft) setDraft(draft.filter((d) => d.id !== id));
        },
      }}
    />
  );
}
