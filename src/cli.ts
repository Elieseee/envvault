#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { decryptVault, encryptVault, parseVaultEnvelope, serializeVault } from "./crypto.js";
import { diffEnvFiles, runDoctorAudit } from "./diff.js";
import { parseEnv, redactValue } from "./parser.js";
import {
  generateExampleFromEnv,
  generateSchemaFromEnv,
  parseSchema,
  validateEnv,
} from "./schema.js";

const VERSION = "1.0.0";

function readFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  return undefined;
}

function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

function resolvePassphrase(args: string[]): string {
  const keyFlag = readFlag(args, "--key");
  const key = keyFlag ?? process.env.ENVVAULT_KEY ?? "";
  if (!key) {
    throw new Error("Missing passphrase. Pass --key <passphrase> or set ENVVAULT_KEY.");
  }
  return key;
}

function loadEnvFile(filePath: string): string {
  const full = resolve(filePath);
  if (!existsSync(full)) {
    throw new Error(`File not found: ${filePath}`);
  }
  return readFileSync(full, "utf8");
}

function printHelp(): void {
  console.log(`envvault v${VERSION} — Encrypted .env vaults, schema validation & drift audits

Usage:
  envvault init [--env .env] [--schema .env.schema] [--example .env.example]
  envvault validate [--env .env] [--schema .env.schema] [--strict] [--json]
  envvault diff [--env .env] [--example .env.example] [--strict] [--json]
  envvault encrypt [--env .env] [--out .env.vault] [--key <passphrase>]
  envvault decrypt [--in .env.vault] [--out .env] [--key <passphrase>]
  envvault run [--vault .env.vault | --env .env] [--key <passphrase>] -- <command...>
  envvault doctor [--env .env] [--gitignore .gitignore] [--json]
  envvault version`);
}

function cmdInit(args: string[]): number {
  const envPath = readFlag(args, "--env") ?? ".env";
  const schemaPath = readFlag(args, "--schema") ?? ".env.schema";
  const examplePath = readFlag(args, "--example") ?? ".env.example";
  const parsed = parseEnv(loadEnvFile(envPath));
  writeFileSync(resolve(schemaPath), generateSchemaFromEnv(parsed.values), "utf8");
  writeFileSync(resolve(examplePath), generateExampleFromEnv(parsed.values), "utf8");
  console.log(`Generated ${schemaPath} and redacted ${examplePath} (${parsed.entries.length} keys).`);
  return 0;
}

function cmdValidate(args: string[]): number {
  const envPath = readFlag(args, "--env") ?? ".env";
  const schemaPath = readFlag(args, "--schema") ?? ".env.schema";
  const strict = hasFlag(args, "--strict");
  const json = hasFlag(args, "--json");

  const parsedEnv = parseEnv(loadEnvFile(envPath));
  const rules = parseSchema(loadEnvFile(schemaPath));
  const result = validateEnv(parsedEnv.values, rules, strict);

  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.valid) {
    console.log(`[PASS] ${envPath} satisfies ${schemaPath} (${rules.length} rules).`);
  } else {
    console.error(`[FAIL] ${result.issues.length} validation issue(s):`);
    for (const issue of result.issues) {
      console.error(`  - [${issue.code}] ${issue.message} (got: ${issue.valuePreview})`);
    }
  }
  return result.valid ? 0 : 1;
}

function cmdDiff(args: string[]): number {
  const envPath = readFlag(args, "--env") ?? ".env";
  const examplePath = readFlag(args, "--example") ?? ".env.example";
  const strict = hasFlag(args, "--strict");
  const json = hasFlag(args, "--json");

  const report = diffEnvFiles(
    parseEnv(loadEnvFile(envPath)).values,
    parseEnv(loadEnvFile(examplePath)).values,
  );

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (report.inSync && report.placeholderKeys.length === 0) {
    console.log(`[PASS] ${envPath} is in sync with ${examplePath}.`);
  } else {
    if (report.missingInEnv.length > 0) {
      console.log(`Missing in ${envPath}: ${report.missingInEnv.join(", ")}`);
    }
    if (report.extraInEnv.length > 0) {
      console.log(`Undocumented in ${examplePath}: ${report.extraInEnv.join(", ")}`);
    }
    if (report.placeholderKeys.length > 0) {
      console.log(`Placeholder values: ${report.placeholderKeys.join(", ")}`);
    }
  }
  return report.inSync || !strict ? 0 : 1;
}

