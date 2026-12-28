// K-2027 MCP の道具（1 個）：退会について読む。口 getWorkspaceClosure を中の呼び出し（api）で 1 回呼ぶだけ（判定と断りの番号は口のまま）。
//   申し込む・取り消すの道具は足さない：2 つの口は本人確認の取り直しが always で、gate.ts の toolProblem が起動で止める（Kaname の画面で行う）
import { toResult } from "../gate.js";
import type { McpTool } from "../types.js";

export const tools: readonly McpTool[] = [
  {
    name: "get_workspace_closure",
    title: "退会について読む",
    description:
      "退会すると何が消えて何が残るか、退会の手続きが進んでいるかを読みます。申し込む・取り消すは Kaname の画面で行います。",
    operationIds: ["getWorkspaceClosure"],
    readOnly: true,
    destructive: false,
    group: "settings_read",
    card: null,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_input, api, ctx) => toResult(await api("getWorkspaceClosure"), ctx.openLink("/").replace(/\/$/, "")),
  },
];
