// 自分の AI に言う・止める口（K-758・束 G「自分の AI と話す」）：sendConversationMessage・stopConversation。
//   言う：体は { text }（と任意の provider・seeing）だけ。入口が表記ゆらぎを揃える前の字（rawBody）を読み、書いたとおりに残す（切らない・正規化しない・D-130.3）。
//     DB の関数 app.clone_talk_say（20261125023800・関門 C2）を 1 回呼ぶ＝人の言葉の行・待っている仕事・証跡が 1 つの取引。
//     seeing（右のパネルで見ている物・K-2062）が在る時だけ、話した人の文脈で app.clone_talk_say_seeing を呼ぶ＝その人の権限の中で AI の文脈を組んで言う。
//       withTenant は使わない：要求の取引に入り、commit が答えの後になるので、下の runServerTalk が仕事を見つけられない
//     付けるファイル attachment_ids（K-2066）が在る時だけ、確かめる → 言う → 付けるを 1 文でする app.clone_talk_say_files を同じ文脈で呼ぶ
//     言うのは自分の AI との会話（clone）だけ。チケットの会話・作る画面の会話は種類ごとの口（K-763・K-774）が同じ app.talk_enqueue を通る。
//   止める：app.talk_stop を 1 回呼ぶ。種類を問わない。動いている仕事には止める合図・待っている仕事は取りやめ・止める物が無ければ none。
//   持ち主でない・無い・消した・別の会社の会話は、入口（行の守り）が先に 404。口に来るのは見えるのに関数が not_found／null を返す物で、入口と同じ体の 404。
//   関数が落ちたら（DB・証跡の失敗）503・E-PAGE-003。ログに言った字を出さない（口の名前と例外の種類だけ）
import type pg from "pg";
import { kanameError } from "@kaname/errors";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import { attachmentIdsOf, attachmentReply } from "../../F4/attachments/use.js";
import { rawBody } from "../delegate/bridge.js";
import { afterReply } from "../../F1/password-reset/after-reply.js";
import { callNow } from "../../F3/embedding/query.js";
import { runServerTalk, type AiTalkDeps } from "./ai-server-run.js";
import { managedStop } from "./quota-stop.js";
import { checkSeeing, type Seeing } from "./seeing.js";

type Row = Record<string, unknown>;
type Issue = { field: string; message: string };

const KNOWN = new Set(["text", "provider"]);
/** 答える AI（K-1952）。無ければ claude（本人の PC の AI・今までどおり） */
const PROVIDERS = new Set(["claude", "chatgpt"]);
/** 前後の空白（全角の空白 U+3000 を含む \s）を除いて何か在るか */
const HAS_CHAR = /\S/;
/** 関数の断り → 口の答え（not_found は入口と同じ体の 404・ほかは 409 と番号） */
const REFUSED: Record<string, string> = { no_pc: "E-TALK-010", kind_mismatch: "E-TALK-011", too_many: "E-TALK-012" };

const notFound = (): HookReply => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
const invalid = (details: Issue[]): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details },
});
const conflict = (code: string): HookReply => ({ status: 409, body: kanameError(code).toJSON() });
const unavailable = (): HookReply => ({ status: 503, body: kanameError("E-PAGE-003").toJSON() });
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

/** 言う体の形を確かめる（入口の zod は欄を .optional() のまま・口が自分で見る）。通れば書いたとおりの字 */
export function checkSay(
  body: Record<string, unknown>,
): { ok: true; text: string; provider: "claude" | "chatgpt" } | { ok: false; details: Issue[] } {
  const details: Issue[] = Object.keys(body)
    .filter((k) => !KNOWN.has(k))
    .map((field) => ({ field, message: "受け付けない項目" }));
  const text = body["text"];
  if (typeof text !== "string" || !HAS_CHAR.test(text))
    details.push({ field: "text", message: "言うことを書いてください" });
  const provider = body["provider"];
  if (provider !== undefined && (typeof provider !== "string" || !PROVIDERS.has(provider)))
    details.push({ field: "provider", message: "選べない AI です" });
  if (details.length || typeof text !== "string") return { ok: false, details };
  return { ok: true, text, provider: provider === "chatgpt" ? "chatgpt" : "claude" };
}

type Say = { text: string; provider: "claude" | "chatgpt" };
/** 言う体に、任意の attachment_ids（K-2066）を足した形（チケットの口もこれを使う） */
export function checkSayFiles(
  body: Record<string, unknown>,
): ({ ok: true; files: string[] } & Say) | { ok: false; details: Issue[] } {
  const { attachment_ids: sent, ...rest } = body;
  const say = checkSay(rest);
  const files = attachmentIdsOf(sent);
  if (say.ok && files.ok) return { ...say, files: files.ids };
  return { ok: false, details: [...(say.ok ? [] : say.details), ...(files.ok ? [] : [files.issue])] };
}

