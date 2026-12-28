"use client";
// くり返しの欄（K-2007・下絵）。チケットの詳細と、チケットを作る小窓が、この同じ 1 つを属性の並びの終わりに置く。
//   行は本番の属性の行（features/F4/doc/notion の PropRow）、欄は本番の部品（Switch・KSelect・Checkbox・TextField・DateField）。
//   「くり返す」を切ると下の行は畳む（決めは残り、入れ直すと元の決めで戻る）。
//   次に動く日時は、決めを変えるたびに rule.ts の関数で出し直す（ここは値を持たない）。
//   動く時にする事は、チケットの詳細（本文・確認項目・使うスキル）そのまま：くり返し専用の別の中身の欄は置かない
import { CalendarClock, CalendarDays, Clock, Flag, Pause, Play, Repeat, Timer } from "lucide-react";
import { Checkbox, DateField, KSelect, TextField, type KOption } from "@/components/k";
import { Switch } from "@/components/k/switch";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import { Note } from "@/features/V2/parts";
import "@/features/F4/doc/extra.css";
import "./ticket-repeat.css";
import { MONTH_END, WEEK_ORDER, addDays, ruleErrors, nextRun, nextText, tidyRule, weekName } from "./rule";
import type { HolidayRule, IntervalUnit, RepeatNow, RepeatRule, RepeatUnit } from "./rule";

export interface RepeatFieldsProps {
  rule: RepeatRule;
  /** 下絵の「今」（時計は読まない） */
  now: RepeatNow;
  /** 土日のほかの休みの日（祝日など・YYYY-MM-DD） */
  restDays: readonly string[];
  /** 欄の name の頭（詳細と作る小窓で重ならないように） */
  prefix: string;
  /** 決めを変えた（渡さなければ描くだけ） */
  onChange?: ((patch: Partial<RepeatRule>) => void) | undefined;
  /** 字の欄（何時に・間隔の数）から出た（読めた字を決まった形に直した後の値。本物の頁はここで保存する） */
  onTidy?: ((patch: Partial<RepeatRule>) => void) | undefined;
  /** 変えられない形で出す（読むだけの人・答えを待つ間） */
  disabled?: boolean | undefined;
  /** 休みの日の補足の字（渡さなければ「休みの日は、土日と祝日です」） */
  restNote?: string | undefined;
  /** 次に動く日時の行に、計算の代わりに出す字（動かす人が使えない など） */
  nextOverride?: string | undefined;
}

export const plain = (value: string, name: string): KOption => ({
  value,
  label: name,
  look: { kind: "plain", name },
});
const UNIT_KEYS: readonly RepeatUnit[] = ["daily", "weekly", "monthly", "interval"];
const UNIT_OPTIONS: readonly KOption[] = [
  plain("daily", "毎日"),
  plain("weekly", "毎週"),
  plain("monthly", "毎月"),
  plain("interval", "決まった間隔"),
];
const MONTH_DAY_OPTIONS: readonly KOption[] = [
  ...Array.from({ length: 31 }, (_, i) => plain(String(i + 1), `${i + 1}日`)),
  plain(MONTH_END, "月末"),
];
const INTERVAL_KEYS: readonly IntervalUnit[] = ["day", "week"];
const INTERVAL_OPTIONS: readonly KOption[] = [plain("day", "日ごと"), plain("week", "週ごと")];
const UNTIL_NONE = "none";
const UNTIL_DATE = "date";
const UNTIL_OPTIONS: readonly KOption[] = [plain(UNTIL_NONE, "終わりなし"), plain(UNTIL_DATE, "日付を決める")];
const HOLIDAY_KEYS: readonly HolidayRule[] = ["run", "prev", "next", "skip"];
const HOLIDAY_OPTIONS: readonly KOption[] = [
  plain("run", "そのまま動く"),
  plain("prev", "前の営業日に動く"),
  plain("next", "次の営業日に動く"),
  plain("skip", "その回は飛ばす"),
];
/** 「日付を決める」を選んだ時に入れておく終わりの日（いつから の 90 日後） */
const UNTIL_DAYS = 90;

/** 選んだ字が、決まった値の 1 つならその値 */
const pick = <T extends string>(keys: readonly T[], v: string | null): T | undefined => keys.find((k) => k === v);

/** 変えられない訳（スイッチの title と読み上げに出す） */
const LOCKED_NOTE = "変えられません";

