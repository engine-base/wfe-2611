// 台帳の形 /settings/ledgers の下絵（K-2004）。状態は元の下絵 06_mockup/v1/v1-ledger-def.html の 1 つ＋空・AI が止まっている＋形を変えられない人
//   ＋別のグループ（受託開発）の台帳を選んだ形＋会社の全部で使う台帳を選んだ形。
import type { V2Screen } from "@/features/V2/types";
import { EMPTY, LEDGER_DEF, LEDGER_DEF_ALL, LEDGER_DEF_DEV, REPAIR_HREF } from "./sample";
import { LedgerDefView } from "./views";

export const SCREEN: V2Screen = {
  id: "ledger-def",
  frame: "work",
  crumbs: [{ label: "会社モデル", href: "/company-model" }, { label: "台帳の形" }],
  states: [
    { key: "default", label: "項目と段階（営業の案件）", render: () => <LedgerDefView {...LEDGER_DEF} /> },
    {
      key: "group-other",
      label: "別のグループ（受託開発）の台帳を選んだ形",
      render: () => <LedgerDefView {...LEDGER_DEF_DEV} />,
    },
    {
      key: "company-wide",
      label: "会社の全部で使う台帳を選んだ形",
      render: () => <LedgerDefView {...LEDGER_DEF_ALL} />,
    },
    { key: "empty", label: "台帳が 0 個", render: () => <LedgerDefView {...EMPTY} /> },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => <LedgerDefView {...LEDGER_DEF} aiStopped={{ repairHref: REPAIR_HREF }} />,
    },
    {
      key: "forbidden",
      label: "形を変えられない人が開いた",
      render: () => <LedgerDefView {...LEDGER_DEF} forbidden />,
    },
  ],
};
