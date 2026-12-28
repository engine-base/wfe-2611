"use client";
// チケット（くり返し）の詳細の頁と、動いた回のチケットの頁（K-2007・下絵）。入力は props だけ。
//   本番のチケットの詳細の部品（features/F4/doc/notion の NotionDetailPage：頭・題名・属性の並び・右のパネル）を土台にする（本番は変えない・足すだけ）。
//   属性の並びの終わりに、行「使うスキル」と、くり返しの欄（repeat-fields.tsx・作る小窓と同じ 1 つ）を足す。
//   くり返す時にする事は、このチケットの本文・確認項目・使うスキルそのまま（くり返し専用の別の中身を持たない）。
//   右のパネルは本番の詳細の右の箱と同じ器（k-detail-panel-body › k-detail-panel-sec › h2）で、これまで動いた回の一覧
import type { MouseEvent, ReactNode } from "react";
import { ArrowLeft, Bot, Hourglass, Pause, Play, Repeat } from "lucide-react";
import { Button, Callout, Confirm, DateField, KSelect, Prose, TextLink, colorOf, type KOption } from "@/components/k";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import { NotionDetailPage, PropRow, type PropValues } from "@/features/F4/doc/notion/notion-parts";
import { SAMPLE_STAGES } from "@/features/F4/ticket-list/sample-masters";
import { Item, List, Note } from "@/features/V2/parts";
import { soon } from "@/features/V2/soon";
import { RepeatFields, plain } from "./repeat-fields";
import type { RepeatNow } from "./rule";
import type { RepeatActs, RepeatDetailData, RepeatRun, RepeatSection } from "./types";

/** 状態の既定の 7 つ（見本のマスタ・色は会社に初めから入っている色） */
const STAGE_OPTIONS: KOption[] = SAMPLE_STAGES.map((x) => ({
  value: x.key,
  label: x.name,
  look: { kind: "stage", name: x.name, color: colorOf(x) },
}));
/** 運営が管理するスキルのうち、このワークスペースで使える物 */
export const SKILL_OPTIONS: readonly KOption[] = [
  plain("none", "使わない（人がやる）"),
  plain("ledger", "台帳に入れる"),
  plain("invoice", "請求書を作る"),
  plain("reply", "問い合わせに一次返信する"),
];

/** 属性の並びの値の差し替え（状態・期限・開始日・PJコード）。ほかの行は本番の部品の見本の欄のまま */
export function valuesOf(v: {
  stage: string;
  today: string;
  due: string;
  start: string | null;
  /** 期限に今日より前の日を選べなくする（動いた回のチケットは過ぎた日なので付けない） */
  future?: boolean;
  onDue?: ((ymd: string | null) => void) | undefined;
}): PropValues {
  return {
    stage: <KSelect label="状態" labelHidden name="repeat-stage" size="row" options={STAGE_OPTIONS} value={v.stage} />,
    due: (
      <DateField
        label="期限"
        name="repeat-due"
        value={v.due}
        today={v.today}
        {...(v.future === false ? {} : { min: v.today })}
        {...(v.onDue ? { onChange: v.onDue } : {})}
      />
    ),
    start: <DateField label="開始日" name="repeat-start" value={v.start} today={v.today} clearable />,
    pj: null,
  };
}

/** 属性の行「使うスキル」（チケットの詳細の 1 項目。くり返す時も、ここで選んだスキルをそのまま使う） */
export function SkillRow(p: {
  aiName: string;
  name: string;
  value: string;
  onChange?: ((skill: string) => void) | undefined;
  /** 選ぶ中身（渡さなければ下絵の見本） */
  options?: readonly KOption[] | undefined;
  /** 変えられない形で出す */
  disabled?: boolean | undefined;
  /** 一覧が開いた（選ぶ中身をその時に読む） */
  onOpen?: (() => void) | undefined;
  /** 選ぶ中身を読んでいる間（一覧の下に出す字） */
  wait?: boolean | undefined;
}) {
  return (
    <PropRow icon={Bot} name="使うスキル" propKey="skill">
      <KSelect
        label={`${p.aiName}が使うスキル`}
        labelHidden
        name={p.name}
        size="row"
        options={p.options ?? SKILL_OPTIONS}
        value={p.value}
        disabled={p.disabled ?? false}
        onOpen={p.onOpen}
        {...(p.wait ? { foot: "スキルを読んでいます" } : {})}
        onChange={(v: string | null) => (v ? p.onChange?.(v) : undefined)}
      />
    </PropRow>
  );
}

/** 道を移らずに呼ぶリンクの口（下絵の入れ物が在る時だけ） */
const inPlace = (run: (() => void) | undefined) =>
  run
    ? {
        onClick: (e: MouseEvent<HTMLAnchorElement>): void => {
          e.preventDefault();
          run();
        },
      }
    : {};

/** 頭の操作：戻る口と、本番の詳細と同じ並びの操作（下絵では押せない形） */
function TopActs({ back, onBack }: { back: string; onBack: () => void }) {
  return (
    <>
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft size={13} aria-hidden="true" />
        {back}
      </Button>
      <InertButton size="sm">複製</InertButton>
      <InertButton size="sm">版と差分</InertButton>
      <Button className="k-f4d-done" size="sm" {...soon("完了にする")}>
        完了にする
      </Button>
    </>
  );
}

