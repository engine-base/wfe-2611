// 記録の 1 行の文（K-823）。画面は「<人> が <文>」と出す。ここは「が」の後ろの 1 文を action ごとに作る。
//   action の名前は書く葉の今の名前（K-800 の表・K-802〜K-848・K-827〜K-830・K-838）に合わせた。書く葉が名前を変えるときは同じ回にここも直す。
//   対象の名前（label）が引けない（対象が消えた）ときは、その所を省いた文にする。知らない action は「<action> を行った」。運営がしたこと（K-1964）は ops-lines.ts
//   payload に名前・メールは無い（K-800 の決め）。名前は DB の関数 app.audit_list が対象の表から引いた label

import { OPS_LINES } from "./ops-lines.js";

export interface LineRow {
  action: string;
  target_label: string | null;
  payload: Record<string, unknown>;
}

const ROLE_LABEL: Record<string, string> = {
  admin: "管理者",
  manager: "マネージャー",
  member: "メンバー",
  viewer: "閲覧のみ",
};

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

function roleChange(who: string | null, payload: Record<string, unknown>): string {
  const from = ROLE_LABEL[str(payload["from"]) ?? ""];
  const to = ROLE_LABEL[str(payload["to"]) ?? ""];
  const head = who ? `${who} の役割を` : "役割を";
  return from && to ? `${head} ${from} から ${to} に変えた` : `${head}変えた`;
}

/** 人を対象にする文（<人> が無ければ省く） */
const person = (who: string | null, tail: string, bare: string): string => (who ? `${who} ${tail}` : bare);
/** 名前を「」で囲む文（名前が無ければ省く） */
const named = (head: string, name: string | null, tail: string): string =>
  name ? `${head}「${name}」${tail}` : `${head}${tail}`;

/** チケットを対象にする文（番号が引けなければ省く） */
const onTicket = (r: LineRow, tail: string): string =>
  r.target_label ? `チケット ${r.target_label} の${tail}` : `チケットの${tail}`;

/** 付けたファイルの数（1 つなら省く） */
const countOf = (r: LineRow): string => {
  const ids = r.payload["attachment_ids"];
  return Array.isArray(ids) && ids.length > 1 ? ` ${ids.length} つ` : "";
};

/** 支払いの行：payload の字を（）で足す */
const withPay = (text: string, r: LineRow): string => {
  const label = str(r.payload["target_label"]);
  return label ? `${text}（${label}）` : text;
};

