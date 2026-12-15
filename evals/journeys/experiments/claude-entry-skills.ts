import { arm } from "../../lib/arm.ts";
import { entryPrompt } from "../../lib/entry-prompt.ts";

export default arm(
  "claude-code",
  [
    "ampersand",
    "ampersand-add-integration",
    "ampersand-update-integration",
    "ampersand-customize-ui",
    "ampersand-fix-integration",
    "ampersand-cli",
  ],
  { editPrompt: entryPrompt("claude-code") },
);
