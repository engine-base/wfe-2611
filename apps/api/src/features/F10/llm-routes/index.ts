// AI の動かし方の口（K-2024・画面 /settings/llm・行為 A82）：getLlmRoutes・updateLlmRoutes・ackLlmOverage と、会社の API キーの 3 口（keys.ts）。
//   どの口も DB の関数を 1 取引・文 1 つで呼ぶ。見られるのは管理者だけで、決めるのは DB の関数（42501 → 403）。
//   動かす道の種類と提供者は台帳の表の行（コードに並べない）。入力の道は「字」とだけ見て、在る行かは DB の関数が確かめる。
//   答え：data → 200／unknown → 422（欄）／not_selectable → 409 E-LLM-005（field・reason）／not_over → 409 E-LLM-006／例外 → 503 E-PAGE-003
import type pg from "pg";
import type { SecretsGateway } from "@kaname/secrets";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { dbFailed } from "../workspace/settings.js";
import { callFn, dataReply, invalid, isReply, keysFeature, withCode } from "./keys.js";
import type { VerifyKey } from "./verify.js";

export interface LlmRoutesDeps {
  appPool: pg.Pool;
  secrets?: SecretsGateway | undefined;
  verifyKey?: VerifyKey | undefined;
  config?: { env: string } | undefined;
}
type Fn = (a: HookArgs) => Promise<HookReply>;
export interface LlmRoutesFeature {
  read: Fn;
  save: Fn;
  ackOverage: Fn;
  putKey: Fn;
  revokeKey: Fn;
  ackKeyAlert: Fn;
}

const ROUTE_MAX = 64;
const routeOk = (v: unknown): v is string => typeof v === "string" && v.length >= 1 && v.length <= ROUTE_MAX;
export const ROUTE_FIELDS = ["default_route", "offline_route"] as const;

export function llmRoutesFeature(d: LlmRoutesDeps): LlmRoutesFeature {
  const read: Fn = async (a) => {
    const v = await callFn(d.appPool, a, "読む", "select jsonb_build_object('data', app.llm_routes_read()) as v");
    return isReply(v) ? v : dataReply(v);
  };

  const save: Fn = async (a) => {
    // 入口と 2 層：欄が字で 1〜64 字か・知らない欄が無いか
    const bad = [
      ...ROUTE_FIELDS.filter((f) => !routeOk(a.input[f])),
      ...Object.keys(a.input).filter((k) => !(ROUTE_FIELDS as readonly string[]).includes(k)),
    ];
    if (bad.length) return invalid(bad);
    const v = await callFn(d.appPool, a, "保存する", "select app.llm_routes_save($1, $2) as v", [
      a.input["default_route"],
      a.input["offline_route"],
    ]);
    if (isReply(v)) return v;
    const field = typeof v["field"] === "string" ? v["field"] : "default_route";
    if (v.error === "unknown") return invalid([field]);
    if (v.error === "not_selectable")
      return withCode(409, "E-LLM-005", { field, reason: v["reason"] ?? "not_allowed" });
    return v.error ? dbFailed() : dataReply(v);
  };

  const ackOverage: Fn = async (a) => {
    const v = await callFn(d.appPool, a, "上限の知らせを片づける", "select app.llm_overage_ack() as v");
    if (isReply(v)) return v;
    if (v.error === "not_over") return withCode(409, "E-LLM-006");
    return v.error ? dbFailed() : dataReply(v);
  };

  return { read, save, ackOverage, ...keysFeature(d) };
}
