"use client";
// 一覧で選んだチケットをまとめて変える小窓（K-2055・D-211）。担当者か期限を変える BulkFieldDialog と、分けて伝える BulkResultDialog。
//   値を受け取って描き、確かめるだけ（口は呼ばない・送るのは use-list-bulk.tsx）。親チケットは親を決める小窓 ParentDialog をそのまま使う。
//   理由は担当者と期限で必須（D-125.33）。断りは理由の欄の下・値の欄の下・小窓の上に分け、書いた中身は消さない
import { useState } from "react";
import { Button, Checkbox, Dialog, KSelect, NoticeBox, TextArea, TextField, type KOption } from "@/components/k";
import { catalogMessage } from "@/features/F5/approve-complete/message";
import { checkReason, isPast, jstToday } from "@/features/F7/due/due-dates";
import { byState, type BulkChange, type BulkResult, type BulkTarget } from "./bulk-send";
import "./list-pick-bar.css";

/** 小窓の頭に名前を出す件数（後ろは「ほか N 件」） */
const NAMED = 3;
/** 選んだ物の字：「EG-101 見積・EG-102 請求 ほか 4 件」 */
export function targetsText(targets: readonly BulkTarget[]): string {
  const named = targets
    .filter((_, i) => i < NAMED)
    .map((t) => `${t.number} ${t.title}`)
    .join("・");
  return targets.length > NAMED ? `${named} ほか ${targets.length - NAMED} 件` : named;
}

/** 理由の欄の下に出す番号・値の欄の下に出す番号 */
const REASON_CODES = new Set(["E-HND-007", "E-DUE-001", "E-DUE-002"]);
const VALUE_CODES = new Set(["E-HND-013", "E-VAL-012"]);

export interface BulkFieldDialogProps {
  kind: "assignee" | "due";
  targets: readonly BulkTarget[];
  people: readonly { id: string; name: string }[];
  busy: boolean;
  /** 口が断った番号（無ければ null） */
  refused: string | null;
  onSubmit: (change: BulkChange) => void;
  onClose: () => void;
}

export function BulkFieldDialog({ kind, targets, people, busy, refused, onSubmit, onClose }: BulkFieldDialogProps) {
  const assignee = kind === "assignee";
  const today = jstToday(new Date());
  const [who, setWho] = useState<string | null>(null);
  const [day, setDay] = useState(today);
  const [clear, setClear] = useState(false);
  const [reason, setReason] = useState("");
  /** 手元の確かめの番号（押すたびに作り直す） */
  const [local, setLocal] = useState<readonly string[]>([]);
  const codes = refused === null ? local : [...local, refused];
  const textIn = (set: ReadonlySet<string>): string | null => {
    const hit = codes.find((c) => set.has(c));
    return hit === undefined ? null : catalogMessage(hit);
  };
  const box = codes.find((c) => !REASON_CODES.has(c) && !VALUE_CODES.has(c));

  const submit = () => {
    if (busy) return;
    const r = checkReason(reason);
    const wrong: string[] = [];
    // 担当者の理由に長さの上限は無い（渡す口と同じ）
    if (assignee && who === null) wrong.push("E-HND-013");
    if (!assignee && !clear && (day === "" || isPast(day, today))) wrong.push("E-VAL-012");
    if (assignee ? r.value === "" : r.code !== null) wrong.push(assignee ? "E-HND-007" : r.code!);
    setLocal(wrong);
    if (wrong.length > 0) return;
    onSubmit(
      assignee ? { assignee_member_id: who!, reason: r.value } : { due_on: clear ? null : day, reason: r.value },
    );
  };
  const options: KOption[] = people.map((p) => ({
    value: p.id,
    label: p.name,
    look: { kind: "person", id: p.id, name: p.name },
  }));
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o && !busy) onClose();
      }}
      title={assignee ? "担当者をまとめて変える" : "期限をまとめて変える"}
      target={targetsText(targets)}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={onClose}>
            やめる
          </Button>
          <Button loading={busy} onClick={submit}>
            {targets.length} 件を変える
          </Button>
        </>
      }
    >
      <div className="k-dialog-stack">
        {box ? <NoticeBox>{catalogMessage(box)}</NoticeBox> : null}
        {assignee ? (
          <KSelect
            label="新しい担当者"
            name="assignee"
            required
            searchable
            placeholder="人を選ぶ"
            value={who}
            options={options}
            onChange={setWho}
            error={textIn(VALUE_CODES)}
            description="グループを管理していれば、すぐ担当者が替わります。自分が担当のチケットは、相手が受けるまで替わりません"
          />
        ) : (
          <>
            <TextField
              name="due_on"
              label="新しい期限"
              type="date"
              required={!clear}
              disabled={clear}
              value={clear ? "" : day}
              error={textIn(VALUE_CODES)}
              onChange={(e) => setDay(e.target.value)}
            />
            <Checkbox checked={clear} data-choice="f4-list-bulk" onChange={(e) => setClear(e.target.checked)}>
              期限をなくす
            </Checkbox>
          </>
        )}
        <TextArea
          name="reason"
          label="理由"
          required
          hint="それぞれのチケットに残ります"
          value={reason}
          error={textIn(REASON_CODES)}
          rows={2}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
    </Dialog>
  );
}

function Rows({ title, rows }: { title: string; rows: readonly (BulkTarget & { message?: string })[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="k-list-bulk-part">
      <h3>
        {title}（{rows.length} 件）
      </h3>
      <ul aria-label={title}>
        {rows.map((r) => (
          <li key={r.id}>
            <span>
              {r.number} {r.title}
            </span>
            {r.message ? <span className="k-list-bulk-why">{r.message}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 通った物・頼んだ物・通らなかった物を分けて伝える */
export function BulkResultDialog({ result, onClose }: { result: BulkResult; onClose: () => void }) {
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={result.skipped.length > 0 ? "変えられなかったチケットがあります" : "引き継ぎを頼みました"}
      {...(result.skipped.length > 0 ? { subtitle: "変えられなかったチケットは、選んだまま残っています" } : {})}
      actions={<Button onClick={onClose}>閉じる</Button>}
    >
      <div className="k-dialog-stack">
        <Rows title="変えられなかった" rows={result.skipped} />
        <Rows title="引き継ぎを頼んだ（相手が受けるまで担当者は替わりません）" rows={byState(result, "asked")} />
        <Rows title="変えた" rows={byState(result, "changed")} />
        <Rows title="もうその値だった" rows={byState(result, "same")} />
      </div>
    </Dialog>
  );
}
