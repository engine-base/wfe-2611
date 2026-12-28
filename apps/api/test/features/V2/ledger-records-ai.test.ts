// K-2019「自分のAI が読む取り込みの下書き・止まっている件の案」の単体の試験（口・本物の DB）。名前の頭の行 ID（K2019-API-…）は 11_tickets/K-2019.md の行の表と 1 対 1。
// 口：POST /api/v1/record-import-drafts（requestLedgerImportDraft）／GET /api/v1/record-import-drafts/:id（getLedgerImportDraft）／
//     POST /api/v1/record-advice（requestLedgerAdvice）／POST /api/v1/record-advice/:id/resolve（resolveLedgerAdvice）／
//     POST /api/v1/bridge/jobs/:id/ledger-result（submitLedgerAiResult・PC の印で叩く）／POST /api/v1/records/import の draft_id。
//   頼む口は、押した人の PC（Bridge）に仕事（kind ledger_ai）を 1 つ積むだけ。自分のAI の答えは PC が結果の口で返す（試験が PC の役をする）。
//   下書きは人が「台帳に入れる」を押す（importLedgerRecords）まで台帳に入らない（D-076）。案は片付ける（配る・私がやる）とチケットが 1 つ出来る。
// 土台 ledger-records.harness.ts・ledger-records-ai.harness.ts。口の振る舞いは apps/api/src/hooks/ledger-records.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BARE,
  DRAFT_KEYS,
  IMPORT_MAX,
  REC_ADVICE_GONE,
  REC_BUSY,
  REC_DRAFT_GONE,
  REC_NO_PC,
  REC_NO_STAGES,
  REC_NO_STUCK,
  W,
  audits,
  breakAudit,
  codeOf,
  deleteRecord,
  f,
  fieldsOf,
  freshLedger,
  getRecord,
  importRecords,
  json,
  listOf,
  metaOf,
  moveRecord,
  num,
  patchRecord,
  rowOf,
  rowsOf,
  seedRecord,
  setupLedgerRecords,
  type J,
  type Ledger,
} from "./ledger-records.harness.js";
import {
  AI_DRAFT,
  LIST,
  adviceReady,
  adviceRunning,
  age,
  bot,
  draftRunning,
  getDraft,
  jobRow,
  jobs,
  pc,
  requestAdvice,
  requestDraft,
  resolveAdvice,
  submitResult,
  take,
  taskOf,
  tasks,
  ticketCount,
  ticketRow,
  unplug,
} from "./ledger-records-ai.harness.js";

setupLedgerRecords();

const draftOf = async (r: Response): Promise<J> => rowOf(await json(r));

