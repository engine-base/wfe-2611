// 台帳 /records の下絵（K-2004）。状態は元の下絵 06_mockup/v1/v1-records.html の 4 つ＋役ごとの形 2 つ＋空・AI が止まっている
//   ＋別のグループの台帳（受託開発の制作の進み）＋「台帳を切り替える」を開いた形（グループごとにまとまった選ぶ箱）。
import type { V2Screen } from "@/features/V2/types";
import { BUILDS, EMPTY, GUEST, INVOICES, MEMBER, RECORDS, REPAIR_HREF } from "./sample";
import { RecordsView } from "./views";

export const SCREEN: V2Screen = {
  id: "records",
  frame: "work",
  crumbs: [{ label: "台帳" }],
  states: [
    { key: "default", label: "カンバン（工程）", render: () => <RecordsView {...RECORDS} /> },
    { key: "list", label: "リスト", render: () => <RecordsView {...RECORDS} layout="list" /> },
    {
      key: "stuck",
      label: "止まっている",
      render: () => <RecordsView {...RECORDS} layout="list" filter="stuck" />,
    },
    { key: "other", label: "別の台帳（経理の請求）", render: () => <RecordsView {...INVOICES} /> },
    {
      key: "group-other",
      label: "別のグループの台帳（受託開発の制作の進み）",
      render: () => <RecordsView {...BUILDS} />,
    },
    {
      key: "switch",
      label: "台帳を切り替える（グループごとの選ぶ箱を開いた形）",
      render: () => <RecordsView {...RECORDS} switchOpen />,
    },
    { key: "member", label: "メンバーが見た形（自分の担当だけ）", render: () => <RecordsView {...MEMBER} /> },
    { key: "guest", label: "閲覧のみの人が見た形（共有された案件）", render: () => <RecordsView {...GUEST} /> },
    { key: "empty", label: "0 件", render: () => <RecordsView {...EMPTY} /> },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => <RecordsView {...RECORDS} aiStopped={{ repairHref: REPAIR_HREF }} />,
    },
  ],
};
