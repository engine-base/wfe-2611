// K-2019：台帳の 1 件の道具 15（読む・足す・直す・段階を動かす・消す・取り込む・自分のAI の下書きと案・チケットを付ける／外す・渡す・配るもの）。
//   どの道具も今の口を K-1516 の中の呼び出し（api）で 1 回呼び、答えを toResult で写すだけ（判定を別に持たない・D-191.5）。
//   止まっていると数える日数・一覧と取り込みの上限は表の行で決まるので、ここに数を書かない（list_ledger_records の meta で読む）。
//   PC が呼ぶ口（submitLedgerAiResult・auth device）の道具は作らない
import { toResult } from "../gate.js";
import type { ApiCall, JsonProp, McpTool } from "../types.js";

type In = Record<string, unknown>;

const DEFS = "台帳の id・段階の id・項目の id は list_ledger_defs で読む";
const LEDGER: JsonProp = { type: "string", description: `台帳の id（uuid）。${DEFS}` };
const RECORD: JsonProp = { type: "string", description: "台帳の 1 件の id（uuid）。list_ledger_records で読む" };
const VERSION: JsonProp = { type: "integer", description: "読んだ時の version（ほかの人が先に変えていたら断る）" };
const AMOUNT: JsonProp = { type: "integer", description: "金額（円・0 以上の整数）。null で外す", nullable: true };
const OCCURRED: JsonProp = { type: "string", description: "日付（YYYY-MM-DD）。null で外す", nullable: true };
const DATA: JsonProp = {
  type: "object",
  description:
    "追加項目の値。鍵は項目の id（uuid）・値は項目の種類に合う物。名前・金額・担当の印が付いた項目はここでは渡さない（title・amount・owner_id で渡す）",
};
const EDIT: Record<string, JsonProp> = {
  title: { type: "string", description: "1 件の名前（1〜200 字）" },
  owner_id: { type: "string", description: "担当の人の id（uuid）。null で外す", nullable: true },
  amount: AMOUNT,
  occurred_on: OCCURRED,
  body: { type: "string", description: "本文" },
  data: DATA,
};

/** 入力から欄を除いた新しい物（道の id を体に入れない） */
const rest = (input: In, drop: readonly string[]): In =>
  Object.fromEntries(Object.entries(input).filter(([k]) => !drop.includes(k)));
/** 欄 key の値を道の :id に、残りを体に */
const byId = (input: In, key: string): ApiCall => ({ params: { id: String(input[key]) }, body: rest(input, [key]) });
/** 欄 key の値を道の :id にするだけ（体なし） */
const onlyId = (input: In, key: string): ApiCall => ({ params: { id: String(input[key]) } });
const recordLink = (input: In): string => `/records/${String(input["record_id"])}`;
const ledgerLink = (input: In): string => `/records?ledger=${String(input["ledger_id"])}`;

