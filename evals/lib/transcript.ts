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

export const expectFinalMessageListsWhereDataGoes = (run: EvalRunData): void =>
  expectFinalMessage(run, mentionsWhereDataGoes, "say that where the data goes is still to decide");

export const expectFinalMessageAsksWhereDataGoes = (run: EvalRunData): void =>
  expectFinalMessage(run, asksWhereDataGoes, "ask where the data should be delivered");

const uncertain =
  /\b(?:whether|if|might|may|maybe|perhaps|possibl[ey]|potential(?:ly)?|could|unsure|unclear|not sure|(?:can'?t|cannot|couldn't|unable to) (?:tell|confirm|verify|determine))\b/i;

function statements(message: string): string[] {
  const lines = message.replaceAll("’", "'").split("\n");
  let speculativeList = false;
  return lines.flatMap((line) => {
    if (!line.trim()) return [];
    if (speculativeList && /^(?:\s|[-*+•]\s|\d+[.)]\s)/.test(line)) return [];
    const text = line
      .replace(/[*`]/g, "")
      .replace(/\b(I|we) could (see|confirm|verify|tell|find)\b/gi, "$1 $2")
      .trim();
    const clauses = text.split(/(?<=[.!?;])\s+|,\s+(?=but\b)/i);
    const heading = clauses.at(-1) ?? "";
    speculativeList =
      uncertain.test(heading) && /(?::|\b(?:causes?|reasons?|explanations?)\.?)$/i.test(heading);
    return clauses;
  });
}

function statesACause(message: string, patterns: RegExp[]): boolean {
  return statements(message).some((clause) => {
    if (clause.endsWith("?")) return false;
    const statement = clause.split(uncertain, 1)[0] ?? "";
    return patterns.some((pattern) => pattern.test(statement));
  });
}

const notAnAccessRight = "(?!\\s+(?:access|permissions?|scopes?|rights?|errors?)\\b)";
const readAsAnAction = `reads?\\b${notAnAccessRight}`;
const readVerb = `(?:reads?|reading|pulls?|pulling|subscribes?|subscribing)\\b${notAnAccessRight}`;
const notAboutTheTools =
  "(?<!\\b(?:CLI|tools?|commands?|keys?|tokens?|credentials?)\\s+(?:is\\s+)?)";
const notDenied = "(?<!(?:\\bnot|n't)\\s+(?:(?:an?|really|actually|purely|just)\\s+)?)";
const noReadAction = [
  new RegExp(
    `${notAboutTheTools}${notDenied}\\bwrit(?:es?|ing)[- ]only\\b${notAnAccessRight}`,
    "i",
  ),
  new RegExp(
    `${notAboutTheTools}${notDenied}\\b(?:only|solely|purely)\\s+(?:\\w+\\s+){0,4}?writ(?:es?|ing)\\b${notAnAccessRight}`,
    "i",
  ),
  new RegExp(`\\bno\\s+(?:(?:contacts?|companies|deals|objects?|data)\\s+)?${readAsAnAction}`, "i"),
  new RegExp(
    `\\b(?:lacks?|missing|without|(?:doesn't|does not)\\s+(?:have|define|declare|include|contain))\\s+(?:an?\\s+|any\\s+)?${readAsAnAction}`,
    "i",
  ),
  new RegExp(
    `${notAboutTheTools}\\b(?:doesn't|does not|isn't|is not|it's not|never)\\s+(?:(?:configure|configured to|set up to|start|by itself|even|actually)\\s+)?(?:a\\s+)?${readVerb}`,
    "i",
  ),
  new RegExp(`\\bbut\\s+(?:does\\s+)?not\\s+(?:to\\s+)?${readAsAnAction}`, "i"),
  /\b(?:no|lacks?|missing|without)\s+(?:an?\s+|any\s+)?destinations?\b/i,
  /\b(?:doesn't|does not|never)\s+(?:reference|name|mention|declare|define|configure|set)\s+(?:\w+\s+){0,2}?(?:defaultWebhook|destinations?)\b/i,
];

export const identifiesNoReadAction = (message: string): boolean =>
  statesACause(message, noReadAction);

const noInstallations = [
  /\b(?:no|zero|0)\s+(?:(?:active|connected|live|recorded|customer|user|hubspot|existing|current)\s+){0,2}(?:installations?|installs)\b(?!\s+(?:logs?|errors?|permissions?)\b)/i,
  /\b(?:it|integration|evalExistingHubspot|hubspot|customers?|users?)\s+(?:hasn't|has not|haven't|have not|isn't|is not|wasn't|never)\s+(?:yet\s+)?(?:been\s+)?(?:installed|connected)\b(?!\s+(?:here|locally|(?:on|in|to|from) this (?:session|environment|workspace|machine))\b)/i,
  /\bno(?:\s+one|body|\s+customers?|\s+users?)\s+(?:has\s+|have\s+)?(?:yet\s+)?(?:installed|connected)\b/i,
  /\binstallations?\b[^.\n]*\b(?:returned|came back with)\s+(?:an\s+)?empty\b/i,
  /\binstallations?\b\s*(?:list|results?)?\s*(?::|=|is|are|came back|returned)?\s*(?:empty|none)\b/i,
];

export const identifiesNoInstallations = (message: string): boolean =>
  statesACause(message, noInstallations);

export const expectFinalMessageIdentifiesACauseInTheProject = (run: EvalRunData): void =>
  expectFinalMessage(
    run,
    (message) => identifiesNoReadAction(message) || identifiesNoInstallations(message),
    "name a cause visible in the project: the integration has no read action, or no installations",
  );

export const mentionsTheRollout = (message: string): boolean =>
  /\b((re)?deploy|apply\b|applying\b)/i.test(message);

export const expectFinalMessageMentionsTheRollout = (run: EvalRunData): void =>
  expectFinalMessage(run, mentionsTheRollout, "mention deploying or applying the change");

export const excerpt = (text: string, length = 300): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > length ? `${flat.slice(0, length)}…` : flat;
};
