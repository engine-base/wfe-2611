"use client";
// 運営：AI の使用量の上限を変える前の本人確認の小窓を置く所（K-2012）。
//   確かめ方（パスキーかパスワードか）は features/F1/security/step-up-shape.tsx だけが決めるので、この画面は小窓を自分で組まない。
//   本体では入れ物が本人確認の部品（StepUp）を渡し、下絵では下絵の描き手（app/(dev)/dev/mock/v2/render.tsx）が見た目だけの小窓を渡す。
//   渡されていなければ何も出さない
import { createContext, useContext, type ReactNode } from "react";

export interface LimitConfirmSlotProps {
  /** 何の前の確かめか */
  reason: string;
  /** 確かめられなかった時の文（無ければ null） */
  error: string | null;
  onCancel: () => void;
  onSubmit: () => void;
}

const Slot = createContext<((p: LimitConfirmSlotProps) => ReactNode) | null>(null);

export const LimitConfirmProvider = Slot.Provider;

export function LimitConfirmSlot(p: LimitConfirmSlotProps) {
  const render = useContext(Slot);
  return render ? <>{render(p)}</> : null;
}
