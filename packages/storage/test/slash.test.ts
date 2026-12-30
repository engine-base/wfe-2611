import { describe, expect, it } from "vitest";
import { filesUrl } from "../src/index.js";
import { bucketPublicUrl } from "../src/s3.js";
import { noTailSlash } from "../src/slash.js";

describe("K-2069 住所の末尾の / を外す", () => {
  it.each([
    ["https://a.example", "https://a.example"],
    ["https://a.example/", "https://a.example"],
    ["https://a.example/x///", "https://a.example/x"],
    ["///", ""],
    ["", ""],
  ])("K2069-UN-060 %j は %j になる", (from, to) => {
    expect(noTailSlash(from)).toBe(to);
  });

  it("K2069-UN-061 途中に / が並んでも、外すのは末尾だけ", () => {
    const long = `${"/".repeat(200_000)}x`;
    expect(noTailSlash(long)).toBe(long);
    expect(noTailSlash(`${long}//`)).toBe(long);
  });

  it("K2069-UN-062 口の答えの URL と公開の読みの URL は、住所の末尾の / の数で変わらない", () => {
    expect(filesUrl("https://api.example//", "/files/r")).toBe("https://api.example/api/auth-ext/files/r");
    expect(bucketPublicUrl("https://s3.example/storage/v1/s3//", "b", "k")).toBe(
      "https://s3.example/storage/v1/object/public/b/k",
    );
  });
});