export const tools: readonly McpTool[] = [
  {
    name: "list_ledger_records",
    title: "台帳の一覧を読む",
    description: `台帳 1 つの見える件を新しい順に読む。meta に、件数・金額の合計・止まっていると数える日数・一覧と取り込みの上限・要約・自分のAI の案が入る。${DEFS}。`,
    operationIds: ["listLedgerRecords"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: { ledger_id: LEDGER },
      required: ["ledger_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("listLedgerRecords", { query: { ledger_id: String(input["ledger_id"]) } }),
        ctx.openLink(ledgerLink(input)),
      ),
  },
  {
    name: "get_ledger_record",
    title: "台帳の 1 件を読む",
    description:
      "台帳の 1 件の中身（項目の値・本文・この件の動き・子チケットとつながり・次の段階と配るもの・自分のAI の案）を読む。",
    operationIds: ["getLedgerRecord"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: { record_id: RECORD },
      required: ["record_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("getLedgerRecord", onlyId(input, "record_id")), ctx.openLink(recordLink(input))),
  },
  {
    name: "create_ledger_record",
    title: "台帳に 1 件足す",
    description: `台帳に 1 件足す。stage_id を書かなければ最初の段階に入る。その台帳のグループを扱える人だけが足せる。${DEFS}。`,
    operationIds: ["createLedgerRecord"],
    readOnly: false,
    destructive: false,
    group: "create",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ledger_id: LEDGER,
        stage_id: { type: "string", description: "入れる段階の id（uuid）。書かなければ最初の段階", nullable: true },
        ...EDIT,
      },
      required: ["ledger_id", "title"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("createLedgerRecord", { body: input }), ctx.openLink(ledgerLink(input))),
  },
  {
    name: "update_ledger_record",
    title: "台帳の 1 件を直す",
    description:
      "台帳の 1 件の、渡した欄だけを直す（data は渡した鍵だけ替わり、値 null の鍵は消える）。段階は move_ledger_record_stage で動かす。",
    operationIds: ["updateLedgerRecord"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: { record_id: RECORD, version: VERSION, ...EDIT },
      required: ["record_id", "version"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("updateLedgerRecord", byId(input, "record_id")), ctx.openLink(recordLink(input))),
  },
  {
    name: "move_ledger_record_stage",
    title: "台帳の 1 件の段階を動かす",
    description:
      "台帳の 1 件を別の段階へ動かす。dispatch_ids に、動かす先の段階の配るもの（get_ledger_record の next.dispatch）の id を渡すと、その分のチケットが出来て 1 件の子チケットに付く。渡さなければ何も配らない。",
    operationIds: ["moveLedgerRecordStage"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        record_id: RECORD,
        version: VERSION,
        stage_id: { type: "string", description: "動かす先の段階の id（uuid）。同じ台帳の段階" },
        occurred_on: OCCURRED,
        amount: AMOUNT,
        dispatch_ids: { type: "array", description: "配るものの id（uuid）の並び", items: { type: "string" } },
      },
      required: ["record_id", "version", "stage_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("moveLedgerRecordStage", byId(input, "record_id")), ctx.openLink(recordLink(input))),
  },
  {
    name: "delete_ledger_record",
    title: "台帳の 1 件を消す",
    description: "台帳の 1 件を消す（一覧から消える・番号は使い回さない）。その台帳のグループを扱える人だけが消せる。",
    operationIds: ["deleteLedgerRecord"],
    readOnly: false,
    destructive: true,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: { record_id: RECORD },
      required: ["record_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("deleteLedgerRecord", onlyId(input, "record_id")), ctx.openLink("/records")),
  },
  {
    name: "import_ledger_records",
    title: "台帳にまとめて入れる",
    description:
      "台帳に何件かをまとめて入れる（全部が最初の段階・担当なし）。1 回に入れられる行の上限は list_ledger_records の meta.import_max。draft_id を渡すと、その下書きを「入れた」にする。",
    operationIds: ["importLedgerRecords"],
    readOnly: false,
    destructive: false,
    group: "create",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ledger_id: LEDGER,
        rows: {
          type: "array",
          description: "入れる行を並べたい順に",
          items: {
            type: "object",
            properties: { title: { type: "string", description: "1 件の名前（1〜200 字）" }, data: DATA },
            required: ["title"],
            additionalProperties: false,
          },
        },
        draft_id: {
          type: "string",
          description: "自分のAI が読んだ下書きの id（uuid）。下書きから入れる時だけ",
          nullable: true,
        },
      },
      required: ["ledger_id", "rows"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("importLedgerRecords", { body: input }), ctx.openLink(ledgerLink(input))),
  },
  {
    name: "request_ledger_import_draft",
    title: "リストを自分のAI に読ませる",
    description:
      "顧客リスト（列の名前と行）を、頼んだ人の PC の自分のAI に読ませて下書きにする。PC がつながっている時だけ頼める。出来たかは get_ledger_import_draft で読む。",
    operationIds: ["requestLedgerImportDraft"],
    readOnly: false,
    destructive: false,
    group: "create",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ledger_id: LEDGER,
        file_name: { type: "string", description: "リストのファイルの名前（1〜200 字）" },
        columns: { type: "array", description: "列の名前の並び", items: { type: "string" } },
        rows: {
          type: "array",
          description: "行の並び（1 行は値の字の並び）",
          items: { type: "array", items: { type: "string" } },
        },
      },
      required: ["ledger_id", "file_name", "columns", "rows"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("requestLedgerImportDraft", { body: input }), ctx.openLink(ledgerLink(input))),
  },
  {
    name: "get_ledger_import_draft",
    title: "リストの下書きを読む",
    description:
      "自分が頼んだリストの下書きを読む。state が ready なら、読んで分かった列・台帳に入れる行・まとめる行・自分のAI のひとことが入る。",
    operationIds: ["getLedgerImportDraft"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: { draft_id: { type: "string", description: "下書きの id（uuid）" } },
      required: ["draft_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("getLedgerImportDraft", onlyId(input, "draft_id")), ctx.openLink("/records")),
  },
  {
    name: "request_ledger_advice",
    title: "止まっている件の案を頼む",
    description:
      "台帳の止まっている件について、頼んだ人の PC の自分のAI に案を 1 つ作らせる。PC がつながっている時だけ頼める。出来た案は list_ledger_records の meta.advice に出る。",
    operationIds: ["requestLedgerAdvice"],
    readOnly: false,
    destructive: false,
    group: "create",
    card: null,
    inputSchema: {
      type: "object",
      properties: { ledger_id: LEDGER },
      required: ["ledger_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("requestLedgerAdvice", { body: input }), ctx.openLink(ledgerLink(input))),
  },
  {
    name: "resolve_ledger_advice",
    title: "自分のAI の案を片付ける",
    description:
      "自分のAI の案を片付ける。deal は案の担当に、self は自分に、チケットを 1 つ作って 1 件の子チケットに付ける。",
    operationIds: ["resolveLedgerAdvice"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        advice_id: { type: "string", description: "案の id（uuid）。list_ledger_records の meta.advice.id" },
        action: { type: "string", description: "deal＝案のとおりに配る・self＝自分がやる", enum: ["deal", "self"] },
      },
      required: ["advice_id", "action"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("resolveLedgerAdvice", byId(input, "advice_id")), ctx.openLink("/records")),
  },
  {
    name: "link_ledger_record_ticket",
    title: "台帳の 1 件にチケットを付ける",
    description: "台帳の 1 件に、見えるチケットを子チケット（child）かつながり（related）として付ける。",
    operationIds: ["linkLedgerRecordTicket"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        record_id: RECORD,
        ticket_id: { type: "string", description: "付けるチケットの id（uuid）" },
        kind: { type: "string", description: "child＝子チケット・related＝関連", enum: ["child", "related"] },
      },
      required: ["record_id", "ticket_id", "kind"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("linkLedgerRecordTicket", byId(input, "record_id")), ctx.openLink(recordLink(input))),
  },
  {
    name: "unlink_ledger_record_ticket",
    title: "台帳の 1 件からチケットを外す",
    description: "台帳の 1 件に付けたチケットを外す（チケットそのものは消えない）。",
    operationIds: ["unlinkLedgerRecordTicket"],
    readOnly: false,
    destructive: true,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: { record_id: RECORD, ticket_id: { type: "string", description: "外すチケットの id（uuid）" } },
      required: ["record_id", "ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("unlinkLedgerRecordTicket", {
          params: { id: String(input["record_id"]), ticket_id: String(input["ticket_id"]) },
        }),
        ctx.openLink(recordLink(input)),
      ),
  },
  {
    name: "set_ledger_record_shares",
    title: "台帳の 1 件を取引先に渡す",
    description:
      "台帳の 1 件を、取引先のグループに渡す（見せる項目つき）。渡した並びが今の全部になる（空の並びで全部外す）。渡された人は閲覧のみで見る。",
    operationIds: ["setLedgerRecordShares"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        record_id: RECORD,
        shares: {
          type: "array",
          description: "渡す先の並び",
          items: {
            type: "object",
            properties: {
              guest_group_id: { type: "string", description: "取引先のグループの id（uuid）" },
              field_ids: { type: "array", description: "見せる項目の id（uuid）の並び", items: { type: "string" } },
            },
            required: ["guest_group_id", "field_ids"],
            additionalProperties: false,
          },
        },
      },
      required: ["record_id", "shares"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("setLedgerRecordShares", byId(input, "record_id")), ctx.openLink(recordLink(input))),
  },
  {
    name: "set_ledger_stage_dispatch",
    title: "段階の配るものを決める",
    description: `段階に入った時に配るもの（チケットにする仕事）を決める。渡した並びが今の全部になる。台帳の形を変えられる人だけが決められる。${DEFS}。`,
    operationIds: ["setLedgerStageDispatch"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        stage_id: { type: "string", description: "段階の id（uuid）" },
        items: {
          type: "array",
          description: "配るものの並び。id の在る行は今の配るものを直し、無い行は足す",
          items: {
            type: "object",
            properties: {
              id: { type: "string", description: "今ある配るものの id（uuid）。足す時は書かない" },
              title: { type: "string", description: "出来るチケットの題（1〜200 字）" },
              note: { type: "string", description: "補足" },
              assignee_id: { type: "string", description: "担当にする人か AI社員の id（uuid）" },
            },
            required: ["title", "assignee_id"],
            additionalProperties: false,
          },
        },
      },
      required: ["stage_id", "items"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("setLedgerStageDispatch", byId(input, "stage_id")), ctx.openLink("/settings/ledgers")),
  },
];
