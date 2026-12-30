"use client";
// 一覧（全部）とグループの一覧の、検索条件の箱と表の上の道具（K-252・キャンバス List・D-145.9）。K-478 で絞りを口の欄につないだ。
//   K-1446（D-128.195）：検索条件は一覧・カレンダー・ガントで同じ帯（filter-band.tsx・filter-bar.tsx）。状態は色の札・種別・優先度・担当者は複数・自分だけ。
//     欄の名前は features/F7/saved/filter-params.ts（全部 AND）。言葉は帯の中で打ちながら絞る（URL に載せない）。
//     言葉の欄は部品 useLiveQuery（K-1398・K-1400）：100 字まで・打ち終わってから LIVE_QUERY_WAIT_MS（300ms）で 1 回だけ・変換中は呼ばない・空と Enter はすぐ・前後の空白を落とす（filter-bar.tsx）。
//   一覧だけ、帯の頭の行（検索条件・かんたん／詳しく・検索条件を保存・畳む＝K-1880）と親子の札を帯の差し込み口（head・groups）に入れる（answer=64c4dc682019 の案 A）。
//   詳しく：条件を組む（features/F7/saved/condition-builder.tsx）。当てると帯の欄（COND_KEYS）を全部替える。
//     まとまり（どれか 1 つに当てはまる・K-2055）は URL の欄 groups。
//     会社の追加項目（選ぶ型・K-1596）は帯に 1 つずつの選ぶ欄、「詳しく」の項目の選びにも出る（URL の欄 cf）。追加項目の無い会社では出ない。
//   検索条件を保存：K-479 の SaveViewButton を帯の頭と、条件を組むの足（saveAction）の 2 か所に置く（グループの一覧 ?scope= でだけ出る・K-2058）。
//   表の上の道具：件数は総数を返さない口なので空。CSV で取り込むは小窓を開く（ticket-import/・K-2067。書けるグループの無い人は訳つきの押せない形・まとめて変えるは行を選ぶと下に出る帯・K-2055）。表示設定は一覧の共通の部品（list-columns.tsx）に
//     1 行の高さ・並べ方（sort。既定の「更新が新しい順」と同じなら欄を付けない）を差し込む
//   K-2069：表示設定の「まとめる」は親子・状態・担当・なしの 4 つ。グループの一覧では、マネージャーが今の見え方（まとめる・高さ・並べ方・列）をグループの全員の既定にできる。
//     自分で変えた物が勝ち、無い物に既定が効く（use-group-default.ts）。「はじめに戻す」は自分の物を 4 つとも消す
//   K-1594：親子の木のときは、件数の所に
//     「24 件（ほかに絞り込みの外の親 2 件）」（続きがある間は「2,000 件中 50 件を表示」・K-1675。補足はスマホの幅では出さない）と、「すべて閉じる／すべて開く」（親のある木だけ）
import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { ConditionBuilder, ViewSettings } from "@/features/F7/saved/views";
import { COND_KEYS, without, withParams } from "@/features/F7/saved/filter-params";
import { SaveViewButton } from "@/features/F7/saved/save-view-dialog";
import { useListDensity } from "@/features/F7/saved/use-list-density";
import { useListFields, useListNames, useStageNames } from "@/features/F7/saved/use-list-names";
import { GROUPS_KEY, parseGroups } from "./cond-groups";
import type { ImportEntry } from "../ticket-import/use-ticket-import";
import { FilterBand, type FilterBandProps } from "./filter-band";
import { STAGE_ALL } from "./filter-bar";
import { ColumnSettings, type Columns } from "./list-columns";
import { ALL_SORTS, ALL_SORT_DEFAULT } from "./list-sorts";
import { sameLook, type GroupDefault, type ListLook } from "./use-group-default";
import type { ListGroup } from "./use-list-group";
import type { ListExtra } from "./use-ticket-list";

/** URL の絞りの組と、その替え方（渡さないとき＝モックは、押しても何も起きない） */
type ExtraProps = { extra?: ListExtra; onExtra?: (next: ListExtra) => void };

/** 言葉の欄に入る字の上限（D-128.157） */
export const QUERY_MAX = 100;

const FAMILY: readonly { label: string; parent: string | null }[] = [
  { label: STAGE_ALL, parent: null },
  { label: "親だけ", parent: "none" },
  { label: "子だけ", parent: "any" },
];
const NONE_EXTRA: ListExtra = {};
const NO_ENTRY: ImportEntry = {};
const AI_SAMPLE = "鈴木さん担当で今週期限の提案、終わってないもの";

