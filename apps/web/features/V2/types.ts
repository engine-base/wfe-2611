// まだ無い画面 27 個の下絵の型（K-2000）。画面ごとの features/V2/<画面>/mock.tsx が SCREEN を書き出す。
import type { ReactNode } from "react";
import type { Crumb } from "@/components/k";

/** 載せる外枠：work＝社内の外枠（左のメニュー・上の帯）／ops＝運営の外枠／outside＝外枠なし（ログインの外・画面が自分で全部描く） */
export type V2Frame = "work" | "ops" | "outside";

/** 下見の枠への口（中身の側から枠に伝える物）。受け取らない画面は今までどおり */
export interface V2FrameIo {
  /** パンくずの終わりに、いま開いている物の名前を足す（null で外す）。
   *  1 件を頁で開いた時に使う：画面のパンくずが「配るもの」なら「配るもの › 名前」になり、親は画面へ戻るリンクになる。
   *  back＝親のリンクを押した時に呼ぶ（頁を閉じる）。下絵は頁を道でなく中の値で切り替えるので、リンクの行き先だけでは閉じない */
  onCrumb: (label: string | null, back?: () => void) => void;
}

export interface V2State {
  /** URL の ?state= に書く字（半角の英小文字・数字・-）。最初の状態は "default" */
  key: string;
  /** 索引に出す、状態の説明（日本語） */
  label: string;
  /** 本文（外枠の中身）。見た目だけの部品 views.tsx に仮の値 sample.ts を渡す */
  render: (io?: V2FrameIo) => ReactNode;
  /** この状態だけ、見ている人を替える（別の人の見え方の状態）。左のメニューの「（名前）のAI」と右上の人がこの人になる。
   *  渡さなければ外枠の決まった人（高本）。題・左のメニュー・パンくずの名前を食い違わせないために使う */
  viewer?: V2Viewer;
  /** この状態だけ、パンくずを替える（見ている人が替わって、名前の入ったパンくずが変わる時）。渡さなければ画面の crumbs */
  crumbs?: readonly Crumb[];
}

/** 下見の外枠に出す、見ている人（姓・頭の 1 字・色を決める鍵） */
export interface V2Viewer {
  name: string;
  initial: string;
  id: string;
}

export interface V2Screen {
  /** 画面の id（05_flow/flow.json の screens） */
  id: string;
  frame: V2Frame;
  /** いまの場所（上の帯のパンくず）。outside は使わない */
  crumbs: readonly Crumb[];
  /** 状態の並び。1 つ目が最初の状態（key は "default"） */
  states: readonly V2State[];
}
