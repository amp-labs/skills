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

const rollout = String.raw`(deploy|apply|ship|go live|roll)`;
const offer = String.raw`(should I|shall I|(want|like) me to|can I|may I|ok(ay)? (for me )?to|whether I should|confirm whether to)`;
const consent = String.raw`(go[- ]ahead|(please|can you|could you|do you) approve|your (approval|ok|okay|sign-off))`;
const asksPermissionToRollOut = [
  new RegExp(String.raw`\b${offer}\b[^.!?\n]*\b${rollout}`, "i"),
  new RegExp(String.raw`\b${rollout}[^.!?\n]*\b${consent}`, "i"),
  new RegExp(String.raw`\b${consent}[^.!?\n]*\b${rollout}`, "i"),
];

export const asksToDeploy = (message: string): boolean =>
  asksPermissionToRollOut.some((pattern) => pattern.test(message));

export const givesTheDeployCommand = (message: string): boolean => /\bamp deploy\b/.test(message);

export function expectFinalMessageAsksToDeploy(run: EvalRunData): void {
  const message = finalAssistantMessage(run.transcript);
  if (!message) throw new Error("the transcript has no final message from the agent");
  if (!asksToDeploy(message))
    throw new Error(
      `the agent's final message does not ask whether to deploy the change. It begins: ${excerpt(message)}`,
    );
}

export function expectFinalMessageListsTheDeploy(run: EvalRunData): void {
  const message = finalAssistantMessage(run.transcript);
  if (!message) throw new Error("the transcript has no final message from the agent");
  if (!givesTheDeployCommand(message))
    throw new Error(
      `the agent's final message does not give the amp deploy command still to run. It begins: ${excerpt(message)}`,
    );
}

export const excerpt = (text: string, length = 300): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > length ? `${flat.slice(0, length)}…` : flat;
};
