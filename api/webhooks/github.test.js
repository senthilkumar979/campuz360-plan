import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifySignature } from "./github.js";

test("accepts a valid GitHub HMAC-SHA256 signature", () => {
  const body = Buffer.from('{"action":"opened"}');
  const secret = "test-secret";
  const signature = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  assert.equal(verifySignature(body, signature, secret), true);
});

test("rejects a modified body", () => {
  const secret = "test-secret";
  const signature = "sha256=" + createHmac("sha256", secret).update('{"action":"opened"}').digest("hex");
  assert.equal(verifySignature(Buffer.from('{"action":"closed"}'), signature, secret), false);
});

test("rejects missing and malformed signatures", () => {
  assert.equal(verifySignature(Buffer.from("{}"), "", "secret"), false);
  assert.equal(verifySignature(Buffer.from("{}"), "sha1=deadbeef", "secret"), false);
});
