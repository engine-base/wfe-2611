"use client";
// チケットを作る小窓に足す、使うスキルとくり返しの行（K-2022）。作る前は口に何も送らず、手元の値だけを持つ。
//   「作る」の頭：くり返しの欄に誤りが在れば知らせて止める（check）。
//   作る口の 201 の後：スキルを選んでいれば使うスキルの口 → くり返すなら決める口、の順に 1 回ずつ（after）。
//   どちらかが通らなくても、チケットは作り直さない（詳細で入れ直せる、と知らせる）。
//   after の知らせは、移った先の詳細が出す（作った後は頁ごと移るので、ここで出しても見えない。./after-create-notice）
import { useMemo, useState, type ReactNode } from "react";
import { notify } from "@/components/k";
import { SKILL_NONE, skillOptions, slotParts, toBody } from "@/features/V2/ticket-repeat/api-shape";
import { SkillRow } from "@/features/V2/ticket-repeat/detail";
import { RepeatFields } from "@/features/V2/ticket-repeat/repeat-fields";
import { addDays, hasErrors, nextRun, nextText, ruleErrors, ruleText } from "@/features/V2/ticket-repeat/rule";
import type { RepeatNow, RepeatRule } from "@/features/V2/ticket-repeat/rule";
import { call } from "@/lib/api/call";
import { putAfterCreateNotice, type AfterCreateNotice } from "./after-create-notice";
import { REPEAT_SCREEN, useSkillChoices } from "./use-ticket-repeat";

const AI_NAME = "自分のAI";
/** 休みの日の表（運営が入れるまでは空＝土日だけを休みと見る） */
const NO_REST: readonly string[] = [];

/** 小窓を開いた時の最初の決まり（くり返さない・入れたら毎日 9:00・明日から・終わりなし） */
const blankRule = (now: RepeatNow): RepeatRule => ({
  on: false,
  paused: false,
  unit: "daily",
  weekdays: [1],
  monthDay: "1",
  intervalN: "3",
  intervalUnit: "day",
  time: "9:00",
  from: addDays(now.ymd, 1),
  until: null,
  holiday: "run",
});

export interface CreateRepeat {
  /** 属性の並びの終わりに置く行 */
  rows: ReactNode;
  /** 「作る」の頭で呼ぶ。偽なら作らない（知らせは出した） */
  check: () => boolean;
  /** 作る口が通った後に呼ぶ */
  after: (created: { id: string; number: string }) => Promise<void>;
}

/** 口を 1 回呼び、通ったかだけを返す（網が切れた時も偽） */
async function sent(run: () => Promise<{ ok: boolean }>): Promise<boolean> {
  try {
    return (await run()).ok;
  } catch {
    return false; // 網が切れた
  }
}

/** 移った先の詳細へ知らせを渡す。渡せないブラウザではその場で出す */
function tell(ticketId: string, notice: AfterCreateNotice): void {
  if (putAfterCreateNotice(ticketId, notice)) return;
  notify(notice.title, { description: notice.description, ...(notice.failed ? { type: "error" as const } : {}) });
}

export function useCreateRepeat(): CreateRepeat {
  // 「今」は小窓を開いた時の日本時間（次に動く日時の計算に使う）
  const now = useMemo<RepeatNow>(() => slotParts(new Date().toISOString()), []);
  const [rule, setRule] = useState<RepeatRule>(() => blankRule(now));
  const [skill, setSkill] = useState<string>(SKILL_NONE);
  const skills = useSkillChoices(false);
  const change = (patch: Partial<RepeatRule>): void => setRule((cur) => ({ ...cur, ...patch }));

  const check = (): boolean => {
    if (!rule.on || !hasErrors(ruleErrors(rule))) return true;
    notify("くり返しの欄に、直す所があります", {
      description: "赤い字の欄を直してから「作る」を押してください",
      type: "error",
    });
    return false;
  };

  const after = async (created: { id: string; number: string }): Promise<void> => {
    const body = rule.on ? toBody(rule, 0) : null;
    if (skill === SKILL_NONE && body === null) return;
    const { id } = created;
    const skillOk =
      skill === SKILL_NONE ||
      (await sent(() =>
        call("setTicketSkill", { params: { id }, body: { skill_id: skill }, screenId: REPEAT_SCREEN }),
      ));
    const repeatOk =
      body === null ||
      (await sent(() => call("setTicketRepeat", { params: { id }, body: body as never, screenId: REPEAT_SCREEN })));
    if (!skillOk || !repeatOk) {
      tell(id, {
        title: "チケットは作りましたが、使うスキル・くり返しは入れられませんでした",
        description: "チケットの詳細で入れ直してください",
        failed: true,
      });
      return;
    }
    if (body === null) return;
    const next = nextText(nextRun(rule, now, NO_REST), now.ymd);
    tell(id, {
      title: `チケット ${created.number} を作りました`,
      description: `${ruleText(rule)} に、${AI_NAME} がこのチケットの詳細をそのまま実行します。次に動く日時：${next}`,
      failed: false,
    });
  };

  const rows = (
    <>
      <SkillRow
        aiName={AI_NAME}
        name="repeat-create-skill"
        value={skill}
        options={skillOptions(skills.rows, null)}
        wait={skills.wait}
        onOpen={skills.open}
        onChange={setSkill}
      />
      <RepeatFields rule={rule} now={now} restDays={NO_REST} prefix="repeat-create" onChange={change} onTidy={change} />
    </>
  );
  return { rows, check, after };
}
