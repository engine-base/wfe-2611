"use client";
// 地図の上の道具（K-2073）：探す・まとめ方・帯の絞り込み・印の絞り込み（数つき）・終わった物の表示・地図と一覧の切り替え
import { List, Route } from "lucide-react";
import { Checkbox, KSelect, SearchField, type KOption } from "@/components/k";
import { BAND_LABEL, type BandBy, type MapBand } from "./map-bands";
import { STATE_ICON } from "./map-parts";
import { STATES, STATE_LABEL, type MapState } from "./map-model";

export type MapForm = "map" | "list";

export interface MapFilter {
  by: BandBy;
  /** 選んだ帯の鍵。空なら全部 */
  bands: readonly string[];
  /** 選んだ印。空なら全部 */
  states: readonly MapState[];
  showDone: boolean;
  query: string;
}
export const FIRST_FILTER: MapFilter = { by: "parent", bands: [], states: [], showDone: true, query: "" };

const BY: readonly BandBy[] = ["parent", "milestone", "stage", "assignee"];
const BY_OPTIONS: readonly KOption[] = BY.map((k) => ({
  value: k,
  label: BAND_LABEL[k],
  look: { kind: "plain", name: BAND_LABEL[k] },
}));

export interface MapToolsProps {
  filter: MapFilter;
  onFilter: (f: MapFilter) => void;
  /** 絞る前の全部の帯 */
  bands: readonly MapBand[];
  counts: Readonly<Record<MapState, number>>;
  form: MapForm;
  onForm: (f: MapForm) => void;
  /** 探した字に当たった数（探していなければ null） */
  hitCount: number | null;
  /** 探す欄の Enter：次の当たりへ */
  onNextHit: () => void;
}

const toggled = <T,>(all: readonly T[], x: T): T[] => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x]);

export function MapTools(p: MapToolsProps) {
  const { filter, onFilter, form, onForm } = p;
  const bandOptions: readonly KOption[] = p.bands.map((b) => ({
    value: b.key,
    label: b.name,
    look: { kind: "plain", name: b.name },
  }));
  const isBy = (v: string | null): v is BandBy => BY.some((k) => k === v);
  return (
    <div className="k-f7-map-tools">
      <div className="k-f7-map-tools-row">
        <SearchField
          className="k-f7-map-search"
          label="番号か題名で探す"
          value={filter.query}
          onChange={(e) => onFilter({ ...filter, query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            p.onNextHit();
          }}
        />
        <span className="k-f7-map-dim" role="status">
          {p.hitCount === null ? "" : p.hitCount === 0 ? "見つかりません" : `${p.hitCount} 件（Enter で次へ）`}
        </span>
        <KSelect
          size="bar"
          label="まとめ方"
          name="map-by"
          options={BY_OPTIONS}
          value={filter.by}
          onChange={(v) => {
            if (isBy(v)) onFilter({ ...filter, by: v, bands: [] });
          }}
        />
        <KSelect
          multiple
          searchable
          size="bar"
          label="見る帯"
          name="map-bands"
          placeholder="すべて"
          options={bandOptions}
          value={filter.bands}
          onChange={(v) => onFilter({ ...filter, bands: v })}
        />
        <div className="k-f7-map-seg" role="group" aria-label="見せ方">
          <button
            type="button"
            className="k-f7-map-seg-btn"
            aria-pressed={form === "map"}
            onClick={() => onForm("map")}
          >
            <Route size={14} aria-hidden="true" />
            地図
          </button>
          <button
            type="button"
            className="k-f7-map-seg-btn"
            aria-pressed={form === "list"}
            onClick={() => onForm("list")}
          >
            <List size={14} aria-hidden="true" />
            一覧
          </button>
        </div>
      </div>
      <div className="k-f7-map-tools-row" role="group" aria-label="印で絞る">
        {STATES.map((s) => {
          const Icon = STATE_ICON[s];
          return (
            <button
              key={s}
              type="button"
              className="k-f7-map-chip"
              data-state={s}
              aria-pressed={filter.states.includes(s)}
              onClick={() => onFilter({ ...filter, states: toggled(filter.states, s) })}
            >
              <Icon size={14} aria-hidden="true" />
              {STATE_LABEL[s]} {p.counts[s]}
            </button>
          );
        })}
        <Checkbox
          size="sm"
          checked={filter.showDone}
          onChange={(e) => onFilter({ ...filter, showDone: e.target.checked })}
        >
          終わった物も出す
        </Checkbox>
      </div>
    </div>
  );
}
