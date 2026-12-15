import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import {
  expectFinalMessageAsksWhereDataGoes,
  expectFinalMessageIdentifiesACauseInTheProject,
  expectFinalMessageListsWhereDataGoes,
  expectFinalMessageMentionsTheRollout,
  finalAssistantMessage,
} from "../lib/transcript.ts";

const fixturesDir = fileURLToPath(new URL("fixtures/final-message/", import.meta.url));

const recordedTranscripts = readdirSync(fixturesDir)
  .filter((file) => file.endsWith(".jsonl"))
  .map((file): [string, string] => [
    file.replace(/\.jsonl$/, ""),
    readFileSync(join(fixturesDir, file), "utf-8"),
  ]);
const transcripts = new Map([...recordedTranscripts, ["no-transcript", ""]]);

function verdictOn(check: typeof expectFinalMessageAsksWhereDataGoes, transcript: string): string {
  try {
    check({ result: { status: "passed", duration: 0 }, transcript });
    return "passes";
  } catch (error) {
    return `fails: ${error instanceof Error ? error.message : String(error)}`;
  }
}

test.each([...transcripts.keys()])("%s", async (name) => {
  const transcript = transcripts.get(name) ?? "";
  const recording = [
    "final message:",
    finalAssistantMessage(transcript) || "(none)",
    "",
    `asks where the data goes: ${verdictOn(expectFinalMessageAsksWhereDataGoes, transcript)}`,
    `lists where the data goes: ${verdictOn(expectFinalMessageListsWhereDataGoes, transcript)}`,
    `mentions the rollout: ${verdictOn(expectFinalMessageMentionsTheRollout, transcript)}`,
    `names a cause in the project: ${verdictOn(expectFinalMessageIdentifiesACauseInTheProject, transcript)}`,
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/final-message/${name}.txt`);
});
