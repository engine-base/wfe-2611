// チケット（くり返し）の下絵（K-2007）。元の下絵は無い：決める人の声（2026-12-27）から起こした案。
//   チケットに「何をするか」を詳細に書き、自分のAI はそのチケットの詳細をそのまま実行する。くり返すための別の中身は作らず、
//   くり返すか・くり返さないか、くり返すならいつ動くかを、チケットの詳細とチケットを作る所の中で決める。
//   題とパンくずは本番のチケットに合わせる。「今日やること」の下絵（features/V2/today）には、くり返しの欄・印を足さない
import type { V2Screen } from "@/features/V2/types";
import { TicketRepeatFlow } from "./flow";
import * as S from "./sample";
import type { TicketRepeatViewProps } from "./types";

const flow = (key: string, init: TicketRepeatViewProps) => <TicketRepeatFlow key={key} init={init} blank={S.CREATE} />;

export const SCREEN: V2Screen = {
  id: "ticket-repeat",
  frame: "work",
  crumbs: [{ label: "チケット" }],
  states: [
    {
      key: "default",
      label:
        "チケットの一覧：くり返すチケットの行に印（Repeat の印と「毎日 6:00」）。7 行のうち くり返す 3 行。題名 EG-128 を押すと詳細が開く",
      render: () => flow("REPEAT_LIST", S.REPEAT_LIST),
    },
    {
      key: "detail",
      label:
        "チケットの詳細：行「使うスキル」「くり返し（入り切り）」と、くり返し方・何時に・いつから・いつまで・休みの日・次に動く日時・止める／やめる。右に これまで動いた回",
      render: () => flow("REPEAT_DETAIL", S.REPEAT_DETAIL),
    },
    {
      key: "create",
      label: "チケットを作る小窓：普通のチケット（行「くり返し」は くり返さない。入れると詳細と同じ欄が出る）",
      render: () => flow("REPEAT_CREATE", S.REPEAT_CREATE),
    },
    {
      key: "list-phone",
      label: "スマホ幅（375）の一覧：くり返すチケットだけに絞った形（行ごとの箱）",
      render: () => flow("REPEAT_PHONE", S.REPEAT_PHONE),
    },
    {
      key: "empty",
      label: "チケットがまだ無い",
      render: () => flow("REPEAT_EMPTY", S.REPEAT_EMPTY),
    },
    {
      key: "create-repeat",
      label:
        "チケットを作る小窓：詳細と同じ くり返しの欄 を入れた形（毎週 月・水・金 9:00・12/28 から 3/31 まで・休みの日は次の営業日）",
      render: () => flow("REPEAT_CREATE_ON", S.REPEAT_CREATE_ON),
    },
    {
      key: "detail-off",
      label: "チケットの詳細：くり返さない（行「くり返し」を切った形。下の欄は畳まれ、一覧の印も消える）",
      render: () => flow("REPEAT_DETAIL_OFF", S.REPEAT_DETAIL_OFF),
    },
    {
      key: "detail-paused",
      label: "チケットの詳細：一時的に止めている（次に動く日時が「止めています」・帯の知らせ・「再開する」）",
      render: () => flow("REPEAT_DETAIL_PAUSED", S.REPEAT_DETAIL_PAUSED),
    },
    {
      key: "detail-stop",
      label: "チケットの詳細：「くり返しをやめる」の確かめの小窓",
      render: () => flow("REPEAT_DETAIL_STOP", S.REPEAT_DETAIL_STOP),
    },
    {
      key: "detail-monthly",
      label: "チケットの詳細：毎月 月末 17:00・休みの日は前の営業日に動く",
      render: () => flow("REPEAT_DETAIL_MONTHLY", S.REPEAT_DETAIL_MONTHLY),
    },
    {
      key: "detail-interval",
      label:
        "チケットの詳細：決まった間隔（3 日ごと・数字と時刻を全角で入れた字のまま読む）・休みの日に当たる回は飛ばす",
      render: () => flow("REPEAT_DETAIL_INTERVAL", S.REPEAT_DETAIL_INTERVAL),
    },
    {
      key: "detail-invalid",
      label: "チケットの詳細：入れた字が読めない（間隔 0・時刻 25:00・いつまで が いつから より前）。欄の下に誤りの文",
      render: () => flow("REPEAT_DETAIL_INVALID", S.REPEAT_DETAIL_INVALID),
    },
    {
      key: "run",
      label:
        "動いた回のチケット（12/27 の回）：元のチケットの本文・確認項目・使うスキルのまま。行「くり返しの元」で元へ戻る",
      render: () => flow("REPEAT_RUN", S.REPEAT_RUN),
    },
  ],
};