export function RepeatFields(p: RepeatFieldsProps) {
  const { rule, now, restDays, prefix } = p;
  const off = p.disabled === true;
  const set = (patch: Partial<RepeatRule>): void => (off ? undefined : p.onChange?.(patch));
  const tidy = (): void => {
    const patch = tidyRule(rule);
    set(patch);
    if (!off) p.onTidy?.(patch);
  };
  const errors = ruleErrors(rule);
  const toggleDay = (w: number, checked: boolean): void =>
    set({ weekdays: checked ? [...rule.weekdays, w] : rule.weekdays.filter((x) => x !== w) });

  return (
    <>
      <PropRow icon={Repeat} name="くり返し" propKey="repeat">
        <span className="k-v2tr-val">
          <Switch
            checked={rule.on}
            label="このチケットをくり返す"
            text={{ on: "くり返す", off: "くり返さない" }}
            onToggle={() => set({ on: !rule.on })}
            {...(off ? { lockedNote: LOCKED_NOTE } : {})}
          />
        </span>
      </PropRow>
      {rule.on ? (
        <>
          <PropRow icon={CalendarDays} name="くり返し方" propKey="repeat-unit">
            <KSelect
              label="くり返し方"
              labelHidden
              name={`${prefix}-unit`}
              size="row"
              options={UNIT_OPTIONS}
              value={rule.unit}
              disabled={off}
              onChange={(v: string | null) => {
                const unit = pick(UNIT_KEYS, v);
                if (unit) set({ unit });
              }}
            />
          </PropRow>
          {rule.unit === "weekly" ? (
            <PropRow icon={CalendarDays} name="曜日" propKey="repeat-weekdays">
              <span className="k-v2tr-val" role="group" aria-label="くり返す曜日">
                {WEEK_ORDER.map((w) => (
                  <Checkbox
                    key={w}
                    size="sm"
                    name={`${prefix}-weekday`}
                    value={String(w)}
                    checked={rule.weekdays.includes(w)}
                    disabled={off}
                    onChange={(e) => toggleDay(w, e.target.checked)}
                  >
                    {weekName(w)}
                  </Checkbox>
                ))}
                {errors.weekdays ? (
                  <span className="k-err k-v2tr-err" role="alert">
                    {errors.weekdays}
                  </span>
                ) : null}
              </span>
            </PropRow>
          ) : null}
          {rule.unit === "monthly" ? (
            <PropRow icon={CalendarDays} name="日にち" propKey="repeat-month-day">
              <span className="k-v2tr-line">
                <KSelect
                  label="毎月の日にち"
                  labelHidden
                  name={`${prefix}-month-day`}
                  size="row"
                  options={MONTH_DAY_OPTIONS}
                  value={rule.monthDay}
                  disabled={off}
                  onChange={(v: string | null) => (v ? set({ monthDay: v }) : undefined)}
                />
                <span className="k-v2tr-hint">その月に無い日は、月末に動きます</span>
              </span>
            </PropRow>
          ) : null}
          {rule.unit === "interval" ? (
            <PropRow icon={Timer} name="間隔" propKey="repeat-interval">
              <span className="k-v2tr-line">
                <span className="k-f4d-editcell k-v2tr-short">
                  <TextField
                    label="間隔の数"
                    name={`${prefix}-interval`}
                    inputMode="numeric"
                    value={rule.intervalN}
                    disabled={off}
                    error={errors.interval}
                    onChange={(e) => set({ intervalN: e.target.value })}
                    onBlur={tidy}
                  />
                </span>
                <KSelect
                  label="間隔の単位"
                  labelHidden
                  name={`${prefix}-interval-unit`}
                  size="row"
                  options={INTERVAL_OPTIONS}
                  value={rule.intervalUnit}
                  disabled={off}
                  onChange={(v: string | null) => {
                    const intervalUnit = pick(INTERVAL_KEYS, v);
                    if (intervalUnit) set({ intervalUnit });
                  }}
                />
              </span>
            </PropRow>
          ) : null}
          <PropRow icon={Clock} name="何時に" propKey="repeat-time">
            <span className="k-f4d-editcell k-v2tr-short">
              <TextField
                label="動く時刻"
                name={`${prefix}-time`}
                placeholder="6:00"
                value={rule.time}
                disabled={off}
                error={errors.time}
                onChange={(e) => set({ time: e.target.value })}
                onBlur={tidy}
              />
            </span>
          </PropRow>
          <PropRow icon={Play} name="いつから" propKey="repeat-from">
            <DateField
              label="いつから"
              name={`${prefix}-from`}
              value={rule.from}
              today={now.ymd}
              error={errors.from ?? null}
              onChange={(ymd) => (ymd ? set({ from: ymd }) : undefined)}
            />
          </PropRow>
          <PropRow icon={Flag} name="いつまで" propKey="repeat-until">
            <span className="k-v2tr-line">
              <KSelect
                label="いつまで"
                labelHidden
                name={`${prefix}-until-kind`}
                size="row"
                options={UNTIL_OPTIONS}
                value={rule.until === null ? UNTIL_NONE : UNTIL_DATE}
                disabled={off}
                onChange={(v: string | null) => {
                  if (v === UNTIL_NONE) set({ until: null });
                  else if (v === UNTIL_DATE && rule.until === null) set({ until: addDays(rule.from, UNTIL_DAYS) });
                }}
              />
              {rule.until !== null ? (
                <DateField
                  label="終わりの日"
                  name={`${prefix}-until`}
                  value={rule.until}
                  today={now.ymd}
                  error={errors.until ?? null}
                  onChange={(ymd) => (ymd ? set({ until: ymd }) : undefined)}
                />
              ) : null}
            </span>
          </PropRow>
          <PropRow icon={Pause} name="休みの日" propKey="repeat-holiday">
            <span className="k-v2tr-line">
              <KSelect
                label="休みの日の扱い"
                labelHidden
                name={`${prefix}-holiday`}
                size="row"
                options={HOLIDAY_OPTIONS}
                value={rule.holiday}
                disabled={off}
                onChange={(v: string | null) => {
                  const holiday = pick(HOLIDAY_KEYS, v);
                  if (holiday) set({ holiday });
                }}
              />
              <span className="k-v2tr-hint">{p.restNote ?? "休みの日は、土日と祝日です"}</span>
            </span>
          </PropRow>
          <PropRow icon={CalendarClock} name="次に動く日時" propKey="repeat-next">
            <span className="k-v2tr-val" data-paused={rule.paused || undefined} aria-live="polite">
              {p.nextOverride ?? nextText(nextRun(rule, now, restDays), now.ymd)}
            </span>
          </PropRow>
          <Note>
            動く時は、このチケットの本文・確認項目・使うスキルをそのまま実行します。くり返し専用の別の中身は持ちません。
          </Note>
        </>
      ) : null}
    </>
  );
}
