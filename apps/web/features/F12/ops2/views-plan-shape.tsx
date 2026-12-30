// プランの「上限と知らせ」の升と小窓（K-2029）。値と関数を受け取って描くだけ（口は呼ばない）。
//   升：案を作る頁の「変えるところ」の空いた升に置く。小窓：人数の上限を決めない・運営が用意する API の上限・ファイルの上限（K-2066）・上限の行（足す・直す・外す）・知らせる %。
//   上限の行の種類と数は決め打ちにしない（運営が名前・数・単位・説明を自由に決める）。値の作り方と誤りの字は plan-shape.ts
import type { ChangeEvent, ReactNode } from "react";
import { Button, Checkbox, Dialog, TextField } from "@/components/k";
import {
  addQuotaRow,
  FILE_LIMITS,
  fileLimitOf,
  fileLimitText,
  isFixedRow,
  isManagedRow,
  MANAGED_LABEL,
  MANAGED_UNIT,
  managedLimitOf,
  managedText,
  notifyText,
  QUOTA_LABEL_MAX,
  QUOTA_MAX,
  QUOTA_NOTE_MAX,
  QUOTA_UNIT_MAX,
  removeQuotaRow,
  setFileLimit,
  setManaged,
  setQuotaRow,
  type PlanShapeForm,
  type PlanShapeNow,
  type QuotaRow,
  type ShapeErrors,
} from "./plan-shape";
import "@/features/F12/ops/ops.css";
import "./ops2.css";

