// AI と会話する欄（K-2052）の決まり：送れるか・キーの動き・付けられる資料。画面を描かない純な計算だけを置く（単体の試験 test/k2052-talk.test.ts）
import type { TalkFileRule, TalkItem, TalkPhase } from "./model";

/** 1 回に送れる字数（口の上限と同じ・D-104.10） */
export const TALK_MAX = 20_000;
/** 残りの字数を出し始める所 */
const COUNT_FROM = 2_000;
/** これより長い文を貼ったら資料にする（D-104.11） */
export const PASTE_AS_FILE = 4_000;

const MB = 1024 * 1024;
/** 付けられる資料の決まり（場所ごとに tools.attach.rule で替えられる）。大きさは置き場の上限と同じ */
export const TALK_FILES: TalkFileRule = {
  accept: [
    ...[".png", ".jpg", ".jpeg", ".gif", ".webp"],
    ...[".pdf", ".txt", ".md", ".csv", ".json"],
    ...[".docx", ".xlsx", ".pptx"],
  ],
  maxBytes: 4 * MB,
  maxCount: 5,
};

export type FileState = "up" | "ok" | "error";

export interface SendInput {
  text: string;
  phase: TalkPhase;
  off: boolean;
  queues: boolean;
  files: readonly { state: FileState }[];
  max?: number;
  /** 資料を付けられる所か。付けられない所では、資料にする事を勧めない */
  attach?: boolean;
}
/** 送れるか。送れない時は、人が次にする事を 1 文で返す（空の時は言うことが無いので null）。
 *  言葉を後ろに並べられる所（queues）では、送っている間・止めている間・返事の途中でも続きを送れる */
export function sendable({ text, phase, off, queues, files, max = TALK_MAX, attach = true }: SendInput): {
  ok: boolean;
  why: string | null;
} {
  const no = (why: string | null) => ({ ok: false, why });
  const len = text.trim().length;
  if (off) return no(null);
  if (phase === "sending" && !queues) return no("送っています");
  if (phase === "stopping" && !queues) return no("止めています。止まると送れます");
  if (len === 0) return no(files.length > 0 ? "資料に添える言葉を書くと送れます" : null);
  if (len > max)
    return no(
      `${(len - max).toLocaleString("ja-JP")} 字多いので送れません。${attach ? "分けるか、資料として付けてください" : "分けて送ってください"}`,
    );
  if (files.some((f) => f.state === "up")) return no("資料を上げています。終わると送れます");
  if (files.some((f) => f.state === "error")) return no("上げられなかった資料を外すか、もう一度上げると送れます");
  if (phase === "running" && !queues) return no("返事が終わると送れます。急ぐときは止めてください");
  return { ok: true, why: null };
}

/** 残りの字数（近づいた時だけ） */
export function leftOf(text: string, max = TALK_MAX): string | null {
  const left = max - text.trim().length;
  if (left > COUNT_FROM || left < 0) return null;
  return `残り ${left.toLocaleString("ja-JP")} 字`;
}

export interface KeyInput {
  key: string;
  shift: boolean;
  /** ⌘ か Ctrl */
  mod: boolean;
  /** 日本語の変換中（変換を決める Enter） */
  composing: boolean;
  /** 指で使う端末（画面のキーボード） */
  touch: boolean;
}
/** Enter で送る・Shift＋Enter で改行。変換中は何もしない。スマホの Enter は改行（送るのはボタン） */
export function enterDoes({ key, shift, mod, composing, touch }: KeyInput): "send" | "none" {
  if (key !== "Enter" || composing) return "none";
  if (mod) return "send";
  return shift || touch ? "none" : "send";
}

