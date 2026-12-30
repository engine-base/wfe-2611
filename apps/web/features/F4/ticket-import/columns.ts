// CSV の列をチケットの項目に合わせる純粋な関数（K-2067・D-219）。口は呼ばない。
//   Backlog の書き出しは列の名前で見分けて自動で当てる。ほかの CSV も、よくある名前は先に当てておき、画面で替えられる（D-128.85）。
//   値はここで直さない（日付・名前が使えるかは口が決め、行ごとの訳で返す）
import type { CsvLine } from "@/features/V2/csv-read";

/** 口 createTicketImport の rows の欄と、画面の名前・当てる列の名前（先に書いた物を優先） */
export const FIELDS = [
  { key: "title", label: "題名", names: ["件名", "題名", "タイトル", "チケット名", "title", "subject", "summary"] },
  { key: "kind", label: "種別", names: ["種別", "種別名", "種類", "type"] },
  { key: "assignee", label: "担当者", names: ["担当者", "担当者名", "担当", "assignee"] },
  { key: "due_on", label: "期限", names: ["期限日", "期限", "締切", "締め切り", "due date", "due"] },
  { key: "start_on", label: "開始日", names: ["開始日", "start date", "start"] },
  { key: "stage", label: "状態", names: ["状態", "状態名", "ステータス", "status"] },
  { key: "priority", label: "優先度", names: ["優先度", "優先度名", "priority"] },
  { key: "priority_reason", label: "優先度の理由", names: ["優先度の理由", "優先の理由"] },
  { key: "estimate_hours", label: "予定時間", names: ["予定時間", "見込み時間", "estimated hours"] },
  { key: "milestone", label: "マイルストーン", names: ["マイルストーン", "マイルストーン名", "milestone"] },
  { key: "body", label: "本文", names: ["詳細", "本文", "説明", "内容", "description"] },
  { key: "key", label: "キー（元の番号）", names: ["キー", "課題キー", "番号", "key"] },
  { key: "parent_key", label: "親のキー", names: ["親課題キー", "親課題", "親の番号", "親", "parent"] },
] as const;
export type FieldKey = (typeof FIELDS)[number]["key"];
/** 項目 → 列の番目（使わない項目は null） */
export type Mapping = Readonly<Record<FieldKey, number | null>>;
export type ImportLine = { line: number } & Partial<Record<FieldKey, string>>;

const norm = (s: string): string => s.normalize("NFKC").trim().toLowerCase();
const BACKLOG = ["キー", "件名", "状態", "担当者"];

/** Backlog の課題の書き出しか（列の名前だけで見分ける） */
export function isBacklog(columns: readonly string[]): boolean {
  const has = new Set(columns.map(norm));
  return BACKLOG.every((n) => has.has(norm(n)));
}

/** 列の名前から、最初の合わせ方を決める。1 つの列を 2 つの項目に当てない */
export function autoMap(columns: readonly string[]): Mapping {
  const names = columns.map(norm);
  const at = (wanted: readonly string[]): number | null => {
    const hit = wanted.map((n) => names.indexOf(norm(n))).find((i) => i >= 0);
    return hit ?? null;
  };
  return Object.fromEntries(FIELDS.map((f) => [f.key, at(f.names)])) as Record<FieldKey, number | null>;
}

/** 合わせた列だけを口の形にする。空の値は送らない */
export function toLines(rows: readonly CsvLine[], mapping: Mapping): ImportLine[] {
  return rows.map((r) => {
    const cells = FIELDS.flatMap((f) => {
      const at = mapping[f.key];
      const v = at === null ? "" : (r.cells[at] ?? "");
      return v === "" ? [] : [[f.key, v] as const];
    });
    return { line: r.line, ...(Object.fromEntries(cells) as Partial<Record<FieldKey, string>>) };
  });
}

/** 列の見える名前（名前の無い列は番目） */
export const columnLabel = (name: string, i: number): string => (name === "" ? `${i + 1} 列目` : name);

/** 記録に残す合わせ方（項目 → 列の名前） */
export function mappingNames(columns: readonly string[], mapping: Mapping): Record<string, string> {
  return Object.fromEntries(
    FIELDS.flatMap((f) => {
      const at = mapping[f.key];
      return at === null ? [] : [[f.key, columnLabel(columns[at] ?? "", at)]];
    }),
  );
}
