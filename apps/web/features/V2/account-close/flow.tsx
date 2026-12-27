"use client";
// 退会する の下絵の入れ物（K-2005）：いまの段と名前の欄の字を持ち、押したら次の段へ進む。views は描くだけ。
//   確かめる →「退会の手続きへ進む」→ 名前を入れる小窓 → 名前が合うと「退会する」が押せる → 退会した。小窓の「やめる」・× は 1 段目へ戻る。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { AccountCloseView, type AccountCloseViewProps, type CloseStep } from "./views";

export function AccountCloseFlow({ init }: { init: AccountCloseViewProps }) {
  const [step, setStep] = useState<CloseStep>(init.step);
  const [typed, setTyped] = useState(init.typed);
  return (
    <AccountCloseView
      {...init}
      step={step}
      typed={typed}
      cancelHref="/members"
      onNext={() => setStep("confirm")}
      onBack={() => {
        setTyped("");
        setStep("check");
      }}
      onTyped={setTyped}
      onClose={() => setStep("done")}
    />
  );
}
