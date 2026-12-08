import { arm } from "../../lib/arm.ts";
import { matrixProjectChecks } from "../../lib/matrix-scenarios.ts";
import { allSkills } from "../../lib/skills.ts";

export default arm("claude-code", allSkills(), { projectChecks: matrixProjectChecks(), runs: 1 });