/** 「CSV で取り込む」（K-2067）。押せない時は訳を付ける（Tab で止まらない・押しても何も起きない） */
function ImportTool({ entry }: { entry: ImportEntry }) {
  const className = "k-list-tool k-list-tree-hide-phone";
  if (entry.why !== undefined)
    return (
      <span className={className} aria-disabled="true" title={entry.why}>
        CSV で取り込む
      </span>
    );
  return (
    <button type="button" className={className} onClick={entry.open}>
      CSV で取り込む
    </button>
  );
}

/** 札の行（親子） */
function ChipGroup({
  label,
  chips,
  current,
  onPick,
}: {
  label: string;
  chips: readonly string[];
  current: string | null;
  onPick: (chip: string) => void;
}) {
  return (
    <span className="k-list-search-group" role="group" aria-label={label}>
      <span className="k-list-search-label">{label}</span>
      {chips.map((c) => (
        <button
          key={c}
          type="button"
          className="k-list-search-chip"
          aria-pressed={c === current}
          data-current={c === current || undefined}
          onClick={() => onPick(c)}
        >
          {c}
        </button>
      ))}
    </span>
  );
}

/** 帯の頭の行（一覧だけ） */
function SearchHead({
  advanced,
  onAdvanced,
  q,
  fold,
  word,
}: {
  advanced: boolean;
  onAdvanced: (v: boolean) => void;
  q: string;
  /** 帯の「条件」のボタン */
  fold: ReactNode;
  /** 言葉の欄（帯の左上に置く・K-1902） */
  word: ReactNode;
}) {
  return (
    <div className="k-list-search-row">
      {word}
      <b>検索条件</b>
      <span className="k-list-search-seg">
        <button
          type="button"
          className="k-list-search-seg-item"
          aria-pressed={!advanced}
          onClick={() => onAdvanced(false)}
        >
          かんたん
        </button>
        <button
          type="button"
          className="k-list-search-seg-item"
          aria-pressed={advanced}
          onClick={() => onAdvanced(true)}
        >
          詳しく
        </button>
      </span>
      <span className="k-list-search-acts">
        <SaveViewButton className="k-list-tool" q={q} />
        {fold}
      </span>
    </div>
  );
}

/** 検索条件の箱。query は欄の初めの字（下絵が打った字を見せる・本番の一覧は言葉を URL に載せないので渡さない） */
export function ListSearch({
  onQuery,
  query = "",
  extra = NONE_EXTRA,
  onExtra,
  sampleStages,
}: {
  onQuery: (q: string) => void;
  query?: string;
  /** 下絵の状態のマスタの見本（本番は口から読む） */
  sampleStages?: FilterBandProps["sampleStages"];
} & ExtraProps) {
  const live = onExtra !== undefined;
  const set = (next: ListExtra) => onExtra?.(next);
  const [advanced, setAdvanced] = useState(false);
  // 保存の小窓に渡す言葉は、帯から最後に渡った字
  const [text, setText] = useState(query);
  const sendQuery = useCallback(
    (q: string) => {
      setText(q);
      onQuery(q);
    },
    [onQuery],
  );
  const { people, kinds } = useListNames(live);
  // 会社の追加項目（種別の口と同じ鍵・口を増やさない・K-1596）。「詳しく」の項目の選びに足す
  const customFields = useListFields(live).fields;
  const stages = useStageNames(false);
  const family = FAMILY.find((f) => f.parent === (extra["parent"] ?? null))?.label ?? null;
  return (
    <FilterBand
      where="一覧"
      extra={extra}
      {...(onExtra ? { onExtra } : {})}
      {...(sampleStages ? { sampleStages } : {})}
      query={query}
      onQuery={sendQuery}
      head={(fold, word) => (
        <SearchHead advanced={advanced} onAdvanced={setAdvanced} q={text} fold={fold} word={word} />
      )}
      groups={
        <div className="k-list-search-chips">
          <ChipGroup
            label="親子"
            chips={FAMILY.map((f) => f.label)}
            current={family}
            onPick={(c) => set(withParams(extra, { parent: FAMILY.find((f) => f.label === c)?.parent ?? null }))}
          />
        </div>
      }
      below={
        advanced ? (
          <ConditionBuilder
            aiSample={AI_SAMPLE}
            choices={{ people, kinds, stages: stages.stages, customFields }}
            groups={parseGroups(extra[GROUPS_KEY])}
            onNeedStages={stages.load}
            onApply={(params) => set({ ...without(extra, COND_KEYS), ...params })}
            onBack={() => setAdvanced(false)}
            saveAction={<SaveViewButton className="k-btn k-f7-saved-cond-save" q={text} />}
          />
        ) : null
      }
    />
  );
}

