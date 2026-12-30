// ファイルを付ける（K-2066）の口：決まりを読む（getAttachmentRules）・上げる（startAttachmentUpload → lib/upload-net）・開く（getAttachmentFile）。
//   上げただけの物はどこにも付いておらず、上げた本人だけが使える。付くのは、書き込む・送る・作る・本文を保存する口に id（attachment_ids）を渡した時。
//   大きさ・数・種類・合計の量は、口が返した値だけを使う（画面では決めない）
import type { Ops } from "@kaname/contracts";
import { call } from "@/lib/api/call";
import { readFile, type ReadOptions } from "@/lib/download-net";
import { contentTypeOf, postUploadDone, putSignedUpload } from "@/lib/upload-net";

/** 付いている物の 1 つ（やり取り・会話・チケットの詳細の attachments） */
export interface AttachmentView {
  id: string;
  name: string;
  mime: string;
  size: number;
  is_image: boolean;
}
export interface AttachmentRules {
  max_bytes: number;
  max_files: number;
  blocked_extensions: string[];
  /** 会社の合計の量の上限（無ければ上限なし） */
  total_bytes_limit: number | null;
  total_bytes_used: number;
}
/** 付ける物の決まり（components/k/talk の TalkFileRule と同じ形） */
export interface FileRule {
  accept: readonly string[];
  blocked: readonly string[];
  maxBytes: number;
  maxCount: number;
  room: number | null;
}
export type UploadedFile = { ok: true; id: string } | { ok: false; reason: string; retry: boolean };
export interface UploadCtl {
  signal: AbortSignal;
  onProgress: (rate: number) => void;
}

const UPLOAD_FAILED = "上げられませんでした。もう一度上げてください";
export const OPEN_FAILED = "ファイルを開けませんでした。もう一度押してください";
export const FILE_GONE = "このファイルはもう開けません。消えたか、見る権限がありません";

export const ruleOf = (r: AttachmentRules): FileRule => ({
  accept: [],
  blocked: r.blocked_extensions,
  maxBytes: r.max_bytes,
  maxCount: r.max_files,
  room: r.total_bytes_limit === null ? null : Math.max(0, r.total_bytes_limit - r.total_bytes_used),
});

/** 今の決まりを読む。読めなければ null */
export async function readFileRule(screenId: string): Promise<FileRule | null> {
  try {
    const r = await call("getAttachmentRules", { screenId });
    return r.ok ? ruleOf(r.data as unknown as AttachmentRules) : null;
  } catch {
    return null;
  }
}

/** 画面の中に溜めて見せてよい大きさ：会社のプランの 1 つの大きさ。読めなければ null（決めない） */
export const fileSizeLimit = async (screenId: string): Promise<number | null> =>
  (await readFileRule(screenId))?.maxBytes ?? null;

/** 断られた訳。同じ物を上げ直しても通らない断り（大きすぎ・種類・合計の量）では「もう一度」を出さない。
 *  期限切れ（410）と、置き場・回線の都合だけがもう一度上げられる */
export function refusedUpload(status: number, message: string | null): UploadedFile {
  const again = status === 0 || status === 404 || status === 408 || status === 410 || status === 429 || status >= 500;
  return { ok: false, reason: message || UPLOAD_FAILED, retry: again };
}
async function answerOf(r: Response): Promise<Record<string, unknown>> {
  return (await r.json().catch(() => ({}))) as Record<string, unknown>;
}
const messageOf = (j: Record<string, unknown>): string | null =>
  typeof j["message"] === "string" && j["message"] !== "" ? j["message"] : null;
/** 上げ終わりの答え：{ data: { attachment } }（包みの無い形も同じに読む） */
export function uploadedId(j: Record<string, unknown>): string | null {
  const data = (j["data"] ?? j) as { attachment?: { id?: unknown } } | null;
  return typeof data?.attachment?.id === "string" ? data.attachment.id : null;
}

