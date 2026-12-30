#!/usr/bin/env node
// 端から端の試験（K-2068）で使う、偽の Claude Code。「JSON だけを返す」仕事（目標・仮説・ふりかえり・台帳の取り込み）に、頼まれた文の中の id と行から組んだ答えを返す。
//   本人のサブスクは使わない。行の形（stream-json）は scripts/dev/fake-claude-demo.mjs と同じ。会話の試験はあちらを使う。
//   どの仕事かは、API が渡す指示文の「返す形」の欄の名前で見分ける（知らない仕事には {} を返す＝口が 422 で断り、画面は「作れませんでした」になる）
if (process.argv.includes("--version")) {
  console.log("2.1.280 (demo)");
  process.exit(0);
}
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const session_id = crypto.randomUUID();
out({ type: "system", subtype: "init", session_id, model: "claude-opus-4-8", mcp_servers: [] });

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** 目標の案の材料の行：id … ・上の目標 … */
const goals = (t) =>
  [...t.matchAll(new RegExp(`・id (${UUID})・上の目標 (${UUID}|なし)・`, "g"))].map(([, id, parent]) => ({
    id,
    parent,
  }));
/** 仮説とふりかえりの材料の行：目標の id：… */
const listed = (t) => [...new Set([...t.matchAll(new RegExp(`目標の id：(${UUID})`, "g"))].map((m) => m[1]))];

const KINDS = [
  // 顧客リスト：1 列目を会社の名前とし、同じ名前の行を 1 件にまとめる
  [
    /顧客リストのデータです/,
    (t) => {
      const rows = [...t.matchAll(/^(\d+) 行目：(.*)$/gm)].map(([, n, body]) => ({
        n: Number(n),
        title: body.split(" | ")[0].trim(),
      }));
      const names = [...new Set(rows.map((r) => r.title))];
      return {
        found: ["会社名", "担当"],
        rows: names.map((title) => ({
          title,
          note: "リストから読んだ行です",
          lines: rows.filter((r) => r.title === title).map((r) => r.n),
        })),
        ai_note: "同じ会社の行をまとめました",
      };
    },
  ],
  [/どこに着地するか/, () => ({ text: "このままだと 60 件に着地します。先に提案の数を増やすと届きます" })],
  // 逆算：下の目標に同じ割合で配る（合計はサーバーが上の目標値に合わせる）
  [
    /下の目標をどう配り直すとよいか/,
    (t) => {
      const [root, ...rest] = goals(t);
      const under = rest.filter((g) => g.parent === root.id);
      return { text: "同じ数ずつ配るのがよいです", rows: under.map((g) => ({ goal_id: g.id, value: 1 })) };
    },
  ],
  [
    /仮説を 1〜5 個考えて/,
    (t) => ({
      text: "提案の速さから試すのがよいです",
      items: [
        {
          goal_id: listed(t)[0],
          need: "提案が遅い",
          title: "見積を当日に返せば受注が増える",
          reason: "返事が早い会社に決まる事が多い",
          metric: "受注の数",
          unit: "件",
          baseline: 10,
          target: 20,
          judge_on: null,
          measure: {
            title: "見積のひな形を作る",
            budget_yen: 30000,
            starts_on: null,
            ends_on: null,
            steps: ["ひな形を 1 つ作る"],
          },
        },
      ],
    }),
  ],
  [
    /要因の候補を挙げて/,
    (t) => {
      const ids = listed(t);
      return {
        summary: "提案の数が足りず、目標値に届きませんでした",
        rows: ids.map((goal_id) => ({ goal_id, text: "月の後半に提案が止まりました" })),
        factors: ids.map((goal_id) => ({
          goal_id,
          title: "見積に時間がかかった",
          verdict: "failed",
          note: "平均で 5 日かかりました",
        })),
      };
    },
  ],
];
function answerOf(text) {
  const first = text.split("\n")[0] ?? "";
  // PC がつながっているかの 1 往復の確かめ：合図だけを返す
  if (first.startsWith("Kaname の確かめです")) return first.slice(first.lastIndexOf("：") + 1).trim();
  const kind = KINDS.find(([re]) => re.test(text));
  return JSON.stringify(kind ? kind[1](text) : {});
}
function answer(text) {
  const result = answerOf(text);
  out({
    type: "assistant",
    uuid: crypto.randomUUID(),
    session_id,
    parent_tool_use_id: null,
    message: { role: "assistant", content: [{ type: "text", text: result }] },
  });
  out({
    type: "result",
    subtype: "success",
    is_error: false,
    result,
    session_id,
    num_turns: 1,
    duration_ms: 10,
    total_cost_usd: 0,
    usage: { input_tokens: 1, output_tokens: 1 },
  });
}
let rest = "";
process.stdin.on("data", (c) => {
  const lines = (rest + c.toString()).split("\n");
  rest = lines.pop() ?? "";
  for (const line of lines) {
    if (!line.trim()) continue;
    const j = JSON.parse(line);
    if (j.type === "user") answer(j.message.content.map((x) => x.text ?? "").join(""));
  }
});
process.stdin.on("end", () => process.exit(0));
