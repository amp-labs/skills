import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type Budget = { toolCalls: number; seconds: number };

const toolCallLine = /"type":\s*"(tool_use|function_call|custom_tool_call|local_shell_call)"/g;

export const toolCallsIn = (sessionLog: string): number =>
  sessionLog.match(toolCallLine)?.length ?? 0;

export const isAgentCommand = (argv: readonly string[]): boolean =>
  (argv.includes("--print") && argv.includes("--dangerously-skip-permissions")) ||
  (argv.includes("exec") && argv.includes("--dangerously-bypass-approvals-and-sandbox"));

export const isSpent = (budget: Budget, toolCalls: number, seconds: number): boolean =>
  toolCalls >= budget.toolCalls || seconds >= budget.seconds;

const sessionDirs = [join(homedir(), ".claude", "projects"), join(homedir(), ".codex", "sessions")];

const sessionLogs = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return sessionLogs(path);
        return entry.name.endsWith(".jsonl") ? [path] : [];
      })
    : [];

const toolCallsSoFar = (): number =>
  sessionDirs
    .flatMap(sessionLogs)
    .reduce((sum, path) => sum + toolCallsIn(readFileSync(path, "utf-8")), 0);

function agentProcesses(): number[] {
  return readdirSync("/proc").flatMap((entry) => {
    const pid = Number(entry);
    if (!Number.isInteger(pid) || pid === process.pid) return [];
    try {
      const argv = readFileSync(`/proc/${entry}/cmdline`, "utf-8").split("\0");
      return isAgentCommand(argv) ? [pid] : [];
    } catch {
      return [];
    }
  });
}

const signal = (pids: number[], name: NodeJS.Signals) => {
  for (const pid of pids) {
    try {
      process.kill(pid, name);
    } catch {
      continue;
    }
  }
};

function watch(budget: Budget): void {
  let startedAt: number | undefined;
  const timer = setInterval(() => {
    const pids = agentProcesses();
    if (pids.length === 0) {
      if (startedAt !== undefined) clearInterval(timer);
      return;
    }
    startedAt ??= Date.now();
    if (!isSpent(budget, toolCallsSoFar(), (Date.now() - startedAt) / 1000)) return;
    clearInterval(timer);
    signal(pids, "SIGTERM");
    setTimeout(() => signal(agentProcesses(), "SIGKILL"), 5000);
  }, 1000);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  watch({ toolCalls: Number(process.argv[2]), seconds: Number(process.argv[3]) });
}
