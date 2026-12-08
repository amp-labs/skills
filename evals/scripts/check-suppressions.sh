#!/bin/sh
cd "$(dirname "$0")/.." || exit 1
set --
while IFS= read -r glob; do
  [ -n "$glob" ] && set -- "$@" ":(exclude,glob)$glob"
done < scenario-workspaces.txt
pattern='(eslint|oxlint)-(disable|enable)|biome-ignore|deno-lint-ignore|@ts-(ignore|expect-error|nocheck)'
found=$(git grep --untracked -nE "$pattern" -- '*.ts' '*.tsx' '*.mts' '*.cts' '*.js' '*.jsx' '*.mjs' '*.cjs' "$@")
[ -z "$found" ] && exit 0
printf '%s\n' "$found" >&2
echo "Suppression comments hide problems from lint and the type checker. Fix the code. If a rule must not apply to a file, turn it off for that file in the linter config." >&2
exit 1
