// 退会する /settings/close の仮の値（K-2005）。顧客は ENGINE BASE。手続きの流れの各段（確かめる・名前を入れる・退会した）と、見る権限が無い役
import type { AccountCloseViewProps } from "./views";

/** 最初：確かめる */
export const CLOSE: AccountCloseViewProps = { step: "check", workspace: "ENGINE BASE", typed: "" };

/** 名前を入れる前（退会するボタンは押せない） */
export const CLOSE_FORM: AccountCloseViewProps = { ...CLOSE, step: "confirm" };

/** 名前が合った（退会するボタンが押せる） */
export const CLOSE_READY: AccountCloseViewProps = { ...CLOSE_FORM, typed: CLOSE.workspace };

/** 退会した */
export const CLOSE_DONE: AccountCloseViewProps = { ...CLOSE, step: "done" };

export const CLOSE_DENIED: AccountCloseViewProps = { ...CLOSE, denied: true };
