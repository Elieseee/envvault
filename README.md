# EnvVault

[![CI](https://github.com/Elieseee/envvault/actions/workflows/ci.yml/badge.svg)](https://github.com/Elieseee/envvault/actions/workflows/ci.yml)
[![Node 20+](https://img.shields.io/badge/node-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-brightgreen)](#installation)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**EnvVault** is a zero-dependency TypeScript CLI and library for managing environment variables safely across teams and CI pipelines: **AES-256-GCM** encrypted `.env.vault` files (`scrypt` KDF), strict `.env.schema` type validation, `.env` ↔ `.env.example` drift detection, security doctor audits, and secret-free runtime injection.

---

## Features

- **Zero Runtime Dependencies** — Built exclusively on Node.js 20+ standard modules (`node:crypto`, `node:fs`, `node:path`, `node:child_process`).
- **Authenticated Encryption (`envvault/v1`)** — `scrypt` key derivation (`N=16384, r=8, p=1`), unique random 16-byte salt & 12-byte IV per write, and `AES-256-GCM` with 16-byte auth tag tamper detection.
- **Strict `.env.schema` Validation** — Validates `string`, `int`, `number`, `boolean`, `url`, `email`, `port`, `enum(a,b,c)`, and `regex(...)` with `required`, `optional`, `secret`, and `default=...` modifiers. Validation errors automatically redact `secret` values.
- **Drift Detection (`diff`)** — Flags missing keys, undocumented extra variables, and lingering placeholder values.
- **Zero-Disk Execution (`run`)** — Decrypts `.env.vault` strictly in memory and injects variables into a child process without writing plaintext `.env` files to disk.
- **Security Doctor (`doctor`)** — Verifies `.gitignore` coverage, detects duplicate keys, placeholder credentials, and unusually short sensitive values.
- **Typed Library API** — Exported ESM module with full `.d.ts` declarations.

---

## Installation

```bash
git clone https://github.com/Elieseee/envvault.git
cd envvault
npm install
npm run build
npm link
```

Or run directly with Node:

```bash
node dist/cli.js --help
```

---

## CLI Quickstart

```bash
# 1. Infer .env.schema and generate a redacted .env.example from your .env
envvault init

# 2. Validate .env against .env.schema (fail on undeclared keys with --strict)
envvault validate --strict

# 3. Check drift between .env and .env.example
envvault diff --strict

# 4. Run security hygiene checks (.gitignore, duplicates, placeholders)
envvault doctor

# 5. Encrypt .env into a committable .env.vault (set ENVVAULT_KEY or pass --key)
export ENVVAULT_KEY="your-strong-passphrase"
envvault encrypt --env .env --out .env.vault

# 6. Inject decrypted secrets into any process without writing plaintext to disk
envvault run --vault .env.vault -- node server.js

# 7. Decrypt back to disk when needed (written with 0600 permissions)
envvault decrypt --in .env.vault --out .env
```

---

## `.env.schema` Format

```ini
PORT=port default=3000
NODE_ENV=enum(development,staging,production) required
DATABASE_URL=url required secret
ADMIN_EMAIL=email required
ENABLE_METRICS=boolean default=false
RELEASE_TAG=regex(^v\d+\.\d+\.\d+$) optional
```

---

## Programmatic API

```ts
import {
  decryptVault,
  encryptVault,
  parseEnv,
  parseSchema,
  validateEnv,
} from "envvault";

const env = parseEnv("PORT=8080\nMODE=production\n");
const rules = parseSchema("PORT=port required\nMODE=enum(development,production) required");
const check = validateEnv(env.values, rules, true);

if (!check.valid) throw new Error("Invalid environment configuration");

const vault = encryptVault("PORT=8080\n", process.env.ENVVAULT_KEY!);
const plaintext = decryptVault(vault, process.env.ENVVAULT_KEY!);
```

---

## Development

```bash
npm run typecheck
npm run build
npm test
```

## License

Released under the [MIT License](LICENSE).
