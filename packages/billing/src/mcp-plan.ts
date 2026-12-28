// プランごとの MCP の道具の可否（v1.0.5 K-1517・D-191.7・answer=f2c71ff2f154・ce184b1a0f0d）。判定の 1 か所の TS の側。
//   トグルは道具ごとでなく 12 のまとまり。並びと鍵の正本はここの MCP_GROUPS と DB の app.mcp_group_keys()（2 つが同じことは K1517-GATE-007）。
//   mcpPlanGate は MCP の口（K-1516）が道具を動かす前に、同じ取引（withTenant の中）で 1 回呼ぶ。
//   閉じていれば allowed false と決まった文。開いていれば DB の関数がその日・その人・そのまとまりの使った回数を 1 足す。
//   pg を実行時に読まない（Queryable は pg の PoolClient が満たす形）。DB の例外は握りつぶさずそのまま投げる。

/** 12 のまとまりの鍵（D-191.7 の並び） */
export const MCP_GROUPS = [
  "view",
  "create",
  "update",
  "talk",
  "record",
  "handover",
  "run",
  "knowledge",
  "conversation",
  "self",
  "settings_read",
  "settings_write",
] as const;

export type McpGroup = (typeof MCP_GROUPS)[number];

/** まとまりの名前・説明と、説明が触れる物の言葉 */
export interface McpGroupInfo {
  readonly label: string;
  readonly description: string;
  /** 説明が触れる物の言葉。どれも description の中に在り、まとまりの道具の題はどれかを含む（K2047-MCP-002 が登録の全部と照らす） */
  readonly words: readonly string[];
}

/** まとまりの名前と説明（運営の画面に出す・DB に名前を持たない）。中の操作の並びと数はここに書かない（MCP の道具の登録から口が作る・K-2047） */
export const MCP_GROUP_INFO: Readonly<Record<McpGroup, McpGroupInfo>> = {
  view: {
    label: "見る",
    description:
      "チケット・やり取り・決定・確認項目・成果物・台帳とリストの下書き・届いた依頼・渡し・ゲストに見せる相手・会社モデル・目標（配分と版も）・仮説と施策・ふりかえり・グループの全体・会社の人を読む、Kaname の中を探す",
    words: [
      "チケット",
      "やり取り",
      "決定",
      "確認項目",
      "成果物",
      "台帳",
      "リスト",
      "依頼",
      "渡し",
      "ゲスト",
      "会社モデル",
      "目標",
      "仮説",
      "施策",
      "ふりかえり",
      "グループ",
      "会社の人",
      "探す",
    ],
  },
  create: {
    label: "作る",
    description:
      "チケット（下書き・まとめて作る・届いた依頼から）・決定・確認項目・台帳の件（リストの取り込み・自分のAI に頼む案も）・目標（実績・単位も）・仮説と施策（自分のAI に頼む案も）・ふりかえりの読みを作る",
    words: ["チケット", "決定", "確認項目", "台帳", "リスト", "案", "目標", "仮説", "施策", "ふりかえり"],
  },
  update: {
    label: "更新",
    description:
      "チケットの項目・本文・完了・消す・戻す・つながり・ファイル・くり返し・使うスキル、確認項目・成果物・決定、台帳の件（段階の配るもの・自分のAI の案も）、目標（配る・答える・改訂・終える）、仮説と施策（採る・判定も）、ふりかえりを見せる相手、届いた依頼の届け先と断り",
    words: [
      "チケット",
      "項目",
      "本文",
      "確認項目",
      "成果物",
      "決定",
      "台帳",
      "配るもの",
      "案",
      "依頼",
      "目標",
      "仮説",
      "施策",
      "ふりかえり",
    ],
  },
  talk: {
    label: "話す",
    description: "チケットのやり取りに書く・書き込みを直す・消す・☆ を付ける・届いた依頼に返事を書く",
    words: ["やり取り", "書き込み", "依頼"],
  },
  record: {
    label: "記録",
    description: "操作の記録・本文の版・項目の変わり・実行の記録を読む",
    words: ["操作の記録", "本文の版", "項目の変わり", "実行の記録"],
  },
  handover: {
    label: "渡す",
    description: "チケットを渡す・渡しに答える・人に決める・返事を促す・取り下げる・ゲストに見せる相手を変える",
    words: ["渡す", "渡し", "ゲスト"],
  },
  run: {
    label: "実行",
    description: "Claude がチケットの仕事をする（始める・進みと結果を残す・使ったスキルを残す・実行を止める）",
    words: ["仕事", "進み", "結果", "スキル", "実行"],
  },
  knowledge: {
    label: "知識",
    description:
      "ナレッジのページとフォルダの読み書き・前の版・似たページ・ファイルのアップロード・必ず守る・グループとの共有・上の棚へ上げる頼み",
    words: ["ナレッジ", "ページ", "フォルダ", "必ず守る", "共有", "上の棚"],
  },
  conversation: {
    label: "会話",
    description: "自分の AI との会話を読む・題名や星を直す・消す",
    words: ["会話"],
  },
  self: {
    label: "自分",
    description:
      "自分の名前と知らせの設定・今日の分・申し送りと案・次の一手・詰まっているチケット・会話のまとめ・使うスキル・保存した見方・アプリを入れた端末・知らせとお知らせ・障害と保守の今・運営への問い合わせ",
    words: [
      "名前",
      "知らせ",
      "今日の分",
      "申し送り",
      "次の一手",
      "チケット",
      "会話のまとめ",
      "スキル",
      "見方",
      "端末",
      "障害",
      "問い合わせ",
    ],
  },
  settings_read: {
    label: "設定の読み",
    description:
      "グループ・層・ゲスト・人・会社の設定、チケットの種別（ひな形の新しい版も）・状態・優先度・マイルストーン・追加項目、台帳の形と埋める頼み、渡しの決まり・AI の動かし方・退会の今を読む",
    words: [
      "グループ",
      "層",
      "ゲスト",
      "人",
      "会社の設定",
      "種別",
      "ひな形",
      "状態",
      "優先度",
      "マイルストーン",
      "追加項目",
      "台帳の形",
      "埋める頼み",
      "渡しの決まり",
      "AI の動かし方",
      "退会",
    ],
  },
  settings_write: {
    label: "設定の変更",
    description:
      "グループ・層・ゲスト・会社の設定、チケットの種別（ひな形の新しい版も）・状態・優先度・マイルストーン・追加項目、台帳（形と埋めた値）・会社モデルのテンプレ・全員に使わせないスキル・AI の動かし方（上限と API キーの知らせも）を変える、人を招く（招待・参加のリンク）",
    words: [
      "グループ",
      "層",
      "ゲスト",
      "会社の設定",
      "種別",
      "ひな形",
      "状態",
      "優先度",
      "マイルストーン",
      "追加項目",
      "台帳",
      "埋めた値",
      "テンプレ",
      "スキル",
      "AI の動かし方",
      "上限",
      "キー",
      "招く",
      "招待",
      "参加のリンク",
    ],
  },
};

