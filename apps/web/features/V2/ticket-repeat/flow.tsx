"use client";
// チケット（くり返し）の下絵の入れ物（K-2007）：いま出す面・一覧の行・詳細のくり返しの決め・作る小窓の値を持つ。views は描くだけ。保存はしない。
//   一覧：題名 EG-128 を押すと詳細が開く。詳細の「一覧へ戻る」で戻ると、詳細で変えた決めが行の印に出ている（切る・やめると印が消える）。
//   詳細：行「くり返し」の入り切り → 切ると下の欄が畳まれる。くり返し方・曜日・日にち・間隔・何時に・いつから・いつまで・休みの日 を変えると、
//     「次に動く日時」がその場で替わる（計算は rule.ts の関数）。「一時的に止める」で「止めています」、「再開する」で戻る。
//     「くり返しをやめる」→ 確かめの小窓 →「くり返しをやめる」で切れる。動いた回の番号を押すと、その回のチケットが開く。
//   作る：「チケットを作る」→ 小窓（詳細と同じ くり返しの欄）→「作る」で小窓が閉じ、一覧の一番上に行が増える（くり返すなら印つき）。
//     くり返しの欄に誤りが在る間は作れない（知らせを出して小窓は開いたまま）。「下書きのまま閉じる」・×・Esc は小窓を閉じる。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { SKILL_OPTIONS } from "./detail";
import { ruleErrors, hasErrors, nextRun, nextText, ruleText } from "./rule";
import type { RepeatRule } from "./rule";
import type { RepeatActs, RepeatCreateData, RepeatScreen, TicketRepeatViewProps, TicketRowData } from "./types";
import { TicketRepeatView } from "./views";

/** 期限の字（YYYY-MM-DD → MM/DD） */
const dueText = (ymd: string): string => ymd.slice(5).replace("-", "/");
/** スキルの名前（使わないなら無し） */
const skillName = (skill: string): string | undefined =>
  skill === "none" ? undefined : SKILL_OPTIONS.find((o) => o.value === skill)?.label;

/** 詳細で変えた決め・スキルを、一覧のその行に映す（くり返さないなら印を外す） */
function withRule(row: TicketRowData, rule: RepeatRule, skill: string): TicketRowData {
  const name = skillName(skill);
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    kind: row.kind,
    stage: row.stage,
    assignee: row.assignee,
    due: row.due,
    ...(row.href ? { href: row.href } : {}),
    ...(rule.on ? { repeat: ruleText(rule) } : {}),
    ...(rule.on && rule.paused ? { paused: true } : {}),
    ...(name ? { skill: name } : {}),
  };
}

export function TicketRepeatFlow({ init, blank }: { init: TicketRepeatViewProps; blank: RepeatCreateData }) {
  const [screen, setScreen] = useState<RepeatScreen>(init.screen ?? "list");
  const [rows, setRows] = useState<readonly TicketRowData[]>(init.rows);
  const [rule, setRule] = useState<RepeatRule | undefined>(init.detail?.rule);
  const [skill, setSkill] = useState<string>(init.detail?.skill ?? "none");
  const [runId, setRunId] = useState<string | undefined>(init.runId);
  const [stopAsk, setStopAsk] = useState<boolean>(init.stopAsk ?? false);
  const [create, setCreate] = useState<RepeatCreateData | undefined>(init.create);
  const [made, setMade] = useState(0);

  const detail = init.detail && rule ? { ...init.detail, rule, skill } : undefined;
  const shown = detail ? rows.map((r) => (r.id === detail.rowId ? withRule(r, detail.rule, detail.skill) : r)) : rows;
  const change = (patch: Partial<RepeatRule>): void => setRule(rule ? { ...rule, ...patch } : rule);

  const acts: RepeatActs = {
    onOpen: () => setScreen("detail"),
    onBack: () => setScreen("list"),
    onRule: change,
    onSkill: setSkill,
    onPause: () => {
      change({ paused: true });
      notify("くり返しを止めました", { description: "「再開する」を押すまで動きません" });
    },
    onResume: () => {
      if (!rule) return;
      const next = { ...rule, paused: false };
      setRule(next);
      notify("くり返しを再開しました", {
        description: `次に動く日時：${nextText(nextRun(next, init.now, init.restDays), init.now.ymd)}`,
      });
    },
    onStopAsk: setStopAsk,
    onStop: () => {
      change({ on: false, paused: false });
      setStopAsk(false);
      notify("くり返しをやめました", { description: "これまで動いた回の記録は残っています" });
    },
    onRun: (id) => {
      setRunId(id);
      setScreen("run");
    },
    onRunBack: () => setScreen("detail"),
  };

  const submit = (): void => {
    if (!create) return;
    if (hasErrors(ruleErrors(create.rule))) {
      notify("くり返しの欄に、直す所があります", { description: "赤い字の欄を直してから「作る」を押してください" });
      return;
    }
    const on = create.rule.on;
    const name = skillName(create.skill);
    const row: TicketRowData = {
      id: `new-${made}`,
      number: `EG-${153 + made}`,
      title: create.title,
      kind: "タスク",
      stage: "未着手",
      assignee: "高本",
      due: dueText(create.due),
      ...(on ? { repeat: ruleText(create.rule) } : {}),
      ...(name ? { skill: name } : {}),
    };
    setRows([row, ...rows]);
    setMade(made + 1);
    setCreate(undefined);
    notify(`チケット ${row.number} を作りました`, {
      ...(on
        ? {
            description: `${ruleText(create.rule)} に、${create.aiName}がこのチケットの詳細をそのまま実行します。次に動く日時：${nextText(nextRun(create.rule, init.now, init.restDays), init.now.ymd)}`,
          }
        : {}),
    });
  };

  return (
    <TicketRepeatView
      {...init}
      screen={screen}
      rows={shown}
      {...(detail ? { detail } : {})}
      {...(runId ? { runId } : {})}
      stopAsk={stopAsk}
      create={create}
      acts={acts}
      onCreate={() => setCreate(blank)}
      {...(create
        ? {
            createActs: {
              onChange: (patch) => setCreate({ ...create, ...patch }),
              onRule: (patch) => setCreate({ ...create, rule: { ...create.rule, ...patch } }),
              onClose: () => setCreate(undefined),
              onDraft: () => {
                setCreate(undefined);
                notify("下書きのまま閉じました");
              },
              onSubmit: submit,
            },
          }
        : {})}
    />
  );
}
