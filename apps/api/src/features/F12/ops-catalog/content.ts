// 運営：配るもの（K-2032・D-200.15）の中身 content の形の確かめと、版に残す形への直し。値を受けて新しい値を返すだけ（DB も通信も持たない）。
//   契約には「物」とだけ書いてあるので、種類ごとの欄はここで確かめる。知らない欄は受けない。中身の量は入口の体の上限（1 MB）が持つ。
//   スキル：画面が使う欄（body・folder・templates・login）に、前からの読み手（会社のスキルの頁・自分のAI への頼みの文）が読む summary・does・out・service を足す
//   フック：止まる時間を cond の字（「22:00〜8:00 の間」）から読んで from・to に入れる（DB の app.skill_hook_state が日本の時刻で見る）
import { isUuid } from "../../F3/embedding/shape.js";

export type Json = Record<string, unknown>;
export type CatalogKind = "skill" | "hook" | "template";
export type Shaped = { ok: true; value: Json } | { ok: false; field: string };

const bad = (field: string): Shaped => ({ ok: false, field: `content.${field}` });
export const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isStrs = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const only = (o: Json, keys: readonly string[]): boolean => Object.keys(o).every((k) => keys.includes(k));
const every = (v: unknown, test: (x: Json) => boolean): boolean =>
  Array.isArray(v) && v.every((x) => isObj(x) && test(x));

// ---- スキル ----

const isGoal = (v: unknown): boolean =>
  isObj(v) &&
  only(v, ["stages", "numbers", "views"]) &&
  isStrs(v["stages"]) &&
  isStrs(v["numbers"]) &&
  isStrs(v["views"]);
const isBody = (v: unknown): v is Json =>
  isObj(v) &&
  only(v, ["what", "steps", "checks", "done", "goal"]) &&
  isStr(v["what"]) &&
  isStrs(v["steps"]) &&
  isStrs(v["checks"]) &&
  isStr(v["done"]) &&
  (v["goal"] === undefined || isGoal(v["goal"]));
const isFile = (f: Json): boolean =>
  only(f, ["name", "text"]) && isStr(f["name"]) && f["name"] !== "" && isStr(f["text"]);
const isTry = (t: Json): boolean =>
  only(t, ["ask", "withSkill", "without"]) && isStr(t["ask"]) && isStr(t["withSkill"]) && isStr(t["without"]);
const isTalk = (v: unknown): boolean =>
  isObj(v) && only(v, ["ask", "done"]) && isStr(v["ask"]) && typeof v["done"] === "boolean";
const isFolder = (v: unknown): boolean =>
  isObj(v) &&
  only(v, ["slug", "description", "refs", "scripts", "tries", "tried", "talk"]) &&
  isStr(v["slug"]) &&
  isStr(v["description"]) &&
  every(v["refs"], isFile) &&
  every(v["scripts"], isFile) &&
  every(v["tries"], isTry) &&
  typeof v["tried"] === "boolean" &&
  (v["talk"] === undefined || isTalk(v["talk"]));

const part = (label: string, lines: readonly string[]): string[] =>
  lines.length === 0 ? [] : [`${label}：`, ...lines.map((l) => `・${l}`)];

/** 会社のスキルの頁と、自分のAI への頼みの文に出す「何をするか」 */
export function doesOf(body: Json): string {
  const goal = body["goal"] as { stages: string[]; numbers: string[]; views: string[] } | undefined;
  return [
    ...(body["what"] ? [String(body["what"])] : []),
    ...(goal
      ? [...part("工程の並び", goal.stages), ...part("置く数", goal.numbers), ...part("ふりかえりの観点", goal.views)]
      : []),
    ...part("手順", body["steps"] as string[]),
    ...part("確認項目", body["checks"] as string[]),
    ...(body["done"] ? [`完了の条件：${String(body["done"])}`] : []),
  ].join("\n");
}

/** ログイン情報の名前（「Google カレンダー」など）→ 預ける時の鍵の名前（英大文字・数字・_。K-2021 の形・64 字まで）。英字が 1 つも無い・長すぎる時は null（預けられない名前なので受けない・黙って切らない） */
export function credentialOf(login: string): string | null {
  const key = login
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^[_0-9]+/, "")
    .replace(/_+$/, "");
  return key === "" || key.length > 64 ? null : key;
}

function skillOf(c: Json): Shaped {
  const extra = Object.keys(c).find((k) => !["summary", "body", "folder", "out", "login", "templates"].includes(k));
  if (extra !== undefined) return bad(extra);
  const { summary, body, folder, out, login, templates } = c;
  if (!isStr(summary)) return bad("summary");
  if (!isBody(body)) return bad("body");
  if (!isFolder(folder)) return bad("folder");
  if (out !== "inside" && out !== "approval") return bad("out");
  const credential = isStr(login) ? credentialOf(login) : null;
  if (login !== undefined && credential === null) return bad("login");
  if (!Array.isArray(templates) || !templates.every(isUuid)) return bad("templates");
  return {
    ok: true,
    value: {
      summary,
      does: doesOf(body),
      out: out === "inside" ? "none" : "approval",
      ...(isStr(login) ? { service: { name: login.trim(), credential_name: credential } } : {}),
      body,
      folder,
      templates,
    },
  };
}

