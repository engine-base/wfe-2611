"use client";
// 決定の小窓から自分の AI に頼む下絵の描き手（K-1969・Kaname の中のチケット DEV-91）：本番の部品 DecisionDialog に見本の値を渡すだけ（口は呼ばない）
import type { ReactNode } from "react";
import { DecisionDialog } from "@/features/F6/decisions/views";
import { DECISION_PEOPLE } from "../f6/decisions-data";

const BODY = "10/19 の追加対応は先方の都合で無償にした件、反映が要るかもしれません。";

export function AiAsk(): ReactNode {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-ai-ask-state">
      <header className="k-page-head">
        <h1 id="mock-v107-ai-ask-state">決定の小窓から、自分の AI に頼む</h1>
      </header>
      <DecisionDialog
        open
        people={DECISION_PEOPLE}
        from={{ who: "鈴木 一郎", time: "11/01 10:20", text: BODY }}
        text={BODY}
        by="suzuki"
      />
    </main>
  );
}
