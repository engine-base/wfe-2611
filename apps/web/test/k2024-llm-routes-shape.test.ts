// K-2024「AI の動かし方」の単体の試験（K2024-UT-001〜007）。行 ID は 11_tickets/K-2024.md の表と 1 対 1。
//   読むのは決まりの関数 apps/web/features/V2/llm-routes/shape.ts（React を描かない・口を呼ばない）。
//   道と提供者の字は答え（台帳の行）から来る。関数は並びや名前を自分で持たない。
//   日は日本時間で数える（UTC 12/15 15:30 は日本時間 12/16）。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  alertsOf,
  backToBridgeBody,
  forecastOf,
  keysOf,
  keyTargetOf,
  manText,
  optionsOf,
  usageRowsOf,
  type LlmRoutesAnswer,
} from "@/features/V2/llm-routes/shape";

const MAN = 10_000;
type RouteIn = LlmRoutesAnswer["routes"][number];
type KeyIn = LlmRoutesAnswer["keys"][number];

const route = (key: string, label: string, more: Partial<RouteIn> = {}): RouteIn => ({
  key,
  label,
  note: `${label}の説明`,
  selectable: true,
  reason: null,
  needs_allow: false,
  member_side: false,
  ...more,
});
const offline = (key: string, label: string, allowed = true): LlmRoutesAnswer["offline_routes"][number] => ({
  key,
  label,
  note: `${label}の説明`,
  selectable: allowed,
  reason: allowed ? null : "not_allowed",
});
const key = (provider: string, label: string, more: Partial<KeyIn> = {}): KeyIn => ({
  provider,
  label,
  state: "none",
  by: null,
  since: null,
  checked_at: null,
  alert_acknowledged: false,
  ...more,
});
const valid = (provider: string, label: string): KeyIn =>
  key(provider, label, { state: "valid", by: "高本 聖斗", since: "2026-12-16", checked_at: "2026-12-16T01:02:00Z" });
const invalid = (provider: string, label: string, acked = false): KeyIn =>
  key(provider, label, {
    state: "invalid",
    by: "高本 聖斗",
    since: "2026-12-16",
    checked_at: "2026-12-25T23:40:00Z",
    alert_acknowledged: acked,
  });

const routesOf = (allowed: boolean): Pick<LlmRoutesAnswer, "routes" | "offline_routes" | "managed_allowed"> => ({
  routes: [
    route("bridge", "メンバー各自の PC の Bridge", { member_side: true }),
    route("byok", "会社の API キー（Anthropic・OpenAI・Google）"),
    route("managed", "運営マネージド", {
      needs_allow: true,
      selectable: allowed,
      reason: allowed ? null : "not_allowed",
    }),
  ],
  offline_routes: [
    offline("wait", "待つ（PC が開いたら順に片づける）"),
    offline("byok", "会社の API キーで動かす"),
    offline("managed", "運営マネージドで動かす", allowed),
  ],
  managed_allowed: allowed,
});
/** 運営の許可あり・キーは Anthropic だけ有効・量は 0・上限なし */
const BASE: LlmRoutesAnswer = {
  default_route: "bridge",
  offline_route: "wait",
  ...routesOf(true),
  keys: [valid("anthropic", "Anthropic"), key("openai", "OpenAI"), key("google", "Google")],
  usage: { period_start: "2026-12-01", managed: { tokens: 0, limit: null }, byok: [] },
  overage_acknowledged: false,
};
const withUsage = (tokens: number, limit: number | null, more: Partial<LlmRoutesAnswer> = {}): LlmRoutesAnswer => ({
  ...BASE,
  ...more,
  usage: { ...BASE.usage, ...(more.usage ?? {}), managed: { tokens, limit } },
});
const pick = <T extends { value: string }>(xs: readonly T[], value: string): T => xs.find((x) => x.value === value)!;

const DEC16 = "2026-12-16T03:00:00Z"; // 日本時間 12/16 12:00
const DEC20 = "2026-12-20T03:00:00Z"; // 日本時間 12/20 12:00
const DEC16_JUST = "2026-12-15T15:30:00Z"; // 日本時間 12/16 00:30
const KEY_TITLE = "会社の API キーが無効です";
const OVER_TITLE = "運営マネージドが今月の上限に届きました";

