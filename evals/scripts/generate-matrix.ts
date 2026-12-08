import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { matrixFiles, matrixScenariosDir } from "../lib/matrix-scenarios.ts";

rmSync(matrixScenariosDir, { recursive: true, force: true });
for (const [path, content] of Object.entries(matrixFiles())) {
  const target = join(matrixScenariosDir, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}
