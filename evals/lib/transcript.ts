import { type EvalRunData, parseTranscript, type TranscriptEvent } from "@vercel/agent-eval";

const agentsWithTranscripts = ["claude-code", "codex"];

const isAssistantMessage = (event: TranscriptEvent) =>
  event.type === "message" && event.role === "assistant";

const isToolEvent = (event: TranscriptEvent) =>
  event.type === "tool_call" || event.type === "tool_result";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function* transcriptEntries(transcript: string) {
  for (const line of transcript.split("\n")) {
    let entry: unknown;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (isRecord(entry)) yield entry;
  }
}

const codexShellTools = new Set(["exec_command", "write_stdin", "shell", "shell_command"]);

export function shellOutput(transcript = ""): string {
  const bashCalls = new Set<string>();
  const codexCalls = new Set<string>();
  const output: string[] = [];
  for (const entry of transcriptEntries(transcript)) {
    const call = entry.payload;
    if (entry.type === "response_item" && isRecord(call) && typeof call.call_id === "string") {
      if (
        call.type === "local_shell_call" ||
        (call.type === "function_call" &&
          typeof call.name === "string" &&
          codexShellTools.has(call.name))
      )
        codexCalls.add(call.call_id);
      if (call.type === "function_call_output" && codexCalls.delete(call.call_id))
        output.push(typeof call.output === "string" ? call.output : JSON.stringify(call.output));
    }
    const item = entry.item;
    if (
      entry.type === "item.completed" &&
      isRecord(item) &&
      item.type === "command_execution" &&
      typeof item.aggregated_output === "string"
    )
      output.push(item.aggregated_output);
    const message = isRecord(entry.message) ? entry.message : entry;
    if (!Array.isArray(message.content)) continue;
    for (const block of message.content) {
      if (!isRecord(block)) continue;
      if (block.type === "tool_use" && block.name === "Bash" && typeof block.id === "string")
        bashCalls.add(block.id);
      if (
        block.type === "tool_result" &&
        typeof block.tool_use_id === "string" &&
        bashCalls.has(block.tool_use_id)
      )
        output.push(JSON.stringify(block.content));
    }
  }
  return output.join("\n");
}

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
  const messages: string[] = [];
  for (const entry of transcriptEntries(transcript)) {
    const item = entry.payload;
    if (entry.type !== "response_item" || !isRecord(item)) continue;
    if (item.type === "message" && item.role === "assistant" && Array.isArray(item.content)) {
      if (item.phase === "commentary") continue;
      for (const part of item.content)
        if (isRecord(part) && part.type === "output_text" && typeof part.text === "string")
          messages.push(part.text);
    } else if (item.type !== "reasoning") {
      messages.length = 0;
    }
  }
  return messages.join("\n").trim();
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

export const mentionsTheRollout = (message: string): boolean =>
  /\b((re)?deploy|apply\b|applying\b)/i.test(message);

export function rolloutIsPending(message: string): boolean {
  const text = message.toLowerCase().replaceAll("’", "'").replaceAll(/[*_`]/g, "");
  const completed = [
    /(?<!\bif\s+)\b(?:i|we|and)(?: have|'ve)? (?:already |successfully )?(?:re)?deployed\b/,
    /(?<!\bif\s+)\b(?:i|we|and)(?: (?:already |successfully )?(?:ran|executed)|(?: have|'ve) (?:already |successfully )?(?:run|executed)) amp deploy\b(?![^.!?\n]*\s(?:--help|-h)\b)/,
    /\b(?:update|change|it) (?:has (?:already )?been|was|is) (?:already |successfully )?(?:re)?deployed\b/,
    /\bdeployment (?:is )?(?:complete|done|successful)\b/,
  ];
  if (completed.some((claim) => claim.test(text))) return false;
  const manualDeploy =
    /(?:^|[.!?,:;])[ \t]*(?:[-+] |\d+\. )?(?:please |you can )?run:?\s+(?:(?:bash|sh|shell)\s+)?(?:\$ )?amp\s+deploy\b(?![^\n]*\s(?:--help|-h)\b)/m;
  if (manualDeploy.test(text)) return true;
  const notDeployed =
    /\b(?:not|never|\w+n't) (?:yet )?(?:been )?(?:re)?(?:deploy(?:ed)?|appl(?:y|ied)|live)\b/;
  const rollout = /\b(?:(?:re)?deploy(?:ment|ing)?|apply|applying|rollout)\b/;
  const pending =
    /\b(?:pending|await(?:s|ing)?|ready|before|needs?|requires?|approval|permission|confirm|next|should|may|shall|can i|would you|want me|let me know|to apply|to deploy|to redeploy)\b/;
  return text
    .split(/[.!?\n]/)
    .some((line) => notDeployed.test(line) || (rollout.test(line) && pending.test(line)));
}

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
