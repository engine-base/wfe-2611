"use client";
// まだ無い画面 27 個の下絵の描き手（K-2000）：画面の SCREEN（features/V2/<画面>/mock.tsx）の状態を外枠に載せるだけ。
import { useMemo, useRef, useState } from "react";
import { OPS_SHAPE } from "@/features/F1/security/step-up-shape";
import { StepUpDialog } from "@/features/F1/security/views";
import { LimitConfirmProvider, type LimitConfirmSlotProps } from "@/features/V2/ops-llm/confirm-slot";
import type { V2FrameIo } from "@/features/V2/types";
import type { Theme } from "@/lib/theme";
import { Frame } from "./frame";
import { SCREENS } from "./registry";

/** 下絵の本人確認の小窓（見た目だけ・運営の人の形＝パスキー。実際の認証はしない） */
const limitConfirm = (p: LimitConfirmSlotProps) => (
  <StepUpDialog
    open
    reason={p.reason}
    withCode={OPS_SHAPE.withCode}
    withPasskey={OPS_SHAPE.withPasskey}
    error={p.error}
    onOpenChange={(o) => {
      if (!o) p.onCancel();
    }}
    onSubmit={p.onSubmit}
  />
);

export function MockView({ screen, state, theme }: { screen: string; state: string | undefined; theme: Theme }) {
  // 中身の側から足すパンくずの終わり（1 件を頁で開いた時の名前）。渡して来ない画面は null のまま＝今までどおり
  const [tail, setTail] = useState<string | null>(null);
  const back = useRef<(() => void) | undefined>(undefined);
  const io = useMemo<V2FrameIo>(
    () => ({
      onCrumb: (label, onBack) => {
        back.current = onBack;
        setTail(label);
      },
    }),
    [],
  );
  const s = SCREENS[screen];
  if (!s) return null;
  const st = s.states.find((x) => x.key === state) ?? s.states[0];
  if (!st) return null;
  return (
    <Frame
      screen={st.crumbs ? { ...s, crumbs: st.crumbs } : s}
      theme={theme}
      tail={tail}
      onBack={() => back.current?.()}
      viewer={st.viewer}
    >
      <LimitConfirmProvider value={limitConfirm}>{st.render(io)}</LimitConfirmProvider>
    </Frame>
  );
}
