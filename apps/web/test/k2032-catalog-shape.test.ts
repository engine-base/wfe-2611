// K-2032「運営の配るもの」の単体の試験（画面の外の、決まった形だけ）：
//   口の答え → 画面の行（features/V2/ops-catalog/to-view.ts）と、画面で直した所 → 送る体（to-body.ts）。ブラウザ・口は使わない。
//   行 ID は 11_tickets/K-2032.md の行の表
import { describe, expect, it } from "vitest";
import { isOpsCatalog } from "../features/V2/ops-catalog/catalog-data";
import { editedAbility, editedHook } from "../features/V2/ops-catalog/shape";
import { GOAL_TAG_ID } from "../features/V2/ops-catalog/tags";
import { hookContent, hookOfForm, hoursOk, skillContent, tagsBody } from "../features/V2/ops-catalog/to-body";
import { toView } from "../features/V2/ops-catalog/to-view";
import {
  CATALOG_A,
  DRAFTED,
  HOOK_ROW,
  LETTER,
  MAIL,
  MAIL_CONTENT,
  MAIL_ROW,
  PLAN_FREE,
  PLAN_TEAM,
  TAG_GOAL,
  TAG_SALES,
  WS_TWO,
  withRow,
} from "../tests/k/ops-catalog-mock";

const view = toView(CATALOG_A);
const mail = view.abilities.find((a) => a.id === MAIL)!;

describe("K-2032 口の答え → 画面の行", () => {
  it("K2032-UI-001 版の字は日本の暦・下書きの札・履歴・使っている数・タグ「目標」の印・フックのかかる数", () => {
    expect(isOpsCatalog(CATALOG_A)).toBe(true);
    expect(isOpsCatalog({ ...CATALOG_A, items: [{ id: MAIL }] })).toBe(false);
    expect([mail.version, mail.state, mail.using, mail.pending]).toEqual(["v2 ・ 12/20", "live", 2, undefined]);
    expect([mail.out, mail.login, mail.tags]).toEqual(["approval", "Gmail", [GOAL_TAG_ID, TAG_SALES]]);
    expect(mail.body.history).toEqual([
      { k: "v2 ・ 12/20", v: "件名の決まりを足した" },
      { k: "v1 ・ 12/11", v: "最初に配った" },
    ]);
    const draft = view.abilities.find((a) => a.id === DRAFTED)!;
    expect([draft.version, draft.state, draft.out, draft.plans]).toEqual([
      "v1（下書き）",
      "draft",
      "inside",
      [PLAN_TEAM],
    ]);
    expect(view.hooks[0]).toMatchObject({ target: "メールを送る", state: "on", using: 2, version: "v1 ・ 12/15" });
    expect(view.templates[0]).toMatchObject({ id: LETTER, kind: "mail", using: 1 });
    expect(view.plans.map((p) => [p.key, p.name, p.places])).toEqual([
      [PLAN_FREE, "無料", 1],
      [PLAN_TEAM, "チーム", 1],
    ]);

    // 直しが在る行は、直した中身で出して「v3 の下書き」。配っている版は「前の版」で見比べられる
    const edit = { name: "メールを書く", plan_ids: [PLAN_TEAM], content: MAIL_CONTENT, note: "", at: "2026-12-28T03:00:00Z" };
    const edited = toView(withRow(CATALOG_A, { ...MAIL_ROW, draft: edit })).abilities[0]!;
    expect([edited.name, edited.pending, edited.version, edited.plans]).toEqual([
      "メールを書く",
      "v3",
      "v2 ・ 12/20",
      [PLAN_TEAM],
    ]);
    expect(edited.body.history[0]).toEqual({ k: "v3（下書き）", v: "まだ配っていない。12/28 に中身を直した" });

    // 止めた時に口が残す写しは、直しに数えない
    const at = "2026-12-28T03:00:00Z";
    const stopped = toView(
      withRow(CATALOG_A, { ...MAIL_ROW, state: "stopped", using: 0, stopped_at: at, draft: { ...edit, at } }),
    ).abilities[0]!;
    expect([stopped.state, stopped.pending, stopped.version]).toEqual(["stopped", undefined, "v2 ・ 12/28 に止めた"]);
  });
});

describe("K-2032 画面で直した所 → 送る体", () => {
  it("K2032-UI-002 スキルは直した所だけが替わり、口が作る欄（does・service）は送らない。フックは名前から id。タグは印「目標」を元の id に戻し、足した物には id を付けない", () => {
    const body = skillContent(editedAbility(mail, { summary: "直した説明" }, ""));
    expect(Object.keys(body).sort()).toEqual(["body", "folder", "login", "out", "summary", "templates"]);
    expect([body.summary, body.body, body.out, body.login]).toEqual([
      "直した説明",
      MAIL_CONTENT.body,
      "approval",
      "Gmail",
    ]);
    expect(skillContent(editedAbility(mail, { login: "" }, ""))).not.toHaveProperty("login");

    const hook = view.hooks[0]!;
    const toPlace = editedHook(hook, { scope: "workspace", target: "ハル工房" }, "", view.abilities, 0);
    expect(hookContent(hook, view.abilities, view.hookPlaces)?.target_id).toBe(MAIL);
    expect(hookContent(toPlace, view.abilities, view.hookPlaces)).toMatchObject({
      scope: "workspace",
      target_id: WS_TWO,
      cond: "22:00〜7:00 の間",
    });
    expect(hookContent({ ...hook, target: "無い名前" }, view.abilities, view.hookPlaces)).toBeNull();
    expect(HOOK_ROW.versions[0]!.content["from"]).toBe("22:00");
    const form = { name: "夜", target: "", skills: [], workspaces: [], message: " 朝に送ります " };
    expect(hookOfForm({ ...form, scope: "all", action: "quiet", hours: "22:00〜7:00" })).toEqual({
      action: "quiet",
      scope: "all",
      target_id: null,
      message: "朝に送ります",
      why: "",
      cond: "22:00〜7:00 の間",
    });
    expect(["22:00〜7:00", "２２：００～翌７：００", "夜", "25:00〜7:00"].map(hoursOk)).toEqual([true, true, false, false]);

    expect(tagsBody([...view.tags, { id: "new", name: "建設", color: "gray" }], CATALOG_A)).toEqual([
      { id: TAG_GOAL, name: "目標", color_key: "blue" },
      { id: TAG_SALES, name: "営業", color_key: "green" },
      { name: "建設", color_key: "gray" },
    ]);
  });
});
