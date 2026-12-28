// K-2018「台帳の形（段階・項目）を読む・台帳を足す・形を保存する」の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K2018-API-… / K2018-DB-…）は 11_tickets/K-2018.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
// 口の形と土台は ledger-def.harness.ts。見え方・要約・役の印・頼む・埋める・上限の表・種類の表は ledger-def-more.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DEF_KEYS,
  FIELD_KEYS,
  NOWHERE,
  STAGE_KEYS,
  asInput,
  startKit,
  type FieldOut,
  type Kit,
  type Person,
  type StageOut,
} from "./ledger-def.harness.js";
import { isFlat, type Json, type World } from "./settings.harness.js";

let k: Kit;
let A: World;
let B: World;
/** 会社 A のグループ（営業・経理）と、営業にだけ居る人 */
let sales: string;
let acct: string;
let salesOnly: Person;
const limitsOf = async (who: Person): Promise<Record<string, number>> =>
  ((await k.board(who)).meta["limits"] ?? {}) as Record<string, number>;
const keyOfField = (id: string): Promise<string> =>
  k.s.f.admin.query<{ key: string }>("select key from ledger_fields where id = $1", [id]).then((r) => r.rows[0]!.key);

beforeAll(async () => {
  k = await startKit();
  A = await k.world("台帳の形 A");
  B = await k.world("台帳の形 B");
  sales = await k.group(A, "営業", "blue");
  acct = await k.group(A, "経理", "amber");
  salesOnly = await k.s.f.person(A.tenantId, sales, { name: "営業だけの人", ticketAbility: "edit" });
}, 60_000);
afterAll(async () => {
  await k.s.close();
});

