"use client";
// 期限を動かす確かめの小窓（キャンバス GtMove・K-482・D-151.11・D-151.12）。ガントで棒を動かしたとき・日の小窓から動かしたときに開く。
//   理由は必須（欄の名前は「理由」・やり取りに残り、担当者に知らせる）。親の期限に収まるかは本当に確かめる（収まらないと「にする」は押せない・D-128.65）。
//   「あとに続くもの」はつながりの「続く」（K-1967）。在れば並べて「一緒に動かす」のチェックを出す（既定は付いた形・D-151.12）。「土日を飛ばす」は土日だけ。
//   形は共通の小窓（components/k の Dialog）。値は全部 props（日付の計算は葉が決める）。
//   動き（K-482）：理由・土日のチェックは on… で画面に渡す（渡さなければ下絵のまま）。口が断った字は小窓の上の role=alert（notice）。
//   送っている間（busy）は「にする」を押せない形にし、Esc・× でも閉じない
import type { ChangeEvent } from "react";
import { Button, Checkbox, Dialog, TextArea } from "@/components/k";
import "../overview/tones.css";
import "./gantt.css";

export const NO_FOLLOWERS = "あとに続くチケットはありません";

export interface MoveFollower {
  text: string;
}

export interface MoveImpactDialogProps {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  ticket: { number: string; title: string };
  /** 「11/05（木）」 */
  from: string;
  to: string;
  /** 「3 日後ろへ」 */
  shift: string;
  /** 親の期限の確かめ（親が無いときは出さない） */
  parent?: { number: string; due: string; fits: boolean };
  /** あとに続くもの（空ならチェックを出さない） */
  followers: readonly MoveFollower[];
  /** 続くものが無いときの字（読んでいる・読めなかった） */
  followEmpty?: string;
  /** 「あとに続くものも 3 日後ろへ動かす」 */
  followLabel: string;
  followNote: string;
  /** 土日を飛ばす */
  weekend: { checked: boolean; note: string };
  /** 担当者の名前（「担当の〇〇さんに知らせる」） */
  owner: string;
  reason: string;
  reasonError?: string | null;
  /** 決める日の字（「11/09 にする」の 11/09） */
  confirmDate: string;
  /** 「あとに続くものも動かす」のチェック（既定は付いた形） */
  followChecked?: boolean;
  /** 口が断った字（小窓の上の赤い箱） */
  notice?: string | null;
  busy?: boolean;
  /** 続く物を読んでいる間（「にする」だけ押せない） */
  waiting?: boolean;
  onReason?: (text: string) => void;
  onWeekend?: (checked: boolean) => void;
  onFollow?: (checked: boolean) => void;
  onConfirm?: () => void;
  onCancel?: () => void;
}

export function MoveImpactDialog(p: MoveImpactDialogProps) {
  const blocked = p.parent ? !p.parent.fits : false;
  return (
    <Dialog
      open={p.open}
      onOpenChange={(o) => {
        if (!o && p.busy) return;
        p.onOpenChange?.(o);
        if (!o) p.onCancel?.();
      }}
      title="期限を動かしますか"
      target={`${p.ticket.number} ${p.ticket.title}`}
      actions={
        <>
          <Button variant="outlined" disabled={p.busy ?? false} onClick={p.onCancel}>
            やめる（元に戻す）
          </Button>
          <Button disabled={blocked || (p.busy ?? false) || (p.waiting ?? false)} onClick={p.onConfirm}>
            {p.confirmDate} にする
          </Button>
        </>
      }
    >
      {p.notice ? (
        <p className="k-err" role="alert">
          {p.notice}
        </p>
      ) : null}
      <div className="k-f7-gantt-move-dates">
        <span className="k-list-dim">期限</span>
        <b>{p.from}</b>
        <span aria-hidden="true">→</span>
        <b>{p.to}</b>
        <span className="k-list-dim">{p.shift}</span>
      </div>
      {p.parent ? (
        <p className="k-f7-gantt-move-parent" data-fits={p.parent.fits}>
          {p.parent.fits
            ? `親 ${p.parent.number} の期限 ${p.parent.due} には収まる`
            : `親 ${p.parent.number} の期限 ${p.parent.due} を過ぎるので、動かせません`}
        </p>
      ) : null}
      <div className="k-f7-gantt-move-follow">
        <b>あとに続くものにかかる</b>
        {p.followers.length === 0 ? (
          <span>{p.followEmpty ?? NO_FOLLOWERS}</span>
        ) : (
          p.followers.map((f) => <span key={f.text}>{f.text}</span>)
        )}
      </div>
      <div className="k-f7-gantt-move-checks">
        {p.followers.length === 0 ? null : (
          <Checkbox
            className="k-f7-gantt-move-check"
            data-choice="f7-move-impact"
            checked={p.followChecked ?? true}
            onChange={(e: ChangeEvent<HTMLInputElement>) => p.onFollow?.(e.target.checked)}
          >
            {p.followLabel}
            <span className="k-list-dim">{p.followNote}</span>
          </Checkbox>
        )}
        <Checkbox
          className="k-f7-gantt-move-check"
          data-choice="f7-move-impact"
          {...(p.onWeekend
            ? {
                checked: p.weekend.checked,
                onChange: (e: ChangeEvent<HTMLInputElement>) => p.onWeekend?.(e.target.checked),
              }
            : { defaultChecked: p.weekend.checked })}
        >
          土日を飛ばす
          <span className="k-list-dim">{p.weekend.note}</span>
        </Checkbox>
      </div>
      <TextArea
        name="reason"
        label="理由"
        required
        hint={`やり取りに残り、担当の${p.owner}さんに知らせる`}
        {...(p.onReason
          ? { value: p.reason, onChange: (e: ChangeEvent<HTMLTextAreaElement>) => p.onReason?.(e.target.value) }
          : { defaultValue: p.reason })}
        error={p.reasonError ?? null}
        rows={2}
      />
    </Dialog>
  );
}
