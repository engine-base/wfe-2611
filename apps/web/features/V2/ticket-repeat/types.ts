// チケット（くり返し）の下絵の、見た目の部品に渡す物の型（K-2007）。仮の値は sample.ts・くり返しの決めの型は rule.ts
import type { RepeatNow, RepeatRule } from "./rule";

/** 一覧の 1 行（チケット）。repeat が在れば、くり返すチケット */
export interface TicketRowData {
  id: string;
  number: string;
  title: string;
  /** 種別・状態の名前（色は見本のマスタから引く） */
  kind: string;
  stage: string;
  assignee: string;
  /** 期限（MM/DD） */
  due: string;
  /** くり返しの字（「毎日 6:00」）。無ければ くり返さないチケット */
  repeat?: string;
  /** くり返しを一時的に止めている */
  paused?: boolean;
  /** 使うスキルの名前 */
  skill?: string;
  /** 題名を押して開く先（下絵では状態の道） */
  href?: string;
}

/** 詳細の本文の区画（目的・手順・確認項目 など）。くり返す時も、ここに書いてある物をそのまま実行する */
export interface RepeatSection {
  key: string;
  label: string;
  text: string;
}
/** これまで動いた 1 回 */
export interface RepeatRun {
  id: string;
  /** いつ（「12/27（日）6:00」） */
  when: string;
  /** 題名に足す日（「12/27」） */
  day: string;
  /** その回の日付（YYYY-MM-DD） */
  ymd: string;
  /** 結果（「完了 ・ 新着 3 件を台帳に入れた」） */
  result: string;
  /** その回のチケットの番号 */
  number: string;
  /** その回のチケットを開く先（下絵では状態の道） */
  href: string;
  /** その回のチケットに残った、実行の結果の文 */
  report: string;
}
export interface RepeatDetailData {
  /** 一覧のどの行のチケットか */
  rowId: string;
  number: string;
  /** この詳細を開く道（下絵では状態の道） */
  href: string;
  title: string;
  /** 下絵の今日（YYYY-MM-DD・時計は読まない） */
  today: string;
  due: string;
  start: string;
  /** 使うスキル（SKILL_OPTIONS の value。none＝使わない） */
  skill: string;
  aiName: string;
  /** くり返しの決め（くり返すか・いつ動くか） */
  rule: RepeatRule;
  sections: readonly RepeatSection[];
  runs: readonly RepeatRun[];
}

/** チケットを作る小窓の値。くり返しの決めは詳細と同じ形 */
export interface RepeatCreateData {
  title: string;
  today: string;
  due: string;
  skill: string;
  aiName: string;
  rule: RepeatRule;
}

/** いま出す面：一覧／チケットの詳細／動いた回のチケット */
export type RepeatScreen = "list" | "detail" | "run";

/** 詳細の中の口（下絵の入れ物 flow.tsx が渡す。渡さなければ描くだけ） */
export interface RepeatActs {
  /** 一覧の題名を押した（詳細を開く） */
  onOpen: (rowId: string) => void;
  /** 「一覧へ戻る」 */
  onBack: () => void;
  /** くり返しの決めを変えた */
  onRule: (patch: Partial<RepeatRule>) => void;
  /** 使うスキルを変えた */
  onSkill: (skill: string) => void;
  /** 「一時的に止める」「再開する」 */
  onPause: () => void;
  onResume: () => void;
  /** 「くり返しをやめる」の確かめの小窓を開く・閉じる */
  onStopAsk: (open: boolean) => void;
  /** 確かめの小窓の「くり返しをやめる」 */
  onStop: () => void;
  /** 動いた回のチケットを開く・元のチケットへ戻る */
  onRun: (runId: string) => void;
  onRunBack: () => void;
}
export interface RepeatCreateActs {
  /** 期限・使うスキルの欄を変えた */
  onChange: (patch: Partial<RepeatCreateData>) => void;
  /** くり返しの決めを変えた */
  onRule: (patch: Partial<RepeatRule>) => void;
  /** ×・Esc・外側 */
  onClose: () => void;
  /** 「下書きのまま閉じる」 */
  onDraft: () => void;
  /** 「作る」 */
  onSubmit: () => void;
}

export interface TicketRepeatViewProps {
  rows: readonly TicketRowData[];
  /** 「チケットを作る」の行き先（下絵では作る小窓の状態） */
  createHref: string;
  /** 下絵の「今」と、土日のほかの休みの日（次に動く日時を出すのに使う） */
  now: RepeatNow;
  restDays: readonly string[];
  /** 最初から掛ける絞り込み（repeat＝くり返すチケットだけ） */
  only?: "repeat";
  /** いま出す面（無ければ一覧） */
  screen?: RepeatScreen;
  /** 詳細に出すチケット（一覧の行 rowId を押すと開く） */
  detail?: RepeatDetailData;
  /** screen が run の時に出す回 */
  runId?: string;
  /** 「くり返しをやめる」の確かめの小窓を開いた形 */
  stopAsk?: boolean;
  /** 渡すと、一覧の上にチケットを作る小窓を重ねる */
  create?: RepeatCreateData | undefined;
  /** 「チケットを作る」を押した時（渡すと、道を移らずに作る小窓を開く） */
  onCreate?: () => void;
  acts?: RepeatActs;
  createActs?: RepeatCreateActs;
}
