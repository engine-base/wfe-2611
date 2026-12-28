// K-2024「AI の動かし方」の単体の試験（K2024-UT-001〜006）。行 ID は 11_tickets/K-2024.md の表と 1 対 1。
//   読むのは決まりの関数 apps/web/features/V2/llm-routes/shape.ts（React を描かない・口を呼ばない）。
//   日は日本時間で数える（UTC 12/15 15:30 は日本時間 12/16）。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  alertsOf,
  backToBridgeBody,
  dirtyOf,
  forecastOf,
  manText,
  optionsOf,
  usageRowsOf,
  type LlmRoutesAnswer,
} from "@/features/V2/llm-routes/shape";

const MAN = 10_000;
type RouteIn = LlmRoutesAnswer["routes"][number];
const route = (key: RouteIn["key"], reason: RouteIn["reason"] = null): RouteIn => ({
  key,
  selectable: reason === null,
  reason,
});
/** いまの段階の答え：選べるのは bridge だけ・量は 0・上限なし */
const BASE: LlmRoutesAnswer = {
  default_route: "bridge",
  offline_route: "wait",
  routes: [route("bridge"), route("byok", "not_ready"), route("managed", "not_ready")],
  managed_allowed: false,
  usage: { period_start: "2026-12-01", managed: { tokens: 0, limit: null }, byok: [] },
  overage_acknowledged: false,
};
const withUsage = (tokens: number, limit: number | null, more: Partial<LlmRoutesAnswer> = {}): LlmRoutesAnswer => ({
  ...BASE,
  ...more,
  usage: { ...BASE.usage, managed: { tokens, limit }, ...(more.usage ? { byok: more.usage.byok } : {}) },
});
const OPEN: LlmRoutesAnswer = {
  ...BASE,
  routes: [route("bridge"), route("byok"), route("managed")],
  managed_allowed: true,
};
const pick = <T extends { value: string }>(xs: readonly T[], value: string): T => xs.find((x) => x.value === value)!;

const DEC16 = "2026-12-16T03:00:00Z"; // 日本時間 12/16 12:00
const DEC20 = "2026-12-20T03:00:00Z"; // 日本時間 12/20 12:00
const DEC16_JUST = "2026-12-15T15:30:00Z"; // 日本時間 12/16 00:30

