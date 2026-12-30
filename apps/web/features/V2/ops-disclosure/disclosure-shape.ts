// 運営：開示資料（K-2026）の形：口 getOpsDisclosure の答え → 画面の props・流れの表・字。
//   状態を持たない関数だけ（単体の試験 test/k2026-disclosure-shape.test.ts）。渡された値は書き換えない。
//   数を決め打ちにしない：何日前に知らせるかは口の値 notice_days。時刻は日本時間で出す
import { sizeText } from "../../F9/knowledge/upload-shape";
import type { StepData } from "../detail";
import type { DisclosureVersionRow, DpaView, OpsDisclosureViewProps, SubprocessorRow } from "./views";

export interface DisclosureVersion {
  /** 下書きの行は DB に無い行なので null */
  id: string | null;
  version: number;
  state: "draft" | "live" | "old";
  summary: string;
  content_hash: string;
  generated_at: string;
  released_at: string | null;
  noticed_at: string | null;
  released_by_name: string | null;
  reverted_from: number | null;
}
export interface Subprocessor {
  id: string;
  name: string;
  purpose: string;
  region: string;
  data_kinds: string[];
  effective_from: string;
  announced_at: string | null;
}
/** いま置いてある DPA の雛形（K-2063） */
export interface DpaTemplate {
  version: number;
  file_name: string;
  size: number;
  /** 法務が確かめた日（YYYY-MM-DD） */
  checked_on: string;
  checked_note: string;
  placed_at: string;
  placed_by_name: string | null;
  /** 会社に出ている版と同じか（偽＝次に新しい版を出すまで会社に出ない） */
  live: boolean;
}
export interface OpsDisclosure {
  versions: DisclosureVersion[];
  has_diff: boolean;
  can_edit: boolean;
  subprocessors: Subprocessor[];
  notice_days: number;
  today: string;
  dpa: DpaTemplate | null;
  /** 置ける PDF の大きさの上限（表の値） */
  dpa_max_bytes: number;
}
/** 足す小窓が口に送る体 */
export interface SubprocessorBody {
  name: string;
  purpose: string;
  region: string;
  data_kinds: string[];
  effective_from: string;
}
/** 画面が views に渡す値（押したときの関数を除く） */
export type DisclosureViewValues = Omit<
  OpsDisclosureViewProps,
  "onPublish" | "onRevert" | "onAddSubprocessor" | "onPlaceDpa" | "onOpenDpa" | "onRetry"
>;

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

export function isDisclosure(d: unknown): d is OpsDisclosure {
  return (
    isObj(d) &&
    Array.isArray(d["versions"]) &&
    Array.isArray(d["subprocessors"]) &&
    typeof d["has_diff"] === "boolean" &&
    typeof d["can_edit"] === "boolean" &&
    typeof d["notice_days"] === "number" &&
    typeof d["today"] === "string" &&
    typeof d["dpa_max_bytes"] === "number" &&
    (d["dpa"] === null || isObj(d["dpa"]))
  );
}

export const versionLabel = (n: number): string => `第 ${n} 版`;

const JST_MS = 9 * 60 * 60 * 1000;
/** 日本時間の年・月・日・時・分 */
const jst = (iso: string) => {
  const t = new Date(Date.parse(iso) + JST_MS);
  return {
    y: t.getUTCFullYear(),
    m: t.getUTCMonth() + 1,
    d: t.getUTCDate(),
    h: t.getUTCHours(),
    min: t.getUTCMinutes(),
  };
};
const yearOf = (ymd: string): number => Number(ymd.slice(0, 4));

