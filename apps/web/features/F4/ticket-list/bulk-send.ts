// 一覧で選んだチケットをまとめて変える（口 bulkUpdateTickets・K-2055・D-211）の送り方と答えの読み。画面の部品は読まない。
//   口は 1 回 50 件まで・1 件ずつ書く。担当者を替えると知らせも送るので、画面は BULK_CHUNK 件ずつ順に送る（1 回の待ちを長くしない）。
//   どれかの回が断られたら、そこで止める：前の回で変わった物はそのまま・その回と後の回の物は「変えられなかった」に入れる。
//   最初の回が断られたら 1 件も変わっていないので、断りをそのまま返す（小窓は開いたまま・書いた理由は残る）
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import type { CallErr } from "@/lib/api/call";

/** 1 回に送る件数（口の上限は 50） */
export const BULK_CHUNK = 20;

/** 変える中身（1 回に 1 つ・口の体の欄） */
export type BulkChange =
  | { assignee_member_id: string; reason: string }
  | { due_on: string | null; reason: string }
  | { parent_ticket_id: string | null };
export type BulkBody = BulkChange & { ticket_ids: string[] };

/** 送る前から手元にある行の番号と題名（答えの無い物を伝えるのに使う） */
export interface BulkTarget {
  id: string;
  number: string;
  title: string;
}
export type BulkState = "changed" | "same" | "asked";
export interface BulkResult {
  updated: readonly (BulkTarget & { state: BulkState })[];
  /** 変えられなかった物と訳 */
  skipped: readonly (BulkTarget & { message: string })[];
}
export type BulkAnswer = { ok: true; result: BulkResult } | { ok: false; refused: CallErr | null };
/** 1 回の口の答え（届かなかったら null） */
export type BulkReply = { ok: true; data: unknown } | CallErr | null;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const rowsOf = (data: unknown, key: string): Rec[] => {
  const list = isRec(data) ? data[key] : null;
  return Array.isArray(list) ? list.filter(isRec) : [];
};
const STATES: readonly unknown[] = ["changed", "same", "asked"];

/** 断りの番号（届かなかったら通信の番号） */
export const refusedCode = (r: CallErr | null): string => (r === null ? PAGE_ERROR.offline : errorCodeOf(r));

const chunksOf = <T>(list: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(list.length / BULK_CHUNK) }, (_, i) =>
    list.filter((_x, at) => Math.floor(at / BULK_CHUNK) === i),
  );

/** 1 回の答え → 結果。答えに無い id は、変わったか分からないので「変えられなかった」に入れる */
function readReply(targets: readonly BulkTarget[], data: unknown, unknownText: string): BulkResult {
  const updated = new Map(rowsOf(data, "updated").map((r) => [r["id"], r["state"]]));
  const skipped = new Map(rowsOf(data, "skipped").map((r) => [r["id"], r["message"]]));
  return {
    updated: targets.flatMap((t) => {
      const state = updated.get(t.id);
      return STATES.includes(state) ? [{ ...t, state: state as BulkState }] : [];
    }),
    skipped: targets
      .filter((t) => !STATES.includes(updated.get(t.id)))
      .map((t) => {
        const why = skipped.get(t.id);
        return { ...t, message: typeof why === "string" ? why : unknownText };
      }),
  };
}

/** 選んだ物を順に送り、全部の結果をまとめる。textOf は番号 → 正本の文 */
export async function sendBulk(
  targets: readonly BulkTarget[],
  change: BulkChange,
  send: (body: BulkBody) => Promise<BulkReply>,
  textOf: (code: string) => string,
): Promise<BulkAnswer> {
  let result: BulkResult = { updated: [], skipped: [] };
  const chunks = chunksOf(targets);
  for (const [i, chunk] of chunks.entries()) {
    const r = await send({ ...change, ticket_ids: chunk.map((t) => t.id) });
    if (r === null || !r.ok) {
      if (i === 0) return { ok: false, refused: r };
      const message = textOf(refusedCode(r));
      const rest = chunks
        .filter((_, at) => at >= i)
        .flat()
        .map((t) => ({ ...t, message }));
      return { ok: true, result: { ...result, skipped: [...result.skipped, ...rest] } };
    }
    const part = readReply(chunk, r.data, textOf(PAGE_ERROR.loadFailed));
    result = { updated: [...result.updated, ...part.updated], skipped: [...result.skipped, ...part.skipped] };
  }
  return { ok: true, result };
}

/** 結果を種類ごとに（変えた・頼んだ・もうその値だった） */
export const byState = (r: BulkResult, state: BulkState): BulkResult["updated"] =>
  r.updated.filter((u) => u.state === state);

/** 全部がその値になった（結果の小窓を出さずに、お知らせだけで済む） */
export const allDone = (r: BulkResult): boolean => r.skipped.length === 0 && byState(r, "asked").length === 0;