describe("K-2024 AI の動かし方の字と形", () => {
  it("K2024-UT-001 manText：千の位で切り捨てた 万 の字（62・18.5・0.9・0・100）", () => {
    expect(manText(62 * MAN)).toBe("62");
    expect(manText(185_000)).toBe("18.5");
    expect(manText(9_999)).toBe("0.9");
    expect(manText(0)).toBe("0");
    expect(manText(100 * MAN)).toBe("100");
  });

  it("K2024-UT-002 optionsOf：選べない道は disabled と札（準備中／運営の許可が要ります）・選べる managed は札「運営の許可あり」・待つ はいつも選べる", () => {
    const now = optionsOf(BASE);
    expect(now.defaults.map((o) => o.value)).toEqual(["bridge", "byok", "managed"]);
    expect(now.offline.map((o) => o.value)).toEqual(["wait", "byok", "managed"]);
    expect(pick(now.defaults, "bridge").disabled ?? false).toBe(false);
    expect(pick(now.defaults, "bridge").label).toBe("メンバー各自の PC の Bridge");
    for (const o of [pick(now.defaults, "byok"), pick(now.defaults, "managed"), pick(now.offline, "byok"), pick(now.offline, "managed")]) {
      expect(o.disabled, o.value).toBe(true);
      expect(o.pill, o.value).toBe("準備中");
      expect(o.pillTone, o.value).toBe("neutral");
    }
    expect(pick(now.offline, "wait").disabled ?? false).toBe(false);
    expect(pick(now.offline, "wait").pill).toBeUndefined();

    const open = optionsOf(OPEN);
    for (const o of [...open.defaults, ...open.offline]) expect(o.disabled ?? false, o.value).toBe(false);
    expect(pick(open.defaults, "managed").pill).toBe("運営の許可あり");
    expect(pick(open.defaults, "managed").pillTone ?? "success").toBe("success");
    expect(pick(open.defaults, "byok").pill).toBeUndefined();
    expect(pick(open.defaults, "byok").label).toBe("会社の API キー（Anthropic・OpenAI・Google）");

    const notAllowed = optionsOf({ ...OPEN, managed_allowed: false, routes: [route("bridge"), route("byok"), route("managed", "not_allowed")] });
    expect(pick(notAllowed.defaults, "managed")).toMatchObject({ disabled: true, pill: "運営の許可が要ります", pillTone: "neutral" });
    expect(pick(notAllowed.offline, "managed")).toMatchObject({ disabled: true, pill: "運営の許可が要ります" });
    expect(pick(notAllowed.defaults, "byok").disabled ?? false).toBe(false);
  });

  it("K2024-UT-003 usageRowsOf：上限ありは字と棒・上限なしは「上限は決まっていません」で棒なし・届いたら danger・会社の API キーは提供者の名前つきで答えの順", () => {
    expect(usageRowsOf(withUsage(62 * MAN, 100 * MAN))).toEqual([
      { label: "運営マネージド", text: "62 万 / 100 万トークン", meter: { value: 62 * MAN, max: 100 * MAN } },
    ]);
    expect(usageRowsOf(BASE)).toEqual([
      { label: "運営マネージド", text: "0 万トークン", note: "上限は決まっていません" },
    ]);
    expect(usageRowsOf(withUsage(100 * MAN, 100 * MAN))[0]!.meter).toEqual({
      value: 100 * MAN,
      max: 100 * MAN,
      tone: "danger",
    });
    expect(usageRowsOf(withUsage(120 * MAN, 100 * MAN))[0]!.text).toBe("120 万 / 100 万トークン");
    const rows = usageRowsOf(
      withUsage(62 * MAN, 100 * MAN, {
        usage: {
          ...BASE.usage,
          byok: [
            { provider: "anthropic", tokens: 18 * MAN },
            { provider: "google", tokens: 185_000 },
          ],
        },
      }),
    );
    expect(rows.slice(1)).toEqual([
      { label: "会社の API キー（Anthropic）", note: "参考・上限なし。費用は会社へ請求", text: "18 万トークン" },
      { label: "会社の API キー（Google）", note: "参考・上限なし。費用は会社へ請求", text: "18.5 万トークン" },
    ]);
  });

  it("K2024-UT-004 forecastOf：届く日が今月の内なら日付つき・月をまたぐなら日付なし・日は日本時間で数える・量 0 と上限なしは出さない・届いた後は片づけ前と後で文が替わる", () => {
    const a = withUsage(62 * MAN, 100 * MAN);
    expect(forecastOf(a, DEC16)).toBe(
      "運営マネージドが 62% です。このペースなら 12/26 に上限に届きます。超えた分は同じ請求書に従量で乗ります",
    );
    expect(forecastOf(a, DEC20)).toBe("運営マネージドが 62% です。超えた分は同じ請求書に従量で乗ります");
    expect(forecastOf(a, DEC16_JUST)).toBe(forecastOf(a, DEC16));
    expect(forecastOf(withUsage(0, 100 * MAN), DEC16)).toBeUndefined();
    expect(forecastOf(withUsage(62 * MAN, null), DEC16)).toBeUndefined();
    expect(forecastOf(withUsage(100 * MAN, 100 * MAN), DEC16)).toBe(
      "運営マネージドが今月の上限に届きました。続けるか、動かす道を Bridge に戻すかを選んでください",
    );
    expect(forecastOf(withUsage(130 * MAN, 100 * MAN, { overage_acknowledged: true }), DEC16)).toBe(
      "運営マネージドが今月の上限に届きました。超えた分は同じ請求書に従量で乗ります",
    );
  });

  it("K2024-UT-005 alertsOf：届いて片づけていない時だけ帯 1 つ（本文に上限の字・操作は「従量で続ける」「Bridge に戻す」）", () => {
    expect(alertsOf(withUsage(100 * MAN, 100 * MAN))).toEqual([
      {
        title: "運営マネージドが今月の上限に届きました",
        body: "今月の上限（100 万トークン）に届きました。超えた分は従量で同じ請求書に乗ります。止めるなら、動かす道を Bridge に戻してください。",
        acts: ["従量で続ける", "Bridge に戻す"],
      },
    ]);
    expect(alertsOf(withUsage(120 * MAN, 100 * MAN))).toHaveLength(1);
    expect(alertsOf(withUsage(100 * MAN, 100 * MAN, { overage_acknowledged: true }))).toEqual([]);
    expect(alertsOf(withUsage(62 * MAN, 100 * MAN))).toEqual([]);
    expect(alertsOf(withUsage(62 * MAN, null))).toEqual([]);
  });

  it("K2024-UT-006 backToBridgeBody は managed の「PC が閉じているとき」だけ wait に替える。dirtyOf は選びが答えと違う時だけ true", () => {
    expect(backToBridgeBody({ ...OPEN, default_route: "managed", offline_route: "managed" })).toEqual({
      default_route: "bridge",
      offline_route: "wait",
    });
    expect(backToBridgeBody({ ...OPEN, default_route: "managed", offline_route: "byok" })).toEqual({
      default_route: "bridge",
      offline_route: "byok",
    });
    expect(backToBridgeBody(BASE)).toEqual({ default_route: "bridge", offline_route: "wait" });

    expect(dirtyOf(BASE, { default_route: "bridge", offline_route: "wait" })).toBe(false);
    expect(dirtyOf(OPEN, { default_route: "managed", offline_route: "wait" })).toBe(true);
    expect(dirtyOf(OPEN, { default_route: "bridge", offline_route: "byok" })).toBe(true);
  });
});
