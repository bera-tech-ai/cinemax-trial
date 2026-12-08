import { createHash, createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { base64Decode, base64Encode, hmacMd5Base64, md5Hex, utf8Bytes } from "../lib/shorts-probe";

describe("shorts probe signing primitives", () => {
  it("matches Node MD5 for ASCII and UTF-8", () => {
    for (const value of ["", "abc", "message digest", "Cinemax ✓ drama"]) {
      expect(md5Hex(value)).toBe(createHash("md5").update(value, "utf8").digest("hex"));
      expect(utf8Bytes(value)).toEqual([...Buffer.from(value, "utf8")]);
    }
  });

  it("round-trips base64 and matches Node HMAC-MD5", () => {
    const key = base64Decode(Buffer.from("probe-key").toString("base64"));
    expect(base64Encode(key)).toBe(Buffer.from("probe-key").toString("base64"));
    expect(hmacMd5Base64(key, "GET\napplication/json\n\n\n123\n\n/path?host=moviebox.ph")).toBe(
      createHmac("md5", Buffer.from("probe-key"))
        .update("GET\napplication/json\n\n\n123\n\n/path?host=moviebox.ph", "utf8")
        .digest("base64"),
    );
  });
});
