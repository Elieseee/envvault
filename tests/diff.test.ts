import { describe, expect, it } from "vitest";
import { diffEnvFiles, runDoctorAudit } from "../src/diff.js";

describe("diff & doctor", () => {
  it("detects missing, undocumented, and placeholder keys", () => {
    const report = diffEnvFiles(
      { PORT: "3000", EXTRA: "1", API_URL: "your_api_url" },
      { PORT: "3000", API_URL: "https://example.com", DB_URL: "postgres://localhost/db" },
    );

    expect(report.inSync).toBe(false);
    expect(report.missingInEnv).toEqual(["DB_URL"]);
    expect(report.extraInEnv).toEqual(["EXTRA"]);
    expect(report.placeholderKeys).toEqual(["API_URL"]);
  });

  it("flags missing .gitignore and unprotected .env as HIGH severity", () => {
    const missingIgnore = runDoctorAudit("PORT=3000\n", null);
    expect(missingIgnore.healthy).toBe(false);
    expect(missingIgnore.findings.some((f) => f.code === "MISSING_GITIGNORE")).toBe(true);

    const unprotected = runDoctorAudit("PORT=3000\n", "node_modules/\n");
    expect(unprotected.healthy).toBe(false);
    expect(unprotected.findings.some((f) => f.code === "ENV_NOT_IGNORED")).toBe(true);
  });

  it("passes doctor audit cleanly when .env is ignored and clean", () => {
    const report = runDoctorAudit(
      "PORT=3000\nAPP_SECRET=long-configured-value-123456\n",
      "node_modules/\n.env\n",
    );
    expect(report.healthy).toBe(true);
    expect(report.findings).toEqual([]);
  });
});
