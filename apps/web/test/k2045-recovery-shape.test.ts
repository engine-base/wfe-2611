// K-2045「運営の本人確認の箱」の単体の試験：口の答え（two_factor_help）→ 部品の値（features/F12/ops2/recovery-shape.ts）。
//   行 ID は 11_tickets/K-2045.md の表。ブラウザ・口は使わない
import { describe, expect, it } from "vitest";
import {
  atText,
  codeBadge,
  contactLabel,
  isHelp,
  methodLabel,
  missingText,
  tidyCode,
  type TwoFactorHelp,
} from "../features/F12/ops2/recovery-shape";

const HELP: TwoFactorHelp = {
  state: "open",
  requested_at: "2026-12-28T00:40:00Z",
  person: { name: "湊 さくら", email: "sakura@example.com", workspaces: ["合同会社ミナト企画"] },
  can_reset: true,
  can_settings: false,
  code: { required: true, state: "none", sent_at: null, checked_at: null, tries_left: 5 },
  contact: { required: true, candidates: [], done: null },
  ready: false,
  closed: null,
};
const DONE: TwoFactorHelp["contact"]["done"] = {
  kind: "billing",
  name: "請求の係",
  method: "mail",
  note: "返事をもらった",
  at: "2026-12-28T01:18:00Z",
  by_name: "高本",
};

describe("K-2045 本人確認の箱の値", () => {
  it("K2045-UN-001 答えの形：正しい形だけ通す（欠け・知らない状態・違う型は通さない）", () => {
    expect(isHelp(HELP)).toBe(true);
    expect(isHelp({ ...HELP, contact: { ...HELP.contact, done: DONE } })).toBe(true);
    for (const bad of [
      null,
      [],
      {},
      { ...HELP, state: "maybe" },
      { ...HELP, code: { ...HELP.code, state: "half" } },
      { ...HELP, code: { ...HELP.code, tries_left: "5" } },
      { ...HELP, contact: { ...HELP.contact, candidates: [{ id: 1 }] } },
      { ...HELP, person: { ...HELP.person, workspaces: "x" } },
      { ...HELP, closed: {} },
    ])
      expect(isHelp(bad), JSON.stringify(bad)).toBe(false);
  });

  it("K2045-UN-002 残りの確かめの字：必須でまだの物だけを言う。任意の物は足りなくても外せる", () => {
    const ok = { ...HELP.code, state: "ok" as const };
    expect(missingText(HELP)).toBe("まだ外せません。残り：① 登録のメールの番号・② 会社への確かめ");
    expect(missingText({ ...HELP, code: ok })).toBe("まだ外せません。残り：② 会社への確かめ");
    expect(missingText({ code: ok, contact: { ...HELP.contact, done: DONE } })).toBeNull();
    expect(missingText({ code: ok, contact: { ...HELP.contact, required: false } })).toBeNull();
    expect(
      missingText({ code: { ...HELP.code, required: false }, contact: { ...HELP.contact, done: DONE } }),
    ).toBeNull();
  });

  it("K2045-UN-003 番号の状態・確かめ方・連絡先の字", () => {
    expect((["none", "sent", "expired", "locked", "ok"] as const).map((state) => codeBadge({ state }).tone)).toEqual([
      "neutral",
      "warning",
      "neutral",
      "danger",
      "success",
    ]);
    expect(["phone", "mail", "meet", "x"].map(methodLabel)).toEqual(["電話", "メール", "会って・ビデオ通話で", "ほか"]);
    expect(contactLabel({ kind: "admin", name: "湊 一郎", email: "a@example.com" })).toBe(
      "湊 一郎（会社の管理者 ・ a@example.com）",
    );
    expect(contactLabel({ kind: "billing", name: "請求の係", email: "b@example.com" })).toContain("請求先");
  });

  it("K2045-UN-004 時刻は日本時間（日をまたぐ所も）・番号は全角と空白とハイフンをそろえる", () => {
    expect(atText("2026-12-28T00:40:00Z")).toBe("12/28 09:40");
    expect(atText("2026-12-31T15:05:00Z")).toBe("01/01 00:05");
    expect([atText(null), atText("x")]).toEqual(["", ""]);
    expect(tidyCode(" １２３４ 56-78 ")).toBe("12345678");
  });
});
