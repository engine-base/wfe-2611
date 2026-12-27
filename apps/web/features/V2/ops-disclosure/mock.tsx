import type { V2Screen } from "@/features/V2/types";
import { OPS_DISCLOSURE, OPS_DISCLOSURE_EMPTY, OPS_DISCLOSURE_NO_DIFF } from "./sample";
import { OpsDisclosureFlow } from "./flow";

export const SCREEN: V2Screen = {
  id: "ops-disclosure",
  frame: "ops",
  crumbs: [{ label: "開示資料" }],
  states: [
    {
      key: "default",
      label: "下書きの第 8 版が在り、出せる（公開中は第 7 版）・DPA の雛形・サブプロセッサ 6 社",
      render: () => <OpsDisclosureFlow key="OPS_DISCLOSURE" init={OPS_DISCLOSURE} today="12/27" />,
    },
    {
      key: "no-diff",
      label: "差分が無く、新しい版を出せない",
      render: () => <OpsDisclosureFlow key="OPS_DISCLOSURE_NO_DIFF" init={OPS_DISCLOSURE_NO_DIFF} today="12/27" />,
    },
    {
      key: "empty",
      label: "まだ版・雛形・サブプロセッサが無い",
      render: () => <OpsDisclosureFlow key="OPS_DISCLOSURE_EMPTY" init={OPS_DISCLOSURE_EMPTY} today="12/27" />,
    },
  ],
};
