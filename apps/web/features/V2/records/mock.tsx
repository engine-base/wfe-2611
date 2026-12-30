// 台帳 /records の下絵（K-2004）。状態は元の下絵 06_mockup/v1/v1-records.html の 4 つ＋役ごとの形 2 つ＋空・AI が止まっている
//   ＋別のグループの台帳（受託開発の制作の進み）＋「台帳を切り替える」を開いた形（グループごとにまとまった選ぶ箱）
//   ＋「リストを取り込む」の小窓の 3 つの段（顧客リストを入れる・入れる台帳を選ぶ・台帳の下書きを確かめる。決める人 2026-12-27）
//   ＋「〈台帳の名前〉を足す」の小窓を開いた形（K-2064）。
import type { V2Screen } from "@/features/V2/types";
import { BUILDS, EMPTY, GUEST, INVOICES, LIST_IMPORT, MEMBER, RECORDS } from "./sample";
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
      render: () => <RecordsFlow key="default" init={RECORDS} others={LEDGERS} listImport={LIST_IMPORT} />,
    },
    {
      key: "list",
      label: "リスト",
      render: () => (
        <RecordsFlow key="list" init={{ ...RECORDS, layout: "list" }} others={LEDGERS} listImport={LIST_IMPORT} />
      ),
    },
    {
      key: "stuck",
      label: "止まっている",
      render: () => (
        <RecordsFlow
          key="stuck"
          init={{ ...RECORDS, layout: "list", filter: "stuck" }}
          others={LEDGERS}
          listImport={LIST_IMPORT}
        />
      ),
    },
    {
      key: "other",
      label: "別の台帳（経理の請求）",
      render: () => <RecordsFlow key="other" init={INVOICES} others={LEDGERS} listImport={LIST_IMPORT} />,
    },
    {
      key: "group-other",
      label: "別のグループの台帳（受託開発の制作の進み）",
      render: () => <RecordsFlow key="group-other" init={BUILDS} others={LEDGERS} listImport={LIST_IMPORT} />,
    },
    {
      key: "switch",
      label: "台帳を切り替える（グループごとの選ぶ箱を開いた形）",
      render: () => (
        <RecordsFlow key="switch" init={{ ...RECORDS, switchOpen: true }} others={LEDGERS} listImport={LIST_IMPORT} />
      ),
    },
    {
      key: "member",
      label: "メンバーが見た形（自分の担当だけ）",
      render: () => <RecordsFlow key="member" init={MEMBER} others={LEDGERS} listImport={LIST_IMPORT} />,
    },
    {
      key: "guest",
      label: "閲覧のみの人が見た形（共有された案件）",
      render: () => <RecordsFlow key="guest" init={GUEST} others={LEDGERS} listImport={LIST_IMPORT} />,
    },
    {
      key: "import",
      label: "リストを取り込む（1 顧客リストを入れる小窓）",
      render: () => (
        <RecordsFlow
          key="import"
          init={{ ...RECORDS, layout: "list" }}
          others={LEDGERS}
          listImport={LIST_IMPORT}
          importAt="file"
        />
      ),
    },
    {
      key: "import-target",
      label: "リストを取り込む（2 入れる台帳を選ぶ・いま見ている台帳が選ばれている）",
      render: () => (
        <RecordsFlow
          key="import-target"
          init={{ ...RECORDS, layout: "list" }}
          others={LEDGERS}
          listImport={LIST_IMPORT}
          importAt="target"
        />
      ),
    },
    {
      key: "import-draft",
      label: "リストを取り込む（3 台帳の下書きを確かめる・同じ会社の行をまとめる案）",
      render: () => (
        <RecordsFlow
          key="import-draft"
          init={{ ...RECORDS, layout: "list" }}
          others={LEDGERS}
          listImport={LIST_IMPORT}
          importAt="draft"
        />
      ),
    },
    {
      key: "add",
      label: "案件を足す（小窓を開いた形）",
      render: () => <RecordsFlow key="add" init={RECORDS} others={LEDGERS} listImport={LIST_IMPORT} addOpen />,
    },
    {
      key: "empty",
      label: "0 件",
      render: () => <RecordsFlow key="empty" init={EMPTY} others={LEDGERS} listImport={LIST_IMPORT} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => (
        <RecordsFlow key="stopped" init={{ ...RECORDS, aiStopped: true }} others={LEDGERS} listImport={LIST_IMPORT} />
      ),
    },
  ],
};
