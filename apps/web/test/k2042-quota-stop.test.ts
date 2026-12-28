// K-2042「AI の枠を使い切った時の動き」の単体の試験（ブラウザなし）。行 ID（K2042-UT-…）は 11_tickets/K-2042.md の表と 1 対 1。
//   読むのは決まりの関数だけ：移る先（quotaHref）・来た印・残した字・PC の案内を出すか・止まった訳の帯・AI の動かし方の帯
import { afterEach, describe, expect, it, vi } from "vitest";
import { isFromQuota, keepWords, quotaHref, takeWords } from "@/features/F5/room/quota-stop";
import { stopNotice } from "@/features/F5/room/talk-words";
import { pcMissing } from "@/features/F5/room/use-clone";
import { QUOTA_ALERT_TITLE, alertsOf, type LlmRoutesAnswer } from "@/features/V2/llm-routes/shape";
import { DRAFT_COPY_PREFIX } from "@/lib/api/client";

const refused = (href: unknown, o: { status?: number; code?: string } = {}) => ({
  status: o.status ?? 409,
  code: o.code ?? "E-LIM-004",
  body: { href },
});
/** 作り物の置き場（この試験の台に window は無い） */
function storage(o: { broken?: boolean } = {}) {
  const box = new Map<string, string>();
  const guard = () => {
    if (o.broken) throw new Error("使えない");
  };
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (k: string) => (guard(), box.get(k) ?? null),
      setItem: (k: string, v: string) => (guard(), void box.set(k, v)),
      removeItem: (k: string) => (guard(), void box.delete(k)),
    },
  });
  return box;
}
afterEach(() => vi.unstubAllGlobals());

describe("K-2042 枠を使い切った時の決まり", () => {
  it("K2042-UT-001 移る先は、409・E-LIM-004 で決まった 2 つの画面の時だけ。ほかの番号・ほかの道・外の宛先・印の無い道では移さない", () => {
    expect(quotaHref(refused("/settings/llm?from=quota"))).toBe("/settings/llm?from=quota");
    expect(quotaHref(refused("/account/ai-link?from=quota"))).toBe("/account/ai-link?from=quota");
    for (const href of ["https://example.test/settings/llm?from=quota", "/tickets?from=quota", "/settings/llm", "", 1])
      expect(quotaHref(refused(href)), String(href)).toBeNull();
    expect(quotaHref(refused("/settings/llm?from=quota", { status: 503 }))).toBeNull();
    expect(quotaHref(refused("/settings/llm?from=quota", { code: "E-TALK-010" }))).toBeNull();
    expect(isFromQuota(new URLSearchParams("from=quota"))).toBe(true);
    expect(isFromQuota(new URLSearchParams("from=/tickets"))).toBe(false);
  });

  it("K2042-UT-002 書きかけの字：所ごとに残り、1 回だけ戻る。空白だけは残さない。鍵はログアウトで消える頭。置き場が使えなくても落ちない", () => {
    const box = storage();
    keepWords("ticket.a", "続きを頼む");
    keepWords("room/ai/talk", "   ");
    expect([...box.keys()].every((k) => k.startsWith(DRAFT_COPY_PREFIX))).toBe(true);
    expect(box.size).toBe(1);
    expect(takeWords("ticket.b")).toBe("");
    expect(takeWords("ticket.a")).toBe("続きを頼む");
    expect(takeWords("ticket.a")).toBe("");
    storage({ broken: true });
    expect(() => keepWords("x", "字")).not.toThrow();
    expect(takeWords("x")).toBe("");
  });

  it("K2042-UT-003 PC の案内：PC が無ければ出す。運営の枠切れの間は出さない（書く欄を開けておく）。つながっている・閉じている・まだ読めていない時は出さない", () => {
    expect(pcMissing({ state: "none", label: null })).toBe(true);
    expect(pcMissing({ state: "none", label: null, managed_over: true })).toBe(false);
    expect(pcMissing({ state: "live", label: "PC" })).toBe(false);
    expect(pcMissing({ state: "asleep", label: "PC" })).toBe(false);
    expect(pcMissing(undefined)).toBe(false);
  });

  it("K2042-UT-004 自分のサブスクの枠切れの帯：「〇〇 の枠を使い切ったので止まりました」と、値が在る時だけ戻る時刻。ほかの止まった訳は枠の話にしない", () => {
    const live = { state: "live", label: "PC" } as const;
    expect(
      stopNotice({ job_id: "j", reason: "Claude の 5 時間の枠を使い切ったので止まりました。18:40 に戻ります" }, live),
    ).toEqual({
      tone: "info",
      title: "Claude の 5 時間の枠を使い切ったので止まりました",
      text: "18:40 に戻ります",
      off: false,
    });
    expect(stopNotice({ job_id: "j", reason: "ChatGPT の枠を使い切ったので止まりました" }, live)).toMatchObject({
      title: "ChatGPT の枠を使い切ったので止まりました",
      text: "",
    });
    const other = stopNotice({ job_id: "j", reason: "先方の宛名が本文にありません" }, live);
    expect(JSON.stringify(other)).not.toContain("枠を使い切った");
  });

  it("K2042-UT-005 AI の動かし方の帯：枠切れで移されて来た時は、来た訳の題の帯が先頭（前に片づけた帯でも出す）。届いていなければ出さない。押す物は「Bridge に戻す」だけ", () => {
    const answer = (tokens: number, acked: boolean): LlmRoutesAnswer => ({
      default_route: "managed",
      offline_route: "wait",
      routes: [],
      offline_routes: [],
      managed_allowed: true,
      keys: [
        {
          provider: "p",
          label: "提供者",
          state: "invalid",
          by: null,
          since: null,
          checked_at: null,
          alert_acknowledged: false,
        },
      ],
      usage: { period_start: "2026-12-01", managed: { tokens, limit: 1_000_000 }, byok: [] },
      overage_acknowledged: acked,
    });
    const moved = alertsOf(answer(1_000_000, true), true);
    expect(moved.map((a) => a.title)).toEqual([QUOTA_ALERT_TITLE, "会社の API キーが無効です"]);
    expect(moved[0]!.acts).toEqual(["Bridge に戻す"]);
    expect(alertsOf(answer(999_999, false), true).map((a) => a.title)).toEqual(["会社の API キーが無効です"]);
    expect(alertsOf(answer(1_000_000, true)).map((a) => a.title)).toEqual(["会社の API キーが無効です"]);
    expect(JSON.stringify(moved)).not.toContain("従量");
  });
});
