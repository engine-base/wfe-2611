// まだ無い先の押す物の形（K-2000）：本体の準備中の形（押せない・指を置くと「…（準備中）」と読める。目に見える字は足さない・D-144.1）。
//   下絵の中で、押した先の画面・小窓がまだ無い物に付ける（押しても何も起きない物を、押せる形のまま残さない）。Button に広げて渡す
export const soon = (name: string) => ({ "aria-disabled": true, tabIndex: -1, title: `${name}（準備中）` }) as const;

/** 下絵の中の行き先：v2 で作る画面（本体の道がまだ無い）は、その画面の下絵の道へ */
export const mockHref = (screen: string, state?: string): string =>
  `/dev/mock/v2/v2-${screen}${state ? `?state=${state}` : ""}`;

/** 小窓の閉じる口：Dialog の onOpenChange に渡す（閉じた時だけ close を呼ぶ） */
export const onClosed = (close: () => void) => (open: boolean) => {
  if (!open) close();
};