describe("台帳の形を読む", () => {
  it("K2018-API-001 読む：鍵ちょうど 12（段階 5・項目 8）・group は { id, name, color }・会社の全部の台帳は group null・count は消していない 1 件の数・段階と項目は position の順（1 から）・選び肢を持つ種類だけ options・layouts は board と list・list_columns と summary と fills は空の並び・別の会社と消した台帳は出ない", async () => {
    const d = await k.deals(A, sales);
    const wide = await k.defOf(await k.add(A, { name: "問い合わせ", scope_id: null }));
    const other = await k.deals(B, null);
    const gone = await k.defOf(await k.add(A, { name: "消す台帳", scope_id: sales }));
    await k.s.f.admin.query("update ledger_definitions set deleted_at = now() where id = $1", [gone.id]);
    await k.record(A, d, d.stages[0]!.id, {});
    await k.record(A, d, d.stages[1]!.id, {});
    await k.s.f.admin.query("update ledger_records set deleted_at = now() where id = $1", [
      await k.record(A, d, null, {}),
    ]);
    const { defs, meta } = await k.board(A.admin);
    expect(meta["can_manage"]).toBe(true);
    const got = defs.find((x) => x.id === d.id)!;
    expect(Object.keys(got).sort()).toEqual(DEF_KEYS);
    expect(got.stages.every((x) => Object.keys(x).sort().join() === STAGE_KEYS.join())).toBe(true);
    expect(got.fields.every((x) => Object.keys(x).sort().join() === FIELD_KEYS.join())).toBe(true);
    expect(got).toMatchObject({ name: "案件", version: 1, count: 2, can_edit: true });
    expect(got.group).toEqual({ id: sales, name: "営業", color: "blue" });
    expect(got.stages.map((x) => [x.name, x.color_key, x.done, x.position])).toEqual([
      ["問い合わせ", "gray", false, 1],
      ["提案", "blue", false, 2],
      ["受注", "green", true, 3],
    ]);
    expect(got.fields.map((x) => [x.name, x.type, x.required, x.options, x.role, x.position])).toEqual([
      ["案件名", "text", true, null, null, 1],
      ["金額", "money", true, null, null, 2],
      ["出どころ", "select", false, ["紹介", "問い合わせ", "既存のお客様"], null, 3],
    ]);
    expect([got.layouts, got.list_columns, got.summary, got.fills]).toEqual([["board", "list"], [], [], []]);
    expect(defs.find((x) => x.id === wide.id)!.group).toBeNull();
    expect(defs.some((x) => x.id === other.id || x.id === gone.id)).toBe(false);
  });

  it("K2018-API-002 0 個の会社：200・data は空の並び・書ける人は meta.can_manage true・権限の無い人は false", async () => {
    const w = await k.world("台帳の形 0 個");
    const r = await k.read(w.admin);
    expect(r.status).toBe(200);
    const b = await k.s.json(r);
    expect(b.data).toEqual([]);
    expect((b["meta"] as Json)["can_manage"]).toBe(true);
    expect((await k.board(w.member)).meta["can_manage"]).toBe(false);
  });

  it("K2018-API-003 見える範囲：営業だけの人には、経理の台帳は出ない・営業の台帳と会社の全部の台帳は出る・書けない台帳は can_edit false。ログインなしは 401", async () => {
    const w = await k.world("台帳の形 範囲");
    const g1 = await k.group(w, "営業", "blue");
    const g2 = await k.group(w, "経理", "amber");
    const p = await k.s.f.person(w.tenantId, g1, { name: "営業の人", ticketAbility: "edit" });
    const mine = await k.deals(w, g1);
    const theirs = await k.deals(w, g2, "請求");
    const wide = await k.deals(w, null, "問い合わせ");
    const { defs, meta } = await k.board(p);
    expect(defs.map((x) => x.id).sort()).toEqual([mine.id, wide.id].sort());
    expect(defs.some((x) => x.id === theirs.id)).toBe(false);
    expect(defs.every((x) => x.can_edit === false)).toBe(true);
    expect(meta["can_manage"]).toBe(false);
    expect((await k.read(null)).status).toBe(401);
  });

  it("K2018-API-016 自分のAI の道具 app.agent_ledger_set で置いた台帳：読む口の stages（色 gray）と fields（種類 text）に字の並びの順で出る。同じ名前でもう一度置くと例外にならず、台帳は 1 つのまま段階が入れ替わる（done は updated）", async () => {
    const w = await k.world("台帳の形 AI の道具");
    const put = (stages: string[]) =>
      k.s.f.admin
        .query<{ v: { id: string; done: string } }>(
          "select app.agent_ledger_set($1, null, 'AI が置いた台帳', $2::jsonb, $3::jsonb) as v",
          [w.admin.id, JSON.stringify(stages), JSON.stringify(["案件名", "金額"])],
        )
        .then((r) => r.rows[0]!.v);
    const first = await put(["問い合わせ", "受注"]);
    expect(first.done).toBe("created");
    const got = (await k.find(w.admin, first.id))!;
    expect(got.stages.map((x) => [x.name, x.color_key, x.position])).toEqual([
      ["問い合わせ", "gray", 1],
      ["受注", "gray", 2],
    ]);
    expect(got.fields.map((x) => [x.name, x.type])).toEqual([
      ["案件名", "text"],
      ["金額", "text"],
    ]);
    const again = await put(["相談", "提案", "受注"]);
    expect([again.id, again.done]).toEqual([first.id, "updated"]);
    const { defs } = await k.board(w.admin);
    expect(defs.filter((x) => x.name === "AI が置いた台帳").length).toBe(1);
    expect(defs.find((x) => x.id === first.id)!.stages.map((x) => x.name)).toEqual(["相談", "提案", "受注"]);
  });
});