/** 親子の木のときに表の上の道具が出す物（K-1594） */
export interface TreeTools {
  /** 件数の字（main は条件に合う数・extra は絞り込みの外の親の補足。無ければ空） */
  count: { main: string; extra: string };
  /** 開け閉めできる親がある（無ければ「すべて閉じる／開く」を出さない） */
  hasParents: boolean;
  /** 開いている親が 1 つでもある（ボタンは今の状態の逆の字） */
  anyOpen: boolean;
  onAll: (open: boolean) => void;
}

const DEFAULT_NOTE = "自分で変えた物は自分だけに効く。「はじめに戻す」でグループの既定に戻る（番号と題名は外せない）";

/** 表の上の道具（件数・すべて閉じる／開く・CSV で取り込む・表示設定）。
 *  group・onGroup は表示設定の「まとめる」（渡さないとき＝下絵は 4 つとも押せない）。tree は親子の木のときの件数と開け閉め・csv は取り込む小窓の入口（渡さないとき＝下絵は押せる見た目だけ） */
export function ListTools({
  columns,
  extra = NONE_EXTRA,
  onExtra,
  group,
  onGroup,
  onGroupReset,
  groupDefault,
  tree,
  csv = NO_ENTRY,
}: {
  columns: Columns;
  group?: ListGroup;
  onGroup?: (g: ListGroup) => void;
  /** 「まとめる」の覚えを消す（はじめに戻す） */
  onGroupReset?: () => void;
  /** グループの既定の見え方（K-2069）。渡さない下絵では決められない形 */
  groupDefault?: GroupDefault;
  tree?: TreeTools;
  csv?: ImportEntry;
} & ExtraProps) {
  const kept = groupDefault?.look ?? null;
  const height = useListDensity(kept?.density);
  const sortBase = kept?.sort ?? ALL_SORT_DEFAULT;
  const sort = extra["sort"] ?? sortBase;
  const now: ListLook = { group: group ?? "family", density: height.density, sort, columns: columns.visible };
  const reset = () => {
    onGroupReset?.();
    height.reset();
    if (extra["sort"] !== undefined) onExtra?.(withParams(extra, { sort: null }));
  };
  return (
    <div className="k-list-filter" role="group" aria-label="一覧の道具">
      <span className="k-list-dim" data-value>
        {tree ? (
          <>
            {tree.count.main}
            {tree.count.extra ? <span className="k-list-tree-count-extra">{tree.count.extra}</span> : null}
          </>
        ) : null}
      </span>
      <span className="k-list-tools">
        {tree?.hasParents ? (
          <button type="button" className="k-list-tool k-list-tree-all" onClick={() => tree.onAll(!tree.anyOpen)}>
            {tree.anyOpen ? <ChevronsDownUp aria-hidden="true" /> : <ChevronsUpDown aria-hidden="true" />}
            {tree.anyOpen ? "すべて閉じる" : "すべて開く"}
          </button>
        ) : null}
        <ImportTool entry={csv} />
        <ColumnSettings
          columns={columns}
          title="一覧の見え方"
          onReset={reset}
          {...(kept ? { note: DEFAULT_NOTE } : {})}
          after={
            <ViewSettings
              embedded
              columns={[]}
              density={height.density}
              onDensity={height.setDensity}
              groupBy={group ?? "none"}
              {...(onGroup ? { onGroup } : {})}
              {...(group === "family" ? { sortNote: "親子のときは、同じ親の子どうしで並べる" } : {})}
              sort={sort}
              sortOptions={ALL_SORTS}
              onSort={(v) => onExtra?.(withParams(extra, { sort: v === sortBase ? null : v }))}
              asDefault={kept !== null && sameLook(kept, now)}
              canSetDefault={groupDefault !== undefined && groupDefault.why === null}
              {...(groupDefault
                ? {
                    onDefault: (on: boolean) => groupDefault.save(on ? now : null),
                    defaultBusy: groupDefault.busy,
                    defaultError: groupDefault.error,
                    ...(groupDefault.why === null ? {} : { defaultNote: groupDefault.why }),
                  }
                : {})}
            />
          }
        />
      </span>
    </div>
  );
}
