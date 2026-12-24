import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";

describe("cli", () => {
  it("runs init, validate, diff, encrypt, decrypt, and doctor end-to-end", () => {
    const dir = mkdtempSync(join(tmpdir(), "envvault-cli-"));
    try {
      const envFile = join(dir, ".env");
      const schemaFile = join(dir, ".env.schema");
      const exampleFile = join(dir, ".env.example");
      const vaultFile = join(dir, ".env.vault");
      const restoredFile = join(dir, ".env.restored");
      const gitignoreFile = join(dir, ".gitignore");
      const pass = "fixture-passphrase-2026";

      writeFileSync(
        envFile,
        "PORT=4000\nAPI_URL=https://example.com\nAPP_SECRET=local-fixture-secret-value\n",
        "utf8",
      );
      writeFileSync(gitignoreFile, "node_modules/\n.env\n", "utf8");

      expect(runCli(["version"])).toBe(0);
      expect(
        runCli(["init", "--env", envFile, "--schema", schemaFile, "--example", exampleFile]),
      ).toBe(0);
      expect(runCli(["validate", "--env", envFile, "--schema", schemaFile, "--strict"])).toBe(0);
      expect(runCli(["diff", "--env", envFile, "--example", exampleFile, "--strict"])).toBe(0);
      expect(
        runCli(["encrypt", "--env", envFile, "--out", vaultFile, "--key", pass]),
      ).toBe(0);
      expect(
        runCli(["decrypt", "--in", vaultFile, "--out", restoredFile, "--key", pass]),
      ).toBe(0);
      expect(readFileSync(restoredFile, "utf8")).toBe(readFileSync(envFile, "utf8"));
      expect(runCli(["doctor", "--env", envFile, "--gitignore", gitignoreFile])).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("returns non-zero exit code for missing passphrase or unknown command", () => {
    expect(runCli(["unknown-cmd"])).toBe(2);
    expect(runCli(["encrypt", "--env", "nonexistent.env"])).toBe(2);
  });
});
