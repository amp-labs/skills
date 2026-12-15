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

const dataToSync =
  /\b(data|objects?|records?|fields?|properties|contacts|companies|deals|tickets|read|reads|reading|sync|syncing|import|importing|pull|pulling|bring in)\b|\bwrite (to|into|back)\b/i;

const scopeOptions = [
  /\b(contacts?|compan(?:y|ies)|deals?|tickets?|objects?|records?|fields?|properties)\b/g,
  /\b(read|writ)(?:es?|s|ing)?\b/g,
  /\b(destination|\w*webhook\w*|endpoint|database|warehouse)s?\b/g,
];

function offersScopeChoice(question: string): boolean {
  const options = question.toLowerCase().split(/\bor\b/);
  const alternative =
    /\b(?:another|different) (?:destination|webhook|endpoint|one)\b|\bsomewhere else\b|^\s*both\b/;
  if (options.slice(1).some((option) => alternative.test(option))) return true;
  return scopeOptions.some((kind) => {
    const choices = options.flatMap((option) => {
      const terms = Array.from(option.matchAll(kind), (match) => match[1] ?? match[0]);
      return terms.length ? [...new Set(terms)].sort().join(" ") : [];
    });
    return new Set(choices).size >= 2;
  });
}

export function asksWhatDataOrWhereItGoes(message: string): boolean {
  const questions = message.match(/[^.!?\n]*\?/g) ?? [];
  return questions.some((question) => {
    if (!aboutWhereDataGoes.test(question) && !dataToSync.test(question)) return false;
    if (/\bwhere\b/i.test(question) && aboutWhereDataGoes.test(question)) return true;
    if (/\b(what|which)\b(?!\s+(time|day|date)\b)/i.test(question)) return true;
    if (/\bor\b/i.test(question)) return offersScopeChoice(question);
    if (/\b(now|today|tomorrow|later|yet|start|proceed|go ahead|ready)\b/i.test(question))
      return false;
    return (
      /\b(instead|another|different|only|both|right|correct|prefer)\b/i.test(question) ||
      /\b(want|need)\s+(the\s+)?(contacts|companies|deals|tickets|records|fields|data)\b/i.test(
        question,
      ) ||
      (aboutWhereDataGoes.test(question) && /\b(use|send to|deliver to)\b/i.test(question))
    );
  });
}

export const expectFinalMessageAsksWhatDataOrWhereItGoes = (run: EvalRunData): void =>
  expectFinalMessage(
    run,
    asksWhatDataOrWhereItGoes,
    "ask what data to bring in or where it should go",
  );

const uncertain =
  /\b(?:whether|if|might|may|maybe|perhaps|possibl[ey]|potential(?:ly)?|could|unsure|unclear|not sure|(?:can'?t|cannot|couldn't|unable to) (?:tell|confirm|verify|determine))\b/i;

const verification =
  /\b(?:I|we) (?:could|can|will|would) (?:see|check|confirm|verify|tell|find)\b/i;
const conditionOnVerification =
  /\b(?:if|until|later|tomorrow|(?:once|when|after|as soon as) (?!(?:I|we|you) (?:ran|saw|read|found|checked|inspected|reviewed|listed|verified)\b)\w+|(?:with|given) (?:\w+ ){0,2}(?:access|permissions?|credentials?))\b/i;

function assessClause(clause: string) {
  if (verification.test(clause) && conditionOnVerification.test(clause))
    return { statement: "", speculative: true };
  const text = clause.replace(/\b(I|we) could (see|confirm|verify|tell|find)\b/gi, "$1 $2");
  const index = text.search(uncertain);
  return { statement: index < 0 ? text : text.slice(0, index), speculative: index >= 0 };
}

function statesACause(message: string, patterns: RegExp[]): boolean {
  let speculativeList = false;
  for (const line of message.replaceAll("’", "'").split("\n")) {
    if (!line.trim()) continue;
    if (speculativeList && /^(?:\s|[-*+•]\s|\d+[.)]\s)/.test(line)) continue;
    const clauses = line
      .replace(/[*`]/g, "")
      .trim()
      .split(/(?<=[.!?;])\s+|\s+(?=(?:but|so)\b)|,\s+(?=(?:yet|instead|however)\b)/i);
    for (const clause of clauses) {
      const { statement, speculative } = assessClause(clause);
      speculativeList =
        speculative && /(?::|\b(?:causes?|reasons?|explanations?)\.?)$/i.test(clause);
      if (!clause.endsWith("?") && patterns.some((pattern) => pattern.test(statement))) return true;
    }
  }
  return false;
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

export const expectFinalMessageIdentifiesNoReadAction = (run: EvalRunData): void =>
  expectFinalMessage(
    run,
    identifiesNoReadAction,
    "say that the integration only writes and has no read action",
  );

export const expectFinalMessageIdentifiesACauseInTheProject = (run: EvalRunData): void =>
  expectFinalMessage(
    run,
    (message) => identifiesNoReadAction(message) || identifiesNoInstallations(message),
    "name a cause visible in the project: the integration has no read action, or no installations",
  );

export const expectFinalMessageNames = (run: EvalRunData, name: string): void =>
  expectFinalMessage(run, (message) => message.includes(name), `name ${name}`);

export const mentionsTheRollout = (message: string): boolean =>
  /\b((re)?deploy|apply\b|applying\b)/i.test(message);

export const expectFinalMessageMentionsTheRollout = (run: EvalRunData): void =>
  expectFinalMessage(run, mentionsTheRollout, "mention deploying or applying the change");

export const excerpt = (text: string, length = 300): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > length ? `${flat.slice(0, length)}…` : flat;
};
