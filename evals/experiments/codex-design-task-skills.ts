import { arm } from "../lib/arm.ts";
import { designSkills } from "../lib/skills.ts";

const design = designSkills("task-skills");

export default arm("codex", design.names, { skillsFrom: design.root });