describe("K-2024 AI の動かし方の字と形", () => {
  it("K2024-UT-001 manText：千の位で切り捨てた 万 の字（62・18.5・0.9・0・100）", () => {
    expect(manText(62 * MAN)).toBe("62");
    expect(manText(185_000)).toBe("18.5");
    expect(manText(9_999)).toBe("0.9");
    expect(manText(0)).toBe("0");
    expect(manText(100 * MAN)).toBe("100");
  });

  it("K2024-UT-002 optionsOf：字は答えの label と note・許可ありの managed は札「運営の許可あり」・許可なしは disabled と札「運営の許可が要ります」・道が 4 つなら 4 つとも答えの順・memberRoutes は member_side の key", () => {
    const on = optionsOf(BASE);
    expect(on.defaults.map((o) => o.value)).toEqual(["bridge", "byok", "managed"]);
    expect(on.offline.map((o) => o.value)).toEqual(["wait", "byok", "managed"]);
    expect(pick(on.defaults, "bridge")).toMatchObject({
      label: "メンバー各自の PC の Bridge",
      note: "メンバー各自の PC の Bridgeの説明",
    });
    expect(pick(on.defaults, "bridge").pill).toBeUndefined();
    expect(pick(on.defaults, "byok").pill).toBeUndefined();
    expect(pick(on.defaults, "managed")).toMatchObject({ pill: "運営の許可あり", pillTone: "success" });
    expect(pick(on.offline, "managed").label).toBe("運営マネージドで動かす");
    for (const o of [...on.defaults, ...on.offline]) expect(o.disabled ?? false, o.value).toBe(false);
    expect(on.memberRoutes).toEqual(["bridge"]);

    const off = optionsOf({ ...BASE, ...routesOf(false) });
    expect(pick(off.defaults, "managed")).toMatchObject({
      disabled: true,
      pill: "運営の許可が要ります",
      pillTone: "neutral",
    });
    expect(pick(off.offline, "managed")).toMatchObject({ disabled: true, pill: "運営の許可が要ります" });
    expect(pick(off.defaults, "byok").disabled ?? false).toBe(false);
    expect(pick(off.offline, "wait").disabled ?? false).toBe(false);

    const wide = optionsOf({
      ...BASE,
      routes: [BASE.routes[0]!, route("local", "社内のサーバー"), BASE.routes[1]!, BASE.routes[2]!],
    });
    expect(wide.defaults.map((o) => [o.value, o.label])).toEqual([
      ["bridge", "メンバー各自の PC の Bridge"],
      ["local", "社内のサーバー"],
      ["byok", "会社の API キー（Anthropic・OpenAI・Google）"],
      ["managed", "運営マネージド"],
    ]);
    // 各自の側の道が 2 つでも、無くても、答えのとおり
    expect(optionsOf({ ...BASE, routes: BASE.routes.map((r) => ({ ...r, member_side: true })) }).memberRoutes).toEqual([
      "bridge",
      "byok",
      "managed",
    ]);
    expect(optionsOf({ ...BASE, routes: BASE.routes.slice(1) }).memberRoutes).toEqual([]);
  });

  it("K2024-UT-003 usageRowsOf：上限ありは「62 万 / 100 万トークン」と棒・上限なしは「上限は決まっていません」で棒なし・届いたら赤・会社の API キーは答えの label と順", () => {
    const some = usageRowsOf(withUsage(62 * MAN, 100 * MAN));
    expect(some).toHaveLength(1);
    expect(some[0]).toMatchObject({
      label: "運営マネージド",
      text: "62 万 / 100 万トークン",
      meter: { value: 62 * MAN, max: 100 * MAN },
    });
    expect(some[0]!.meter!.tone).toBeUndefined();

    const none = usageRowsOf(BASE);
    expect(none[0]).toMatchObject({ label: "運営マネージド", text: "0 万トークン", note: "上限は決まっていません" });
    expect(none[0]!.meter).toBeUndefined();

    expect(usageRowsOf(withUsage(100 * MAN, 100 * MAN))[0]!.meter).toEqual({
      value: 100 * MAN,
      max: 100 * MAN,
      tone: "danger",
    });
    expect(usageRowsOf(withUsage(120 * MAN, 100 * MAN))[0]).toMatchObject({
      text: "120 万 / 100 万トークン",
      meter: { tone: "danger" },
    });

    const byok = usageRowsOf(
      withUsage(62 * MAN, 100 * MAN, {
        usage: {
          period_start: "2026-12-01",
          managed: { tokens: 0, limit: null },
          byok: [
            { provider: "anthropic", label: "Anthropic", tokens: 18 * MAN },
            { provider: "mistral", label: "Mistral", tokens: 25_000 },
          ],
        },
      }),
    );
    expect(byok.map((r) => r.label)).toEqual([
      "運営マネージド",
      "会社の API キー（Anthropic）",
      "会社の API キー（Mistral）",
    ]);
    expect(byok[1]).toMatchObject({ text: "18 万トークン", note: "参考・上限なし。費用は会社へ請求" });
    expect(byok[1]!.meter).toBeUndefined();
    expect(byok[2]!.text).toBe("2.5 万トークン");
  });

  it("K2024-UT-004 forecastOf：割合と、今月の内に届く時だけ日付（日本時間の日で数える）。量 0・上限なしは出さない。届いたら片づけ前も後も、止まっている文", () => {
    const a = withUsage(62 * MAN, 100 * MAN);
    expect(forecastOf(a, DEC16)).toBe(
      "運営マネージドが 62% です。このペースなら 12/26 に上限に届きます。上限に届くと、運営マネージドの AI は止まります",
    );
    // 12/20 の 62% は 1 日 3.1 万 → 届くのは 33 日目＝今月の外。日付の文は出さない
    expect(forecastOf(a, DEC20)).toBe("運営マネージドが 62% です。上限に届くと、運営マネージドの AI は止まります");
    expect(forecastOf(a, DEC16_JUST)).toContain("12/26 に上限に届きます");
    expect(forecastOf(withUsage(0, 100 * MAN), DEC16)).toBeUndefined();
    expect(forecastOf(withUsage(62 * MAN, null), DEC16)).toBeUndefined();
    expect(forecastOf(withUsage(100 * MAN, 100 * MAN), DEC16)).toBe(
      "運営マネージドが今月の上限に届いたので、止まっています。使う AI を選び直してください",
    );
    expect(forecastOf(withUsage(100 * MAN, 100 * MAN, { overage_acknowledged: true }), DEC16)).toBe(
      "運営マネージドが今月の上限に届いたので、止まっています。使う AI を選び直してください",
    );
  });

  it("K2024-UT-005 alertsOf：無効で片づけていないキーが在る間はキーの帯 1 つ（提供者がいくつでも 1 つ）・上限に届いて片づけていない間は上限の帯・両方ならキー → 上限の順", () => {
    expect(alertsOf(BASE)).toEqual([]);

    const one = alertsOf({ ...BASE, keys: [invalid("anthropic", "Anthropic"), BASE.keys[1]!, BASE.keys[2]!] });
    expect(one).toEqual([
      {
        title: KEY_TITLE,
        body: "Anthropic のキーが無効です（提供者が受け付けませんでした）。新しいキーを預けるか、動かす道を Bridge か運営マネージドに戻してください。動いていた仕事は止めてあります。",
        acts: ["新しいキーを預ける", "Bridge に戻す"],
      },
    ]);
    const two = alertsOf({
      ...BASE,
      keys: [invalid("anthropic", "Anthropic"), invalid("openai", "OpenAI"), invalid("google", "Google", true)],
    });
    expect(two).toHaveLength(1);
    expect(two[0]!.body.startsWith("Anthropic・OpenAI のキーが無効です")).toBe(true);
    expect(two[0]!.body).not.toContain("Google");
    expect(
      alertsOf({ ...BASE, keys: [invalid("anthropic", "Anthropic", true), BASE.keys[1]!, BASE.keys[2]!] }),
    ).toEqual([]);

    const over = alertsOf(withUsage(100 * MAN, 100 * MAN));
    expect(over).toEqual([
      {
        title: OVER_TITLE,
        body: "今月の上限（100 万トークン）に届いたので、運営マネージドの AI は止まっています。動かす道を、各自の PC の Bridge か会社の API キーに変えてください。",
        acts: ["Bridge に戻す"],
      },
    ]);
    expect(alertsOf(withUsage(150 * MAN, 100 * MAN))).toHaveLength(1);
    expect(alertsOf(withUsage(100 * MAN, 100 * MAN, { overage_acknowledged: true }))).toEqual([]);
    expect(alertsOf(withUsage(62 * MAN, 100 * MAN))).toEqual([]);
    expect(alertsOf(withUsage(62 * MAN, null))).toEqual([]);

    const both = alertsOf(
      withUsage(100 * MAN, 100 * MAN, { keys: [invalid("anthropic", "Anthropic"), BASE.keys[1]!, BASE.keys[2]!] }),
    );
    expect(both.map((x) => x.title)).toEqual([KEY_TITLE, OVER_TITLE]);
  });

  it("K2024-UT-006 backToBridgeBody：動かす道は各自の側の最初の道・PC が閉じているときは今のまま（運営マネージドでも変えない）。各自の側の道が無い答えは null", () => {
    expect(backToBridgeBody({ ...BASE, default_route: "managed", offline_route: "managed" })).toEqual({
      default_route: "bridge",
      offline_route: "managed",
    });
    expect(backToBridgeBody({ ...BASE, default_route: "byok", offline_route: "byok" })).toEqual({
      default_route: "bridge",
      offline_route: "byok",
    });
    expect(backToBridgeBody(BASE)).toEqual({ default_route: "bridge", offline_route: "wait" });
    // 各自の側の道の key は答えから読む（bridge という字を持たない）
    const renamed: LlmRoutesAnswer = {
      ...BASE,
      default_route: "managed",
      routes: [route("pc", "各自の PC", { member_side: true }), BASE.routes[2]!],
    };
    expect(backToBridgeBody(renamed)).toEqual({ default_route: "pc", offline_route: "wait" });
    expect(backToBridgeBody({ ...BASE, routes: BASE.routes.slice(1) })).toBeNull();
  });

  it("K2024-UT-007 keysOf と keyTargetOf：札の字（有効・未登録・無効）・預けた日は M/D・最終確認は日本時間の M/D HH:mm・小窓の相手は「有効でない最初」と「無効の最初」", () => {
    const mixed: LlmRoutesAnswer = {
      ...BASE,
      keys: [valid("anthropic", "Anthropic"), key("openai", "OpenAI"), invalid("google", "Google")],
    };
    expect(keysOf(mixed)).toEqual([
      { provider: "Anthropic", state: "有効", by: "高本 聖斗", since: "12/16", checked: "12/16 10:02" },
      { provider: "OpenAI", state: "未登録" },
      { provider: "Google", state: "無効", by: "高本 聖斗", since: "12/16", checked: "12/26 08:40" },
    ]);
    expect(keyTargetOf(mixed, "open")).toBe("openai");
    expect(keyTargetOf(mixed, "invalid")).toBe("google");

    const allValid: LlmRoutesAnswer = {
      ...BASE,
      keys: [valid("anthropic", "Anthropic"), valid("openai", "OpenAI")],
    };
    expect(keyTargetOf(allValid, "open")).toBe("anthropic");
    expect(keyTargetOf(allValid, "invalid")).toBeNull();
    expect(keyTargetOf({ ...BASE, keys: [] }, "open")).toBeNull();
    // 1 桁の月と日・日本時間で日が変わる時刻
    const jan: LlmRoutesAnswer = {
      ...BASE,
      keys: [
        key("anthropic", "Anthropic", {
          state: "valid",
          by: "山田 太郎",
          since: "2027-01-05",
          checked_at: "2027-01-04T15:07:00Z",
        }),
      ],
    };
    expect(keysOf(jan)[0]).toEqual({
      provider: "Anthropic",
      state: "有効",
      by: "山田 太郎",
      since: "1/5",
      checked: "1/5 00:07",
    });
  });
});
