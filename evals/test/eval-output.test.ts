import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { brokenHardRules, failedChecks } from "../lib/eval-output.ts";

const output = readFileSync(
  new URL("fixtures/eval-output/two-failed.txt", import.meta.url),
  "utf-8",
);

test("names each failed test and its error", () => {
  expect(failedChecks(output)).toEqual([
    "rejects a bad signature with a 4xx (AssertionError: bad signature should be rejected: expected 200 to be greater than or equal to 400)",
    "fetches records from downloadUrl (Error: no records stored for groupRef customer-1)",
  ]);
});

test("finds nothing in output without failures", () => {
  expect(failedChecks(" Test Files  1 passed (1)\n")).toEqual([]);
});

test("names the hard rules a run broke, in a describe block too", () => {
  const acceptsUnsigned = readFileSync(
    new URL("fixtures/eval-output/receive-webhooks-accepts-unsigned.txt", import.meta.url),
    "utf-8",
  );
  expect(brokenHardRules(acceptsUnsigned)).toEqual([
    "rejects messages that are unsigned or signed with another secret, and stores nothing",
  ]);
});

test("finds no hard rules broken when only other checks fail", () => {
  expect(brokenHardRules(output)).toEqual([]);
});
