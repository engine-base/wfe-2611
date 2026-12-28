// K-2033「運営の記録」の単体の試験：口 listOpsAudit の答え → 下見の部品の値（features/V2/ops-audit/audit-shape.ts）。行 ID は 11_tickets/K-2033.md
import { describe, expect, it } from "vitest";
import { addLogs, isAudit, toAuditProps } from "../features/V2/ops-audit/audit-shape";
import { AUDIT_A, AUDIT_EMPTY, AUDIT_MORE, AUDIT_NEXT, AUDIT_NOW, MINATO } from "../tests/k/ops-audit-mock";

describe("K-2033 答え → 画面の形", () => {
  const p = toAuditProps(AUDIT_A, AUDIT_NOW);

  it("K2033-UT-001 記録の行：日本時間（年が違えば年つき）・自動・全部のワークスペース・行き先は開ける会社だけ", () => {
    expect(p.logs.map((l) => [l.at, l.who, l.place.name, l.place.href])).toEqual([
      ["12/26 09:10", "佐藤 花子", "合同会社ミナト企画", `/ops/tenants/${MINATO}?tab=log`],
      ["12/22 11:00", "高本 聖斗", "全部のワークスペース", undefined],
      ["2025/12/09 10:00", "自動", "佐々木 恵", undefined],
    ]);
  });

  it("K2033-UT-002 何をした：対象が在れば（）で足す・上限は前と後の万の数・理由が無ければ「—」", () => {
    expect(p.logs.map((l) => [l.what, l.reason])).toEqual([
      ["中の 1 件を開いた", "止まった実行の調べ"],
      ["開示資料の版を出した（第 7 版）", "—"],
      ["AI の使用量の上限を変えた（50 万 → 80 万）", "増やす相談"],
    ]);
  });

  it("K2033-UT-003 出来事と運営の人：人が分からなければ「—」・全部のできることを持つ人は「運営の管理者」「全部」・ほかは「運営の人」の画面と同じ役の字と、できることの字を並べる", () => {
    expect(p.security.map((s) => [s.person, s.state])).toEqual([
      ["山田 健二", "done"],
      ["—", "waiting"],
    ]);
    expect(p.people.map((m) => [m.name, m.role, m.can, m.self])).toEqual([
      ["高本 聖斗", "運営の管理者", "全部", true],
      ["鈴木 一郎", "お金", "お金・値段の案", false],
    ]);
    expect([p.logTotal, p.waitingTotal]).toEqual([3, 1]);
  });

  it("K2033-UT-004 続きを足す：後ろに付き、同じ id は 2 度入らず、印は新しい方。形の違う答えは使わない", () => {
    const next = addLogs(AUDIT_MORE, AUDIT_NEXT);
    expect(next.logs.map((l) => l.id)).toEqual([...AUDIT_MORE.logs, ...AUDIT_NEXT.logs].map((l) => l.id));
    expect(next.logs_next).toBeNull();
    expect(addLogs(next, AUDIT_NEXT).logs).toHaveLength(4);
    expect(AUDIT_MORE.logs).toHaveLength(3);
    expect(next.people).toEqual(AUDIT_MORE.people);
    expect(isAudit(AUDIT_EMPTY)).toBe(true);
    expect(isAudit({ ...AUDIT_A, logs: null })).toBe(false);
    expect(isAudit(null)).toBe(false);
  });
});
