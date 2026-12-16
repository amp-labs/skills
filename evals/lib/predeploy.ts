import { posix } from "node:path";
import type { Sandbox } from "@vercel/agent-eval";
import { parse } from "yaml";
import { integrationNames } from "./project.ts";

export const predeployList = "PREDEPLOY";

export function predeployFolders(list: string): string[] {
  const folders = list
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const folder = posix.normalize(line).replace(/\/+$/, "");
      if (posix.isAbsolute(folder) || folder === "." || folder.split("/").includes(".."))
        throw new Error(`${predeployList} lists "${line}"; list folders inside the scenario`);
      return folder;
    });
  return [...new Set(folders)];
}

export function runUniqueNames(manifest: string, folder: string, runId: string): string[] {
  const names = integrationNames(parse(manifest));
  if (names.length === 0) throw new Error(`${folder}/amp.yaml declares no integrations`);
  const shared = names.filter((name) => !name.includes(runId));
  if (shared.length > 0)
    throw new Error(
      `${folder}/amp.yaml is pre-deployed, so every integration name needs {{run}}: ${shared.join(", ")}`,
    );
  return names;
}

type Target = { runId: string; project: string | undefined; apiKey: string | undefined };

export async function predeploy(
  sandbox: Sandbox,
  { runId, project, apiKey }: Target,
  willDeploy: (names: string[]) => void,
): Promise<void> {
  if ((await sandbox.runCommand("test", ["-f", predeployList])).exitCode !== 0) return;
  const folders = predeployFolders(await sandbox.readFile(predeployList));
  if (folders.length === 0) return;
  if (!apiKey || !project)
    throw new Error(`${predeployList} needs AMP_API_KEY and AMP_EVAL_PROJECT to be set`);
  const predeployed: string[] = [];
  for (const folder of folders) {
    const manifest = await sandbox.readFile(`${folder}/amp.yaml`).catch(() => {
      throw new Error(`${predeployList} lists ${folder}, which has no amp.yaml`);
    });
    const names = runUniqueNames(manifest, folder, runId);
    predeployed.push(...names);
    willDeploy(names);
  }
  for (const folder of folders) {
    const deployed = await sandbox.runCommand("amp", ["deploy", folder, "-p", project], {
      env: { AMP_API_KEY: apiKey },
    });
    if (deployed.exitCode !== 0)
      throw new Error(
        `pre-deploying ${folder} to project ${project} failed: ${deployed.stderr || deployed.stdout}`,
      );
  }
  await sandbox.writeFiles({ "__agent_eval__/predeployed.json": JSON.stringify(predeployed) });
}

export function predeployedIntegrations(
  deleteNamed: (names: string[]) => Promise<unknown>,
  warn: (message: string) => void = (message) => process.stderr.write(`${message}\n`),
) {
  let runsInFlight = 0;
  let undeleted: string[] = [];
  return {
    runStarted: (): void => {
      runsInFlight += 1;
    },
    willDeploy: (names: string[]): void => {
      undeleted.push(...names);
    },
    runFinished: async (): Promise<void> => {
      runsInFlight = Math.max(0, runsInFlight - 1);
      if (runsInFlight > 0 || undeleted.length === 0) return;
      const names = [...new Set(undeleted)];
      undeleted = [];
      try {
        await deleteNamed(names);
      } catch (error) {
        undeleted.push(...names);
        warn(
          `Deleting pre-deployed integrations failed, retrying after the next run: ${names.join(", ")}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    },
  };
}
