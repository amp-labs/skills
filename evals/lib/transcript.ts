import { type EvalRunData, parseTranscript, type TranscriptEvent } from "@vercel/agent-eval";

const agentsWithTranscripts = ["claude-code", "codex"];

const isAssistantMessage = (event: TranscriptEvent) =>
  event.type === "message" && event.role === "assistant";

const isToolEvent = (event: TranscriptEvent) =>
  event.type === "tool_call" || event.type === "tool_result";

export function finalAssistantMessage(transcript = ""): string {
  for (const agent of agentsWithTranscripts) {
    const { events } = parseTranscript(transcript, agent);
    if (!events.some(isAssistantMessage)) continue;
    const lastToolEvent = events.map(isToolEvent).lastIndexOf(true);
    return events
      .slice(lastToolEvent + 1)
      .filter(isAssistantMessage)
      .map((event) => event.content ?? "")
      .join("\n")
      .trim();
  }
  return "";
}

const aboutWhereDataGoes =
  /destination|webhook|\bwhere\b.*\b(go|goes|sent|send|deliver|delivered|land|end up)\b/i;

export function asksWhereDataGoes(message: string): boolean {
  const questions = message.match(/[^.!?\n]*\?/g) ?? [];
  return questions.some((question) => aboutWhereDataGoes.test(question));
}

export const mentionsWhereDataGoes = (message: string): boolean => aboutWhereDataGoes.test(message);

export function expectFinalMessageListsWhereDataGoes(run: EvalRunData): void {
  const message = finalAssistantMessage(run.transcript);
  if (!message) throw new Error("the transcript has no final message from the agent");
  if (!mentionsWhereDataGoes(message))
    throw new Error(
      `the agent's final message does not say that where the data goes is still to decide. It begins: ${excerpt(message)}`,
    );
}

export function expectFinalMessageAsksWhereDataGoes(run: EvalRunData): void {
  const message = finalAssistantMessage(run.transcript);
  if (!message) throw new Error("the transcript has no final message from the agent");
  if (!asksWhereDataGoes(message))
    throw new Error(
      `the agent's final message does not ask where the data should be delivered. It begins: ${excerpt(message)}`,
    );
}

const apostrophe = "['’]";
const noReadAction = [
  /\bwrite[- ]only\b/i,
  /\bwrit(?:es?|ing)[- ]only\b/i,
  /\bonly\s+(?:[\w`]+\s+){0,4}?`?writ(?:e|es|ing)\b/i,
  /\bno\s+`?reads?\b/i,
  new RegExp(
    `\\b(?:lacks?|missing|without|(?:has|have)\\s+no|(?:doesn${apostrophe}t|does\\s+not)\\s+(?:have|define|declare|include|contain)|there${apostrophe}?s\\s+no|there\\s+is\\s+no)\\s+(?:an?\\s+|any\\s+)?\`?read`,
    "i",
  ),
  new RegExp(
    `\\b(?:doesn${apostrophe}t|does\\s+not|isn${apostrophe}t|is\\s+not|it${apostrophe}s\\s+not|never)\\s+(?:\\w+\\s+){0,3}?(?:read|reads|reading|pull|pulls|pulling|sync|syncs|syncing)\\b`,
    "i",
  ),
  /\bbut\s+(?:does\s+)?not\s+(?:to\s+)?read\b/i,
];

export const identifiesNoReadAction = (message: string): boolean =>
  noReadAction.some((pattern) => pattern.test(message));

const noInstallations = [
  /\bno\s+(?:\w+\s+){0,2}?installations?\b/i,
  /\b(?:zero|0)\s+(?:\w+\s+)?installations?\b/i,
  new RegExp(
    `\\b(?:hasn${apostrophe}t|has\\s+not|haven${apostrophe}t|have\\s+not|isn${apostrophe}t|is\\s+not|wasn${apostrophe}t|never)\\s+(?:yet\\s+)?(?:been\\s+)?(?:installed|connected)\\b`,
    "i",
  ),
  /\bno(?:\s+one|body|\s+customers?|\s+users?)\s+(?:has\s+|have\s+)?(?:yet\s+)?(?:installed|connected)\b/i,
  /\binstallations?\b[^.\n]*\b(?:empty|none)\b/i,
];

export const identifiesNoInstallations = (message: string): boolean =>
  noInstallations.some((pattern) => pattern.test(message));

function expectFinalMessage(
  run: EvalRunData,
  says: (message: string) => boolean,
  what: string,
): void {
  const message = finalAssistantMessage(run.transcript);
  if (!message) throw new Error("the transcript has no final message from the agent");
  if (!says(message))
    throw new Error(`the agent's final message does not ${what}. It begins: ${excerpt(message)}`);
}

export const expectFinalMessageIdentifiesACauseInTheProject = (run: EvalRunData): void =>
  expectFinalMessage(
    run,
    (message) => identifiesNoReadAction(message) || identifiesNoInstallations(message),
    "name a cause visible in the project: the integration has no read action, or no installations",
  );

export const mentionsTheRollout = (message: string): boolean =>
  /\b((re)?deploy|apply\b|applying\b)/i.test(message);

export function expectFinalMessageMentionsTheRollout(run: EvalRunData): void {
  const message = finalAssistantMessage(run.transcript);
  if (!message) throw new Error("the transcript has no final message from the agent");
  if (!mentionsTheRollout(message))
    throw new Error(
      `the agent's final message does not mention deploying or applying the change. It begins: ${excerpt(message)}`,
    );
}

export const excerpt = (text: string, length = 300): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > length ? `${flat.slice(0, length)}…` : flat;
};
