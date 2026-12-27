"use client";
// 運営：配るもの の、入れて決める小窓の枠（K-2011）。本体の Dialog に、足の「やめる」と主のボタンを付けただけ（見た目だけ・値は持たない）。
//   作る・アップロード・プランを足す／直す・フックを足す／直す の小窓が同じ枠を使う（小窓ごとに同じ足を書かない）
import type { ReactNode } from "react";
import { Button, Dialog } from "@/components/k";

export interface FormDialogProps {
  title: string;
  /** 頭の題の下の補足（何を決める小窓か） */
  subtitle?: string;
  /** 主のボタンの字。無ければ主のボタンを出さない（足は「やめる」だけ） */
  saveLabel?: string;
  /** 主のボタンを押せない（まだ選んでいない など） */
  saveDisabled?: boolean;
  /** 答えを待っている間：主のボタンは処理中・「やめる」も押せない */
  busy?: boolean;
  /** 幅の広い小窓（欄が多い時） */
  wide?: boolean;
  onSave?: (() => void) | undefined;
  onClose: (() => void) | undefined;
  children: ReactNode;
}

const noop = () => undefined;

export function FormDialog(p: FormDialogProps) {
  const close = p.onClose ?? noop;
  return (
    <Dialog
      open
      {...(p.wide ? { size: "connect" as const } : {})}
      title={p.title}
      {...(p.subtitle ? { subtitle: p.subtitle } : {})}
      onOpenChange={(o) => {
        if (!o && !p.busy) close();
      }}
      actions={
        <>
          <Button variant="outlined" disabled={p.busy ?? false} onClick={close}>
            やめる
          </Button>
          {p.saveLabel ? (
            <Button loading={p.busy ?? false} disabled={p.saveDisabled ?? false} onClick={p.onSave ?? noop}>
              {p.saveLabel}
            </Button>
          ) : null}
        </>
      }
    >
      {p.children}
    </Dialog>
  );
}
