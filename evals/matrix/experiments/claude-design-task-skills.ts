import { arm } from "../../lib/arm.ts";
import { matrixProjectChecks } from "../../lib/matrix-scenarios.ts";
import { designSkills } from "../../lib/skills.ts";

const design = designSkills("task-skills");

export default arm("claude-code", design.names, {
  skillsFrom: design.root,
  projectChecks: matrixProjectChecks(),
  runs: 1,
});