export interface PlanShapeCellProps {
  /** 升の字（shapeSummary の答え） */
  summary: string;
  onOpen: () => void;
  disabled?: boolean;
  /** 升の下の誤りの字（口が値を断ったとき） */
  error?: string | null | undefined;
}
/** 案を作る頁の升：今の形の字と、小窓を開くボタン */
export function PlanShapeCell({ summary, onOpen, disabled = false, error }: PlanShapeCellProps): ReactNode {
  return (
    <div className="k-oq-shape" data-testid="plan-shape-cell">
      <span className="k-label">上限と知らせ</span>
      <p className="k-op-note-text">{summary}</p>
      <div>
        <Button size="sm" variant="outlined" disabled={disabled} onClick={onOpen}>
          上限と知らせを変える…
        </Button>
      </div>
      {error ? (
        <p className="k-op-alert" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface PlanShapeDialogProps {
  form: PlanShapeForm;
  /** いまの版の形（欄の下に出す） */
  now: PlanShapeNow;
  errors: ShapeErrors;
  onChange: (f: PlanShapeForm) => void;
  onClose: () => void;
  onDone: () => void;
}
type RowKey = keyof Omit<QuotaRow, "key">;
const FULL = `上限の行は ${QUOTA_MAX} 行までです`;

/** 小窓「上限と知らせ」。［この形にする］で頁が値を持つ（誤りが在れば頁が閉じない） */
export function PlanShapeDialog({ form, now, errors, onChange, onClose, onDone }: PlanShapeDialogProps): ReactNode {
  const full = form.quotas.length >= QUOTA_MAX;
  const managed = form.quotas.findIndex(isManagedRow);
  const rows = form.quotas.map((q, i) => ({ q, i })).filter(({ q }) => !isFixedRow(q));
  const cell = (i: number, k: RowKey) => ({
    value: form.quotas[i]?.[k] ?? "",
    onChange: (e: ChangeEvent<HTMLInputElement>) => onChange(setQuotaRow(form, i, { [k]: e.target.value })),
    error: errors.rows[i]?.[k],
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="connect"
      title="上限と知らせ"
      actions={
        <>
          <Button variant="outlined" onClick={onClose}>
            やめる
          </Button>
          <Button onClick={onDone}>この形にする</Button>
        </>
      }
    >
      <div className="k-op-form">
        <Checkbox
          name="members_none"
          checked={form.membersNone}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onChange({ ...form, membersNone: e.target.checked })}
        >
          人数の上限を決めない（上限なし）
        </Checkbox>
        <div className="k-op-form-group">
          <span className="k-label">{MANAGED_LABEL}</span>
          <Checkbox
            name="managed_none"
            checked={managed < 0}
            disabled={managed < 0 && full}
            onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(setManaged(form, !e.target.checked))}
          >
            運営が用意する API の上限を決めない（上限なし）
          </Checkbox>
          {managed < 0 ? (
            <p className="k-op-note-text">
              {full
                ? `${FULL}。付けるには、下の行を 1 つ外してください`
                : "上限なしです。会社がどれだけ使っても、運営が用意する API は止まりません"}
            </p>
          ) : (
            <TextField
              label={`1 社の月の上限（${MANAGED_UNIT}）`}
              name="managed_amount"
              type="number"
              inputMode="numeric"
              required
              {...cell(managed, "amount")}
              description={`会社の今月の使用量がこの数に届くと、運営が用意する API は止まります ・ いま ${managedText(managedLimitOf(now.quotas))}`}
            />
          )}
        </div>
        {FILE_LIMITS.map((x) => {
          const at = form.quotas.findIndex((q) => q.key === x.key);
          return (
            <div className="k-op-form-group" key={x.key}>
              <span className="k-label">{x.label}</span>
              <Checkbox
                name={`${x.name}_none`}
                checked={at < 0}
                disabled={at < 0 && full}
                onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(setFileLimit(form, x, !e.target.checked))}
              >
                {x.off}
              </Checkbox>
              {at < 0 ? (
                <p className="k-op-note-text">
                  {full ? `${FULL}。付けるには、下の行を 1 つ外してください` : x.noneNote}
                </p>
              ) : (
                <TextField
                  label={`${x.label}の上限（${x.unit}）`}
                  name={`${x.name}_amount`}
                  type="number"
                  inputMode="numeric"
                  required
                  {...cell(at, "amount")}
                  description={`${x.note} ・ いま ${fileLimitText(x, fileLimitOf(x, now.quotas))}`}
                />
              )}
            </div>
          );
        })}
        <div className="k-op-form-group">
          <span className="k-label">上限の行</span>
          <p className="k-op-note-text">
            {rows.length === 0
              ? "上限の行はありません"
              : "プランの説明として出す行です。この数で使用を止めることはありません"}
          </p>
          {rows.map(({ q, i }) => (
            // 行は並びの場所で見分ける（足したばかりの行は key を持たない）
            <div className="k-oq-quota" key={i}>
              <div className="k-oq-grid2">
                <TextField label="名前" name="quota_label" maxLength={QUOTA_LABEL_MAX} {...cell(i, "label")} />
                <TextField label="数" name="quota_amount" type="number" inputMode="numeric" {...cell(i, "amount")} />
                <TextField label="単位" name="quota_unit" maxLength={QUOTA_UNIT_MAX} {...cell(i, "unit")} />
                <TextField label="説明" name="quota_note" maxLength={QUOTA_NOTE_MAX} {...cell(i, "note")} />
              </div>
              <div className="k-oq-end">
                <Button
                  size="sm"
                  variant="outlined"
                  aria-label={`${q.label.trim() || `${rows.findIndex((x) => x.i === i) + 1} 行目`}を外す`}
                  onClick={() => onChange(removeQuotaRow(form, i))}
                >
                  外す
                </Button>
              </div>
            </div>
          ))}
          <div>
            <Button
              size="sm"
              variant="outlined"
              disabled={full}
              {...(full ? { title: FULL } : {})}
              onClick={() => onChange(addQuotaRow(form))}
            >
              行を足す
            </Button>
          </div>
        </div>
        <TextField
          label="知らせる %"
          name="notify_percent"
          type="number"
          inputMode="numeric"
          value={form.notify}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onChange({ ...form, notify: e.target.value })}
          error={errors.notify}
          description={`使用量がこの % に達したら知らせます。決めないなら空のまま ・ いま ${notifyText(now.notify_percent)}`}
        />
      </div>
    </Dialog>
  );
}