describe("K-2019 取り込みの下書きを自分のAI に頼む（requestLedgerImportDraft・本物の DB）", () => {
  it("K2019-API-031 下書きを頼む：201・Draft の鍵 9 ちょうど・state pending・仕事が 1 つ積まれ、指示文に台帳の名前と行の中身が入り、メールアドレスと人の id は入らない・証跡 1 つ", async () => {
    const l = await freshLedger("下書き");
    await pc(W.manager);
    const r = await requestDraft(W.manager, { ledger_id: l.id, ...LIST });
    expect(r.status).toBe(201);
    const d = await draftOf(r);
    expect(Object.keys(d).sort()).toEqual(DRAFT_KEYS);
    expect(d).toMatchObject({ ledger_id: l.id, state: "pending", file_name: LIST.file_name, line_count: 8, found: [], rows: [], merged: [], ai_note: "" });
    const t = await taskOf(l, "import_draft");
    expect(t).toMatchObject({ id: d["id"], state: "pending", record_id: null });
    const job = await jobRow(String(t.job_id));
    expect(job).toMatchObject({ kind: "ledger_ai", state_id: "queued", member_id: W.manager.id, task: t.id });
    expect(job.prompt).toContain("北浜ロジスティクス");
    expect(job.prompt).toContain("ここから");
    expect(job.prompt).not.toContain(W.manager.id);
    expect(job.prompt).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    const a = await audits("ledger_records.import_draft", l.id);
    expect(a).toHaveLength(1);
    expect(a[0]!.payload).toEqual({ task_id: t.id, job_id: t.job_id });
    await unplug(W.manager);
  });

  it("K2019-API-032 下書きを頼む入力：columns が無い・0 個・51 個／rows が空・上限＋1 行・並びでない／file_name が空・201 字／1 つの値が 2001 字／知らない欄は 422 で、仕事は積まれない", async () => {
    const l = await freshLedger("下書きの入力");
    await pc(W.admin);
    const ok = { ledger_id: l.id, ...LIST };
    const before = [await tasks(l), await jobs()];
    const bad: [J, string][] = [
      [{ ...ok, columns: undefined }, "columns"],
      [{ ...ok, columns: [] }, "columns"],
      [{ ...ok, columns: Array.from({ length: 51 }, (_, i) => `列${i}`) }, "columns"],
      [{ ...ok, rows: [] }, "rows"],
      [{ ...ok, rows: Array.from({ length: IMPORT_MAX + 1 }, () => ["x"]) }, "rows"],
      [{ ...ok, rows: "x" }, "rows"],
      [{ ...ok, file_name: "" }, "file_name"],
      [{ ...ok, file_name: "あ".repeat(201) }, "file_name"],
      [{ ...ok, rows: [["あ".repeat(2_001)]] }, "rows"],
      [{ ...ok, extra: 1 }, "extra"],
      [{ ...ok, ledger_id: "x" }, "ledger_id"],
    ];
    for (const [body, field] of bad) {
      const r = await requestDraft(W.admin, body);
      expect(r.status, field).toBe(422);
      expect(fieldsOf(await json(r)).join(" "), field).toContain(field);
    }
    expect([await tasks(l), await jobs()]).toEqual(before);
    await unplug(W.admin);
  });

  it("K2019-API-033 下書きを頼める人：メンバー・閲覧のみは 403／グループが見えない人・別の会社・無い台帳は 404／段階の無い台帳は 409 E-REC-022。どれも仕事は積まれない", async () => {
    const l = await freshLedger("下書きの人");
    const bare = await freshLedger("段階なし", false);
    const before = await jobs();
    for (const who of [W.mate, W.viewer, W.other, W.outsider]) await pc(who);
    await pc(W.admin);
    for (const who of [W.mate, W.viewer]) expect((await requestDraft(who, { ledger_id: l.id, ...LIST })).status).toBe(403);
    for (const who of [W.other, W.outsider]) {
      const r = await requestDraft(who, { ledger_id: l.id, ...LIST });
      expect(r.status).toBe(404);
      expect(Object.keys(await json(r)).sort()).toEqual(BARE);
    }
    expect((await requestDraft(W.admin, { ledger_id: randomUUID(), ...LIST })).status).toBe(404);
    const none = await requestDraft(W.admin, { ledger_id: bare.id, ...LIST });
    expect(none.status).toBe(409);
    expect(await codeOf(none)).toBe(REC_NO_STAGES);
    expect(await requestDraft(null, { ledger_id: l.id, ...LIST }).then((r) => r.status)).toBe(401);
    expect(await jobs()).toBe(before);
    for (const who of [W.mate, W.viewer, W.other, W.outsider, W.admin]) await unplug(who);
  });

  it("K2019-API-034 頼めない時：PC がつながっていない（無い・3 分静か）は 409 E-REC-030／同じ台帳の下書きを作っている途中は 409 E-REC-031。行は増えない", async () => {
    const l = await freshLedger("下書きの時");
    await unplug(W.editor);
    const no = await requestDraft(W.editor, { ledger_id: l.id, ...LIST });
    expect(no.status).toBe(409);
    expect(await codeOf(no)).toBe(REC_NO_PC);
    await pc(W.editor, { quiet: true });
    expect(await codeOf(await requestDraft(W.editor, { ledger_id: l.id, ...LIST }))).toBe(REC_NO_PC);
    expect(await tasks(l)).toBe(0);
    await pc(W.editor);
    expect((await requestDraft(W.editor, { ledger_id: l.id, ...LIST })).status).toBe(201);
    const again = await requestDraft(W.editor, { ledger_id: l.id, ...LIST });
    expect(again.status).toBe(409);
    expect(await codeOf(again)).toBe(REC_BUSY);
    expect(await tasks(l)).toBe(1);
    await unplug(W.editor);
  });
});

