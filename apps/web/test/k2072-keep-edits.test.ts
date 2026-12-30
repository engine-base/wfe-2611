// K-2072：追加項目の保存を待つ間に入れた直しを残すとき、選ぶ物の id を付ける形（fields-shape.ts の withSavedOptionIds）。ブラウザ・口は使わない
import { describe, expect, it } from "vitest";
import { fieldDraftOf, fieldPatch, withSavedOptionIds, type FieldAnswer } from "../features/F9/settings/fields-shape";

const field = (over: Partial<FieldAnswer> = {}): FieldAnswer => ({
  id: "f1",
  name: "請求額",
  field_type: "select",
  options: [
    { id: "o1", name: "税込", position: 1 },
    { id: "o2", name: "税抜", position: 2 },
  ],
  kind_ids: ["k1"],
  ...over,
});
const draftWith = (options: { id?: string; name: string }[]) => ({ ...fieldDraftOf(field(), ["k1"]), options });

describe("K2072-UN-001 保存を待つ間の直しに、保存した選ぶ物の id を付ける", () => {
  it("名前が同じ物に id が付き、続けて保存しても選ぶ物を送り直さない", () => {
    const d = withSavedOptionIds(draftWith([{ name: "税込" }, { id: "o2", name: "税抜" }]), field());
    expect(d.options).toEqual([
      { id: "o1", name: "税込" },
      { id: "o2", name: "税抜" },
    ]);
    expect(fieldPatch(field(), d, ["k1"])).toEqual({});
  });
  it("待つ間に足した物は id なしのまま。もう使っている id は二重に付けない", () => {
    const d = withSavedOptionIds(
      draftWith([{ id: "o1", name: "内税" }, { name: "税込" }, { name: "非課税" }]),
      field(),
    );
    expect(d.options).toEqual([{ id: "o1", name: "内税" }, { name: "税込" }, { name: "非課税" }]);
  });
  it("読み直した答えが無ければ、そのまま", () => {
    expect(withSavedOptionIds(draftWith([{ name: "税込" }]), undefined).options).toEqual([{ name: "税込" }]);
  });
});
