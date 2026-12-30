// 画面の守りの見出し（ZT11・K-23）
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, newNonce, securityHeaders } from "../lib/security-headers";

const prod = { nonce: "abc123", apiBase: "https://api.kaname.example/", dev: false };

describe("画面の守りの見出し（ZT11）", () => {
  it("4 つの見出しが全部付く（本番）", () => {
    const h = securityHeaders(prod);
    expect(Object.keys(h)).toEqual(
      expect.arrayContaining(["Content-Security-Policy", "Referrer-Policy", "Strict-Transport-Security"]),
    );
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Strict-Transport-Security"]).toMatch(/max-age=\d{8}/);
  });
  it("ほかのサイトに埋め込ませない・スクリプトは nonce つきだけ・読み込み先は画面と API だけ", () => {
    const csp = contentSecurityPolicy(prod);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("connect-src 'self' https://api.kaname.example http://127.0.0.1:38617"); // この PC の Bridge の口（K-57）
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
  });
  it("K2043-UN-006 カードの欄の先を許すのはカードを入れる画面だけ。ほかの画面の見出しには出ない", () => {
    expect(contentSecurityPolicy(prod)).not.toContain("stripe");
    const csp = contentSecurityPolicy({ ...prod, cardFields: true });
    expect(csp).toContain(
      "frame-src kaname-bridge: blob: https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com",
    );
    expect(csp).toMatch(/connect-src [^;]*https:\/\/api\.stripe\.com/);
    expect(csp).toMatch(/script-src [^;]*'strict-dynamic' https:\/\/js\.stripe\.com/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });
  it("開発（next dev）だけ eval と ws を許し、HSTS を付けない", () => {
    const h = securityHeaders({ ...prod, dev: true });
    expect(h["Content-Security-Policy"]).toContain("'unsafe-eval'");
    expect(h["Content-Security-Policy"]).toContain("ws:");
    expect(h["Strict-Transport-Security"]).toBeUndefined();
  });
  it("nonce は要求ごとに変わる", () => {
    const a = new Set(Array.from({ length: 50 }, () => newNonce()));
    expect(a.size).toBe(50);
  });
});
