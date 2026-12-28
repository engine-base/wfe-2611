// K-2017「Bridge がタスクの案の仕事（kind task_letter・task_candidates・task_evening・task_digest）を取って AI に 1 回だけ作らせ、結果を口 reportTaskNote へ返す」の試験
//   （実際の startLoop を、偽の Kaname と偽の CLI で通す。土台は fake-kaname.ts の startFakeKaname・runOneJob）。行 ID（K2017-BRG-…）は 11_tickets/K-2017.md の行の表と 1 対 1。
//   偽の CLI は「答え:」＋指示文の 1 行目を返す。JSON を返させるには、仕事の prompt の 1 行目を JSON（1 行）にする。
//   結果の口：POST /api/v1/bridge/jobs/<id>/task-note・体は { note } か { failed }（ちょうど 1 つ）。
//   道具は全部止める（届いた依頼の案 K-929 と同じ作り）。会話の口（finish・entries・partial・progress・ask）には何も送らない。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { restoreClaude, runOneJob, startFakeKaname, useFakeClaude, type Seen } from "./fake-kaname";

type Obj = Record<string, unknown>;
const JOB = (n: number) => `0000000${n}-0000-4000-8000-00000000000${n}`;
const T1 = "0193c5a0-0000-7000-8000-000000000001";
const T2 = "0193c5a0-0000-7000-8000-000000000002";

beforeAll(() => useFakeClaude());
afterAll(() => restoreClaude());

const job = (n: number, kind: string, firstLine: string): Obj => ({
  job_id: JOB(n),
  prompt: `${firstLine}\n===データ-${JOB(n)}:ここから===\nEG-101 見積もりを送る\n===データ-${JOB(n)}:ここまで===`,
  agent_session_id: null,
  conversation_id: null,
  kind,
});
const isReport = (s: Seen) => /\/task-note$/.test(s.path);
/** 仕事を 1 つ回して、結果の口に届いた体と、見た道すじを返す。status＝結果の口が返す番号の並び（無ければ 200） */
async function run(j: Obj, status: number[] = [], want = 1): Promise<{ reports: Obj[]; paths: string[] }> {
  const mine = randomUUID();
  let given = false;
  const left = [...status];
  const k = await startFakeKaname({
    job: () => {
      if (given) return null;
      given = true;
      return j;
    },
    mine: () => mine,
    handler: (s) => (isReport(s) ? { status: left.shift() ?? 200, data: { state: "ready" } } : undefined),
  });
  try {
    const seen = await runOneJob(k, mine, (all) => all.filter(isReport).length >= want);
    return { reports: seen.filter(isReport).map((s) => s.body ?? {}), paths: seen.map((s) => s.path) };
  } finally {
    await k.close();
  }
}
const noConversation = (paths: string[]) =>
  expect(
    paths.filter((p) => /\/(finish|entries|partial|progress|ask)$/.test(p)),
    "会話の口に何も送らない",
  ).toEqual([]);

