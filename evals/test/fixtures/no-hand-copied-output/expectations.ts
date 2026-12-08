declare function test(name: string, run: () => void): void;
declare function expect(actual: string): {
  toBe(expected: string): void;
  toEqual(expected: string): void;
};

const output = (): string => "a";

test("inline four lines", () => {
  expect(output()).toBe("a\nb\nc\nd");
});

test("const holding four lines", () => {
  const expected = "a\nb\nc\nd";
  expect(output()).toBe(expected);
});

const moduleExpected = ["a", "b", "c", "d"].join("\n");

test("module const holding four lines", () => {
  expect(output()).toEqual(moduleExpected);
});

test("const holding three lines", () => {
  const expected = "a\nb\nc";
  expect(output()).toBe(expected);
});

test("let holding four lines", () => {
  let expected = "a\nb\nc\nd";
  expected = output();
  expect(output()).toBe(expected);
});

test("parameter", () => {
  const check = (expected: string) => expect(output()).toBe(expected);
  check("a");
});

test("inline one line", () => {
  expect(output()).toBe("a");
});

type Shared = string;
const Shared: Shared = "a\nb\nc\nd";

test("const sharing its name with a type", () => {
  expect(output()).toBe(Shared);
});
