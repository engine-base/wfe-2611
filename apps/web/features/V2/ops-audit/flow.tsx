"use client";
// 運営の記録 の下絵の入れ物（K-2011）：いま開いているタブを持つ。views は描くだけ。
//   タブ（運営の記録・セキュリティの出来事・運営の人）を押すと中身が替わる。絞り込みの札と探す欄は表の部品の中で替わる。
//   状態の入口（?state=…）は、最初のタブを変えた物
import { useState } from "react";
import { OpsAuditView, type OpsAuditViewProps } from "./views";

export function OpsAuditFlow({ init }: { init: OpsAuditViewProps }) {
  const [tab, setTab] = useState(init.tab);
  return <OpsAuditView {...init} tab={tab} onTab={setTab} />;
}
