"use client";
// 運営の記録 の下絵の入れ物（K-2011）：いま開いているタブを持つ。views は描くだけ。
//   タブ（運営の記録・セキュリティの出来事・運営の人）を押すと中身が替わる。絞り込みの札と探す欄は表の部品の中で替わる。
//   状態の入口（?state=…）は、最初のタブを変えた物
//   上限を変えた記録（K-2012・決める人 2026-12-27）：運営の「AI の動かし方と使用量」の下絵で会社の上限を変えた・プランの値に戻した記録を、
//   下見の間だけの置き場（features/V2/ops-llm/limit-log.ts）から読み、ほかの行と同じ形の 1 行で先頭に出す（理由の列は、小窓に書いた理由のまま。live が偽の入口＝0 件の見え方では出さない）
import { useState } from "react";
import { useStoredLimitLog } from "@/features/V2/ops-llm/limit-log";
import { limitLogRow } from "./limit-row";
import { OpsAuditView, type OpsAuditViewProps } from "./views";

export function OpsAuditFlow({ init, live = true }: { init: OpsAuditViewProps; live?: boolean }) {
  const [tab, setTab] = useState(init.tab);
  const stored = useStoredLimitLog();
  const logs = live ? [...stored.map(limitLogRow), ...init.logs] : init.logs;
  return <OpsAuditView {...init} logs={logs} tab={tab} onTab={setTab} />;
}
