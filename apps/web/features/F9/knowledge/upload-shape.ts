// K-2034 ナレッジのアップロードの画面の決まり（純粋な関数だけ・@/ を読まない・元の値を変えない）。
//   大きさ・数・断る拡張子は口 getKnowledgeUploadRules の答えで決める（この画面は数を持たない）。同じ決まりは口でも必ず確かめる
import type { KuStatus } from "../../V2/knowledge-upload/views";

export interface UploadRules {
  max_bytes: number;
  max_files: number;
  blocked_extensions: readonly string[];
  /** 本人の PC（自分のAI）がつながっているか */
  ai_live: boolean;
}
export interface UploadAnswer {
  file_name: string;
  status: string;
}
export interface UploadPick {
  id: string;
  file: File;
}
export interface UploadNotice {
  title: string;
  description: string;
  error?: boolean;
}

const KB = 1024;
const UNITS = ["B", "KB", "MB", "GB"] as const;

/** 大きさの字（20971520 → 20MB・1536 → 1.5KB） */
export function sizeText(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= KB && unit < UNITS.length - 1) {
    value /= KB;
    unit += 1;
  }
  return `${Math.round(value * 10) / 10}${UNITS[unit] ?? "B"}`;
}

export const blockedText = (name: string): string => `「${name}」は実行できる形式なので、アップロードできません`;
const bigText = (name: string, max: number): string =>
  `「${name}」は大きすぎます。1 つ ${sizeText(max)} までです。分けるか、小さくしてから選んでください`;
const emptyText = (name: string): string => `「${name}」は中身が空です`;
const manyText = (max: number): string => `一度に選べるのは ${max} 個までです。残りは終わってから選んでください`;

/** 小窓の「落とす所」の下に出す、今効く上限 */
export const limitText = (r: UploadRules): string => `1 つ ${sizeText(r.max_bytes)} まで・一度に ${r.max_files} 個まで`;

/** 断る形式か：名前のどこかの拡張子が並びに在る（口と同じ見方。a.exe.txt も断る） */
function isBlocked(name: string, blocked: readonly string[]): boolean {
  const exts = name
    .toLowerCase()
    .split(".")
    .slice(1)
    .map((s) => s.trim());
  return exts.some((e) => blocked.includes(e));
}

function refusalOf(file: File, rules: UploadRules): string | null {
  if (isBlocked(file.name, rules.blocked_extensions)) return blockedText(file.name);
  if (file.size > rules.max_bytes) return bigText(file.name, rules.max_bytes);
  if (file.size === 0) return emptyText(file.name);
  return null;
}

export interface PickResult {
  picks: UploadPick[];
  errors: string[];
}

/** 選んだファイルを足す。足せない物は足さずに訳を返し、足せる物は残す */
export function addPicks(cur: readonly UploadPick[], files: readonly File[], rules: UploadRules): PickResult {
  const last = cur.reduce((n, p) => Math.max(n, Number(p.id)), 0);
  const seed = { picks: [...cur], errors: [] as string[], next: last + 1, full: false };
  const done = files.reduce((acc, file) => {
    const why = refusalOf(file, rules);
    if (why) return { ...acc, errors: [...acc.errors, why] };
    if (acc.picks.length >= rules.max_files)
      return acc.full ? acc : { ...acc, full: true, errors: [...acc.errors, manyText(rules.max_files)] };
    return { ...acc, picks: [...acc.picks, { id: String(acc.next), file }], next: acc.next + 1 };
  }, seed);
  return { picks: done.picks, errors: done.errors };
}

const STATUSES: readonly KuStatus[] = ["reading", "ready", "failed", "mismatch", "queued"];

/** ページの答えの upload → 下書きの上の 1 行の値（無い・知らない値は blank） */
export function statusOf(upload: UploadAnswer | undefined): KuStatus {
  return STATUSES.find((s) => s === upload?.status) ?? "blank";
}

/** 読み終わりを待っているか（待つ間だけ、ページを読み直す） */
export const stillReading = (status: KuStatus): boolean => status === "reading" || status === "queued";

/** アップロードした時の知らせ */
export function uploadedNotice(ai: string, live: boolean): UploadNotice {
  return {
    title: "アップロードしました",
    description: live
      ? `ページの下書きができました。${ai}が読んでいます`
      : "ページの下書きができました。AI が動き出してから読みます",
  };
}

/** 読み終わりの知らせ（読み終わっていなければ null） */
export function readNotice(ai: string, file: string, status: KuStatus): UploadNotice | null {
  if (status === "ready")
    return { title: `${ai}が読み終わりました`, description: `「${file}」の下書きに案を入れました` };
  if (status === "failed")
    return { title: `「${file}」は読めませんでした`, description: "下書きは残っています", error: true };
  if (status === "mismatch")
    return {
      title: `「${file}」は形式が合いません`,
      description: "顧客リストは台帳の「リストを取り込む」から",
    };
  return null;
}

const FAILED_TEXT = "アップロードできませんでした。通信を確かめて、もう一度押してください";
const CODE_TEXT: Readonly<Record<string, string>> = {
  "E-KNW-130": "ファイルが大きすぎます。分けるか、小さくしてから選んでください",
  "E-KNW-131": "実行できる形式のファイルはアップロードできません",
  "E-KNW-132": "ファイルを受け取れませんでした。もう一度選んでください",
  "E-KNW-133": "同時にアップロードできる数を超えました。終わってから、もう一度押してください",
  FORBIDDEN: "この棚にはアップロードできません。書ける棚を選んでください",
  NOT_FOUND: "入れる棚かフォルダが見つかりません。開き直して選んでください",
};

/** 口の断り → 小窓の字（知らない番号・網の切れは、もう一度の案内） */
export const refusedText = (name: string, code: string | undefined): string =>
  `「${name}」：${(code && CODE_TEXT[code]) || FAILED_TEXT}`;
