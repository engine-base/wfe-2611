// K-2057 の決まりの関数（口もブラウザも使わない）：会話を探した時の当たった字（conv-hit.ts）と、メンバーの 1 人の使った量の字（usage-shape.ts）。
//   行 ID（K2057-UT-…）は 11_tickets/K-2057.md の表に 1 対 1 で結ぶ
import { describe, expect, it } from "vitest";
import { hitTerms } from "@/features/F5/room/conv-hit";
import { memberUsageOf } from "@/features/F10/member/usage-shape";

const NOW = "2026-12-29T03:00:00Z"; // 日本時間 12:00
const AT = "2026-12-29T02:41:00Z"; // 11:41
const five = { percent: 64, resets_at: "2026-12-29T05:10:00Z", observed_at: AT };
const week = { percent: 41, resets_at: "2027-01-01T00:00:00Z", observed_at: AT };
const EMPTY = { percent: null, resets_at: null, observed_at: null };

describe("K-2057 会話を探した時の当たった字", () => {
  it("K2057-UT-001 全角半角・大文字小文字・空白をそろえて当て、書かれたとおりの字を返す（同じ字は 1 つ）", () => {
    expect(hitTerms("見積の相談と見積", "見積")).toEqual(["見積"]);
    expect(hitTerms("ＡＢＣ商事と abc 商会", "Abc")).toEqual(["ＡＢＣ", "abc"]);
    expect(hitTerms("㈱エンジン", "(株)")).toEqual(["㈱"]);
    expect(hitTerms("保守　更新の件", "保守 更新")).toEqual(["保守　更新"]);
  });
  it("K2057-UT-002 空・空白だけの言葉と、当たらない言葉は空の並び。記号も字として見る", () => {
    expect(hitTerms("見積", "")).toEqual([]);
    expect(hitTerms("見積", " 　")).toEqual([]);
    expect(hitTerms("見積", "請求")).toEqual([]);
    expect(hitTerms("粗利 30%", "%")).toEqual(["%"]);
    expect(hitTerms("a.b", ".")).toEqual(["."]);
  });
});

describe("K-2057 メンバーの 1 人の使った量の字", () => {
  it("K2057-UT-003 値が在る：行は 5 時間の枠、小窓の箱は自分の設定と同じ字、題の下は最後に届いた時（日本時間）", () => {
    const u = memberUsageOf({ five_hour: five, week }, NOW);
    expect(u.line).toBe("5 時間の枠は いま 64%");
    expect(u.view.five_hour?.line).toBe("いま 64% ・ 14:10 にまた満ちる");
    expect(u.view.week?.line).toBe("いま 41% ・ 01/01 09:00 にまた満ちる");
    expect(u.at).toBe("最後に届いた値 ・ 12/29 11:41");
  });
  it("K2057-UT-004 枠ごとに届いた時が違えば分けて書く。週の枠だけなら行は週の枠・届いた時も週の枠の物", () => {
    const old = { ...week, observed_at: "2026-12-27T00:05:00Z" };
    expect(memberUsageOf({ five_hour: five, week: old }, NOW).at).toBe(
      "最後に届いた値 ・ 5 時間の枠 12/29 11:41 ・ 週の枠 12/27 09:05",
    );
    const only = memberUsageOf({ five_hour: EMPTY, week: old }, NOW);
    expect(only.line).toBe("週の枠は いま 41%");
    expect(only.at).toBe("最後に届いた値 ・ 12/27 09:05");
    expect(only.view.five_hour).toBeNull();
  });
  it("K2057-UT-005 まだ届いていない・形が違う：行は「まだ届いていません」・箱は空・題の下に届いていないと書く", () => {
    for (const raw of [undefined, null, "x", {}, { five_hour: EMPTY, week: EMPTY }]) {
      const u = memberUsageOf(raw, NOW);
      expect(u.line).toBe("まだ届いていません");
      expect(u.at).toBe("この人の PC から、使った量はまだ届いていません");
      expect(u.view).toEqual({ five_hour: null, week: null });
    }
  });
});