const extOf = (name: string): string => /\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? "";
/** 口は「exe」、こちらは「.exe」で比べる */
const dotted = (ext: string): string => (ext.startsWith(".") ? ext : `.${ext}`).toLowerCase();
export function sizeText(bytes: number): string {
  return bytes >= MB ? `${Math.round((bytes / MB) * 10) / 10} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** 選んだ資料を、付ける物と断る訳に分ける。already は今付いている数 */
export function pickFiles<F extends { name: string; size: number }>(
  list: readonly F[],
  already: number,
  rule: TalkFileRule = TALK_FILES,
): { take: F[]; refused: string[] } {
  const refused: string[] = [];
  const blocked = (rule.blocked ?? []).map(dotted);
  const fit = list.filter((f) => {
    if (rule.accept.length > 0 && !rule.accept.includes(extOf(f.name))) {
      refused.push(`「${f.name}」は付けられない種類です。画像・PDF・文書・表・テキストを選んでください`);
      return false;
    }
    if (blocked.includes(extOf(f.name))) {
      refused.push(`「${f.name}」は、安全のため付けられない種類です`);
      return false;
    }
    if (f.size === 0) {
      refused.push(`「${f.name}」は中身が空です`);
      return false;
    }
    if (f.size > rule.maxBytes) {
      refused.push(`「${f.name}」は大きすぎます（${sizeText(f.size)}）。1 つ ${sizeText(rule.maxBytes)} までです`);
      return false;
    }
    return true;
  });
  const room = Math.max(0, rule.maxCount - already);
  if (fit.length > room)
    refused.push(`付けられるのは ${rule.maxCount} 個までです。${fit.length - room} 個は付けていません`);
  return { take: withinRoom(fit.slice(0, room), rule.room ?? null, refused), refused };
}
/** 合計の残りの量に収まる物だけを、選んだ順に取る。残りが無ければ、減らしても付けられない事を言う */
function withinRoom<F extends { name: string; size: number }>(
  list: readonly F[],
  room: number | null,
  refused: string[],
): F[] {
  if (room === null) return [...list];
  let left = Math.max(0, room);
  return list.filter((f) => {
    if (f.size <= left) {
      left -= f.size;
      return true;
    }
    refused.push(
      left === 0
        ? `「${f.name}」は付けられません。会社で使えるファイルの合計の量に届いています`
        : `「${f.name}」を付けると、会社で使えるファイルの合計の量を超えます（あと ${sizeText(left)}）`,
    );
    return false;
  });
}

/** カーソルの前が「@字」なら、その字（空も可）。違えば null */
export function mentionAt(text: string, pos: number): string | null {
  return /(?:^|\s)@([^\s@]*)$/.exec(text.slice(0, pos))?.[1] ?? null;
}
/** 「@字」を、選んだ相手の名前に替える */
export function putMention(text: string, pos: number, name: string): { text: string; pos: number } {
  const head = `${text.slice(0, pos).replace(/@[^\s@]*$/, "")}@${name} `;
  return { text: head + text.slice(pos), pos: head.length };
}

/** その返事を引き出した自分の言葉（「もう一度」で同じ言葉を言うため）。無ければ null */
export function askedBefore(items: readonly TalkItem[], replyId: string): string | null {
  const at = items.findIndex((i) => i.id === replyId);
  const mine = items.slice(0, Math.max(0, at)).filter((i) => i.kind === "me" && i.failed === undefined);
  const last = mine.at(-1);
  return last?.kind === "me" && last.text.trim() !== "" ? last.text : null;
}

/** 送っている間に書き足した字を消さずに、送れなかった字を前に戻す */
export function putBack(sent: string, now: string): string {
  return now.trim() === "" ? sent : `${sent.trimEnd()}\n${now}`;
}

/** かかった時間（「42秒」「1分08秒」） */
export function spent(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}秒` : `${Math.floor(s / 60)}分${String(s % 60).padStart(2, "0")}秒`;
}

/** 途中の字を滑らかに出す：次の 1 こまで出す字数。遅れが大きいほど速く追いつく */
export function nextShown(shown: number, total: number): number {
  if (shown >= total) return total;
  return Math.min(total, shown + Math.max(1, Math.ceil((total - shown) / 12)));
}
