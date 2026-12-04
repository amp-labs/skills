import { arm } from "../../lib/arm.ts";
import { matrixProjectChecks } from "../../lib/matrix-scenarios.ts";

export default arm("claude-code", [], { projectChecks: matrixProjectChecks(), runs: 3 });
