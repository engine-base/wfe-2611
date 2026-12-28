// 作る面の下絵の、属性の並びの終わりの 2 行（使うスキル・くり返し・K-2022）。本番 features/F4/repeat/create-repeat.tsx が開いた時と同じ部品・同じ値
//   （使わない（人がやる）・くり返さない）。口は呼ばない（押しても値は替わらない）。使うのは f4v2/notion-create.tsx と v104-controls/create.tsx
import { SkillRow } from "@/features/V2/ticket-repeat/detail";
import { SKILL_NONE, skillOptions } from "@/features/V2/ticket-repeat/api-shape";
import { RepeatFields } from "@/features/V2/ticket-repeat/repeat-fields";
import type { RepeatRule } from "@/features/V2/ticket-repeat/rule";

const OFF = {
  on: false,
  paused: false,
  unit: "daily",
  weekdays: [1],
  monthDay: "1",
  intervalN: "3",
  intervalUnit: "day",
  time: "9:00",
  until: null,
  holiday: "run",
} as const;

/** today：下絵の今日（時計は読まない） */
export function CreateRepeatRows({ today }: { today: string }) {
  const rule: RepeatRule = { ...OFF, weekdays: [...OFF.weekdays], from: today };
  return (
    <>
      <SkillRow aiName="自分のAI" name="repeat-create-skill" value={SKILL_NONE} options={skillOptions([], null)} />
      <RepeatFields rule={rule} now={{ ymd: today, time: "10:00" }} restDays={[]} prefix="repeat-create" />
    </>
  );
}
