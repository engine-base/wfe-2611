import type { V2Screen } from "@/features/V2/types";
import { OPS_AUDIT, OPS_AUDIT_EMPTY } from "./sample";
import { OpsAuditFlow } from "./flow";

export const SCREEN: V2Screen = {
  id: "ops-audit",
  frame: "ops",
  crumbs: [{ label: "運営の記録" }],
  states: [
    {
      key: "default",
      label: "運営の記録：6 行（誰が・どのワークスペースに・何をしたか・理由）",
      render: () => <OpsAuditFlow key="default" init={OPS_AUDIT} />,
    },
    {
      key: "security",
      label: "セキュリティの出来事：3 行（本人の確かめを待っているものが 1）",
      render: () => <OpsAuditFlow key="security" init={{ ...OPS_AUDIT, tab: "security" }} />,
    },
    {
      key: "people",
      label: "運営の人：3 人とできること（変えるのは「運営の人」の画面）",
      render: () => <OpsAuditFlow key="people" init={{ ...OPS_AUDIT, tab: "people" }} />,
    },
    {
      key: "empty",
      label: "記録が 0 件（運営を始めたばかり）",
      render: () => <OpsAuditFlow key="empty" init={OPS_AUDIT_EMPTY} />,
    },
    {
      key: "empty-security",
      label: "セキュリティの出来事が 0 件",
      render: () => <OpsAuditFlow key="empty-security" init={{ ...OPS_AUDIT_EMPTY, tab: "security" }} />,
    },
  ],
};