describe("台帳を足す", () => {
  it("K2018-API-004 足す：201・鍵ちょうど 12・stages と fields を渡さなければ空の並び・layouts は board と list・version 1・count 0・証跡 ledger_def.create が 1 つ・読み直すと出る", async () => {
    const r = await k.add(A, { name: "制作の進み", scope_id: acct });
    expect(r.status).toBe(201);
    const d = await k.defOf(r);
    expect(Object.keys(d).sort()).toEqual(DEF_KEYS);
    expect(d).toMatchObject({ name: "制作の進み", version: 1, count: 0, can_edit: true, stages: [], fields: [] });
    expect(d.layouts).toEqual(["board", "list"]);
    expect(await k.audits(A, "ledger_def.create", d.id)).toBe(1);
    expect((await k.find(A.admin, d.id))?.name).toBe("制作の進み");
  });

  it("K2018-API-005 グループ：scope_id が null か無ければ会社の全部（DB の scope_id は会社の根・group は null）・グループの id なら group にその名前と色。無い scope・別の会社の scope は 404 で台帳は増えない", async () => {
    const w = await k.world("台帳の形 グループ");
    const g = await k.group(w, "受託開発", "teal");
    const wide = await k.defOf(await k.add(w, { name: "問い合わせ" }));
    expect(wide.group).toBeNull();
    expect(await k.s.one("select scope_id as id from ledger_definitions where id = $1", [wide.id])).toBe(w.rootScope);
    expect((await k.defOf(await k.add(w, { name: "制作の進み", scope_id: g }))).group).toEqual({
      id: g,
      name: "受託開発",
      color: "teal",
    });
    for (const scope of [NOWHERE, sales]) {
      const r = await k.add(w, { name: "置けない台帳", scope_id: scope });
      expect(r.status, scope).toBe(404);
      expect(isFlat(await k.s.json(r))).toBe(true);
    }
    expect((await k.board(w.admin)).defs.length).toBe(2);
  });

  it("K2018-API-006 名前の形：前後の空白（全角・タブ）は落とす・上限（meta.limits.name_chars）ちょうどの字数は通る・NFD の「が」は NFC で答える・空・空白だけ・上限＋1 字・NUL は 422（欄 name）で台帳は増えない", async () => {
    const w = await k.world("台帳の形 名前");
    const max = (await limitsOf(w.admin))["name_chars"]!;
    expect(max).toBeGreaterThan(0);
    expect((await k.defOf(await k.add(w, { name: "　\t案件　" }))).name).toBe("案件");
    expect((await k.add(w, { name: "字".repeat(max) })).status).toBe(201);
    expect((await k.defOf(await k.add(w, { name: "がいこく" }))).name).toBe("がいこく");
    for (const name of ["", "　 \t", "字".repeat(max + 1), "あ\u0000い"]) {
      const r = await k.add(w, { name });
      expect(r.status, JSON.stringify(name)).toBe(422);
      expect(JSON.stringify((await k.s.json(r)).details)).toContain("name");
    }
    expect((await k.board(w.admin)).defs.length).toBe(3);
  });

  it("K2018-API-007 同じ名前：同じグループに同じ名前（前後の空白を落とした後・NFD で渡しても）は 409 E-LDG-001 で増えない・別のグループなら 201・消した台帳と同じ名前は 201", async () => {
    const w = await k.world("台帳の形 同名");
    const g1 = await k.group(w, "営業", "blue");
    const g2 = await k.group(w, "経理", "amber");
    const first = await k.defOf(await k.add(w, { name: "がいこくの案件", scope_id: g1 }));
    for (const name of [" がいこくの案件 ", "がいこくの案件"]) {
      const dup = await k.add(w, { name, scope_id: g1 });
      expect([dup.status, await k.codeOf(dup)], JSON.stringify(name)).toEqual([409, "E-LDG-001"]);
    }
    expect((await k.add(w, { name: "がいこくの案件", scope_id: g2 })).status).toBe(201);
    await k.s.f.admin.query("update ledger_definitions set deleted_at = now() where id = $1", [first.id]);
    expect((await k.add(w, { name: "がいこくの案件", scope_id: g1 })).status).toBe(201);
    expect((await k.board(w.admin)).defs.length).toBe(2);
  });

  it("K2018-API-008 台帳の数の上限：会社の行で 3 にした会社は meta.limits.ledgers が 3・4 個目は 409 E-LDG-003（details は limit ledgers・max 3）で増えない。1 つ消すと足せる。ほかの会社の上限は全体の既定のまま", async () => {
    const w = await k.world("台帳の形 上限");
    const base = (await limitsOf(A.admin))["ledgers"]!;
    await k.limit(w, "ledgers", 3);
    expect((await limitsOf(w.admin))["ledgers"]).toBe(3);
    expect((await limitsOf(A.admin))["ledgers"]).toBe(base);
    for (const name of ["台帳 1", "台帳 2", "台帳 3"]) expect((await k.add(w, { name })).status, name).toBe(201);
    const over = await k.add(w, { name: "4 個目" });
    const body = await k.s.json(over);
    expect([over.status, body["code"]]).toEqual([409, "E-LDG-003"]);
    expect(body.details).toMatchObject({ limit: "ledgers", max: 3 });
    expect((await k.board(w.admin)).defs.length).toBe(3);
    await k.s.f.admin.query("update ledger_definitions set deleted_at = now() where tenant_id = $1 and name = '台帳 1'", [
      w.tenantId,
    ]);
    expect((await k.add(w, { name: "4 個目" })).status).toBe(201);
  });
});