/** 1 つ上げる。どこで失敗しても投げずに訳を返す（取り消した時の答えは呼ぶ側が捨てる） */
export async function uploadAttachment(
  file: File,
  { screenId, scopeId, signal, onProgress }: UploadCtl & { screenId: string; scopeId?: string | null | undefined },
): Promise<UploadedFile> {
  try {
    const body = {
      ...(scopeId ? { scope_id: scopeId } : {}),
      name: file.name,
      size: file.size,
      mime: contentTypeOf(file),
    } as unknown as Ops["startAttachmentUpload"]["body"];
    const r = await call("startAttachmentUpload", { screenId, body, signal });
    if (!r.ok) return refusedUpload(r.status, r.message);
    const at = r.data as unknown as { upload_url: string; done_url: string };
    const put = await putSignedUpload(at, file, signal, (sent) => onProgress(sent / file.size));
    if (!put.ok) return refusedUpload(put.status, messageOf(await answerOf(put)));
    const done = await postUploadDone(at, signal);
    const j = await answerOf(done);
    const id = done.ok ? uploadedId(j) : null;
    return id ? { ok: true, id } : refusedUpload(done.ok ? 0 : done.status, messageOf(j));
  } catch {
    return { ok: false, reason: UPLOAD_FAILED, retry: true };
  }
}

/** 会話の欄（TalkTools.attach）と、ほかの書く所（useTalkFiles）に渡す口 */
export function attachTool(screenId: string, scopeId?: string | null) {
  return {
    rule: { accept: [] as readonly string[] },
    readRule: () => readFileRule(screenId),
    upload: (file: File, ctl: UploadCtl) => uploadAttachment(file, { ...ctl, screenId, scopeId }),
  };
}

export type FileAt = { ok: true; url: string } | { ok: false; gone: boolean };
/** 期限つきの住所を読む（見る権限は口が確かめる）。guest＝ゲストの場所（見せてもらった書き込みの物だけ） */
export async function readAttachmentUrl(id: string, screenId: string, guest = false): Promise<FileAt> {
  try {
    const r = guest
      ? await call("getPortalAttachmentFile", { screenId, params: { id }, keepOn401: true })
      : await call("getAttachmentFile", { screenId, params: { id } });
    if (!r.ok) return { ok: false, gone: r.status === 403 || r.status === 404 || r.status === 410 };
    const { url } = r.data as unknown as { url: string };
    return url ? { ok: true, url } : { ok: false, gone: false };
  } catch {
    return { ok: false, gone: false };
  }
}

/** 中身を画面の中で見せるために受け取る（本文の画像）。見られない・消えた・受け取れない時は null か例外 */
export async function readAttachment(id: string, screenId: string, o: ReadOptions = {}): Promise<Blob | null> {
  const at = await readAttachmentUrl(id, screenId);
  if (!at.ok) return null;
  const renew = async (): Promise<string | null> => {
    const next = await readAttachmentUrl(id, screenId);
    return next.ok ? next.url : null;
  };
  return (await readFile({ url: at.url, renew }, { limit: () => fileSizeLimit(screenId), ...o })).blob;
}

/** 押すと開く。窓は押した瞬間に開けておく（住所を待ってから開くと、ブラウザが止めることが在る）。開けなければ窓を閉じて訳を返す */
export async function openAttachment(id: string, screenId: string, guest = false): Promise<string | null> {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  const at = await readAttachmentUrl(id, screenId, guest);
  if (!at.ok) {
    tab?.close();
    return at.gone ? FILE_GONE : OPEN_FAILED;
  }
  if (tab) tab.location.replace(at.url);
  else window.location.assign(at.url);
  return null;
}

/** 付いている物 → 札の形 */
export const fileRefs = (
  list: readonly AttachmentView[] | null | undefined,
): { id: string; name: string; image: boolean }[] =>
  (list ?? []).map((a) => ({ id: a.id, name: a.name, image: a.is_image }));
