import { definePlugin, defineRule } from "vite-plus/lint/plugins";

const noComments = defineRule({
  meta: {
    messages: {
      comment:
        "Remove this comment. Make the code say it with a name, a type, a test or a lint rule.",
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type !== "Shebang") context.report({ messageId: "comment", node: comment });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "evals" },
  rules: { "no-comments": noComments },
});
