import { expect, test } from "vite-plus/test";
import {
  axisNames,
  combinationKey,
  impossible,
  isPossible,
  matrixSeed,
  pairKey,
  pairsIn,
  possiblePairs,
  samplePairwise,
  scenarioCount,
} from "../lib/matrix.ts";

const sample = samplePairwise();

test("covers every possible pair of values", () => {
  const covered = new Set(sample.flatMap(pairsIn));
  expect(
    possiblePairs()
      .map(pairKey)
      .filter((pair) => !covered.has(pair)),
  ).toEqual([]);
});

test("picks the configured number of distinct, possible combinations", () => {
  expect(sample).toHaveLength(scenarioCount);
  expect(new Set(sample.map(combinationKey)).size).toBe(scenarioCount);
  expect(sample.filter((combination) => !isPossible(combination))).toEqual([]);
});

test("never pairs values the matrix rules out", () => {
  const ruledOut = impossible.map(({ when }) => pairsIn(when)[0]);
  const covered = new Set(sample.flatMap(pairsIn));
  expect(ruledOut.filter((pair) => pair !== undefined && covered.has(pair))).toEqual([]);
});

test("picks the same combinations for the same seed, and others for another seed", () => {
  expect(samplePairwise(scenarioCount, matrixSeed)).toEqual(sample);
  expect(samplePairwise(scenarioCount, matrixSeed + 1)).not.toEqual(sample);
});

test("grows to 150 combinations by changing the count, keeping the first ones", () => {
  const grown = samplePairwise(150);
  expect(grown).toHaveLength(150);
  expect(new Set(grown.map(combinationKey)).size).toBe(150);
  expect(grown.slice(0, scenarioCount)).toEqual(sample);
});

test("records the sampled combinations", async () => {
  const table = [
    `| # | ${axisNames.join(" | ")} |`,
    `| --- | ${axisNames.map(() => "---").join(" | ")} |`,
    ...sample.map(
      (combination, index) =>
        `| ${index + 1} | ${axisNames.map((axis) => combination[axis]).join(" | ")} |`,
    ),
    "",
  ].join("\n");
  await expect(table).toMatchFileSnapshot("recordings/matrix/sample.txt");
});
