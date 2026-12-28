// くり返しの口（K-2022）の断りの答え。形は確認項目の口（../test-spec/reply.ts）と同じ：
//   422＝形の誤り（欄つき）／404＝無い・見えない（error と code だけ＝在るかを漏らさない）／403＝決まりを持てない人／
//   409＝今の状態ではできない（error と code だけ）／503＝Kaname の側で落ちた（E-PAGE-003）。ログに題名を出さない
import type { HookReply } from "../../../contract/deps.js";
import { forbidden, invalid, kindOf, notFound, unavailable } from "../test-spec/reply.js";

export { forbidden, invalid, kindOf, notFound, unavailable };

/** 今の状態ではできない（409）。体は error と code だけ */
export const conflict = (code: string): HookReply => ({ status: 409, body: { error: "conflict", code } });

/** DB の関数が返す断りの言葉 → 409 の番号（口ごとに、その口が返しうる言葉だけを渡す） */
export type Conflicts = Readonly<Record<string, string>>;

/** 決める口：完了したチケット・版のずれ・動いた回のチケット */
export const SET_CONFLICTS: Conflicts = { done: "E-RPT-001", version: "E-RPT-002", run_ticket: "E-RPT-003" };
/** 止める口：版のずれ・くり返していない */
export const PAUSE_CONFLICTS: Conflicts = { version: "E-RPT-002", off: "E-RPT-004" };
/** 使うスキルの口：使えないスキル・完了したチケット */
export const SKILL_CONFLICTS: Conflicts = { skill_off: "E-RPT-005", done: "E-RPT-006" };