describe("形を保存する", () => {
  it("K2018-API-009 段階：1 回の保存で、名前と色を直す・並べ替える・足す・消す。答えは渡した順（position 1 から）・直した行の id は同じ・version は 2・消した段階に在った 1 件は stage_id が null（未設定）で残る・count は同じ・証跡 ledger_def.update が 1 つ・読み直しても同じ", async () => {
    const w = await k.world("台帳の形 段階");
    const d = await k.deals(w, null);
    const [ask, offer, won] = d.stages as [StageOut, StageOut, StageOut];
    const inOffer = await k.record(w, d, offer.id, {});
    const inWon = await k.record(w, d, won.id, {});
    const r = await k.save(w, d.id, {
      ...asInput(d),
      stages: [
        { id: won.id, name: "受注", color_key: "green", done: true },
        { name: "失注", color_key: "red", done: true },
        { id: ask.id, name: "相談", color_key: "amber" },
      ],
    });
    expect(r.status).toBe(200);
    const after = await k.defOf(r);
    expect(after.version).toBe(2);
    expect(after.count).toBe(2);
    expect(after.stages.map((x) => [x.name, x.color_key, x.done, x.position])).toEqual([
      ["受注", "green", true, 1],
      ["失注", "red", true, 2],
      ["相談", "amber", false, 3],
    ]);
    expect([after.stages[0]!.id, after.stages[2]!.id]).toEqual([won.id, ask.id]);
    expect(after.stages[1]!.id).not.toBe(offer.id);
    expect(await k.s.n("select count(*) as n from ledger_records where id = $1 and stage_id is null", [inOffer])).toBe(1);
    expect(await k.s.one("select stage_id as id from ledger_records where id = $1", [inWon])).toBe(won.id);
    expect(await k.audits(w, "ledger_def.update", d.id)).toBe(1);
    expect((await k.find(w.admin, d.id))?.stages.map((x) => x.id)).toEqual(after.stages.map((x) => x.id));
  });

  it("K2018-API-010 項目：消した項目の値は 1 件の data から消える・残した項目の値は残る・足した項目は最後に入る・名前と必須と選び肢を直せる・name を渡すと台帳の名前が変わる・残した項目の key は変わらない", async () => {
    const w = await k.world("台帳の形 項目");
    const d = await k.deals(w, null);
    const [title, amount, source] = d.fields as [FieldOut, FieldOut, FieldOut];
    expect(title.key).toBe(await keyOfField(title.id));
    const rec = await k.record(w, d, null, { [title.key]: "A 社 保守", [amount.key]: 120000 });
    const r = await k.save(w, d.id, {
      ...asInput(d),
      name: "商談",
      fields: [
        { id: title.id, name: "件名", type: "text", required: false },
        { id: source.id, name: "出どころ", type: "select", options: ["紹介", "広告"] },
        { name: "確度", type: "percent" },
      ],
    });
    expect(r.status).toBe(200);
    const after = await k.defOf(r);
    expect(after.name).toBe("商談");
    expect(after.fields.map((x) => [x.name, x.type, x.required, x.options, x.position])).toEqual([
      ["件名", "text", false, null, 1],
      ["出どころ", "select", false, ["紹介", "広告"], 2],
      ["確度", "percent", false, null, 3],
    ]);
    expect([after.fields[0]!.key, after.fields[1]!.key]).toEqual([title.key, source.key]);
    expect(await k.dataOf(rec)).toEqual({ [title.key]: "A 社 保守" });
    expect(
      await k.s.n("select count(*) as n from ledger_fields where id = $1 and deleted_at is not null", [amount.id]),
    ).toBe(1);
  });

  it("K2018-API-011 版：前の version で保存すると 409 E-LDG-002 で形も version も変わらない。同じ version から 2 本同時に保存すると、片方が 200・もう片方が 409 E-LDG-002・version は 1 つだけ上がる", async () => {
    const w = await k.world("台帳の形 版");
    const d = await k.deals(w, null);
    const body = asInput(d);
    expect((await k.save(w, d.id, { ...body, stages: body.stages.slice(0, 2) })).status).toBe(200);
    const stale = await k.save(w, d.id, { ...body, stages: body.stages.slice(0, 1) });
    expect([stale.status, await k.codeOf(stale)]).toEqual([409, "E-LDG-002"]);
    const now = (await k.find(w.admin, d.id))!;
    expect([now.version, now.stages.length]).toEqual([2, 2]);
    const next = asInput(now);
    const both = await Promise.all([
      k.save(w, d.id, { ...next, name: "先の人" }),
      k.save(w, d.id, { ...next, name: "後の人" }),
    ]);
    expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(await k.codeOf(both.find((x) => x.status === 409)!)).toBe("E-LDG-002");
    expect((await k.find(w.admin, d.id))!.version).toBe(3);
  });

  it("K2018-API-012 入力：version が無い・整数でない／stages か fields が無い・並びでない／段階の名前が空・上限＋1 字・同じ名前が 2 つ／知らない色／知らない種類／選び肢の要る種類に options が無い・0 個／選び肢を持たない種類に options／この台帳に無い段階の id（欄 stages）・項目の id（欄 fields）／今ある項目の type を変える／layouts が空・知らない見え方・同じ物が 2 つ／list_columns に無い項目の id／layouts に list が無いのに list_columns／summary の calc が知らない・sum に金額でない項目・無い段階の id／知らない欄／:id が uuid でない は 422 で、形も version も変わらない", async () => {
    const w = await k.world("台帳の形 入力");
    const d = await k.deals(w, null);
    const ok = asInput(d);
    const max = (await limitsOf(w.admin))["name_chars"]!;
    const [title, amount] = d.fields as [FieldOut, FieldOut];
    const part = { label: "合計", calc: "sum", field_id: amount.id, stage_ids: [], month_field_id: null };
    const bad: [string, unknown, string][] = [
      ["version が無い", { stages: ok.stages, fields: ok.fields }, "version"],
      ["version が整数でない", { ...ok, version: "1" }, "version"],
      ["stages が無い", { version: ok.version, fields: ok.fields }, "stages"],
      ["fields が並びでない", { ...ok, fields: {} }, "fields"],
      ["段階の名前が空", { ...ok, stages: [{ name: "　", color_key: "gray" }] }, "stages"],
      ["段階の名前が上限＋1 字", { ...ok, stages: [{ name: "字".repeat(max + 1), color_key: "gray" }] }, "stages"],
      [
        "同じ名前の段階",
        { ...ok, stages: [{ name: "段 1", color_key: "gray" }, { name: " 段 1", color_key: "blue" }] },
        "stages",
      ],
      ["知らない色", { ...ok, stages: [{ name: "段", color_key: "rainbow" }] }, "stages"],
      ["知らない種類", { ...ok, fields: [{ name: "項目", type: "formula" }] }, "fields"],
      [
        "同じ名前の項目",
        { ...ok, fields: [{ name: "項目 1", type: "text" }, { name: "項目 1", type: "date" }] },
        "fields",
      ],
      ["選び肢の要る種類に options が無い", { ...ok, fields: [{ name: "出どころ", type: "select" }] }, "fields"],
      ["options が 0 個", { ...ok, fields: [{ name: "出どころ", type: "select", options: [] }] }, "fields"],
      ["選び肢を持たない種類に options", { ...ok, fields: [{ name: "金額", type: "money", options: ["a"] }] }, "fields"],
      ["この台帳に無い段階の id", { ...ok, stages: [{ id: NOWHERE, name: "段", color_key: "gray" }] }, "stages"],
      ["この台帳に無い項目の id", { ...ok, fields: [{ id: NOWHERE, name: "項目", type: "text" }] }, "fields"],
      [
        "今ある項目の type を変える",
        { ...ok, fields: [{ id: title.id, name: "案件名", type: "date" }, ...ok.fields.slice(1)] },
        "fields",
      ],
      ["layouts が空", { ...ok, layouts: [] }, "layouts"],
      ["知らない見え方", { ...ok, layouts: ["gantt"] }, "layouts"],
      ["同じ見え方が 2 つ", { ...ok, layouts: ["list", "list"] }, "layouts"],
      ["list_columns に無い項目の id", { ...ok, list_columns: [NOWHERE] }, "list_columns"],
      ["list が無いのに list_columns", { ...ok, layouts: ["board"], list_columns: [title.id] }, "list_columns"],
      ["summary の calc が知らない", { ...ok, summary: [{ ...part, calc: "avg" }] }, "summary"],
      ["sum に金額でない項目", { ...ok, summary: [{ ...part, field_id: title.id }] }, "summary"],
      ["summary に無い段階の id", { ...ok, summary: [{ ...part, stage_ids: [NOWHERE] }] }, "summary"],
      ["知らない欄", { ...ok, color: "blue" }, "color"],
    ];
    for (const [label, body, field] of bad) {
      const r = await k.save(w, d.id, body);
      expect(r.status, label).toBe(422);
      expect(JSON.stringify((await k.s.json(r)).details), label).toContain(field);
    }
    expect((await k.save(w, "not-a-uuid", ok)).status).toBe(422);
    const same = (await k.find(w.admin, d.id))!;
    expect([same.version, same.stages.length, same.fields.length]).toEqual([1, 3, 3]);
  });

  it("K2018-API-013 権限と対象：権限の無い人は足す・保存とも 403／ログインなしは 401／見えないグループの台帳・別の会社の台帳・消した台帳・無い id の保存は 404（欄も details も付けない）／営業だけの人が会社の全部の台帳を保存すると 403（読むと出る台帳）。どれも形・version・証跡は変わらない", async () => {
    const d = await k.deals(A, acct, "権限の台帳");
    const wide = await k.deals(A, null, "権限の会社の全部");
    const body = { ...asInput(d), name: "変えた名前" };
    const gone = await k.defOf(await k.add(A, { name: "消した台帳", scope_id: acct }));
    await k.s.f.admin.query("update ledger_definitions set deleted_at = now() where id = $1", [gone.id]);
    expect((await k.add(A, { name: "権限なしで足す" }, A.member)).status).toBe(403);
    expect((await k.save(A, d.id, body, A.member)).status).toBe(403);
    expect((await k.add(A, { name: "ログインなしで足す" }, null)).status).toBe(401);
    expect((await k.save(A, d.id, body, null)).status).toBe(401);
    const hidden: [string, Response][] = [
      ["見えないグループ", await k.save(A, d.id, body, salesOnly)],
      ["別の会社", await k.save(B, d.id, body)],
      ["消した台帳", await k.save(A, gone.id, { version: 1, stages: [], fields: [] })],
      ["無い id", await k.save(A, NOWHERE, body)],
    ];
    for (const [label, r] of hidden) {
      expect(r.status, label).toBe(404);
      expect(isFlat(await k.s.json(r)), label).toBe(true);
    }
    expect((await k.find(salesOnly, wide.id))?.can_edit).toBe(false);
    expect((await k.save(A, wide.id, { ...asInput(wide), name: "営業が変えた" }, salesOnly)).status).toBe(403);
    expect(await k.find(A.admin, wide.id)).toMatchObject({ name: "権限の会社の全部", version: 1 });
    expect(await k.find(A.admin, d.id)).toMatchObject({ name: "権限の台帳", version: 1 });
    expect(await k.audits(A, "ledger_def.update", d.id)).toBe(0);
  });

  it("K2018-API-014 失敗：段階の表に書けない時、保存は 503 E-PAGE-003 で、名前・段階・項目・version・証跡は前のまま（1 つの取引）。直ると同じ体で 200", async () => {
    const w = await k.world("台帳の形 失敗");
    const d = await k.deals(w, null);
    const body = { ...asInput(d), name: "途中で落ちる", stages: [{ name: "新しい段", color_key: "teal" }], fields: [] };
    const mend = await k.s.breakWrites("ledger_stages");
    try {
      const r = await k.save(w, d.id, body);
      expect([r.status, await k.codeOf(r)]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await mend();
    }
    const same = (await k.find(w.admin, d.id))!;
    expect([same.name, same.version, same.stages.length, same.fields.length]).toEqual(["案件", 1, 3, 3]);
    expect(await k.audits(w, "ledger_def.update", d.id)).toBe(0);
    expect((await k.save(w, d.id, body)).status).toBe(200);
  });
});

describe("DB の決まり", () => {
  it("K2018-DB-001 列と制約：ledger_stages.color_key は色の表に無い色を弾く・ledger_fields.data_type_id は種類の表に無い種類を弾く・同じ会社の同じ scope に同じ名前の消していない台帳は 2 つ置けない（消した物とは重なってよい）", async () => {
    const d = await k.deals(A, acct, "DB の台帳");
    const raw = (sql: string, p: unknown[]) => k.s.f.admin.query(sql, p);
    await expect(
      raw(
        "insert into ledger_stages (tenant_id, definition_id, key, label, color_key) values ($1, $2, 'x1', '虹', 'rainbow')",
        [A.tenantId, d.id],
      ),
    ).rejects.toThrow();
    await expect(
      raw(
        "insert into ledger_fields (tenant_id, definition_id, key, label, data_type_id) values ($1, $2, 'x2', '式', 'formula')",
        [A.tenantId, d.id],
      ),
    ).rejects.toThrow();
    await expect(
      raw("insert into ledger_definitions (tenant_id, scope_id, name) values ($1, $2, 'DB の台帳')", [A.tenantId, acct]),
    ).rejects.toThrow();
    await raw("update ledger_definitions set deleted_at = now() where id = $1", [d.id]);
    await expect(
      raw("insert into ledger_definitions (tenant_id, scope_id, name) values ($1, $2, 'DB の台帳')", [A.tenantId, acct]),
    ).resolves.toBeDefined();
  });

  it("K2018-DB-002 会社の境：アプリの役（RLS が効く接続）で別の会社として呼ぶと、app.ledger_def_board() は会社 A の台帳を 1 つも返さず、app.ledger_def_save は not_found を返して行を変えない", async () => {
    const d = await k.deals(A, acct, "境の台帳");
    const { withTenant } = await import("@kaname/db/context");
    const ctx = { tenantId: B.tenantId, userId: B.admin.id, role: "member" as const, stepUpAt: null };
    const got = await withTenant(k.s.f.pool, ctx, async (cl) => {
      const b = (
        await cl.query<{ v: { data: { ledgers: { id: string }[] } } }>("select app.ledger_def_board() as v")
      ).rows[0]!.v;
      const sv = (
        await cl.query<{ v: { error?: string } }>(
          `select app.ledger_def_save($1, 1, '{"name":"乗っ取り","stages":[],"fields":[]}'::jsonb) as v`,
          [d.id],
        )
      ).rows[0]!.v;
      return { ids: b.data.ledgers.map((x) => x.id), error: sv.error };
    });
    expect(got.ids).not.toContain(d.id);
    expect(got.error).toBe("not_found");
    expect(await k.find(A.admin, d.id)).toMatchObject({ name: "境の台帳", version: 1 });
  });
});
