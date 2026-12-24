import { describe, expect, it } from "vitest";
import { parseEnv, redactValue, serializeEnv } from "../src/parser.js";

describe("parser", () => {
  it("parses comments, export prefix, quotes, escapes, and inline comments", () => {
    const content = [
      "# comment",
      "export PORT=8080 # server port",
      'GREETING="hello\\nworld"',
      "SINGLE='keep # literal'",
      "EMPTY=",
    ].join("\n");

    const parsed = parseEnv(content);
    expect(parsed.values.PORT).toBe("8080");
    expect(parsed.values.GREETING).toBe("hello\nworld");
    expect(parsed.values.SINGLE).toBe("keep # literal");
    expect(parsed.values.EMPTY).toBe("");
    expect(parsed.duplicates).toEqual([]);
  });

  it("supports multiline quoted values", () => {
    const content = 'BANNER="line one\nline two"\nAFTER=ok\n';
    const parsed = parseEnv(content);
    expect(parsed.values.BANNER).toBe("line one\nline two");
    expect(parsed.values.AFTER).toBe("ok");
  });

  it("detects duplicate keys with line numbers", () => {
    const parsed = parseEnv("A=1\nB=2\nA=3\n");
    expect(parsed.values.A).toBe("3");
    expect(parsed.duplicates).toEqual([{ key: "A", lines: [1, 3] }]);
  });

  it("round-trips serialization safely", () => {
    const original = {
      PORT: "3000",
      MSG: "hello world # tag",
      MULTI: "a\nb",
    };
    const serialized = serializeEnv(original);
    expect(parseEnv(serialized).values).toEqual(original);
  });

  it("redacts sensitive values cleanly", () => {
    expect(redactValue("")).toBe("<empty>");
    expect(redactValue("abc")).toBe("***");
    expect(redactValue("abcdef")).toBe("a***f");
    expect(redactValue("abcdefghijklmnop")).toBe("ab***op");
  });
});