const GROUP_SET: ReadonlySet<string> = new Set(MCP_GROUPS);

export const isMcpGroup = (x: unknown): x is McpGroup => typeof x === "string" && GROUP_SET.has(x);

/** 閉じたまとまりを呼んだときに Claude へ返す決まった文 */
export const MCP_PLAN_DENIED_MESSAGE = "いまのプランでは使えません";

export interface McpPlanVerdict {
  allowed: boolean;
  planKey: string | null;
  planName: string | null;
  /** 閉じたときだけ */
  message?: string;
}

/** pg の PoolClient が満たす形（pg を実行時に読まない） */
export interface Queryable {
  query<R extends Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>;
}

interface GateRow extends Record<string, unknown> {
  v: { allowed?: unknown; plan_key?: unknown; plan_name?: unknown } | null;
}

const textOrNull = (x: unknown): string | null => (typeof x === "string" ? x : null);

/** そのまとまりを今のプランで使えるかを DB の関数 app.mcp_plan_gate で 1 回引く（覚えない）。開いていれば使った回数を 1 足す */
export async function mcpPlanGate(q: Queryable, group: McpGroup): Promise<McpPlanVerdict> {
  if (!isMcpGroup(group)) throw new Error("知らないまとまり");
  const r = await q.query<GateRow>("select app.mcp_plan_gate($1) as v", [group]);
  const v = r.rows[0]?.v;
  if (!v || typeof v.allowed !== "boolean") throw new Error("判定の答えが無い");
  const base = { allowed: v.allowed, planKey: textOrNull(v.plan_key), planName: textOrNull(v.plan_name) };
  return v.allowed ? base : { ...base, message: MCP_PLAN_DENIED_MESSAGE };
}