function cmdEncrypt(args: string[]): number {
  const envPath = readFlag(args, "--env") ?? ".env";
  const outPath = readFlag(args, "--out") ?? ".env.vault";
  const passphrase = resolvePassphrase(args);
  const plaintext = loadEnvFile(envPath);
  const envelope = encryptVault(plaintext, passphrase);
  writeFileSync(resolve(outPath), serializeVault(envelope), "utf8");
  const keyCount = parseEnv(plaintext).entries.length;
  console.log(`Encrypted ${keyCount} variable(s) into ${outPath} (AES-256-GCM + scrypt).`);
  return 0;
}

function cmdDecrypt(args: string[]): number {
  const inPath = readFlag(args, "--in") ?? ".env.vault";
  const outPath = readFlag(args, "--out") ?? ".env";
  const passphrase = resolvePassphrase(args);
  const envelope = parseVaultEnvelope(loadEnvFile(inPath));
  const plaintext = decryptVault(envelope, passphrase);
  writeFileSync(resolve(outPath), plaintext, { encoding: "utf8", mode: 0o600 });
  const keyCount = parseEnv(plaintext).entries.length;
  console.log(`Decrypted ${keyCount} variable(s) to ${outPath}.`);
  return 0;
}

function cmdDoctor(args: string[]): number {
  const envPath = readFlag(args, "--env") ?? ".env";
  const gitignorePath = readFlag(args, "--gitignore") ?? ".gitignore";
  const json = hasFlag(args, "--json");

  const envContent = existsSync(resolve(envPath)) ? readFileSync(resolve(envPath), "utf8") : null;
  const gitignoreContent = existsSync(resolve(gitignorePath))
    ? readFileSync(resolve(gitignorePath), "utf8")
    : null;

  const report = runDoctorAudit(envContent, gitignoreContent, envPath);
  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (report.findings.length === 0) {
    console.log(`[PASS] Security doctor found 0 issues for ${envPath}.`);
  } else {
    for (const f of report.findings) {
      console.log(`[${f.severity}] ${f.code}: ${f.message}`);
    }
  }
  return report.healthy ? 0 : 1;
}

function cmdRun(args: string[]): number {
  const sepIdx = args.indexOf("--");
  if (sepIdx === -1 || sepIdx === args.length - 1) {
    throw new Error("Usage: envvault run [--vault .env.vault | --env .env] -- <command...>");
  }
  const flagArgs = args.slice(0, sepIdx);
  const cmdParts = args.slice(sepIdx + 1);
  const vaultPath = readFlag(flagArgs, "--vault");
  const envPath = readFlag(flagArgs, "--env");

  let injected: Record<string, string>;
  if (vaultPath) {
    const passphrase = resolvePassphrase(flagArgs);
    const envelope = parseVaultEnvelope(loadEnvFile(vaultPath));
    injected = parseEnv(decryptVault(envelope, passphrase)).values;
  } else {
    injected = parseEnv(loadEnvFile(envPath ?? ".env")).values;
  }

  const res = spawnSync(cmdParts[0], cmdParts.slice(1), {
    stdio: "inherit",
    env: { ...process.env, ...injected },
    shell: process.platform === "win32",
  });
  return res.status ?? 1;
}

export function runCli(argv: string[]): number {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h") {
    printHelp();
    return 0;
  }
  if (command === "version" || command === "--version" || command === "-v") {
    console.log(`envvault ${VERSION}`);
    return 0;
  }

  try {
    switch (command) {
      case "init":
        return cmdInit(rest);
      case "validate":
        return cmdValidate(rest);
      case "diff":
        return cmdDiff(rest);
      case "encrypt":
        return cmdEncrypt(rest);
      case "decrypt":
        return cmdDecrypt(rest);
      case "doctor":
        return cmdDoctor(rest);
      case "run":
        return cmdRun(rest);
      default:
        console.error(`Unknown command '${command}'. Run 'envvault --help' for usage.`);
        return 2;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`error: ${msg.replace(/--key\s+\S+/, `--key ${redactValue("hidden")}`)}`);
    return 2;
  }
}

const isDirect =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("cli.js") || process.argv[1].endsWith("cli.ts"));

if (isDirect) {
  process.exitCode = runCli(process.argv.slice(2));
}
