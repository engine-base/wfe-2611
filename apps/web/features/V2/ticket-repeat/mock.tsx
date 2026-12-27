// チケット（くり返し）の下絵（K-2007）。元の下絵は無い：決める人の声（2026-12-27）から起こした案。
//   担当業務の画面は作らず、決まった時に回す仕事は、くり返すチケットとしてチケットの側に置く（自分のAI がスキルで実行する）。
//   題とパンくずは本番のチケットに合わせる。タスクの下絵（features/V2/tasks）には、くり返しの欄・印を足さない
import type { V2Screen } from "@/features/V2/types";
import { TicketRepeatFlow } from "./flow";
import { CREATE, REPEAT_CREATE, REPEAT_DETAIL, REPEAT_EMPTY, REPEAT_LIST, REPEAT_PHONE } from "./sample";

export const SCREEN: V2Screen = {
  id: "ticket-repeat",
  frame: "work",
  crumbs: [{ label: "チケット" }],
  states: [
    {
      key: "default",
      label: "チケットの一覧：くり返すチケットの行に印（Repeat の印と「毎朝 6:00」）。7 行のうち くり返す 3 行",
      render: () => <TicketRepeatFlow key="REPEAT_LIST" init={REPEAT_LIST} blank={CREATE} />,
    },
    {
      key: "detail",
      label:
        "チケットの詳細：項目の並びに「くり返し 毎朝 6:00」「実行 高本のAI がスキル『台帳に入れる』で」「次に回る時」・右にこれまでに回った記録",
      render: () => <TicketRepeatFlow key="REPEAT_DETAIL" init={REPEAT_DETAIL} blank={CREATE} />,
    },
    {
      key: "create",
      label: "チケットを作る小窓：「くり返す」（しない／毎日／毎週／毎月）と時刻・「自分のAIに実行させるスキル」の欄",
      render: () => <TicketRepeatFlow key="REPEAT_CREATE" init={REPEAT_CREATE} blank={CREATE} />,
    },
    {
      key: "list-phone",
      label: "スマホ幅（375）の一覧：くり返すチケットだけに絞った形（行ごとの箱）",
      render: () => <TicketRepeatFlow key="REPEAT_PHONE" init={REPEAT_PHONE} blank={CREATE} />,
    },
    {
      key: "empty",
      label: "チケットがまだ無い",
      render: () => <TicketRepeatFlow key="REPEAT_EMPTY" init={REPEAT_EMPTY} blank={CREATE} />,
    },
  ],
};
