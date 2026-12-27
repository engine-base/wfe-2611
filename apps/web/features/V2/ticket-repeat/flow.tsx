"use client";
// チケット（くり返し）の下絵の入れ物（K-2007）：一覧の行と、作る小窓の開閉・欄の値を持つ。views は描くだけ。
//   「チケットを作る」→ 作る小窓が開く → くり返す・時刻・スキル・期限を選べる →「作る」で小窓が閉じ、一覧の一番上に行が増える（くり返すなら印つき）。
//   「下書きのまま閉じる」・×・Esc は小窓を閉じる。題名の行（EG-128）を押すと詳細の状態へ移る（道のリンク）。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { useState } from "react";
import { notify } from "@/components/k";
import { EVERY_OPTIONS, SKILL_OPTIONS, TicketRepeatView } from "./views";
import type { RepeatCreateData, TicketRepeatViewProps, TicketRowData } from "./views";

/** 一覧のくり返しの字（「毎日 6:00」）。くり返さないなら無し */
function repeatText(c: RepeatCreateData): string | undefined {
  if (c.every === "none") return undefined;
  const every = EVERY_OPTIONS.find((o) => o.value === c.every)?.label ?? "";
  return `${every} ${c.time.replace(/^0/, "")}`;
}
/** 期限の字（YYYY-MM-DD → MM/DD） */
const dueText = (ymd: string): string => ymd.slice(5).replace("-", "/");

export function TicketRepeatFlow({ init, blank }: { init: TicketRepeatViewProps; blank: RepeatCreateData }) {
  const [rows, setRows] = useState<readonly TicketRowData[]>(init.rows);
  const [create, setCreate] = useState<RepeatCreateData | undefined>(init.create);
  const [made, setMade] = useState(0);

  const submit = (): void => {
    if (!create) return;
    const repeat = repeatText(create);
    const skill = create.skill === "none" ? undefined : SKILL_OPTIONS.find((o) => o.value === create.skill)?.label;
    const row: TicketRowData = {
      id: `new-${made}`,
      number: `EG-${153 + made}`,
      title: create.title,
      kind: "タスク",
      stage: "未着手",
      assignee: "高本",
      due: dueText(create.due),
      ...(repeat ? { repeat } : {}),
      ...(repeat && skill ? { skill } : {}),
    };
    setRows([row, ...rows]);
    setMade(made + 1);
    setCreate(undefined);
    notify(`チケット ${row.number} を作りました`, {
      ...(repeat
        ? { description: `${repeat} に、${create.aiName}が${skill ? `スキル「${skill}」で` : ""}回します` }
        : {}),
    });
  };

  return (
    <TicketRepeatView
      {...init}
      rows={rows}
      create={create}
      onCreate={() => setCreate(blank)}
      {...(create
        ? {
            createActs: {
              onChange: (patch) => setCreate({ ...create, ...patch }),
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
