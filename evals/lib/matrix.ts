export const scenarioCount = 30;
export const matrixSeed = 20261204;

export const axes = {
  provider: ["hubspot", "salesforce"],
  direction: ["read", "write", "read-write"],
  userState: ["new", "has-account", "adding-provider", "changing"],
  app: ["starter", "react-app", "backend"],
  destination: ["webhook-given", "not-said"],
  userPresent: ["answers", "away"],
  style: ["precise", "vague"],
} as const;

type Axes = typeof axes;
export type Axis = keyof Axes;
export type Combination = { [A in Axis]: Axes[A][number] };
type Assignment = Partial<Record<Axis, string>>;

const isAxis = (name: string): name is Axis => name in axes;
export const axisNames: Axis[] = Object.keys(axes).filter(isAxis);

export const impossible: { when: Partial<Combination>; because: string }[] = [
  {
    when: { direction: "write", destination: "webhook-given" },
    because: "a write-only integration has no destination",
  },
  {
    when: { app: "starter", userState: "adding-provider" },
    because: "the starter project is a fresh start; existing integrations live in the user's code",
  },
  {
    when: { app: "starter", userState: "changing" },
    because: "the starter project is a fresh start; existing integrations live in the user's code",
  },
];

export const isPossible = (assignment: Assignment): boolean =>
  !impossible.some(({ when }) =>
    axisNames.every((axis) => when[axis] === undefined || when[axis] === assignment[axis]),
  );

type Pair = { a: Axis; valueA: string; b: Axis; valueB: string };

export const pairKey = ({ a, valueA, b, valueB }: Pair) => `${a}=${valueA} ${b}=${valueB}`;

export function possiblePairs(): Pair[] {
  return axisNames.flatMap((a, i) =>
    axisNames.slice(i + 1).flatMap((b) =>
      axes[a].flatMap((valueA) =>
        axes[b].flatMap((valueB) => {
          const pair = { a, valueA, b, valueB };
          return isPossible({ [a]: valueA, [b]: valueB }) ? [pair] : [];
        }),
      ),
    ),
  );
}

export function pairsIn(assignment: Assignment): string[] {
  return axisNames.flatMap((a, i) =>
    axisNames.slice(i + 1).flatMap((b) => {
      const valueA = assignment[a];
      const valueB = assignment[b];
      return valueA === undefined || valueB === undefined
        ? []
        : [pairKey({ a, valueA, b, valueB })];
    }),
  );
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const shuffled = <T>(items: readonly T[], random: () => number): T[] =>
  items
    .map((item) => ({ item, order: random() }))
    .sort((x, y) => x.order - y.order)
    .map(({ item }) => item);

const candidatesPerPick = 50;
const uncoveredWeight = 1000;

function pick<T extends string>(values: readonly T[], chosen: string | undefined): T {
  const value = values.find((candidate) => candidate === chosen);
  if (value === undefined) throw new Error(`"${chosen}" is not one of ${values.join(", ")}`);
  return value;
}

const toCombination = (assignment: Assignment): Combination => ({
  provider: pick(axes.provider, assignment.provider),
  direction: pick(axes.direction, assignment.direction),
  userState: pick(axes.userState, assignment.userState),
  app: pick(axes.app, assignment.app),
  destination: pick(axes.destination, assignment.destination),
  userPresent: pick(axes.userPresent, assignment.userPresent),
  style: pick(axes.style, assignment.style),
});

export function parseCombination(value: unknown): Combination {
  const record = typeof value === "object" && value !== null ? value : {};
  return toCombination(
    Object.fromEntries(
      axisNames.map((axis): [Axis, string | undefined] => {
        const chosen: unknown = Reflect.get(record, axis);
        return [axis, typeof chosen === "string" ? chosen : undefined];
      }),
    ),
  );
}

export const combinationKey = (assignment: Assignment): string =>
  axisNames.map((axis) => assignment[axis]).join("-");

export function samplePairwise(count = scenarioCount, seed = matrixSeed): Combination[] {
  const random = seededRandom(seed);
  const pairs = possiblePairs();
  const timesCovered = new Map(pairs.map((pair) => [pairKey(pair), 0]));
  const weightOf = (pair: string) => {
    const times = timesCovered.get(pair) ?? 0;
    return times === 0 ? uncoveredWeight : 1 / (1 + times);
  };
  const score = (assignment: Assignment) =>
    pairsIn(assignment).reduce((sum, pair) => sum + weightOf(pair), 0);

  const candidate = (): Assignment => {
    const uncovered = pairs.filter((pair) => (timesCovered.get(pairKey(pair)) ?? 0) === 0);
    const seedPair = uncovered[Math.floor(random() * uncovered.length)];
    const assignment: Assignment = seedPair
      ? { [seedPair.a]: seedPair.valueA, [seedPair.b]: seedPair.valueB }
      : {};
    for (const axis of shuffled(axisNames, random)) {
      if (assignment[axis] !== undefined) continue;
      const options = shuffled(axes[axis], random)
        .map((value) => ({ ...assignment, [axis]: value }))
        .filter(isPossible);
      const best = options.reduce<Assignment | undefined>(
        (kept, option) => (kept === undefined || score(option) > score(kept) ? option : kept),
        undefined,
      );
      if (best === undefined) return {};
      Object.assign(assignment, best);
    }
    return assignment;
  };

  const chosen: Combination[] = [];
  const seen = new Set<string>();
  while (chosen.length < count) {
    let best: Assignment | undefined;
    for (let attempt = 0; attempt < candidatesPerPick; attempt++) {
      const option = candidate();
      if (!axisNames.every((axis) => option[axis] !== undefined)) continue;
      if (seen.has(combinationKey(option))) continue;
      if (best === undefined || score(option) > score(best)) best = option;
    }
    if (best === undefined) break;
    for (const pair of pairsIn(best)) timesCovered.set(pair, (timesCovered.get(pair) ?? 0) + 1);
    seen.add(combinationKey(best));
    chosen.push(toCombination(best));
  }
  return chosen;
}