/** 本文（目的・手順・確認項目…）。くり返す時も、ここに書いてある物をそのまま実行する */
function Doc({ sections }: { sections: readonly RepeatSection[] }) {
  return (
    <section className="k-f4d-body-wrap k-detail-body" aria-label="本文">
      <div className="k-detail-doc">
        {sections.map((s) => (
          <section key={s.key} className="k-section" aria-label={s.label}>
            <h2>{s.label}</h2>
            <Prose>{s.text}</Prose>
          </section>
        ))}
      </div>
    </section>
  );
}

/** 右のパネルの 1 区画（本番の詳細の右の箱と同じ器・同じ見出しの余白） */
export function PanelSec({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="k-detail-panel-body">
      <section aria-label={title} className="k-detail-panel-sec">
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  );
}

export interface TicketDetailProps {
  d: RepeatDetailData;
  now: RepeatNow;
  restDays: readonly string[];
  stopAsk: boolean;
  acts: RepeatActs | undefined;
}

export function TicketDetail({ d, now, restDays, stopAsk, acts }: TicketDetailProps) {
  const paused = d.rule.on && d.rule.paused;
  return (
    <>
      <NotionDetailPage
        title={d.title}
        talk={
          <PanelSec title="これまで動いた回">
            {d.runs.length === 0 ? (
              <Note>まだ動いた回はありません。</Note>
            ) : (
              <List label="これまで動いた回">
                {d.runs.map((r) => (
                  <Item
                    key={r.id}
                    lead={<Bot size={16} aria-hidden="true" />}
                    title={r.when}
                    note={r.result}
                    side={
                      <TextLink href={r.href} {...inPlace(acts ? () => acts.onRun(r.id) : undefined)}>
                        {r.number}
                      </TextLink>
                    }
                  />
                ))}
              </List>
            )}
          </PanelSec>
        }
        slots={{
          ...(acts ? { acts: <TopActs back="一覧へ戻る" onBack={acts.onBack} /> } : {}),
          values: valuesOf({ stage: "todo", today: d.today, due: d.due, start: d.start }),
          propsAfter: (
            <>
              <SkillRow aiName={d.aiName} name="repeat-detail-skill" value={d.skill} onChange={acts?.onSkill} />
              <RepeatFields
                rule={d.rule}
                now={now}
                restDays={restDays}
                prefix="repeat-detail"
                onChange={acts?.onRule}
              />
              {d.rule.on ? (
                <PropRow icon={Hourglass} name="止める・やめる" propKey="repeat-acts">
                  <span className="k-v2tr-acts">
                    {d.rule.paused ? (
                      <Button variant="outlined" size="sm" onClick={acts?.onResume}>
                        <Play size={13} aria-hidden="true" />
                        再開する
                      </Button>
                    ) : (
                      <Button variant="outlined" size="sm" onClick={acts?.onPause}>
                        <Pause size={13} aria-hidden="true" />
                        一時的に止める
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => acts?.onStopAsk(true)}>
                      くり返しをやめる
                    </Button>
                  </span>
                </PropRow>
              ) : null}
            </>
          ),
          ...(paused
            ? {
                band: (
                  <Callout tone="warn" title="くり返しを止めています">
                    「再開する」を押すまで、このチケットは決まった時に動きません。決めた中身は残っています。
                  </Callout>
                ),
              }
            : {}),
          doc: <Doc sections={d.sections} />,
        }}
      />
      <Confirm
        title="くり返しをやめますか"
        description="このチケットは、これからは決まった時に動きません。これまで動いた回の記録は残ります。もう一度くり返す時は、行「くり返し」を入れ直します。"
        confirmLabel="くり返しをやめる"
        open={stopAsk}
        onOpenChange={(o) => acts?.onStopAsk(o)}
        onConfirm={() => acts?.onStop()}
      />
    </>
  );
}

/** 動いた回のチケット：元のチケットの本文・確認項目・使うスキルをそのまま実行した 1 回。くり返しの欄は持たず、元のチケットへ戻る行だけ */
export function RunDetail({ d, run, acts }: { d: RepeatDetailData; run: RepeatRun; acts: RepeatActs | undefined }) {
  return (
    <NotionDetailPage
      title={`${d.title}（${run.day} の回）`}
      talk={
        <PanelSec title="この回の結果">
          <List label="この回の結果">
            <Item lead={<Bot size={16} aria-hidden="true" />} title={run.when} note={run.result} />
          </List>
          <Prose>{run.report}</Prose>
        </PanelSec>
      }
      slots={{
        ...(acts ? { acts: <TopActs back="元のチケットへ戻る" onBack={acts.onRunBack} /> } : {}),
        values: valuesOf({ stage: "done", today: d.today, due: run.ymd, start: run.ymd, future: false }),
        propsAfter: (
          <>
            <SkillRow aiName={d.aiName} name="repeat-run-skill" value={d.skill} />
            <PropRow icon={Repeat} name="くり返しの元" propKey="repeat-origin">
              <span className="k-v2tr-val">
                <TextLink href={d.href} {...inPlace(acts?.onRunBack)}>{`${d.number} ${d.title}`}</TextLink>
                <span className="k-v2tr-hint">{`${run.number} は、このチケットが ${run.when} に動いた回です`}</span>
              </span>
            </PropRow>
          </>
        ),
        doc: <Doc sections={d.sections} />,
      }}
    />
  );
}
