# Contributing to EnvVault

## Local Setup

```bash
git clone https://github.com/Elieseee/envvault.git
cd envvault
npm install
npm run build
npm test
```

## Quality Checks

```bash
npm run typecheck
npm run build
npm test
```

## Engineering Rules

- Zero runtime dependencies (Node.js 20+ built-ins only: `node:crypto`, `node:fs`, `node:path`, `node:child_process`).
- Never emit raw secret values in validation errors, drift reports, or doctor output.
- Never commit real credentials or secret-like literals in tests or documentation.
- Follow [Conventional Commits](https://www.conventionalcommits.org/).
