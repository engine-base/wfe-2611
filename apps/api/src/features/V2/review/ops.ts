// 自分の目標（getMyProgress）とふりかえり（getReview・requestReviewReading・setReviewShares）の口（K-2054・D-210）。
//   数（達成・未達・差・繰り越し）は DB の関数が数える。読みは頼んだ人の PC の自分のAI が書く（ここは仕事を積むだけ）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { gotOf, madeOf, reviewFn } from "../hypotheses/reply.js";
import { isObj, onlyKeys, unknownKey, type Row } from "../records/input.js";

type Before = (a: HookArgs) => Promise<HookReply>;

export const readingInput = onlyKeys(["key"]);
export const sharesInput = onlyKeys(["version", "items"]);

const SEATS = ["manager", "member", "viewer"] as const;
const isShare = (v: unknown): v is Row =>
  isObj(v) &&
  unknownKey(v, ["key", ...SEATS]) === undefined &&
  typeof v["key"] === "string" &&
  SEATS.every((k) => typeof v[k] === "boolean");

export const createGetMyProgress = (p: pg.Pool): Before =>
  reviewFn(p, "自分の目標を読む", "select app.my_progress_read() as v", () => [], gotOf);

export const createGetReview = (p: pg.Pool): Before =>
  reviewFn(p, "ふりかえりを読む", "select app.review_read() as v", () => [], gotOf);

export const createRequestReviewReading = (p: pg.Pool): Before =>
  reviewFn(p, "ふりかえりの読みを頼む", "select app.review_reading_request($1) as v", (a) => [a.input["key"]], madeOf);

export const createSetReviewShares = (p: pg.Pool): Before =>
  reviewFn(
    p,
    "ふりかえりを見せる相手を決める",
    "select app.review_shares_set($1, $2::jsonb) as v",
    (a) => {
      const items = a.input["items"];
      if (!Array.isArray(items) || items.length === 0 || !items.every(isShare)) return invalidField("items");
      if (new Set(items.map((s) => s["key"])).size !== items.length) return invalidField("items");
      return [a.input["version"], JSON.stringify(items)];
    },
    gotOf,
  );