describe("K-2017 Bridge がタスクの案の仕事をこなす", { timeout: 30_000 }, () => {
  it("K2017-BRG-001 申し送り：返事が JSON なら、口 /bridge/jobs/<id>/task-note に体 { note } が 1 回届く（鍵は note だけ・note は lead・text・asides）。会話の口には 1 回も届かない", async () => {
    const good = { lead: "まず見積もりを今日中に。", text: "おはようございます。", asides: { pool: "引き継げる仕事が 1 件あります。" } };
    const r = await run(job(1, "task_letter", JSON.stringify(good)));
    expect(r.reports).toEqual([{ note: good }]);
    expect(r.paths.filter((p) => /\/task-note$/.test(p))).toEqual([`/api/v1/bridge/jobs/${JOB(1)}/task-note`]);
    noConversation(r.paths);
  });

  it("K2017-BRG-002 種類ごとの整え：決めた欄だけを残し、長さを切り、数を絞る（口が 422 にならない形で送る）。候補は uuid でない id を捨て 50 個まで／夕方の案は行き先が外の行を捨てる／まとめは種類が外・題が空の行を捨て 50 行まで・数でない件数は 0／申し送りは知らない asides を捨てる", async () => {
    const c = await run(
      job(
        2,
        "task_candidates",
        JSON.stringify({ ticket_ids: [T1, "x", T2, T1], text: "空".repeat(500), suggest_ticket_id: "nope", suggest_label: "見".repeat(40), extra: 1 }),
      ),
    );
    expect(c.reports).toEqual([{ note: { ticket_ids: [T1, T2], text: "空".repeat(400), suggest_label: "見".repeat(30) } }]);
    const e = await run(
      job(
        3,
        "task_evening",
        JSON.stringify({ lead: "残".repeat(200), text: "案です。", moves: [{ ticket_id: T1, to: "tomorrow" }, { ticket_id: T2, to: "later" }, { ticket_id: "x", to: "drop" }] }),
      ),
    );
    expect(e.reports).toEqual([{ note: { lead: "残".repeat(120), text: "案です。", moves: [{ ticket_id: T1, to: "tomorrow" }] } }]);
    const items = [
      { group: "learned", title: "請求書は税込を先に書く", note: "差し戻しから", id: "x" },
      { group: "other", title: "捨てる", note: "" },
      { group: "raise", title: "", note: "題が空" },
      ...Array.from({ length: 60 }, (_, i) => ({ group: "dropped", title: `話 ${i}`, note: "" })),
    ];
    const d = await run(job(4, "task_digest", JSON.stringify({ conversations: "7", decisions: 5, items })));
    const note = (d.reports[0] as Obj)["note"] as { conversations: number; decisions: number; items: Obj[] };
    expect([note.conversations, note.decisions]).toEqual([0, 5]);
    expect(note.items.length).toBe(50);
    expect(note.items[0]).toEqual({ group: "learned", title: "請求書は税込を先に書く", note: "差し戻しから" });
    expect(note.items.every((i) => i["group"] === "learned" || i["group"] === "dropped")).toBe(true);
    const l = await run(job(5, "task_letter", JSON.stringify({ lead: "まず。", text: "本文。", asides: { pool: "あり", other: "捨てる" }, links: ["x"] })));
    expect(l.reports).toEqual([{ note: { lead: "まず。", text: "本文。", asides: { pool: "あり" } } }]);
  });

  it("K2017-BRG-003 失敗：返事が JSON でない・形が違う（lead が無い・配列）は体 { failed: \"案の形になりませんでした\" }、AI が返事を返さず終わる（SILENT）は { failed: \"分身が動きませんでした\" }。理由に AI の返事の本文を入れない", async () => {
    for (const [n, kind, first] of [
      [1, "task_letter", "ただの文章で JSON ではありません 秘密の字"],
      [2, "task_letter", JSON.stringify({ text: "lead が無い" })],
      [3, "task_evening", JSON.stringify([1, 2])],
    ] as const) {
      const r = await run(job(n, kind, first));
      expect(r.reports, first).toEqual([{ failed: "案の形になりませんでした" }]);
      noConversation(r.paths);
    }
    expect((await run(job(4, "task_digest", "SILENT"))).reports).toEqual([{ failed: "分身が動きませんでした" }]);
  });

  it("K2017-BRG-004 守り（道具なし）：AI が許可・問い合わせを求めても（prompt の 1 行目に PERM か ASK）、許可・問い合わせの口は 1 回も呼ばれない。結果は { note } か { failed } のどちらか 1 回だけ届く", async () => {
    for (const [n, word] of [
      [1, "PERM"],
      [2, "ASK"],
    ] as const) {
      const r = await run(job(n, "task_letter", `${word} ${JSON.stringify({ lead: "まず。", text: "本文。" })}`));
      expect(r.reports.length, word).toBe(1);
      expect(["note", "failed"]).toContain(Object.keys(r.reports[0]!)[0]);
      expect(r.paths.filter((p) => /\/ask$/.test(p)), word).toEqual([]);
    }
  });

  it("K2017-BRG-005 結果の口の答え：404・422 は送り直さない（1 回だけ）。503 の後は同じ体で送り直し、2 回目の 200 で終わる（3 回目は無い）", async () => {
    const body = JSON.stringify({ lead: "まず。", text: "本文。" });
    for (const status of [404, 422]) {
      const r = await run(job(1, "task_letter", body), [status]);
      expect(r.reports.length, String(status)).toBe(1);
    }
    const again = await run(job(2, "task_letter", body), [503, 200], 2);
    expect(again.reports).toEqual([{ note: { lead: "まず。", text: "本文。" } }, { note: { lead: "まず。", text: "本文。" } }]);
  });
});
