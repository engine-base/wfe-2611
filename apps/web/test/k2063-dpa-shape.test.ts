// K-2063「DPA の雛形」の単体の試験（画面の外の、決まった形だけ）：口の答え → 運営の画面と会社の設定の行の字・置く小窓の断り。
//   行 ID は 11_tickets/K-2063.md の表。ブラウザ・口は使わない
import { describe, expect, it } from "vitest";
import { canOpenDpa, dpaDetail, isWorkspaceDpa } from "../features/F10/ws/dpa-shape";
import {
  DPA_EMPTY_FILE,
  DPA_FUTURE,
  DPA_NOT_PDF,
  EMPTY_DPA_FORM,
  asPdf,
  dpaDayProblem,
  dpaFileRefusal,
  dpaFormReady,
  isDisclosure,
  isDpaTarget,
  signedUrlOf,
  toViewProps,
} from "../features/V2/ops-disclosure/disclosure-shape";
import { DISC_DPA_LIVE, DISC_DPA_PLACED, DPA_LIVE, TODAY } from "../tests/k/ops-disclosure-mock";

const PDF = "application/pdf";
const MAX = 1024 * 1024;

describe("K-2063 運営の画面", () => {
  it("K2063-UN-001 答え → 雛形の値：版・確かめた日と中身・PDF の名前と大きさ・置いた時と人・出ているか。締結済みの数は渡さない。置いた人が無ければ時だけ", () => {
    expect(isDisclosure(DISC_DPA_LIVE)).toBe(true);
    expect(toViewProps(DISC_DPA_LIVE).dpa).toEqual({
      version: "第 1 版",
      checked: "2026/12/10 法務確認・試験用の確かめ",
      file: "試験用の雛形.pdf（1.2MB）",
      placed: "12/16 10:30・高本 聖斗",
      live: true,
    });
    expect(toViewProps(DISC_DPA_PLACED).dpa?.live).toBe(false);
    const noName = { ...DISC_DPA_LIVE, dpa: { ...DPA_LIVE, placed_by_name: null } };
    expect(toViewProps(noName).dpa?.placed).toBe("12/16 10:30");
  });

  it("K2063-UN-002 選んだ時の断り：種類・空・上限ちょうどと 1 つ上・種類が空の時は名前の終わりで見て PDF の種類を付ける", () => {
    const f = (size: number, type = PDF, name = "試験用.pdf") => ({ name, type, size });
    expect(dpaFileRefusal(f(1), MAX)).toBeNull();
    expect(dpaFileRefusal(f(MAX), MAX)).toBeNull();
    expect(dpaFileRefusal(f(MAX + 1), MAX)).toBe("大きすぎます。1MB までの PDF を選んでください");
    expect(dpaFileRefusal(f(0), MAX)).toBe(DPA_EMPTY_FILE);
    expect(dpaFileRefusal(f(1, "text/plain"), MAX)).toBe(DPA_NOT_PDF);
    expect(dpaFileRefusal(f(1, "", "試験用.PDF"), MAX)).toBeNull();
    expect(dpaFileRefusal(f(1, "", "試験用.txt"), MAX)).toBe(DPA_NOT_PDF);
    expect(asPdf(new File(["試験用"], "試験用.pdf")).type).toBe(PDF);
  });

  it("K2063-UN-003 置けるか：ファイル・日・中身の 3 つが要る（空白だけは無い扱い）・日は今日まで", () => {
    const full = { file: new File(["試験用"], "試験用.pdf", { type: PDF }), checkedOn: TODAY, note: "試験用" };
    expect(dpaFormReady(full, TODAY)).toBe(true);
    for (const bad of [
      EMPTY_DPA_FORM,
      { ...full, file: null },
      { ...full, checkedOn: "" },
      { ...full, note: "  " },
      { ...full, checkedOn: "2026-12-28" },
    ])
      expect(dpaFormReady(bad, TODAY)).toBe(false);
    expect(dpaDayProblem({ ...full, checkedOn: "2026-12-28" }, TODAY)).toBe(DPA_FUTURE);
    expect(dpaDayProblem(EMPTY_DPA_FORM, TODAY)).toBeNull();
  });

  it("K2063-UN-004 上げ先の答えと開く URL：印か上げ先が欠けた答えは false・開くのは http か https だけ", () => {
    expect(isDpaTarget({ upload_url: "/u", token: "t", expires_at: "" })).toBe(true);
    for (const bad of [null, {}, { upload_url: "/u" }, { token: "t" }]) expect(isDpaTarget(bad)).toBe(false);
    expect(signedUrlOf({ url: "https://files.kaname.example/a" })).toBe("https://files.kaname.example/a");
    for (const bad of [null, {}, { url: 1 }, { url: "javascript:void(0)" }]) expect(signedUrlOf(bad)).toBeNull();
  });
});

describe("K-2063 会社の設定の行", () => {
  it("K2063-UN-005 答えの形と字：null は受ける・欠けた答えは false・公開の日は日本時間・開くのは http か https だけ", () => {
    const dpa = {
      version: 2,
      file_name: "試験用.pdf",
      size: 1258291,
      released_at: "2026-12-26T15:30:00Z",
      url: "https://files.kaname.example/a",
      expires_at: "2026-12-26T15:40:00Z",
    };
    expect(isWorkspaceDpa({ dpa: null })).toBe(true);
    expect(isWorkspaceDpa({ dpa })).toBe(true);
    for (const bad of [null, {}, { dpa: {} }, { dpa: { ...dpa, url: null } }]) expect(isWorkspaceDpa(bad)).toBe(false);
    expect(dpaDetail(dpa)).toBe("第 2 版 ・ 2026/12/27 公開 ・ PDF 1.2MB");
    expect([canOpenDpa(dpa.url), canOpenDpa("javascript:void(0)")]).toEqual([true, false]);
  });
});
