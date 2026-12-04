import { arm } from "../lib/arm.ts";
import { designSkills } from "../lib/skills.ts";

const design = designSkills("one-skill");

export default arm("claude-code", design.names, { skillsFrom: design.root });
