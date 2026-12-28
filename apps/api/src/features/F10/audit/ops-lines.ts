// 運営がしたことの 1 行の文（K-1964・D-128.108）。会社の記録に「<運営の人>（Kaname の運営）が <文>」と出す。
//   action の名前は app.record_ops_audit に渡している今の名前（運営の画面の字は app.ops_audit_action_label）。運営が名前を足すときは同じ回にここも直す。
//   運営の中の仕事（問い合わせの担当・社内メモ）は中身を出さず「対応を進めた」の 1 つの文にする。運営の控え（payload.note）は出さない
import type { LineRow } from "./lines.js";

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
/** 文の後ろに「（…）」で足す名前（書く口が payload.target_label に入れた字） */
const withLabel = (text: string, r: LineRow): string => {
  const label = str(r.payload["target_label"]);
  return label ? `${text}（${label}）` : text;
};
/** 名前と理由の両方（「（だれ）：理由」） */
const withReason = (text: string, r: LineRow): string => {
  const reason = str(r.payload["reason"]);
  return reason ? `${withLabel(text, r)}：${reason}` : withLabel(text, r);
};
const inquiry = (r: LineRow, tail: string): string => {
  const title = str(r.payload["target_label"]);
  return title ? `問い合わせ「${title}」${tail}` : `問い合わせ${tail}`;
};
const progress = (r: LineRow): string => inquiry(r, "の対応を進めた");

export const OPS_LINES: Readonly<Record<string, (r: LineRow) => string>> = {
  "peek.open": () => "ワークスペースの中を見た",
  "peek.close": () => "ワークスペースの中を見るのを終えた",
  "peek.list": () => "ワークスペースの中の一覧を見た",
  "peek.read": (r) => (r.target_label ? `チケット ${r.target_label} の中を見た` : "ワークスペースの中の 1 件を見た"),
  "workspace.stop_scheduled": () => "ワークスペースを止める日を決めた",
  "workspace.stop": () => "ワークスペースを止めた",
  "workspace.resume": () => "ワークスペースを再開した",
  "verification.resend": (r) => withLabel("本人確認のメールを送り直した", r),
  // 2 段階認証で入れなくなった人（K-2045）：だれの分かと、理由・どう確かめたか（payload.reason）を出す
  "two_factor.reset": (r) => withReason("2 段階認証を外した", r),
  "two_factor_help.refuse": (r) => withReason("2 段階認証を外す頼みを断った", r),
  "two_factor_help.contact": (r) => withReason("2 段階認証を外す前に、会社に確かめた", r),
  "two_factor_help.code_send": (r) => withLabel("本人確認の番号を登録のメールへ送った", r),
  "two_factor_help.code_ok": (r) => withLabel("本人確認の番号が合った", r),
  "two_factor_help.code_wrong": (r) => withLabel("本人確認の番号が違った", r),
  "plan.change": (r) => withLabel("代わりにプランを変えた", r),
  "invoice.issue": (r) => withLabel("請求書を出した", r),
  "invoice.overdue_notice": (r) => withLabel("支払いの期限を過ぎた知らせを出した", r),
  "payment.record": (r) => withLabel("入金を記録した", r),
  "payment.card_charge": (r) => withLabel("カードの引き落としを始めた", r),
  "payment.card_charge_stop": (r) => withLabel("カードの引き落としを始められなかった", r),
  "notice.send": () => "お知らせを送った",
  "pwned.acknowledge": () => "登録のときのパスワードの確かめを見直した",
  "inquiry.reply": (r) => inquiry(r, "に返した"),
  "inquiry.take": progress,
  "inquiry.release": progress,
  "inquiry.later": progress,
  "inquiry.done": progress,
  "inquiry.reopen": progress,
  "inquiry.note": progress,
};
