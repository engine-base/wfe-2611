import { WS_CRUMB } from "@/components/k/crumb-parents";
import type { V2Screen } from "@/features/V2/types";
import { LAYERS, LAYER_ROWS, NEW_GROUP, ORDER } from "./sample";
import { LayersFlow } from "./flow";
import { LayersNoAccessView } from "./views";

/** 層の名前の並び（層の小窓の行と同じ） */
const LAYER_NAMES: readonly string[] = LAYER_ROWS.map((r) => r.name);

export const SCREEN: V2Screen = {
  id: "layers",
  frame: "work",
  // グループはメンバーの画面の中に在る（D-128.47・専用の画面は持たない）。題「メンバー」・管理の中のメニューのいまの場所「メンバー」と同じ名前で終える
  //   （本体のメンバーの画面 features/F10/invite/members-page.tsx のパンくず「ワークスペースの管理 › メンバー」と同じ形）
  crumbs: [WS_CRUMB, { label: "メンバー" }],
  states: [
    {
      key: "default",
      label: "「＋ グループ」を押した：グループを足す小窓（名前・短い名前・層・マネージャー・メンバー・色）",
      render: () => (
        <LayersFlow
          key="default"
          init={{ ...LAYERS, dialog: { kind: "add", values: NEW_GROUP } }}
          layers={LAYER_NAMES}
        />
      ),
    },
    {
      key: "add-error",
      label: "足す小窓：名前が空・短い名前がもう使われている",
      render: () => (
        <LayersFlow
          key="add-error"
          init={{
            ...LAYERS,
            dialog: {
              kind: "add",
              values: { ...NEW_GROUP, name: "", code: "EG", members: [] },
              errors: { name: "名前を入れてください", code: "この短い名前は、もう使われています" },
            },
          }}
          layers={LAYER_NAMES}
        />
      ),
    },
    {
      key: "layer-add",
      label: "足す小窓：層 ▾ から新しい層「カスタマー」を足す",
      render: () => (
        <LayersFlow
          key="layer-add"
          init={{ ...LAYERS, dialog: { kind: "add", values: NEW_GROUP, newLayer: "カスタマー" } }}
          layers={LAYER_NAMES}
        />
      ),
    },
    {
      key: "edit",
      label: "グループの見出しの「直す」：名前・マネージャー・色を直す小窓（短い名前は変えられない）",
      render: () => (
        <LayersFlow
          key="edit"
          init={{
            ...LAYERS,
            dialog: {
              kind: "edit",
              key: "EG",
              memberCount: 4,
              values: { ...NEW_GROUP, name: "営業", code: "EG", members: [] },
            },
          }}
          layers={LAYER_NAMES}
        />
      ),
    },
    {
      key: "order",
      label: "「並びを替える」：グループを上へ・下へ動かす小窓",
      render: () => (
        <LayersFlow key="order" init={{ ...LAYERS, dialog: { kind: "order", rows: ORDER } }} layers={LAYER_NAMES} />
      ),
    },
    {
      key: "layers",
      label: "層 ▾ の「層の名前と並びを直す」：層の名前・並び・層を足す小窓",
      render: () => (
        <LayersFlow
          key="layers"
          init={{ ...LAYERS, dialog: { kind: "layers", rows: LAYER_ROWS } }}
          layers={LAYER_NAMES}
        />
      ),
    },
    {
      key: "closed",
      label: "小窓を閉じた形：メンバーの画面（入口の［＋ グループ］［並びを替える］・見出しの「直す」）",
      render: () => <LayersFlow key="closed" init={LAYERS} layers={LAYER_NAMES} />,
    },
    {
      key: "no-access",
      label: "メンバー・閲覧のみの人が道を直に開いた：見られない",
      render: () => <LayersNoAccessView />,
    },
  ],
};
