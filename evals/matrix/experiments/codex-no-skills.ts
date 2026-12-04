import { arm } from "../../lib/arm.ts";
import { matrixProjectChecks } from "../../lib/matrix-scenarios.ts";

export default arm("codex", [], { projectChecks: matrixProjectChecks(), runs: 3 });