const LINES: Record<string, (r: LineRow) => string> = {
  "tickets.delete": (r) => (r.target_label ? `チケット ${r.target_label} を消した` : "チケットを消した"),
  "invitation.created": () => "メンバーを招いた",
  "invitation.resend": () => "招待を送り直した",
  "invitation.revoke": () => "招待を取り消した",
  "member.role_change": (r) => roleChange(r.target_label, r.payload),
  "member.groups_change": (r) => person(r.target_label, "のグループを変えた", "グループを変えた"),
  "member.suspend": (r) => person(r.target_label, "を一時的に止めた", "メンバーを一時的に止めた"),
  "member.resume": (r) => person(r.target_label, "を戻した", "メンバーを戻した"),
  "member.remove": (r) => person(r.target_label, "をワークスペースから外した", "メンバーをワークスペースから外した"),
  "member.left": () => "ワークスペースを抜けた",
  // つないだ AI の取り消し（K-1524・対象はつないだ人・payload の client_name は AI の名前）
  "ai_connection.revoke": (r) => {
    const c = str(r.payload["client_name"]);
    return person(
      r.target_label,
      c ? `の ${c} のつなぎを取り消した` : "のつなぎを取り消した",
      c ? `${c} のつなぎを取り消した` : "AI のつなぎを取り消した",
    );
  },
  "scope.create": (r) => named("グループ", r.target_label, "を作った"),
  "scope.update": (r) => named("グループ", r.target_label, "を直した"),
  // グループの一覧の既定の見え方（K-2069・D-220.3）
  "scope.list_view": (r) => named("グループ", r.target_label, "の一覧の既定の見え方を変えた"),
  "layer.create": (r) => named("層", r.target_label, "を足した"),
  "layer.update": (r) => named("層", r.target_label, "を直した"),
  "workspace.renamed": (r) => {
    const to = str(r.payload["to"]);
    return to ? `ワークスペースの名前を「${to}」に変えた` : "ワークスペースの名前を変えた";
  },
  "workspace.logo_changed": () => "ロゴを変えた",
  "workspace.permissions_changed": () => "「誰ができるか」を変えた",
  "workspace.signals_changed": () => "期限間近・詰まりの印を出す日数を変えた",
  "workspace.deletion_requested": () => "ワークスペースを消す手続きを始めた",
  "workspace.deletion_cancelled": () => "ワークスペースを消す手続きを取り消した",
  // 退会（K-2027）
  "workspace.closure_requested": () => "退会の手続きを始めた",
  "workspace.closure_cancelled": () => "退会の手続きを取り消した",
  // AI の動かし方と会社の API キー（K-2024。キーの値は payload にも無い）
  "llm_routes.update": () => "AI の動かし方を変えた",
  "llm_routes.overage_ack": () => "AI の使った量が上限を超えた知らせを確かめた",
  "llm_key.put": (r) => (r.payload["replaced"] === true ? "会社の API キーを入れ替えた" : "会社の API キーを預けた"),
  "llm_key.revoke": () => "会社の API キーを外した",
  "llm_key.verify_failed": () => "会社の API キーを預けようとしたが、確かめに通らなかった",
  "llm_key.alert_ack": () => "会社の API キーの知らせを確かめた",
  // ファイルを付ける（K-2066）。ファイルの名前は記録に残さない。番号が引けるのはチケットの本文だけ（やり取り・会話に付けた物は番号なし）
  "attachment.put": () => "ファイルを上げた",
  "attachment.attach": (r) =>
    r.target_label ? onTicket(r, `本文にファイルを${countOf(r)}付けた`) : `ファイルを${countOf(r)}付けた`,
  "attachment.remove": (r) => onTicket(r, "本文からファイルを外した"),
  // チケットの CSV の取り込み（K-2067）。ファイルの名前と題名は記録に残さない
  "ticket.import": () => "CSV からチケットを取り込んだ",
  // 台帳の形（K-2018）と台帳の 1 件（K-2019）。1 件の名前と値は記録に残さない
  "ledger_def.create": () => "台帳を作った",
  "ledger_def.update": () => "台帳の形を変えた",
  "ledger_def.ask": () => "台帳の形を変えてほしいと頼んだ",
  "ledger_def.fill": () => "台帳に足した項目を過去の分に埋めた",
  "ledger_records.create": () => "台帳に 1 件を足した",
  "ledger_records.update": () => "台帳の 1 件を直した",
  "ledger_records.delete": () => "台帳の 1 件を消した",
  "ledger_records.stage": () => "台帳の 1 件を次の段階へ動かした",
  "ledger_records.link": () => "台帳の 1 件にチケットを付けた",
  "ledger_records.unlink": () => "台帳の 1 件からチケットを外した",
  "ledger_records.share": () => "台帳の 1 件をゲストのグループに見せる範囲を変えた",
  "ledger_records.advice_request": () => "台帳の 1 件の次の仕事の案を自分のAI に頼んだ",
  "ledger_records.advice": () => "台帳の 1 件の自分のAI の案を片付けた",
  "ledger_records.ai_result": () => "台帳について自分のAI に頼んだ結果を受け取った",
  "ledger_records.import_draft": () => "台帳に入れるリストを自分のAI に読ませた",
  "ledger_records.import": () => "リストを台帳に入れた",
  "ledger_stages.dispatch": () => "台帳の段階ごとの配る仕事を変えた",
  // スキル（K-2021）
  "skill.use": (r) => (r.payload["use"] === false ? "スキルを使わないにした" : "スキルを使うにした"),
  "skill.workspace_off": (r) =>
    r.payload["off"] === false ? "スキルを全員が使えるに戻した" : "スキルを全員に使わせないにした",
  "skill.used": (r) => (r.target_label ? `チケット ${r.target_label} でスキルを使った` : "スキルを使った"),
  // チケットのくり返し（K-2022）
  "ticket_repeat.set": (r) => onTicket(r, "くり返しを決めた"),
  "ticket_repeat.pause": (r) =>
    onTicket(r, r.payload["paused"] === false ? "くり返しを再開した" : "くり返しを一時的に止めた"),
  "ticket_repeat.stop": (r) => onTicket(r, "くり返しが終わった"),
  "ticket_repeat.fire": (r) => onTicket(r, "くり返しで次のチケットを作った"),
  // 今日やること（K-2017・K-2037。書いた中身は payload に無い）
  "task_day.commit": () => "今日の分を確定した",
  "task_day.close": () => "その日を締めた",
  "task_note.requested": () => "今日やることの案を自分のAI に頼んだ",
  "task_note.ready": () => "今日やることの案を受け取った",
  "task_note.failed": () => "今日やることの案を作れなかった",
  "talk_digest.item_changed": () => "会話のまとめの行を変えた",
  // 作業中に戻した後の「自分で直す」（K-2069・D-220.5。直した字は payload に無い）
  "ticket.artifact_edit": (r) => onTicket(r, "成果物を直した"),
  "ticket.task_mark": (r) => onTicket(r, "次の一手か目標の選びを変えた"),
  // 支払い方法（K-2043。payload の target_label はブランドと下 4 桁か、請求書の月）
  "payment.card_save": (r) => withPay("支払い方法をカードにした", r),
  "payment.card_remove": () => "支払い方法を請求書払いにした",
  "payment.card_paid": (r) => withPay("カードで支払われた", r),
  "payment.card_failed": (r) => withPay("カードの引き落としができなかった", r),
};

/** 1 行の文 */
export function lineOf(r: LineRow): string {
  const make = LINES[r.action] ?? OPS_LINES[r.action];
  return make ? make(r) : `${r.action} を行った`;
}
