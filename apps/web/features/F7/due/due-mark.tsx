// 期限・詰まりの印と、手で「詰まっています」と上げるボタン（F7・段 8 片付ける・D-151.1）。値を受け取って描くだけ（口は呼ばない）。
//   late＝期限切れの炎：一覧（list-table.tsx）と同じ線・同じ読み上げ「期限切れ」。詳細の頭・カレンダー・ガントにも同じ印を足す（案）。
//   soon＝期限間近：期限まで 2 日以内（今日を含む・日本時間）で、終わっていない物に出す普通の印（K-1956。押す物ではないので押せない形にしない）。
//   stuck＝詰まり（K-1965）：手で上げた・保留が続いた・渡しの返事が無い。日数は会社の設定（K-1957）で、決めるのは口（答えの stuck）。印は押す物ではない。
//   handed＝渡されたもの（K-2044）：ほかの人から渡されて自分がまだ答えていない行に、渡した人の名前を出す。受ける・断るはチケットの窓と承認待ちで行う。
//   字と色は状態の色の「待ち」（期限間近）と「止まった・失敗」（詰まり）と「動いている」（渡されたもの）
import { Clock, Flame, Inbox, OctagonAlert } from "lucide-react";
import { Button } from "@/components/k";

/** 期限切れ（炎）：label があれば炎の横に「1 日過ぎ」などの字 */
export function LateMark({ label }: { label?: string | undefined }) {
  return (
    <span className="k-f7-due-mark" data-kind="late">
      <span className="k-f7-due-late" role="img" aria-label="期限切れ">
        <Flame aria-hidden="true" />
      </span>
      {label ? <span>{label}</span> : null}
    </span>
  );
}

/** 期限間近：「あと 2 日」「今日まで」 */
function SoonMark({ label }: { label: string }) {
  return (
    <span className="k-f7-due-mark" data-kind="soon" title="期限間近">
      <Clock aria-hidden="true" />
      {label}
    </span>
  );
}

export type DueMarkProps = { kind: "late"; label?: string | undefined } | { kind: "soon"; label: string };

export function DueMark(p: DueMarkProps) {
  return p.kind === "late" ? <LateMark label={p.label} /> : <SoonMark label={p.label} />;
}

/** 詰まりの印：「詰まっています」と、その理由の 1 行（保留が 7 日続いています など） */
export function StuckMark({ reason }: { reason?: string | undefined }) {
  return (
    <span className="k-f7-due-stuck">
      <span className="k-f7-due-mark" data-kind="stuck">
        <OctagonAlert aria-hidden="true" />
        詰まっています
      </span>
      {reason ? <span className="k-f7-due-reason">{reason}</span> : null}
    </span>
  );
}

/** 渡されたものの印：「渡された：山田」（訳は title）。名前が読めなければ「渡された」 */
export function HandedMark({ from }: { from: string }) {
  const name = from.trim();
  const reason = `${name ? `${name}さんから` : ""}渡されました（まだ答えていません）`;
  return (
    <span className="k-f7-due-mark" data-kind="handed" title={reason}>
      <Inbox aria-hidden="true" />
      <span>{name ? `渡された：${name}` : "渡された"}</span>
    </span>
  );
}

/** 手で「詰まっています」と上げるボタン（D-151.1・D-125.97） */
export function StuckUpButton({ onClick }: { onClick?: () => void }) {
  return (
    <Button variant="outlined" size="sm" onClick={() => onClick?.()}>
      「詰まっています」と上げる
    </Button>
  );
}
