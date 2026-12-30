// 承認待ちの表の枠（見出しの行・期限の区切りの行）。本物の表（queue-table）と下絵（more/queue・decide-more/queue）が同じ物を使う。
//   行の中身と「選ぶ」の見出しは呼ぶ側が渡す。横に送る箱（.k-ap-scroll）は呼ぶ側が持つ（薄くする印・下絵の印が違う）。
//   区切りの名前と件数は別の span（ちょうどの字で探す前からの試験とぶつけない）
import { Fragment, type ReactNode } from "react";

const QUEUE_HEADERS = ["決めること", "種別", "番号", "題名", "誰から", "確認", "期限"] as const;
/** 区切りの名前と件数の間（キャンバスの全角の空白） */
const GAP = "\u3000";

interface QueueGroup<T> {
  name: string;
  rows: readonly T[];
  /** 赤い区切り（期限切れ） */
  alert?: boolean | undefined;
}

interface QueueFrameProps<T> {
  /** 「選ぶ」の列の見出しの中身 */
  pick: ReactNode;
  headers?: readonly string[];
  groups: readonly QueueGroup<T>[];
  /** 1 行（key を付けた tr） */
  row: (r: T) => ReactNode;
}

export function QueueFrame<T>({ pick, headers = QUEUE_HEADERS, groups, row }: QueueFrameProps<T>) {
  return (
    <table className="k-ap-table">
      <thead>
        <tr>
          <th scope="col">{pick}</th>
          {headers.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
          <th scope="col" className="k-ap-end">
            その場で決める
          </th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <Fragment key={g.name}>
            <tr className="k-ap-group" data-alert={g.alert || undefined}>
              <td colSpan={9}>
                <span>{g.name}</span>
                {GAP}
                <span>{g.rows.length} 件</span>
              </td>
            </tr>
            {g.rows.map(row)}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
