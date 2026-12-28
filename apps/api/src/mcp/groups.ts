// まとまりの中の操作（K-2047）：道具の登録（tools/all.generated.ts）から、まとまりごとの操作の並びを作る。並びも数も手で持たないので、道具を足せば自動で増える。
//   groupProblems は、まとまりの説明（@kaname/billing の MCP_GROUP_INFO）と登録の食い違いを探す検査（試験が登録の全部に当てる）
import { MCP_GROUPS, MCP_GROUP_INFO, isMcpGroup, type McpGroup, type McpGroupInfo } from "@kaname/billing";
import type { McpTool } from "./types.js";

/** 操作 1 つ（name は道具の内部の名前・title は人が読む題） */
export interface GroupTool {
  name: string;
  title: string;
}
type Listed = Pick<McpTool, "name" | "title" | "group">;

/** まとまりの中の操作（登録の並びのまま） */
export const toolsOfGroup = (tools: readonly Listed[], group: McpGroup): GroupTool[] =>
  tools.filter((t) => t.group === group).map(({ name, title }) => ({ name, title }));

/** 登録と説明の食い違い（無ければ空）：まとまりの無い道具・操作の無いまとまり・説明の言葉のどれも題に無い道具・説明に無い言葉・どの題にも無い言葉 */
export function groupProblems(
  tools: readonly Listed[],
  info: Readonly<Record<McpGroup, McpGroupInfo>> = MCP_GROUP_INFO,
): string[] {
  const lost = tools
    .filter((t) => !isMcpGroup(t.group))
    .map((t) => `道具 ${t.name} のまとまり ${String(t.group)} は 12 の中に無い`);
  const wrong = MCP_GROUPS.flatMap((group) => {
    const { label, description, words } = info[group];
    const mine = toolsOfGroup(tools, group);
    if (mine.length === 0) return [`まとまり「${label}」に操作が無い`];
    return [
      ...mine
        .filter((t) => !words.some((w) => t.title.includes(w)))
        .map((t) => `道具 ${t.name}（${t.title}）は、まとまり「${label}」の説明が触れていない`),
      ...words.filter((w) => !description.includes(w)).map((w) => `まとまり「${label}」の言葉「${w}」が説明に無い`),
      ...words
        .filter((w) => !mine.some((t) => t.title.includes(w)))
        .map((w) => `まとまり「${label}」の言葉「${w}」に当たる操作が無い`),
    ];
  });
  return [...lost, ...wrong];
}
