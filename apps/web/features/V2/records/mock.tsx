// 台帳 /records の下絵（K-2004）。状態は元の下絵 06_mockup/v1/v1-records.html の 4 つ＋役ごとの形 2 つ＋空・AI が止まっている
//   ＋別のグループの台帳（受託開発の制作の進み）＋「台帳を切り替える」を開いた形（グループごとにまとまった選ぶ箱）。
import type { V2Screen } from "@/features/V2/types";
import { BUILDS, EMPTY, GUEST, INVOICES, MEMBER, RECORDS } from "./sample";
import { RecordsFlow } from "./flow";
import type { RecordsViewProps } from "./views";

/** 「台帳を切り替える」で開ける台帳の中身（案件・経理の請求・受託開発の制作の進み） */
const LEDGERS: readonly RecordsViewProps[] = [RECORDS, INVOICES, BUILDS];

export const SCREEN: V2Screen = {
  id: "records",
  frame: "work",
  crumbs: [{ label: "台帳" }],
  states: [
    {
      key: "default",
      label: "カンバン（工程）",
      render: () => <RecordsFlow key="default" init={RECORDS} others={LEDGERS} />,
    },
    {
      key: "list",
      label: "リスト",
      render: () => <RecordsFlow key="list" init={{ ...RECORDS, layout: "list" }} others={LEDGERS} />,
    },
    {
      key: "stuck",
      label: "止まっている",
      render: () => <RecordsFlow key="stuck" init={{ ...RECORDS, layout: "list", filter: "stuck" }} others={LEDGERS} />,
    },
    {
      key: "other",
      label: "別の台帳（経理の請求）",
      render: () => <RecordsFlow key="other" init={INVOICES} others={LEDGERS} />,
    },
    {
      key: "group-other",
      label: "別のグループの台帳（受託開発の制作の進み）",
      render: () => <RecordsFlow key="group-other" init={BUILDS} others={LEDGERS} />,
    },
    {
      key: "switch",
      label: "台帳を切り替える（グループごとの選ぶ箱を開いた形）",
      render: () => <RecordsFlow key="switch" init={{ ...RECORDS, switchOpen: true }} others={LEDGERS} />,
    },
    {
      key: "member",
      label: "メンバーが見た形（自分の担当だけ）",
      render: () => <RecordsFlow key="member" init={MEMBER} others={LEDGERS} />,
    },
    {
      key: "guest",
      label: "閲覧のみの人が見た形（共有された案件）",
      render: () => <RecordsFlow key="guest" init={GUEST} others={LEDGERS} />,
    },
    { key: "empty", label: "0 件", render: () => <RecordsFlow key="empty" init={EMPTY} others={LEDGERS} /> },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => <RecordsFlow key="stopped" init={{ ...RECORDS, aiStopped: true }} others={LEDGERS} />,
    },
  ],
};
