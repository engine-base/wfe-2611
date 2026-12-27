// 運営：プラン の下絵（K-2011）で、本体のプランの画面に今日足した物だけの見た目（決める人 2026-12-27）。値を受け取って描くだけ（口は呼ばない）。
//   頁そのもの（いまのプラン・案を作る・案を決める・記録・Claude から使う）は本体の部品（features/F12/ops2/views-plans.tsx ほか）をそのまま使い、ここには写さない。
//   足した物：箱の札「おすすめ」と「おすすめにする」（1 つだけ選べる・確かめの小窓）／案の欄「名前」「AI の使用量の上限」／決める頁のその 2 行／差し戻す理由の小窓（本体の画面の中の小窓と同じ形）
import type { ChangeEvent, ReactNode } from "react";
import { Badge, Button, Dialog, TextArea, TextField } from "@/components/k";

/** 箱の札：運営がおすすめにしているプラン（本体の「プランを変える」の小窓の札と同じ） */
export function RecommendMark(): ReactNode {
  return <Badge tone="success">おすすめ</Badge>;
}

/** 箱の操作：このプランをおすすめにする（確かめの小窓を開く） */
export function RecommendAct({ name, onClick }: { name: string; onClick: () => void }): ReactNode {
  return (
    <Button size="sm" variant="outlined" aria-label={`${name}をおすすめにする`} onClick={onClick}>
      おすすめにする
    </Button>
  );
}

export interface RecommendConfirmProps {
  /** おすすめにするプランの名前 */
  name: string;
  /** いまのおすすめの名前（無ければ null） */
  now: string | null;
  onClose: () => void;
  onConfirm: () => void;
}
/** おすすめを替える確かめ。おすすめは 1 つだけ（選ぶと前の物から外れる） */
export function RecommendConfirm({ name, now, onClose, onConfirm }: RecommendConfirmProps): ReactNode {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${name}をおすすめにする`}
      actions={
        <>
          <Button variant="outlined" onClick={onClose}>
            やめる
          </Button>
          <Button onClick={onConfirm}>おすすめにする</Button>
        </>
      }
    >
      <p>
        おすすめは 1 つだけです。{now ? `いまのおすすめ（${now}）からは外れます。` : ""}
        顧客の「支払い方法を登録する」と「プランを変える」で、{name}に札「おすすめ」が付き、最初から選ばれます。
        値段と中身は変わりません。
      </p>
    </Dialog>
  );
}

export interface PlanEditExtraProps {
  name: string;
  llmLimit: string;
  /** いまの値（欄の下に出す） */
  now: { name: string; llmLimit: number | undefined };
  errors: { name?: string | undefined; llmLimit?: string | undefined };
  onChange: (patch: { name?: string; llmLimit?: string }) => void;
}
/** 案の「変えるところ」に足す欄：名前・AI の使用量の上限（運営のキーの月の上限・トークン相当・万） */
export function PlanEditExtra({ name, llmLimit, now, errors, onChange }: PlanEditExtraProps): ReactNode {
  return (
    <>
      <TextField
        label="名前"
        name="plan_name"
        maxLength={40}
        value={name}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange({ name: e.target.value })}
        error={errors.name}
        description={`顧客の画面と請求書に出る ・ いま ${now.name}`}
      />
      <TextField
        label="AI の使用量の上限（月・万トークン相当）"
        name="llm_limit"
        type="number"
        inputMode="numeric"
        value={llmLimit}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange({ llmLimit: e.target.value })}
        error={errors.llmLimit}
        description={`運営のキーで使える月の量 ・ ${now.llmLimit === undefined ? "いまは決めていない" : `いま ${now.llmLimit} 万`}`}
      />
    </>
  );
}

/** 前の値 → 後の値（本体の決める頁の「変わること」と同じ見た目） */
export function FromTo({ from, to }: { from: string; to: string }): ReactNode {
  return (
    <span>
      <span className="k-oq-from">{from}</span> → <span className="k-oq-to">{to}</span>
    </span>
  );
}

export interface ReturnDialogProps {
  reason: string;
  onReason: (text: string) => void;
  onClose: () => void;
  onReturn: () => void;
}
/** 差し戻す理由の小窓（本体の案を決める頁の小窓と同じ：理由が空なら押せない） */
export function ReturnDialog({ reason, onReason, onClose, onReturn }: ReturnDialogProps): ReactNode {
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="差し戻す理由"
      actions={
        <>
          <Button variant="outlined" onClick={onClose}>
            やめる
          </Button>
          <Button onClick={onReturn} disabled={reason.trim() === ""}>
            差し戻す
          </Button>
        </>
      }
    >
      <TextArea
        label="理由"
        name="return_reason"
        rows={3}
        required
        description="作った人に届き、記録に残る"
        value={reason}
        onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onReason(e.target.value)}
      />
    </Dialog>
  );
}