describe("K-2019 PC が自分のAI の答えを返す（submitLedgerAiResult）と、下書きを読む（getLedgerImportDraft）", () => {
  it("K2019-API-035 下書きが出来る：PC が答えを返すと 200 state ready。読むと found・rows 6 件・merged 2 組（titles は頼んだ時の 1 列目）・ai_note。仕事は done・証跡 1 つ", async () => {
    const l = await freshLedger("下書きの結果");
    const { draft, job, by } = await draftRunning(W.manager, l);
    const r = await submitResult(job, { result: AI_DRAFT }, by.headers);
    expect(r.status).toBe(200);
    expect(rowOf(await json(r))).toEqual({ state: "ready" });
    const d = await draftOf(await getDraft(W.manager, draft));
    expect(Object.keys(d).sort()).toEqual(DRAFT_KEYS);
    expect(d).toMatchObject({ id: draft, state: "ready", line_count: 8, found: [...AI_DRAFT.found], ai_note: AI_DRAFT.ai_note });
    expect(d["rows"]).toEqual(AI_DRAFT.rows.map((x) => ({ title: x.title, note: x.note, lines: [...x.lines] })));
    // 頼んだ時の字は、入口の表記ゆらぎの決まり（NFKC）で全角の括弧が半角になって置かれる
    expect(d["merged"]).toEqual([
      { into: "北浜ロジスティクス", lines: [3, 6], titles: ["北浜ロジスティクス", "(株)北浜ロジスティクス"] },
      { into: "大地フーズ", lines: [4, 8], titles: ["大地フーズ", "大地フーズ株式会社"] },
    ]);
    expect((await jobRow(job)).state_id).toBe("done");
    expect(await audits("ledger_records.ai_result", l.id)).toHaveLength(1);
    // まだ台帳には 1 件も入っていない（人が押すまで入らない）
    expect(rowsOf(await json(await listOf(W.manager, l)))).toHaveLength(0);
    await unplug(W.manager);
  });

  it("K2019-API-036 答えの誤り：行の数より大きい lines・同じ行を 2 回・title が空・rows が 0 件・知らない鍵・result も failed も無い・両方在る は 422 で下書きも仕事もそのまま／failed を返すと 200 state failed で rows は空", async () => {
    const l = await freshLedger("下書きの誤り");
    const { draft, job, by } = await draftRunning(W.manager, l);
    const one = AI_DRAFT.rows[0]!;
    const bad: unknown[] = [
      { result: { ...AI_DRAFT, rows: [{ ...one, lines: [9] }] } },
      { result: { ...AI_DRAFT, rows: [{ ...one, lines: [0] }] } },
      { result: { ...AI_DRAFT, rows: [one, { ...one, title: "別の名前" }] } },
      { result: { ...AI_DRAFT, rows: [{ ...one, title: "  " }] } },
      { result: { ...AI_DRAFT, rows: [{ ...one, title: "あ".repeat(201) }] } },
      { result: { ...AI_DRAFT, rows: [] } },
      { result: { ...AI_DRAFT, extra: 1 } },
      { result: { ...AI_DRAFT, ai_note: "あ".repeat(501) } },
      {},
      { result: AI_DRAFT, failed: "x" },
    ];
    for (const body of bad) {
      const r = await submitResult(job, body, by.headers);
      expect(r.status, JSON.stringify(body).slice(0, 80)).toBe(422);
    }
    expect((await taskOf(l, "import_draft")).state).toBe("pending");
    expect((await jobRow(job)).state_id).toBe("running");
    const failed = await submitResult(job, { failed: "no_json" }, by.headers);
    expect(failed.status).toBe(200);
    expect(rowOf(await json(failed))).toEqual({ state: "failed" });
    expect(await draftOf(await getDraft(W.manager, draft))).toMatchObject({ state: "failed", rows: [], merged: [], ai_note: "" });
    await unplug(W.manager);
  });

  it("K2019-API-037 結果の口の守り：仕事を取っていない別の PC・別の種類の仕事・終わった仕事にもう一度・無い id は 404（体は error と code だけ）で何も変わらない／人のセッションは 403・印なしは 401", async () => {
    const l = await freshLedger("下書きの守り");
    const { job, by } = await draftRunning(W.manager, l);
    const other = await pc(W.admin);
    const chat = (
      await f.admin.query<{ id: string }>(
        "insert into bridge_jobs (tenant_id, member_id, prompt, kind, state_id, started_at, taken_session_id, created_by) values ($1, $2, 'x', 'chat', 'running', now(), $3, $2) returning id",
        [W.tenantId, W.manager.id, by.sessionId],
      )
    ).rows[0]!.id;
    for (const [id, headers] of [
      [job, other.headers],
      [chat, by.headers],
      [randomUUID(), by.headers],
    ] as const) {
      const r = await submitResult(id, { result: AI_DRAFT }, headers);
      expect(r.status).toBe(404);
      expect(Object.keys(await json(r)).sort()).toEqual(BARE);
    }
    expect((await submitResult(job, { result: AI_DRAFT }, W.manager.auth)).status).toBe(403); // PC の口に人のセッション（K2017-API-042 と同じ）
    expect((await submitResult(job, { result: AI_DRAFT }, null)).status).toBe(401);
    expect((await taskOf(l, "import_draft")).state).toBe("pending");
    expect((await submitResult(job, { result: AI_DRAFT }, by.headers)).status).toBe(200);
    expect((await submitResult(job, { result: AI_DRAFT }, by.headers)).status).toBe(404);
    expect(await audits("ledger_records.ai_result", l.id)).toHaveLength(1);
    await unplug(W.manager);
    await unplug(W.admin);
  });

  it("K2019-API-038 終わらない仕事：積んだ仕事が止められる（cancelled）と下書きは failed／作っている途中のまま 11 分たつと、次の頼みで前の行は failed になり新しい行と仕事が 1 つずつ出来る", async () => {
    const l = await freshLedger("下書きの時間");
    const { draft, job } = await draftRunning(W.manager, l);
    await f.admin.query("update bridge_jobs set state_id = 'cancelled', finished_at = now() where id = $1", [job]);
    expect((await draftOf(await getDraft(W.manager, draft)))["state"]).toBe("failed");
    const second = await requestDraft(W.manager, { ledger_id: l.id, ...LIST });
    expect(second.status).toBe(201);
    const old = await taskOf(l, "import_draft");
    await age(old.id, 11);
    const third = await requestDraft(W.manager, { ledger_id: l.id, ...LIST });
    expect(third.status).toBe(201);
    expect(await num("select count(*) as n from ledger_ai_tasks where id = $1 and state = 'failed'", [old.id])).toBe(1);
    expect(await num("select count(*) as n from ledger_ai_tasks where definition_id = $1 and state = 'pending'", [l.id])).toBe(1);
    expect((await taskOf(l, "import_draft")).id).not.toBe(old.id);
    await unplug(W.manager);
  });

  it("K2019-API-039 下書きを読める人：頼んだ本人だけ。本人でない扱える人・別の会社・無い id は 404／:id が uuid でなければ 422", async () => {
    const l = await freshLedger("下書きを読む");
    const { draft } = await draftRunning(W.manager, l);
    expect((await getDraft(W.manager, draft)).status).toBe(200);
    for (const who of [W.admin, W.editor, W.outsider]) expect((await getDraft(who, draft)).status).toBe(404);
    expect((await getDraft(W.manager, randomUUID())).status).toBe(404);
    expect((await getDraft(W.manager, "x")).status).toBe(422);
    expect((await getDraft(null, draft)).status).toBe(401);
    await unplug(W.manager);
  });

  it("K2019-API-040 下書きから入れる：ready の下書きの id を付けて取り込むと 201 で下書きは used／同じ下書きでもう一度・pending の下書き・別の台帳の下書き・別の人の下書きは 409 E-REC-032 で 1 行も入らない", async () => {
    const l = await freshLedger("下書きから");
    const l2 = await freshLedger("別の台帳");
    const { draft, job, by } = await draftRunning(W.manager, l);
    const rows = AI_DRAFT.rows.map((x) => ({ title: x.title }));
    const early = await importRecords(W.manager, { ledger_id: l.id, rows, draft_id: draft });
    expect(early.status).toBe(409);
    expect(await codeOf(early)).toBe(REC_DRAFT_GONE);
    expect((await submitResult(job, { result: AI_DRAFT }, by.headers)).status).toBe(200);
    for (const [who, ledger] of [
      [W.manager, l2],
      [W.admin, l],
    ] as const) {
      const r = await importRecords(who, { ledger_id: ledger.id, rows, draft_id: draft });
      expect(r.status).toBe(409);
      expect(await codeOf(r)).toBe(REC_DRAFT_GONE);
    }
    const ok = await importRecords(W.manager, { ledger_id: l.id, rows, draft_id: draft });
    expect(ok.status).toBe(201);
    expect(rowOf(await json(ok))["count"]).toBe(6);
    expect((await draftOf(await getDraft(W.manager, draft)))["state"]).toBe("used");
    const twice = await importRecords(W.manager, { ledger_id: l.id, rows, draft_id: draft });
    expect(twice.status).toBe(409);
    expect(await codeOf(twice)).toBe(REC_DRAFT_GONE);
    expect(await num("select count(*) as n from ledger_records where definition_id = $1", [l.id])).toBe(6);
    expect(await num("select count(*) as n from ledger_records where definition_id = $1", [l2.id])).toBe(0);
    await unplug(W.manager);
  });
});

