// K-2031 アプリの端末と通知の許可の状態（契約の口 listMyAppDevices・putMyAppDevice・askMyAppDevicePermission・D-084.2・D-084.3）。
//   入口（op.ts）が先に確かめる：上限・ログイン・同意し直しの止め・体と道の値の形（必須・候補・字数）。本人だけの口で役を見ない。
//   端末はアカウント（ログインの人）の物（D-128.156）：同じログインの人のどのワークスペースからも同じ行。入口の行の確かめからは道で外れている
//   （scripts/ci/row_rules.mjs の ROW_EXEMPT）。持ち主の確かめは DB の関数（app.app_devices・app.app_device_put・app.app_device_ask）が持つ。
//   list：最後に見えた時の新しい順。put：同じ install_id の行が在れば直し、無ければ足す（上限を超える分は古い端末から消す・1 つの取引）。
//   ask：許可待ちの端末だけ（ほかは 409）。無い・消した・失効した・ほかの人の端末は同じ 404（在るかを漏らさない）。
//   止められた人・抜けた人は 403（app.me_usable。同じ取引の中で先に見る）。
//   保存だけ（プッシュを送る側・スマホのアプリの殻はまだ無い）。DB の失敗は 503・E-PAGE-003（ログは口の名前と例外の名前だけ）
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { isUuid } from "@kaname/contracts";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import {
  ASK_GAP_SEC,
  DEVICE_MAX,
  LABEL_MAX,
  PERMISSIONS,
  PLATFORMS,
  VERSION_MAX,
  askedAtOf,
  toAppDevice,
  type AppDevice,
} from "./shape.js";

export interface AppSetupDeps {
  appPool: pg.Pool;
}

const notFound: HookReply = { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
const forbidden: HookReply = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
const notPending: HookReply = {
  status: 409,
  body: { error: "conflict", code: "CONFLICT", message: "この端末は、通知の許可を待っていません" },
};
const invalid = (field: string, message: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message }] },
});
const unavailable = (): HookReply => ({ status: 503, body: kanameError("E-PAGE-003").toJSON() });
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};
const down = (op: string, e: unknown): HookReply => {
  console.error(`[app-setup] ${op}：止める側に倒した（${kindOf(e)}）`);
  return unavailable();
};

interface PutInput {
  platform: string;
  label: string;
  version: string | null;
  permission: string;
  asked: boolean;
}

/** 届ける体を確かめる（入口の契約の形の後の 2 層目）。端末の名前は前後の空白を外して 1〜60 字 */
export function readPut(input: Record<string, unknown>): { ok: true; v: PutInput } | { ok: false; reply: HookReply } {
  const platform = input["platform"];
  if (typeof platform !== "string" || !(PLATFORMS as readonly string[]).includes(platform))
    return { ok: false, reply: invalid("platform", PLATFORMS.join("・")) };
  const rawLabel = input["device_label"];
  const label = typeof rawLabel === "string" ? rawLabel.trim() : "";
  if (label.length < 1 || [...label].length > LABEL_MAX)
    return { ok: false, reply: invalid("device_label", `1〜${LABEL_MAX} 字`) };
  const permission = input["permission"];
  if (typeof permission !== "string" || !(PERMISSIONS as readonly string[]).includes(permission))
    return { ok: false, reply: invalid("permission", PERMISSIONS.join("・")) };
  const rawVersion = input["app_version"];
  if (rawVersion !== undefined && rawVersion !== null && typeof rawVersion !== "string")
    return { ok: false, reply: invalid("app_version", "字か null") };
  const version = typeof rawVersion === "string" && rawVersion.trim() !== "" ? rawVersion.trim() : null;
  if (version !== null && [...version].length > VERSION_MAX)
    return { ok: false, reply: invalid("app_version", `${VERSION_MAX} 字まで`) };
  const asked = input["asked"];
  if (asked !== undefined && asked !== null && typeof asked !== "boolean")
    return { ok: false, reply: invalid("asked", "真偽") };
  return { ok: true, v: { platform, label, version, permission, asked: asked === true } };
}

/** 止められた人・抜けた人（app.me_usable が偽） */
const BLOCKED = Symbol("blocked");

export function appSetupFeature(d: AppSetupDeps) {
  /** 今の人が使える状態かを見てから、同じ取引の中で端末の関数を 1 つ呼ぶ（sql は値の列を v で返す） */
  const callFn = (a: HookArgs, sql: string, args: unknown[]): Promise<unknown> =>
    withTenant(d.appPool, a.ctx, async (cl) => {
      const ok = (await cl.query<{ ok: boolean }>("select app.me_usable() as ok")).rows[0]?.ok === true;
      if (!ok) return BLOCKED;
      return (await cl.query<{ v: unknown }>(sql, args)).rows[0]?.v ?? null;
    });

  const list = async (a: HookArgs): Promise<HookReply> => {
    let rows: unknown;
    try {
      rows = await callFn(a, "select app.app_devices($1) as v", [a.ctx.userId]);
    } catch (e) {
      return down("listMyAppDevices", e);
    }
    if (rows === BLOCKED) return forbidden;
    const data: AppDevice[] = (Array.isArray(rows) ? rows : [])
      .map(toAppDevice)
      .filter((x): x is AppDevice => x !== null);
    return { status: 200, body: { data, meta: { limit: DEVICE_MAX } } };
  };

  const put = async (a: HookArgs): Promise<HookReply> => {
    const install = (a.c.req.param("install_id") ?? "").toLowerCase();
    if (!isUuid(install)) return invalid("install_id", "uuid");
    const p = readPut(a.input);
    if (!p.ok) return p.reply;
    let row: unknown;
    try {
      row = await callFn(a, "select app.app_device_put($1, $2, $3, $4, $5, $6, $7, $8, $9) as v", [
        a.ctx.userId,
        a.ctx.tenantId,
        install,
        p.v.platform,
        p.v.label,
        p.v.version,
        p.v.permission,
        p.v.asked,
        DEVICE_MAX,
      ]);
    } catch (e) {
      return down("putMyAppDevice", e);
    }
    if (row === BLOCKED) return forbidden;
    const data = toAppDevice(row);
    if (!data) return down("putMyAppDevice", new Error("unknown"));
    return { status: 200, body: { data } };
  };

  const ask = async (a: HookArgs): Promise<HookReply> => {
    const id = (a.id ?? "").toLowerCase();
    if (!isUuid(id)) return invalid("id", "uuid");
    let got: unknown;
    try {
      got = await callFn(a, "select app.app_device_ask($1, $2, $3) as v", [a.ctx.userId, id, ASK_GAP_SEC]);
    } catch (e) {
      return down("askMyAppDevicePermission", e);
    }
    if (got === BLOCKED) return forbidden;
    const v = got as Record<string, unknown> | null;
    if (v?.["result"] === "not_found") return notFound;
    if (v?.["result"] === "not_pending") return notPending;
    const askedAt = askedAtOf(v?.["asked_at"]);
    if (v?.["result"] !== "ok" || typeof v["id"] !== "string" || !askedAt)
      return down("askMyAppDevicePermission", new Error("unknown"));
    return { status: 200, body: { data: { id: v["id"], asked_at: askedAt } } };
  };

  return { list, put, ask };
}
