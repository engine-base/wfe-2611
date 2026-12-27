"use client";
// 運営：配るもの の、条件を重ねて絞る一覧（K-2011）。見た目だけ（いまの条件と絞った後の行は props・口は呼ばない）。
//   出し方は今の運営の一覧（features/F12/ops/views-list.tsx のワークスペースの一覧）と同じ：
//   絞り込みの札の組（k-op-tools・k-op-chips・Chip。組が 2 つ以上の時は組の名前つき）→ 探す欄と選ぶ欄（k-op-find）→ 幅で出し分ける表（RespTable）。
//   features/V2/ops-list.tsx の OpsList は札の組が 1 つで条件を自分で持つので、札の組を重ねる・入れ物が条件を持つ表（スキル・フック・テンプレ）はこちらを使う。
//   sections を渡すと、表を区切りごとに分けて出す（スキルの「タグごとにまとめる」。区切りの頭 → 同じ列の表）
import type { ReactNode } from "react";
import { Button, Empty, Select, TextField } from "@/components/k";
import { Chip } from "@/features/F12/ops/ops-parts";
import { RespTable, type RespColumn } from "@/features/F12/shared/resp-table";
import { Inline, Note, Stack } from "@/features/V2/parts";
import { FILTER_ALL } from "./hook-filter";

/** 絞り込みの札の組（名前・いま選んでいる値・札ごとの件数）。「すべて」は部品が頭に足す */
export interface FilterGroup {
  key: string;
  label: string;
  value: string;
  /** 「すべて」の札の件数（この組の条件を外した時に残る行の数） */
  all: number;
  options: readonly { value: string; label: string; count: number }[];
}
/** 表を分けて出す時の区切り 1 つ（label＝表の読み上げの名前に足す字・head＝区切りの頭に出す物） */
export interface FilterSection<R> {
  key: string;
  label: string;
  head: ReactNode;
  rows: readonly R[];
}
/** 選ぶ欄で絞る条件（会社の名前・スキルの名前 など数が多い物）。all＝選んでいない時の字 */
export interface FilterPick {
  key: string;
  label: string;
  value: string;
  all: string;
  options: readonly { value: string; label: string }[];
}

export interface FilterListProps<R> {
  caption: string;
  /** 探す欄・選ぶ欄の name に使う半角の短い名前 */
  name: string;
  columns: RespColumn<R>[];
  /** 条件で絞った後の行 */
  rows: readonly R[];
  rowKey: (row: R) => string;
  /** 絞る前の行の数 */
  total: number;
  groups: readonly FilterGroup[];
  picks?: readonly FilterPick[];
  /** 探す欄の薄い字 */
  find: string;
  query: string;
  /** 条件が 1 つでも掛かっている */
  narrowed: boolean;
  /** 札・選ぶ欄を変えた時（key＝組の鍵・value＝選んだ値。外す時は FILTER_ALL） */
  onPick: (key: string, value: string) => void;
  onQuery: (q: string) => void;
  onReset: () => void;
  /** 表のすぐ上に出す 1 行（いまの条件の読み方 など） */
  note?: ReactNode;
  /** 表を区切りごとに分けて出す（渡さなければ 1 つの表） */
  sections?: readonly FilterSection<R>[];
}

export function FilterList<R>(p: FilterListProps<R>) {
  const named = p.groups.length > 1;
  return (
    <div className="k-op-body">
      <div className="k-op-tools">
        {p.groups.map((g) => (
          <div key={g.key} className="k-op-chips" role="group" aria-label={g.label}>
            {named ? <span className="k-op-chips-label">{g.label}</span> : null}
            <Chip on={g.value === FILTER_ALL} count={g.all} onClick={() => p.onPick(g.key, FILTER_ALL)}>
              すべて
            </Chip>
            {g.options.map((o) => (
              <Chip key={o.value} on={g.value === o.value} count={o.count} onClick={() => p.onPick(g.key, o.value)}>
                {o.label}
              </Chip>
            ))}
          </div>
        ))}
      </div>
      <div className="k-op-find">
        <TextField
          label="探す"
          name={`q-${p.name}`}
          placeholder={p.find}
          value={p.query}
          onChange={(e) => p.onQuery(e.target.value)}
        />
        {(p.picks ?? []).map((s) => (
          <Select
            key={s.key}
            label={s.label}
            name={`${p.name}-${s.key}`}
            options={[{ value: FILTER_ALL, label: s.all }, ...s.options]}
            value={s.value}
            onValueChange={(v) => p.onPick(s.key, v ?? FILTER_ALL)}
          />
        ))}
      </div>
      {p.narrowed ? (
        <Inline>
          <Note>{`${p.rows.length} 件（全部で ${p.total} 件）`}</Note>
          <Button size="sm" variant="outlined" onClick={p.onReset}>
            絞り込みを外す
          </Button>
        </Inline>
      ) : null}
      {p.note}
      {p.rows.length > 0 ? (
        p.sections ? (
          p.sections.map((s) => (
            <Stack key={s.key} gap="sm">
              {s.head}
              <RespTable
                stack="wide"
                caption={`${p.caption}（${s.label}）`}
                columns={p.columns}
                rows={[...s.rows]}
                rowKey={p.rowKey}
              />
            </Stack>
          ))
        ) : (
          <RespTable stack="wide" caption={p.caption} columns={p.columns} rows={[...p.rows]} rowKey={p.rowKey} />
        )
      ) : (
        <Empty title={`この条件に合う${p.caption}はありません`}>
          札・選ぶ欄・探す欄の条件を減らすか、「絞り込みを外す」で全部が並びます。
        </Empty>
      )}
    </div>
  );
}
