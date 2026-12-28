"use client";
// チケットのくり返しの行（K-2022）：属性の並びの終わりに置く「使うスキル」と、くり返しの欄・止める・やめる。入力は props だけ（口は呼ばない）。
//   頁 /tickets/:id/repeat と本体の詳細が、この同じ 1 つを置く。欄そのものは下絵と同じ部品（repeat-fields.tsx・detail.tsx の SkillRow）。
//   動いた回のチケット（origin が在る）は、くり返しの欄を持たず、行「くり返しの元」だけを出す
import { useState } from "react";
import { Hourglass, Pause, Play, Repeat } from "lucide-react";
import { Button, Confirm, TextLink } from "@/components/k";
import { PropRow } from "@/features/F4/doc/notion/notion-parts";
import { SKILL_NONE, skillOptions, slotParts, type SkillChoice, type TicketRepeatApi } from "./api-shape";
import { SkillRow } from "./detail";
import { RepeatFields } from "./repeat-fields";
import { whenText, type RepeatRule } from "./rule";

/** 行から呼ぶ口（入れ物が渡す） */
export interface RepeatRowsActs {
  /** 決めを変えた */
  onRule: (patch: Partial<RepeatRule>) => void;
  /** 字の欄から出た（読めた字を直した後の値） */
  onTidy: (patch: Partial<RepeatRule>) => void;
  /** 使うスキルを選んだ（null＝使わない） */
  onSkill: (id: string | null) => void;
  /** 「一時的に止める」（true）・「再開する」（false） */
  onPause: (paused: boolean) => void;
  /** 確かめの小窓の「くり返しをやめる」 */
  onStop: () => void;
}

export interface RepeatRowsProps {
  /** 口の答え（保存してある値） */
  r: TicketRepeatApi;
  /** 手元の決まり（打っている途中の字を持つ） */
  rule: RepeatRule;
  /** 使えるスキルの一覧（読む前と読めない時は空） */
  skills: readonly SkillChoice[];
  /** スキルを選べない（一覧が読めない）。欄は今の値だけを出して押せない形 */
  skillsOff: boolean;
  /** スキルの一覧を読んでいる */
  skillsWait: boolean;
  /** スキルの欄を開いた（一覧をその時に読む） */
  onSkillOpen: () => void;
  acts: RepeatRowsActs;
  /** 欄の name の頭 */
  prefix: string;
  /** 書く口の答えを待っている */
  busy: boolean;
  /** くり返しの欄を出さない（本体の詳細の読むだけの人） */
  hideRepeat?: boolean;
}

/** 回の日時の字（日本時間・「12/27（日）6:00」） */
export function slotText(iso: string): string {
  const at = slotParts(iso);
  return whenText(at.ymd, at.time, "");
}

export function RepeatRows({
  r,
  rule,
  skills,
  skillsOff,
  skillsWait,
  onSkillOpen,
  acts,
  prefix,
  busy,
  hideRepeat = false,
}: RepeatRowsProps) {
  const [stopAsk, setStopAsk] = useState(false);
  const locked = !r.can_edit || busy;
  const origin = r.origin;
  return (
    <>
      {/* 開いた後に読めないと分かった時は、開いている一覧ごと描き直して閉じる */}
      <SkillRow
        key={skillsOff ? "off" : "on"}
        aiName="自分のAI"
        name={`${prefix}-skill`}
        value={r.skill?.id ?? SKILL_NONE}
        options={skillOptions(skills, r.skill)}
        disabled={locked || skillsOff}
        wait={skillsWait}
        onOpen={onSkillOpen}
        onChange={(v) => acts.onSkill(v === SKILL_NONE ? null : v)}
      />
      {origin ? (
        <PropRow icon={Repeat} name="くり返しの元" propKey="repeat-origin">
          <span className="k-v2tr-val">
            <TextLink href={`/tickets/${origin.ticket_id}`}>{`${origin.number} ${origin.title}`}</TextLink>
            <span className="k-v2tr-hint">{`${r.number} は、このチケットが ${slotText(origin.slot_at)} に動いた回です`}</span>
          </span>
        </PropRow>
      ) : hideRepeat ? null : (
        <>
          <RepeatFields
            rule={rule}
            now={{ ymd: r.now_ymd, time: r.now_time }}
            restDays={r.rest_days}
            prefix={prefix}
            disabled={locked}
            onChange={acts.onRule}
            onTidy={acts.onTidy}
            {...(r.rest_days.length === 0 ? { restNote: "休みの日は、土日です" } : {})}
            {...(r.next_kind === "no_runner"
              ? { nextOverride: `動かす人（${r.runner_name ?? ""}）が使えないので動きません` }
              : {})}
          />
          {rule.on ? (
            <PropRow icon={Hourglass} name="止める・やめる" propKey="repeat-acts">
              <span className="k-v2tr-acts">
                {rule.paused ? (
                  <Button variant="outlined" size="sm" disabled={locked} onClick={() => acts.onPause(false)}>
                    <Play size={13} aria-hidden="true" />
                    再開する
                  </Button>
                ) : (
                  <Button variant="outlined" size="sm" disabled={locked} onClick={() => acts.onPause(true)}>
                    <Pause size={13} aria-hidden="true" />
                    一時的に止める
                  </Button>
                )}
                <Button variant="ghost" size="sm" disabled={locked} onClick={() => setStopAsk(true)}>
                  くり返しをやめる
                </Button>
              </span>
            </PropRow>
          ) : null}
          <Confirm
            title="くり返しをやめますか"
            description="このチケットは、これからは決まった時に動きません。これまで動いた回の記録は残ります。もう一度くり返す時は、行「くり返し」を入れ直します。"
            confirmLabel="くり返しをやめる"
            open={stopAsk}
            onOpenChange={setStopAsk}
            onConfirm={() => {
              setStopAsk(false);
              acts.onStop();
            }}
          />
        </>
      )}
    </>
  );
}

/** 止めている時の帯（下絵と同じ字） */
export const PAUSED_TITLE = "くり返しを止めています";
export const PAUSED_TEXT = "「再開する」を押すまで、このチケットは決まった時に動きません。決めた中身は残っています。";