interface CloneSay extends Say {
  seeing: Seeing | null;
  files: string[];
}
/** 自分の AI との会話に言う体：checkSayFiles に、任意の seeing（K-2062）を足した形。チケットの口は seeing を受けない */
function checkCloneSay(body: Record<string, unknown>): ({ ok: true } & CloneSay) | { ok: false; details: Issue[] } {
  const { seeing, ...rest } = body;
  const say = checkSayFiles(rest);
  const seen = "seeing" in body ? checkSeeing(seeing) : null;
  if (say.ok && (seen === null || seen.ok)) return { ...say, seeing: seen === null ? null : seen.seeing };
  return { ok: false, details: [...(say.ok ? [] : say.details), ...(seen === null || seen.ok ? [] : seen.details)] };
}

export function talkSayHooks(pool: pg.Pool, ai?: AiTalkDeps): Record<string, Hook> {
  /** 関数を 1 回呼ぶ。落ちたら投げずに "down"（ログは口の名前と例外の種類だけ・字は出さない）。
   *  within を渡すと、その人の文脈（app.user_id()・app.tenant_id()）で呼び、すぐ commit する */
  const call = async (
    op: string,
    sql: string,
    args: unknown[],
    within?: HookArgs["ctx"],
  ): Promise<Row | null | "down"> => {
    try {
      if (within) return (await callNow<Row | null>(pool, within, sql, args)) ?? null;
      return (await pool.query<{ v: Row | null }>(sql, args)).rows[0]?.v ?? null;
    } catch (e) {
      console.error(`[talk] ${op} で例外：止めた（${kindOf(e)}）`);
      return "down";
    }
  };
  const userOf = (a: HookArgs) => a.ctx.userId!;
  /** 言う関数を選んで呼ぶ。ChatGPT を選んだ時だけ、サーバーの側で動かす仕事を作る（K-1952）。ほかは本人の PC の AI */
  const sayTo = (a: HookArgs, p: CloneSay) => {
    const op = "sendConversationMessage";
    if (p.files.length) {
      const seeing = p.seeing && {
        label: p.seeing.label,
        ticket_id: p.seeing.ticketId,
        page_id: p.seeing.pageId,
      };
      return call(
        op,
        "select app.clone_talk_say_files($1, $2, $3, $4::jsonb, $5::uuid[]) as v",
        [a.id, p.text, p.provider, seeing && JSON.stringify(seeing), p.files],
        a.ctx,
      );
    }
    if (p.seeing)
      return call(
        op,
        "select app.clone_talk_say_seeing($1, $2, $3, $4, $5, $6) as v",
        [a.id, p.text, p.provider, p.seeing.label, p.seeing.ticketId, p.seeing.pageId],
        a.ctx,
      );
    return p.provider === "chatgpt"
      ? call(op, "select app.clone_talk_say_with($1, $2, $3, $4) as v", [userOf(a), a.id, p.text, p.provider])
      : call(op, "select app.clone_talk_say($1, $2, $3) as v", [userOf(a), a.id, p.text]);
  };

  return {
    sendConversationMessage: {
      // 入口の契約の形（strict）より前に欄の名前つきで断る（知らない項目は契約の形だと欄が body になる）
      input: (raw) => {
        const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
        const p = checkCloneSay(body);
        return p.ok ? { input: body } : { reply: invalid(p.details) };
      },
      before: async (a) => {
        const p = checkCloneSay(await rawBody(a));
        if (!p.ok) return invalid(p.details);
        const v = await sayTo(a, p);
        if (v === "down" || !v) return unavailable();
        const file = attachmentReply(v);
        if (file) return file;
        const refused = typeof v["error"] === "string" ? v["error"] : null;
        if (refused === "not_found") return notFound();
        // ChatGPT と連携していない人が ChatGPT を選んだ（画面は連携した人にだけ選ばせる）
        if (refused === "no_link") return { status: 409, body: { error: "conflict", code: "CONFLICT" } };
        // PC が無い：会社の AI（運営が用意する API）の枠切れなら、使う AI を選ぶ画面の道を返す（K-2042）
        const stop = refused === "no_pc" ? await managedStop(pool, a) : null;
        if (stop) return stop;
        if (refused) return REFUSED[refused] ? conflict(REFUSED[refused]) : unavailable();
        if (v["runner"] === "server" && typeof v["job_id"] === "string") {
          // 答えを返した後に動かす。係が無い組み立て（設定なし）でも、止まった訳を書いて仕事を終える
          const jobId = v["job_id"];
          afterReply(
            ai
              ? runServerTalk(ai, a.ctx, jobId)
              : pool
                  .query("select app.ai_talk_finish($1, $2, $3, $4)", [userOf(a), jobId, null, null])
                  .catch((e: unknown) => console.error(`[talk] サーバーの仕事を終えられなかった（${kindOf(e)}）`)),
          );
        }
        return {
          status: 201,
          body: { data: { id: v["message_id"], conversation_id: v["conversation_id"], job_id: v["job_id"] } },
        };
      },
    },
    stopConversation: {
      before: async (a) => {
        const v = await call("stopConversation", "select app.talk_stop($1, $2) as v", [userOf(a), a.id]);
        if (v === "down") return unavailable();
        if (!v) return notFound();
        return { status: 201, body: { data: { state: v["state"] } } };
      },
    },
  };
}