/** 日本時間の「M/D」。today の年と違えば頭に「YYYY/」 */
export function fmtDate(iso: string, today: string): string {
  const t = jst(iso);
  return `${t.y === yearOf(today) ? "" : `${t.y}/`}${t.m}/${t.d}`;
}
/** 日本時間の「M/D H:mm」。today の年と違えば頭に「YYYY/」 */
export function fmtAt(iso: string, today: string): string {
  const t = jst(iso);
  return `${fmtDate(iso, today)} ${t.h}:${String(t.min).padStart(2, "0")}`;
}
/** 「2026-07-01」→「2026/7/1」 */
export function fmtDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${y}/${m}/${d}`;
}

/** 下書きの行（無ければ null） */
export const draftOf = (d: OpsDisclosure): DisclosureVersion | null =>
  d.versions.find((v) => v.state === "draft") ?? null;
const releasedOf = (d: OpsDisclosure): DisclosureVersion[] => d.versions.filter((v) => v.state !== "draft");
/** 公開中の行（無ければ null） */
export const liveOf = (d: OpsDisclosure): DisclosureVersion | null =>
  d.versions.find((v) => v.state === "live") ?? null;

/** サブプロセッサの通知の札の字と、もう知らせたか */
export function noticedOf(
  row: Pick<Subprocessor, "announced_at" | "effective_from">,
  today: string,
): { text: string; announced: boolean } {
  if (row.announced_at === null) return { text: "未通知", announced: false };
  if (row.effective_from <= today) return { text: "済", announced: true };
  return { text: `${fmtDate(row.announced_at, today)} 通知`, announced: true };
}

/** 新しい版が全社に届くまでの表。出した版が 0 なら出さない */
export function flowOf(d: OpsDisclosure): StepData[] | undefined {
  const live = liveOf(d);
  if (!live) return undefined;
  const draft = draftOf(d);
  if (draft)
    return [
      { at: fmtAt(draft.generated_at, d.today), who: "自動", what: `設計から${versionLabel(draft.version)}を作った` },
      { at: "いま", who: "運営", what: "中身を見て出す", mark: "now" },
      { at: "出した時", who: "自動", what: "全社にお知らせを送る", mark: "wait" },
    ];
  const released = live.released_at ?? live.generated_at;
  const first: StepData =
    live.reverted_from === null
      ? { at: fmtDate(live.generated_at, d.today), who: "自動", what: `設計から${versionLabel(live.version)}を作った` }
      : { at: fmtDate(released, d.today), who: "運営", what: `${versionLabel(live.reverted_from)}の中身に戻した` };
  return [
    first,
    { at: fmtDate(released, d.today), who: "運営", what: `${versionLabel(live.version)}を出した` },
    { at: fmtDate(live.noticed_at ?? released, d.today), who: "自動", what: "全社にお知らせを送った" },
  ];
}

/** 足す小窓の日の欄の min：出した版が在る時だけ today＋notice_days 日 */
export function minEffective(d: OpsDisclosure): string | undefined {
  if (releasedOf(d).length === 0) return undefined;
  const [y, m, day] = d.today.split("-").map(Number);
  return new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, (day ?? 1) + d.notice_days)).toISOString().slice(0, 10);
}

const versionRow = (v: DisclosureVersion, today: string): DisclosureVersionRow => ({
  version: versionLabel(v.version),
  generatedAt: v.state === "draft" ? fmtAt(v.generated_at, today) : fmtDate(v.generated_at, today),
  changed: v.summary,
  noticedAt: v.noticed_at ? `${fmtDate(v.noticed_at, today)} 送付` : null,
  status: v.state,
});

const subRow = (s: Subprocessor, today: string): SubprocessorRow => {
  const n = noticedOf(s, today);
  return {
    id: s.id,
    name: s.name,
    purpose: s.purpose,
    place: s.region,
    data: s.data_kinds.join("・"),
    since: fmtDay(s.effective_from),
    noticed: n.text,
    announced: n.announced,
  };
};

/** 置いてある雛形 → 画面の値。締結した会社の数は、数の出どころの表が無いので渡さない（行を出さない） */
export const dpaView = (t: DpaTemplate, today: string): DpaView => ({
  version: versionLabel(t.version),
  checked: `${fmtDay(t.checked_on)} 法務確認・${t.checked_note}`,
  file: `${t.file_name}（${sizeText(t.size)}）`,
  placed: `${fmtAt(t.placed_at, today)}${t.placed_by_name ? `・${t.placed_by_name}` : ""}`,
  live: t.live,
});

/** 口の答え → 画面の値。出した版が 0 の時は版の行を出さない（下絵の「まだ版がありません」） */
export function toViewProps(d: OpsDisclosure): DisclosureViewValues {
  const flow = flowOf(d);
  return {
    versions: releasedOf(d).length === 0 ? [] : d.versions.map((v) => versionRow(v, d.today)),
    hasDiff: d.has_diff,
    dpa: d.dpa ? dpaView(d.dpa, d.today) : null,
    subprocessors: d.subprocessors.map((s) => subRow(s, d.today)),
    noticeDays: d.notice_days,
    canEdit: d.can_edit,
    ...(flow ? { flow } : {}),
  };
}

/** 足す小窓の書きかけ（字のまま） */
export interface SubprocessorForm {
  name: string;
  purpose: string;
  region: string;
  data: string;
  from: string;
}
export const EMPTY_SUB_FORM: SubprocessorForm = { name: "", purpose: "", region: "", data: "", from: "" };
/** 欄が 1 つでも空（空白だけ）か */
export const subFormBlank = (f: SubprocessorForm): boolean =>
  [f.name, f.purpose, f.region, f.data, f.from].some((v) => v.trim() === "");
/** 小窓の字 → 口の体（扱うデータは 1 つの欄の字を 1 個の並びで送る） */
export const subBody = (f: SubprocessorForm): SubprocessorBody => ({
  name: f.name.trim(),
  purpose: f.purpose.trim(),
  region: f.region.trim(),
  data_kinds: [f.data.trim()],
  effective_from: f.from,
});

/** 口が受ける長さの上限（addOpsSubprocessor の契約）。超えた字は口が断るので、欄で止める */
export const SUB_MAX: Readonly<Record<"name" | "purpose" | "region" | "data", number>> = {
  name: 100,
  purpose: 200,
  region: 50,
  data: 100,
};

// ---------------------------------------------------------------- DPA の雛形を置く小窓（K-2063）
export const PDF_TYPE = "application/pdf";
/** 確かめた中身（短い字）の長さの上限 */
export const DPA_NOTE_MAX = 200;
export const DPA_NOT_PDF = "PDF ではありません。PDF のファイルを選んでください";
export const DPA_EMPTY_FILE = "このファイルは中身が空です。別のファイルを選んでください";
export const DPA_FUTURE = "法務が確かめた日は、今日までの日を入れてください";
export const dpaTooBig = (max: number): string => `大きすぎます。${sizeText(max)} までの PDF を選んでください`;
export const dpaLimit = (max: number): string => `PDF だけ・${sizeText(max)} まで`;
/** 選んだファイルの 1 行（名前と大きさ） */
export const dpaFileText = (f: Pick<File, "name" | "size">): string => `${f.name}（${sizeText(f.size)}）`;

/** 置く小窓の書きかけ */
export interface DpaForm {
  file: File | null;
  checkedOn: string;
  note: string;
}
export const EMPTY_DPA_FORM: DpaForm = { file: null, checkedOn: "", note: "" };

/** 選んだ時に断る訳（無ければ null）。ブラウザが種類を知らない時は名前の終わりで見る。中身は口が確かめる */
export function dpaFileRefusal(f: Pick<File, "name" | "type" | "size">, max: number): string | null {
  const pdf = f.type ? f.type === PDF_TYPE : /\.pdf$/i.test(f.name);
  if (!pdf) return DPA_NOT_PDF;
  if (f.size <= 0) return DPA_EMPTY_FILE;
  return f.size > max ? dpaTooBig(max) : null;
}
/** ブラウザが種類を知らない PDF に種類を付ける（上げ先を求める時と置く時の種類を同じにする＝署名と合う） */
export const asPdf = (f: File): File => (f.type ? f : new File([f], f.name, { type: PDF_TYPE }));
/** 日の欄の誤り（今日より後）。空なら null */
export const dpaDayProblem = (f: DpaForm, today: string): string | null =>
  f.checkedOn !== "" && f.checkedOn > today ? DPA_FUTURE : null;
/** 置けるか（3 つとも入っていて、日が今日まで） */
export const dpaFormReady = (f: DpaForm, today: string): boolean =>
  f.file !== null && f.checkedOn !== "" && f.note.trim() !== "" && dpaDayProblem(f, today) === null;

/** 口 startOpsDpaUpload の答え（上げ先と 1 回だけの印） */
export interface DpaTarget {
  upload_url: string;
  token: string;
  expires_at: string;
}
export const isDpaTarget = (d: unknown): d is DpaTarget =>
  isObj(d) && typeof d["upload_url"] === "string" && typeof d["token"] === "string";

/** 開いてよい URL（http か https の署名つき）だけを返す */
export const signedUrlOf = (d: unknown): string | null => {
  const url = isObj(d) ? d["url"] : undefined;
  return typeof url === "string" && /^https?:\/\//.test(url) ? url : null;
};
