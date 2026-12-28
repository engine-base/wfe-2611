// 運営：開示資料（K-2026）の形：口 getOpsDisclosure の答え → 画面の props・流れの表・字。
//   状態を持たない関数だけ（単体の試験 test/k2026-disclosure-shape.test.ts）。渡された値は書き換えない。
//   数を決め打ちにしない：何日前に知らせるかは口の値 notice_days。時刻は日本時間で出す
import type { StepData } from "../detail";
import type { DisclosureVersionRow, OpsDisclosureViewProps, SubprocessorRow } from "./views";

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
export interface OpsDisclosure {
  versions: DisclosureVersion[];
  has_diff: boolean;
  can_edit: boolean;
  subprocessors: Subprocessor[];
  notice_days: number;
  today: string;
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
  "onPublish" | "onRevert" | "onAddSubprocessor" | "onRetry"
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
    typeof d["today"] === "string"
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

/** 口の答え → 画面の値。出した版が 0 の時は版の行を出さない（下絵の「まだ版がありません」）。DPA の雛形は置く口が無いのでいつも null */
export function toViewProps(d: OpsDisclosure): DisclosureViewValues {
  const flow = flowOf(d);
  return {
    versions: releasedOf(d).length === 0 ? [] : d.versions.map((v) => versionRow(v, d.today)),
    hasDiff: d.has_diff,
    dpa: null,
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