describe("K-2019 止まっている件の案（requestLedgerAdvice・resolveLedgerAdvice・本物の DB）", () => {
  it("K2019-API-041 案を頼んで出る：201 state pending・仕事 1 つ（指示文に止まっている件の題・段階・日数と同じグループの人の名前）。PC が案を返すと、一覧の meta.advice と 1 件の advice・log に出る", async () => {
    const l = await freshLedger("案");
    const stuck = await seedRecord(l, { title: "東和商事 業務システム", stage: "offer", owner: W.mate, daysInStage: 12 });
    await seedRecord(l, { title: "動いている件", stage: "offer", daysInStage: 1 });
    expect(metaOf(await json(await listOf(W.manager, l)))).toMatchObject({ advice: null, advice_state: "none" });
    const { task, job, by } = await adviceRunning(W.manager, l);
    const j = await jobRow(job);
    expect(j).toMatchObject({ kind: "ledger_ai", task });
    for (const word of ["東和商事 業務システム", "提案", "12", "田中 美咲"]) expect(j.prompt).toContain(word);
    expect(j.prompt).not.toContain("動いている件");
    expect(metaOf(await json(await listOf(W.manager, l)))).toMatchObject({ advice: null, advice_state: "pending" });
    const r = await submitResult(
      job,
      { result: { record_id: stuck, text: "佐藤さんに再提案を配りますか？", ask: "再提案を送ります", title: "再提案を送る", assignee_id: W.mate.id } },
      by.headers,
    );
    expect(r.status).toBe(200);
    expect(metaOf(await json(await listOf(W.manager, l)))).toMatchObject({
      advice: { id: task, record_id: stuck, text: "佐藤さんに再提案を配りますか？" },
      advice_state: "ready",
    });
    const d = rowOf(await json(await getRecord(W.manager, stuck)));
    expect(d["advice"]).toEqual({ id: task, text: "佐藤さんに再提案を配りますか？", ask: "再提案を送ります" });
    expect((d["log"] as J[]).at(-1)).toMatchObject({ kind: "advice", note: "再提案を送る" });
    // メンバー（担当）には案は出ない
    expect(rowOf(await json(await getRecord(W.mate, stuck)))["advice"]).toBeNull();
    await unplug(W.manager);
  });

  it("K2019-API-042 案を頼めない：メンバー・閲覧のみは 403／見えない人・別の会社は 404／止まっている件が無い台帳は 409 E-REC-033／PC がつながっていなければ E-REC-030／作っている途中・未決の案が在れば E-REC-031", async () => {
    const l = await freshLedger("案の守り");
    const calm = await freshLedger("止まっていない");
    await seedRecord(calm, { title: "動いている件", daysInStage: 6 });
    await seedRecord(calm, { title: "終わった件", stage: "won", daysInStage: 30 });
    const stuck = await seedRecord(l, { title: "止まっている件", owner: W.mate, daysInStage: 9 });
    for (const who of [W.mate, W.viewer, W.other, W.outsider, W.admin]) await pc(who);
    const before = await jobs();
    for (const who of [W.mate, W.viewer]) expect((await requestAdvice(who, { ledger_id: l.id })).status).toBe(403);
    for (const who of [W.other, W.outsider]) expect((await requestAdvice(who, { ledger_id: l.id })).status).toBe(404);
    expect(await codeOf(await requestAdvice(W.admin, { ledger_id: calm.id }))).toBe(REC_NO_STUCK);
    expect((await requestAdvice(W.admin, { ledger_id: l.id, extra: 1 })).status).toBe(422);
    await unplug(W.editor);
    const noPc = await requestAdvice(W.editor, { ledger_id: l.id });
    expect(noPc.status).toBe(409);
    expect(await codeOf(noPc)).toBe(REC_NO_PC);
    expect(await jobs()).toBe(before);
    expect((await requestAdvice(W.admin, { ledger_id: l.id })).status).toBe(201);
    expect(await codeOf(await requestAdvice(W.admin, { ledger_id: l.id }))).toBe(REC_BUSY);
    const t = await taskOf(l, "advice");
    const by = await pc(W.admin);
    await take(String(t.job_id), by);
    const done = await submitResult(String(t.job_id), { result: { record_id: stuck, text: "案", ask: "次", title: "題", assignee_id: W.mate.id } }, by.headers);
    expect(done.status).toBe(200);
    expect(await codeOf(await requestAdvice(W.admin, { ledger_id: l.id }))).toBe(REC_BUSY);
    expect(await jobs()).toBe(before + 1);
    for (const who of [W.mate, W.viewer, W.other, W.outsider, W.admin]) await unplug(who);
  });

  it("K2019-API-043 案の誤り：止まっていない件・別の台帳の件・担当にできない人（分身・別の会社の人）・text が空・ask が 201 字は 422 で、案は pending のまま・meta.advice は null", async () => {
    const l = await freshLedger("案の誤り");
    const stuck = await seedRecord(l, { title: "止まっている件", daysInStage: 8 });
    const calm = await seedRecord(l, { title: "動いている件", daysInStage: 0 });
    const far = await seedRecord(W.bills, { title: "別の台帳の件", daysInStage: 20 });
    const clone = await bot("clone", "佐藤のAI");
    const { job, by } = await adviceRunning(W.manager, l);
    const ok = { record_id: stuck, text: "案", ask: "次", title: "題", assignee_id: W.mate.id };
    for (const result of [
      { ...ok, record_id: calm },
      { ...ok, record_id: far },
      { ...ok, record_id: randomUUID() },
      { ...ok, assignee_id: clone },
      { ...ok, assignee_id: W.outsider.id },
      { ...ok, text: " " },
      { ...ok, ask: "あ".repeat(201) },
      { ...ok, title: "" },
      { ...ok, extra: 1 },
    ])
      expect((await submitResult(job, { result }, by.headers)).status, JSON.stringify(result).slice(0, 80)).toBe(422);
    expect((await taskOf(l, "advice")).state).toBe("pending");
    expect(metaOf(await json(await listOf(W.manager, l)))["advice"]).toBeNull();
    await unplug(W.manager);
  });

  it("K2019-API-044 案を片付ける：「配る」は案の担当・「私がやる」は本人を担当にしたチケットが 1 つ出来て、1 件の子チケットに付く。案は一覧から消え、証跡が 1 つ残る", async () => {
    for (const [action, owner] of [
      ["deal", W.mate],
      ["self", W.manager],
    ] as const) {
      const l = await freshLedger(`案を${action}`);
      const stuck = await seedRecord(l, { title: "止まっている件", owner: W.mate2, daysInStage: 10 });
      const advice = await adviceReady(W.manager, l, stuck, W.mate, "再提案を送る");
      const before = await ticketCount();
      const r = await resolveAdvice(W.manager, advice, { action });
      expect(r.status).toBe(200);
      const d = rowOf(await json(r));
      expect(d).toMatchObject({ id: advice, action, ticket: { title: "再提案を送る" } });
      const ticket = d["ticket"] as J;
      expect(Object.keys(ticket).sort()).toEqual(["id", "number", "title"]);
      expect(await ticketCount()).toBe(before + 1);
      expect(await ticketRow(String(ticket["id"]))).toMatchObject({ title: "再提案を送る", assignee: owner.id, scope: l.scope });
      const rec = rowOf(await json(await getRecord(W.manager, stuck)));
      expect(rec["advice"]).toBeNull();
      expect(rec["tickets"]).toEqual([expect.objectContaining({ ticket_id: ticket["id"], kind: "child", title: "再提案を送る", number: ticket["number"] })]);
      expect(metaOf(await json(await listOf(W.manager, l)))).toMatchObject({ advice: null, advice_state: "none" });
      expect((await audits("ledger_records.advice", stuck))[0]!.payload).toEqual({ action, ticket_id: ticket["id"] });
      expect((await taskOf(l, "advice")).state).toBe(action === "deal" ? "dealt" : "taken");
      await unplug(W.manager);
    }
  });

  it("K2019-API-045 片付けの揺れ：片付けた案をもう一度・同時に 2 本は 409 E-REC-034 でチケットは 1 つだけ／action が知らない値は 422／メンバーは 403・見えない人は 404", async () => {
    const l = await freshLedger("案の揺れ");
    const stuck = await seedRecord(l, { title: "止まっている件", owner: W.mate, daysInStage: 10 });
    const advice = await adviceReady(W.manager, l, stuck, W.mate);
    const before = await ticketCount();
    expect((await resolveAdvice(W.manager, advice, { action: "later" })).status).toBe(422);
    expect((await resolveAdvice(W.manager, advice, {})).status).toBe(422);
    expect((await resolveAdvice(W.mate, advice, { action: "deal" })).status).toBe(403);
    for (const who of [W.other, W.outsider]) expect((await resolveAdvice(who, advice, { action: "deal" })).status).toBe(404);
    expect((await resolveAdvice(W.manager, randomUUID(), { action: "deal" })).status).toBe(404);
    const both = await Promise.all([resolveAdvice(W.manager, advice, { action: "deal" }), resolveAdvice(W.admin, advice, { action: "self" })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await codeOf(both.find((r) => r.status === 409)!)).toBe(REC_ADVICE_GONE);
    const again = await resolveAdvice(W.manager, advice, { action: "deal" });
    expect(again.status).toBe(409);
    expect(await codeOf(again)).toBe(REC_ADVICE_GONE);
    expect(await ticketCount()).toBe(before + 1);
    await unplug(W.manager);
  });

  it("K2019-API-046 古くなった案：案の出た件の段階を動かす・担当を変える・消すと、案は一覧と 1 件から消え、片付けると 409 E-REC-034・次の案を頼める", async () => {
    const acts: ((id: string, l: Ledger) => Promise<Response>)[] = [
      (id, l) => moveRecord(W.manager, id, { version: 1, stage_id: l.stage.talk }),
      (id) => patchRecord(W.manager, id, { version: 1, owner_id: W.mate2.id }),
      (id) => deleteRecord(W.manager, id),
    ];
    for (const [i, act] of acts.entries()) {
      const l = await freshLedger(`古い案 ${i}`);
      const stuck = await seedRecord(l, { title: "止まっている件", owner: W.mate, daysInStage: 10 });
      await seedRecord(l, { title: "もう 1 つの止まっている件", owner: W.mate, daysInStage: 15 });
      const advice = await adviceReady(W.manager, l, stuck, W.mate);
      const moved = await act(stuck, l);
      expect(moved.status).toBe(200);
      expect(metaOf(await json(await listOf(W.manager, l)))).toMatchObject({ advice: null, advice_state: "none" });
      if (i < 2) expect(rowOf(await json(await getRecord(W.manager, stuck)))["advice"]).toBeNull();
      const gone = await resolveAdvice(W.manager, advice, { action: "deal" });
      expect(gone.status).toBe(409);
      expect(await codeOf(gone)).toBe(REC_ADVICE_GONE);
      expect((await requestAdvice(W.manager, { ledger_id: l.id })).status).toBe(201);
      await unplug(W.manager);
    }
  });

  it("K2019-API-047 失敗：下書きを頼む・結果を返す・案を片付ける時に証跡を書く所で落ちると 503 E-PAGE-003 で、ledger_ai_tasks・bridge_jobs・tickets は前のまま", async () => {
    const l = await freshLedger("AI の失敗");
    const stuck = await seedRecord(l, { title: "止まっている件", owner: W.mate, daysInStage: 10 });
    await pc(W.manager);
    let fix = await breakAudit(W.tenantId, "ledger_records.import_draft");
    try {
      const r = await requestDraft(W.manager, { ledger_id: l.id, ...LIST });
      expect(r.status).toBe(503);
      expect(await codeOf(r)).toBe("E-PAGE-003");
      expect(await tasks(l)).toBe(0);
    } finally {
      await fix();
    }
    await unplug(W.manager);
    const { job, by } = await adviceRunning(W.manager, l);
    const result = { record_id: stuck, text: "案", ask: "次", title: "題", assignee_id: W.mate.id };
    fix = await breakAudit(W.tenantId, "ledger_records.ai_result");
    try {
      expect((await submitResult(job, { result }, by.headers)).status).toBe(503);
      expect((await taskOf(l, "advice")).state).toBe("pending");
      expect((await jobRow(job)).state_id).toBe("running");
    } finally {
      await fix();
    }
    expect((await submitResult(job, { result }, by.headers)).status).toBe(200);
    const advice = (await taskOf(l, "advice")).id;
    const before = await ticketCount();
    fix = await breakAudit(W.tenantId, "ledger_records.advice");
    try {
      expect((await resolveAdvice(W.manager, advice, { action: "deal" })).status).toBe(503);
      expect(await ticketCount()).toBe(before);
      expect((await taskOf(l, "advice")).state).toBe("ready");
    } finally {
      await fix();
    }
    await unplug(W.manager);
  });
});
