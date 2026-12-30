// K-2064 台帳の 1 件を足す・直接編集の小窓の、確かめと送る体（features/V2/records/record-form-shape.ts）の単体の試験。ブラウザ・口は使わない。
//   行 ID（K2064-UT-…）は 11_tickets/K-2064.md の行の表に 1 対 1 で結ぶ
import { describe, expect, it } from "vitest";
import {
  checkForm,
  createBody,
  errorsFromApi,
  updateBody,
  type FormField,
  type FormSpec,
  type FormValues,
} from "../features/V2/records/record-form-shape";

const field = (id: string, type: string, o: Partial<FormField> = {}): FormField => ({
  id,
  name: id,
  type,
  required: false,
  options: null,
  column: null,
  ...o,
});
const SPEC: FormSpec = {
  titleLabel: "名前",
  stages: [{ id: "s1", name: "リード", color: "gray" }],
  fields: [
    field("顧客", "text", { required: true }),
    field("金額", "money", { column: "amount" }),
    field("差額", "money"),
    field("確度", "percent"),
    field("区分", "select", { options: ["A", "B"] }),
    field("メモ", "select"),
    field("担当", "member", { column: "owner" }),
    field("リンク", "link"),
  ],
};
const values = (fields: Record<string, string> = {}, o: Partial<FormValues> = {}): FormValues => ({
  title: "題",
  stage: "s1",
  body: "",
  fields: { 顧客: "x", ...fields },
  ...o,
});
const badKeys = (v: FormValues, before?: FormValues): string[] => Object.keys(checkForm(SPEC, v, before)).sort();

describe("K-2064 1 件の小窓の確かめと送る体", () => {
  it("K2064-UT-010 値の境：金額は 0 以上 12 桁まで・金額の種類は負も可・割合は 0〜100・選択は選び肢の中・リンクは http(s)", () => {
    const ok = { 金額: "999999999999", 差額: "-5", 確度: "100", 区分: "A", メモ: "自由", リンク: "http://a" };
    expect(badKeys(values(ok))).toEqual([]);
    expect(badKeys(values({ 金額: "-1" }))).toEqual(["金額"]);
    expect(badKeys(values({ 金額: "1000000000000" }))).toEqual(["金額"]);
    expect(badKeys(values({ 差額: "1.5" }))).toEqual(["差額"]);
    expect(badKeys(values({ 確度: "100.1" }))).toEqual(["確度"]);
    expect(badKeys(values({ 区分: "C" }))).toEqual(["区分"]);
    expect(badKeys(values({ メモ: "あ".repeat(201) }))).toEqual(["メモ"]);
    expect(badKeys(values({ リンク: "javascript:alert(1)" }))).toEqual(["リンク"]);
    expect(badKeys(values({}, { title: "あ".repeat(201) }))).toEqual(["title"]);
    expect(badKeys(values({}, { stage: "" }))).toEqual(["stage"]);
  });
  it("K2064-UT-011 必須：足す時は空を断る。直す時は在った値を空にした時だけ断り、もとから空なら断らない", () => {
    expect(badKeys(values({ 顧客: " " }))).toEqual(["顧客"]);
    expect(badKeys(values({ 顧客: "" }), values({ 顧客: "x" }))).toEqual(["顧客"]);
    expect(badKeys(values({ 顧客: "" }), values({ 顧客: "" }))).toEqual([]);
  });
  it("K2064-UT-012 足す体：全角と桁区切りを直した数・列に結ぶ項目は data に入れない・空は送らない", () => {
    expect(createBody("L", SPEC, values({ 金額: "１，２００円", 担当: "m1", 確度: "", 差額: "-3" }))).toEqual({
      ledger_id: "L",
      title: "題",
      stage_id: "s1",
      owner_id: "m1",
      amount: 1200,
      data: { 顧客: "x", 差額: -3 },
    });
  });
  it("K2064-UT-013 直す体：変えた欄だけ・空にした欄は null・何も変えていなければ null（桁区切りだけの違いも変えていない）", () => {
    const before = values({ 金額: "1200", 担当: "m1", 確度: "10" });
    expect(updateBody(3, SPEC, before, { ...before, fields: { ...before.fields, 金額: "1,200" } })).toBeNull();
    expect(updateBody(3, SPEC, before, values({ 金額: "", 担当: "", 確度: "" }, { body: "本文" }))).toEqual({
      version: 3,
      body: "本文",
      owner_id: null,
      amount: null,
      data: { 確度: null },
    });
  });
  it("K2064-UT-014 口の断りの欄を小窓の欄に結ぶ：data.<id>・owner_id・amount。小窓に無い欄は返さない", () => {
    const sent = { "data.確度": "a", owner_id: "", amount: "b", version: "c" };
    expect(errorsFromApi(SPEC, sent, "文")).toEqual({ 確度: "a", 担当: "文", 金額: "b" });
  });
});
