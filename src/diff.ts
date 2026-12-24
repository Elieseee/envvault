import { parseEnv, redactValue } from "./parser.js";

export interface DriftReport {
  inSync: boolean;
  missingInEnv: string[];
  extraInEnv: string[];
  placeholderKeys: string[];
}

export interface DoctorFinding {
  severity: "HIGH" | "MEDIUM" | "LOW";
  code: string;
  message: string;
}

export interface DoctorReport {
  healthy: boolean;
  findings: DoctorFinding[];
}

const PLACEHOLDER_RE = /(?:changeme|placeholder|example|replace_with|your_|dummy|todo)/i;
const SENSITIVE_KEY_RE = /(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE)/i;

export function diffEnvFiles(envValues: Record<string, string>, exampleValues: Record<string, string>): DriftReport {
  const envKeys = new Set(Object.keys(envValues));
  const exampleKeys = new Set(Object.keys(exampleValues));

  const missingInEnv = [...exampleKeys].filter((k) => !envKeys.has(k) || envValues[k] === "").sort();
  const extraInEnv = [...envKeys].filter((k) => !exampleKeys.has(k)).sort();
  const placeholderKeys = [...envKeys]
    .filter((k) => PLACEHOLDER_RE.test(envValues[k]))
    .sort();

  return {
    inSync: missingInEnv.length === 0 && extraInEnv.length === 0,
    missingInEnv,
    extraInEnv,
    placeholderKeys,
  };
}

export function runDoctorAudit(
  envContent: string | null,
  gitignoreContent: string | null,
  envFileName = ".env",
): DoctorReport {
  const findings: DoctorFinding[] = [];

  // 1. Check .gitignore protection
  if (gitignoreContent === null) {
    findings.push({
      severity: "HIGH",
      code: "MISSING_GITIGNORE",
      message: "No .gitignore file found — plaintext .env files risk being committed.",
    });
  } else {
    const lines = gitignoreContent
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    const coversEnv = lines.some((l) => l === envFileName || l === ".env" || l === ".env*");
    if (!coversEnv) {
      findings.push({
        severity: "HIGH",
        code: "ENV_NOT_IGNORED",
        message: `'${envFileName}' is not ignored in .gitignore.`,
      });
    }
  }

  // 2. Inspect .env entries if present
  if (envContent !== null) {
    const parsed = parseEnv(envContent);
    for (const dup of parsed.duplicates) {
      findings.push({
        severity: "MEDIUM",
        code: "DUPLICATE_KEY",
        message: `Duplicate key '${dup.key}' defined on lines ${dup.lines.join(", ")}.`,
      });
    }
    for (const [key, value] of Object.entries(parsed.values)) {
      if (PLACEHOLDER_RE.test(value)) {
        findings.push({
          severity: "MEDIUM",
          code: "PLACEHOLDER_VALUE",
          message: `Variable '${key}' still contains a placeholder value (${redactValue(value)}).`,
        });
      } else if (SENSITIVE_KEY_RE.test(key) && value.length > 0 && value.length < 12) {
        findings.push({
          severity: "LOW",
          code: "WEAK_SECRET",
          message: `Sensitive variable '${key}' is unusually short (${value.length} chars).`,
        });
      }
    }
  }

  return {
    healthy: !findings.some((f) => f.severity === "HIGH"),
    findings,
  };
}
