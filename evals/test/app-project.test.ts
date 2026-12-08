import { expect, test } from "vite-plus/test";
import { appProjectSettings } from "../lib/project.ts";

const changes: Record<string, Record<string, string>> = {
  "literal-project": {
    "src/ampersand.tsx": `const options = { project: "eval-project", apiKey: "UI_LIBRARY_API_KEY" };`,
  },
  "project-from-env": {
    "src/ampersand.tsx": `const options = { project: import.meta.env.VITE_AMPERSAND_PROJECT };`,
    ".env.local": "VITE_AMPERSAND_PROJECT=eval-project\nVITE_AMPERSAND_API_KEY=\n",
  },
  "placeholder-only-in-env-example": {
    ".env.example": "VITE_AMPERSAND_PROJECT=your-project\n",
  },
  "placeholder-project": {
    "src/Settings.tsx": `<AmpersandProvider options={{ project: 'MY-PROJECT-NAME', apiKey: KEY }}>`,
  },
  "credential-in-env-file": {
    ".env": "VITE_AMPERSAND_PROJECT=eval-project\nVITE_AMPERSAND_API_KEY=[REDACTED]\n",
  },
};

test.each(Object.keys(changes))("%s", async (name) => {
  const files = changes[name] ?? {};
  const settings = appProjectSettings(
    Object.fromEntries(Object.entries(files).map(([path, text]) => [path, Buffer.from(text)])),
  );
  const recording = [
    ...Object.entries(files).flatMap(([path, text]) => [`${path}:`, text.trimEnd(), ""]),
    `projects: ${settings.projects.join(", ") || "none"}`,
    `files with credentials: ${settings.filesWithCredentials.join(", ") || "none"}`,
    "",
  ].join("\n");
  await expect(recording).toMatchFileSnapshot(`recordings/app-project/${name}.txt`);
});
