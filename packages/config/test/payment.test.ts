// K-2043 カード払いの設定（PAYMENT_*）。値は試験のための字で、本物の鍵ではない
import { describe, expect, it } from "vitest";
import { paymentFrom } from "../src/index.js";

const key = (head: string, mode: string) => [head, mode, "x"].join("_");
const all = (mode = "test") => ({
  PAYMENT_SECRET_KEY: key("sk", mode),
  PAYMENT_PUBLISHABLE_KEY: key("pk", mode),
  PAYMENT_WEBHOOK_SECRET: "whsec_" + "x",
});

describe("K-2043 paymentFrom", () => {
  it("K2043-CONF-001 3 つとも無い・空は null（カードは準備中）。3 つ揃えば読む", () => {
    expect(paymentFrom({})).toBeNull();
    expect(
      paymentFrom({ PAYMENT_SECRET_KEY: " ", PAYMENT_PUBLISHABLE_KEY: "", PAYMENT_WEBHOOK_SECRET: "" }),
    ).toBeNull();
    const v = all();
    expect(paymentFrom(v)).toEqual({
      secretKey: v.PAYMENT_SECRET_KEY,
      publishableKey: v.PAYMENT_PUBLISHABLE_KEY,
      webhookSecret: v.PAYMENT_WEBHOOK_SECRET,
    });
  });

  it("K2043-CONF-002 一部だけ・置き違い・試しと本番の混ざりは起動時に止める。誤りの文は名前だけで値を出さない", () => {
    const v = all();
    const bad = [
      { ...v, PAYMENT_WEBHOOK_SECRET: "" },
      { ...v, PAYMENT_PUBLISHABLE_KEY: v.PAYMENT_SECRET_KEY },
      { ...v, PAYMENT_PUBLISHABLE_KEY: all("live").PAYMENT_PUBLISHABLE_KEY },
    ];
    for (const env of bad) {
      let text = "";
      try {
        paymentFrom(env);
      } catch (e) {
        text = (e as Error).message;
      }
      expect(text).toContain("カード払い");
      for (const x of Object.values(env)) if (x) expect(text).not.toContain(x);
    }
  });
});
