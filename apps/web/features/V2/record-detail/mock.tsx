// 台帳の 1 件 /records/:id の下絵（K-2004）。状態は元の下絵 06_mockup/v1/v1-record-detail.html の 2 つ＋閲覧のみの人の形＋AI が止まっている
//   ＋「追加項目を足す・並べ替える」の小窓を開いた形（チケットの詳細と同じ自由度）＋「直接編集」の小窓を開いた形（K-2064）。
//   0 件の状態は無い（1 件の中身は 1 件がある前提で開く）。
import { mockHref } from "@/features/V2/soon";
import type { V2Screen } from "@/features/V2/types";
import { DETAIL, FIELDS_EDIT, GUEST, MOVE } from "./sample";
import { RecordDetailFlow } from "./flow";

export const SCREEN: V2Screen = {
  id: "record-detail",
  frame: "work",
  // パンくずは「台帳 › 1 件の名前」・題も 1 件の名前（本体のチケットの詳細の頁 features/F4/create-ticket/ticket-detail.tsx と同じ形）・左のメニューは「台帳」。
  //   パンくずの「台帳」は、下絵の中では台帳の下絵へ（本体の道 /records はまだ無い）
  crumbs: [{ label: "台帳", href: mockHref("records") }, { label: DETAIL.title }],
  states: [
    {
      key: "default",
      label: "中身",
      render: () => <RecordDetailFlow key="default" init={DETAIL} move={MOVE} edit={FIELDS_EDIT} />,
    },
    {
      key: "move",
      label: "次の段階へ（小窓を開いた形）",
      render: () => <RecordDetailFlow key="move" init={{ ...DETAIL, move: MOVE }} move={MOVE} edit={FIELDS_EDIT} />,
    },
    {
      key: "fields",
      label: "追加項目を足す・並べ替える（小窓を開いた形）",
      render: () => (
        <RecordDetailFlow key="fields" init={{ ...DETAIL, editFields: FIELDS_EDIT }} move={MOVE} edit={FIELDS_EDIT} />
      ),
    },
    {
      key: "edit",
      label: "直接編集（小窓を開いた形）",
      render: () => <RecordDetailFlow key="edit" init={DETAIL} move={MOVE} edit={FIELDS_EDIT} editOpen />,
    },
    {
      key: "guest",
      label: "閲覧のみの人が見た形",
      render: () => <RecordDetailFlow key="guest" init={GUEST} move={MOVE} edit={FIELDS_EDIT} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => (
        <RecordDetailFlow key="stopped" init={{ ...DETAIL, aiStopped: true }} move={MOVE} edit={FIELDS_EDIT} />
      ),
    },
  ],
};
