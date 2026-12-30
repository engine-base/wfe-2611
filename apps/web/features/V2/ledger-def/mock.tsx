// 台帳の形 /settings/ledgers の下絵（K-2004）。状態は元の下絵 06_mockup/v1/v1-ledger-def.html の 1 つ＋空・AI が止まっている＋形を変えられない人
//   ＋別のグループ（受託開発）の台帳を選んだ形＋会社の全部で使う台帳を選んだ形
//   ＋小窓を開いた形 4 つ（台帳を足す・段階を足す・名前を変える・追加項目を足す。K-2064）。
import { mockHref } from "@/features/V2/soon";
import type { V2Screen } from "@/features/V2/types";
import { EMPTY, LEDGER_DEF, LEDGER_DEF_ALL, LEDGER_DEF_DEV } from "./sample";
import { LedgerDefFlow } from "./flow";
import type { LedgerDefViewProps } from "./views";

/** 「どのグループの台帳か」で選び直せる台帳の形（営業の案件・受託開発の制作の進み・会社の全部の問い合わせ） */
const DEFS: readonly LedgerDefViewProps[] = [LEDGER_DEF, LEDGER_DEF_DEV, LEDGER_DEF_ALL];

export const SCREEN: V2Screen = {
  id: "ledger-def",
  frame: "work",
  // 台帳の頁の 2 つ目のタブ（K-2035）。パンくずの親は台帳の下絵へ
  crumbs: [{ label: "台帳", href: mockHref("records") }, { label: "台帳の形" }],
  states: [
    {
      key: "default",
      label: "項目と段階（営業の案件）",
      render: () => <LedgerDefFlow key="default" init={LEDGER_DEF} others={DEFS} />,
    },
    {
      key: "group-other",
      label: "別のグループ（受託開発）の台帳を選んだ形",
      render: () => <LedgerDefFlow key="group-other" init={LEDGER_DEF_DEV} others={DEFS} />,
    },
    {
      key: "company-wide",
      label: "会社の全部で使う台帳を選んだ形",
      render: () => <LedgerDefFlow key="company-wide" init={LEDGER_DEF_ALL} others={DEFS} />,
    },
    {
      key: "ledger-add",
      label: "台帳を足す（小窓を開いた形）",
      render: () => <LedgerDefFlow key="ledger-add" init={LEDGER_DEF} others={DEFS} openAt={{ kind: "ledger" }} />,
    },
    {
      key: "stage-add",
      label: "段階を足す（小窓を開いた形）",
      render: () => <LedgerDefFlow key="stage-add" init={LEDGER_DEF} others={DEFS} openAt={{ kind: "stage" }} />,
    },
    {
      key: "stage-edit",
      label: "段階の名前を変える（小窓を開いた形）",
      render: () => (
        <LedgerDefFlow key="stage-edit" init={LEDGER_DEF} others={DEFS} openAt={{ kind: "stage", name: "提案" }} />
      ),
    },
    {
      key: "field-add",
      label: "追加項目を足す（小窓を開いた形）",
      render: () => <LedgerDefFlow key="field-add" init={LEDGER_DEF} others={DEFS} openAt={{ kind: "field" }} />,
    },
    { key: "empty", label: "台帳が 0 個", render: () => <LedgerDefFlow key="empty" init={EMPTY} others={DEFS} /> },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => <LedgerDefFlow key="stopped" init={{ ...LEDGER_DEF, aiStopped: true }} others={DEFS} />,
    },
    {
      key: "forbidden",
      label: "形を変えられない人が開いた",
      render: () => <LedgerDefFlow key="forbidden" init={{ ...LEDGER_DEF, forbidden: true }} others={DEFS} />,
    },
  ],
};
