// K-2031 MCP の道具（2 個）：アプリを入れた端末と通知の許可の状態を読む・許可待ちの端末にもう一度たずねる。
// 道具は今の口（op.ts の入口：上限→認証→役）を中で 1 回呼び、答えを toResult で写すだけ。
// 判定（自分の端末か・許可待ちか・消した端末）は口と DB の関数（app.app_devices・app.app_device_ask）のまま持ち、道具の側で見ない。
// 端末が自分の状態を届ける口 putMyAppDevice は道具にしない（端末そのものが呼ぶ口・D-191.5 の「Bridge の口」と同じ種類）。
// 識別子の前後の空白と形は K-1516 の checkInput が見る（description の「uuid」が印）。ここでは小文字にそろえて params.id に入れるだけ。
// 照らしの検査が字で読むので、1 つの道具は name → … → operationIds の順に字で書く（名前の参照・定数を使わない）。
import type { McpTool } from "../types.js";
import { toResult } from "../gate.js";

type Input = Record<string, unknown>;

/** 識別子を小文字にそろえる（大文字の uuid も同じ物を指す） */
const idOf = (input: Input): string => String(input["id"]).toLowerCase();

export const tools: readonly McpTool[] = [
  {
    name: "list_my_app_devices",
    title: "アプリを入れた端末と通知の許可の状態を読む",
    description:
      "自分がアプリを入れた端末（スマホのアプリ・Bridge の窓で開いた PC）と、端末ごとの通知の許可の状態（granted＝許可あり・pending＝許可待ち・denied＝許可なし）を、最後に見えた時の新しい順に返します。",
    operationIds: ["listMyAppDevices"],
    readOnly: true,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: async (_input, api, ctx) => toResult(await api("listMyAppDevices"), ctx.openLink("/settings/app")),
  },
  {
    name: "ask_my_app_device_permission",
    title: "許可待ちの端末に、通知の許可をもう一度たずねる",
    description:
      "通知の許可を待っている自分の端末に、もう一度たずねた印を付けます（端末で「許可」を押すと届くようになります）。許可あり・許可なしの端末には使えません。60 秒の内の 2 回目は前の時刻のまま返します。",
    operationIds: ["askMyAppDevicePermission"],
    readOnly: false,
    destructive: false,
    group: "self",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "端末の id（uuid・list_my_app_devices の答えの id）" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("askMyAppDevicePermission", { params: { id: idOf(input) } }), ctx.openLink("/settings/app")),
  },
];