// ---- フック ----

const HOURS = /(?<!\d)(\d{1,2}):(\d{2})\s*[〜～~-]\s*(?:翌)?(\d{1,2}):(\d{2})(?!\d)/;
const clock = (h: string | undefined, m: string | undefined): string | null =>
  Number(h) < 24 && Number(m) < 60 ? `${String(h).padStart(2, "0")}:${m}` : null;

/** 「22:00〜8:00 の間」の字 → 始まりと終わり。読めなければ両方 null（版を出せない・E-CAT-004） */
export function hoursOf(cond: string): { from: string | null; to: string | null } {
  const m = HOURS.exec(cond.normalize("NFKC"));
  const from = m ? clock(m[1], m[2]) : null;
  const to = m ? clock(m[3], m[4]) : null;
  return from && to && from !== to ? { from, to } : { from: null, to: null };
}

function hookOf(c: Json): Shaped {
  const extra = Object.keys(c).find((k) => !["action", "scope", "target_id", "message", "why", "cond"].includes(k));
  if (extra !== undefined) return bad(extra);
  const { action, scope, target_id: target, message, why, cond } = c;
  if (action !== "block" && action !== "approve" && action !== "quiet") return bad("action");
  if (scope !== "all" && scope !== "skill" && scope !== "workspace") return bad("scope");
  if (scope === "all" ? target !== null : !isUuid(target)) return bad("target_id");
  if (!isStr(message)) return bad("message");
  if (!isStr(why)) return bad("why");
  if (!isStr(cond)) return bad("cond");
  const hours = action === "quiet" ? hoursOf(cond) : { from: null, to: null };
  return {
    ok: true,
    value: {
      action,
      scope,
      target_id: scope === "all" ? null : String(target).toLowerCase(),
      message,
      why,
      cond,
      ...hours,
    },
  };
}

// ---- テンプレ ----

const isKV = (x: Json): boolean => only(x, ["k", "v"]) && isStr(x["k"]) && isStr(x["v"]);
const isSide = (v: unknown): boolean => v === undefined || v === "right";
function isBlock(b: Json): boolean {
  switch (b["kind"]) {
    case "title":
    case "heading":
      return isStr(b["text"]);
    case "text":
      return isStrs(b["lines"]) && isSide(b["side"]);
    case "pairs":
      return every(b["items"], isKV) && isSide(b["side"]);
    case "table":
      return (
        isStrs(b["head"]) &&
        Array.isArray(b["rows"]) &&
        b["rows"].every(isStrs) &&
        (b["nums"] === undefined || (Array.isArray(b["nums"]) && b["nums"].every((n) => Number.isInteger(n))))
      );
    case "box":
      return isStr(b["title"]) && isStrs(b["lines"]);
    default:
      return false;
  }
}
function isDesign(v: unknown): v is Json {
  if (!isObj(v)) return false;
  if (v["kind"] === "paper") return every(v["blocks"], isBlock);
  if (v["kind"] === "mail") return isStr(v["subject"]) && isStrs(v["paragraphs"]);
  if (v["kind"] === "model") return every(v["sections"], (s) => isStr(s["title"]) && every(s["items"], isKV));
  return false;
}
function isSource(v: unknown): boolean {
  if (!isObj(v) || !only(v, ["file", "raised", "how"]) || v["raised"] !== "read" || !isStr(v["how"])) return false;
  const f = v["file"];
  return (
    isObj(f) &&
    only(f, ["name", "size", "mime", "text", "b64"]) &&
    isStr(f["name"]) &&
    Number.isInteger(f["size"]) &&
    isStr(f["mime"]) &&
    (f["text"] === undefined || isStr(f["text"])) &&
    (f["b64"] === undefined || isStr(f["b64"]))
  );
}

function templateOf(c: Json): Shaped {
  const extra = Object.keys(c).find((k) => !["base", "design", "source"].includes(k));
  if (extra !== undefined) return bad(extra);
  if (!isStr(c["base"])) return bad("base");
  if (!isDesign(c["design"])) return bad("design");
  if (c["source"] !== undefined && !isSource(c["source"])) return bad("source");
  return { ok: true, value: c };
}

const SHAPES: Readonly<Record<CatalogKind, (c: Json) => Shaped>> = {
  skill: skillOf,
  hook: hookOf,
  template: templateOf,
};
export const isKind = (v: unknown): v is CatalogKind => v === "skill" || v === "hook" || v === "template";

/** 種類の形に合う中身を、版に残す形にして返す。合わなければ、合わない欄の名前 */
export const contentOf = (kind: CatalogKind, v: unknown): Shaped =>
  isObj(v) ? SHAPES[kind](v) : { ok: false, field: "content" };

/** 種類を持たない直す口のための確かめ：どれか 1 つの形に合えばその種類と中身（種類が違う物は DB が断る）。3 つの形は要る欄が違うので 2 つに合う事は無い */
export function anyContent(v: unknown): { kind: CatalogKind; value: Json } | { field: string } {
  if (!isObj(v)) return { field: "content" };
  const kind: CatalogKind = "design" in v ? "template" : "scope" in v ? "hook" : "skill";
  const r = SHAPES[kind](v);
  return r.ok ? { kind, value: r.value } : { field: r.field };
}
