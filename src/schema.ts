import { redactValue } from "./parser.js";

export type SchemaType =
  | { kind: "string" }
  | { kind: "int" }
  | { kind: "number" }
  | { kind: "boolean" }
  | { kind: "url" }
  | { kind: "email" }
  | { kind: "port" }
  | { kind: "enum"; options: string[] }
  | { kind: "regex"; pattern: string };

export interface SchemaRule {
  key: string;
  type: SchemaType;
  required: boolean;
  secret: boolean;
  defaultValue?: string;
}

export interface ValidationIssue {
  key: string;
  code: "MISSING_REQUIRED" | "INVALID_TYPE" | "UNDECLARED_KEY";
  message: string;
  valuePreview: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  resolved: Record<string, string>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SECRET_KEY_RE = /(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE|CREDENTIAL)/i;

function parseTypeToken(token: string): SchemaType {
  if (token.startsWith("enum(") && token.endsWith(")")) {
    const options = token
      .slice(5, -1)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (options.length === 0) throw new Error(`Empty enum definition: '${token}'`);
    return { kind: "enum", options };
  }
  if (token.startsWith("regex(") && token.endsWith(")")) {
    const pattern = token.slice(6, -1);
    // Validate regex compiles immediately
    new RegExp(pattern);
    return { kind: "regex", pattern };
  }
  switch (token) {
    case "string":
    case "int":
    case "number":
    case "boolean":
    case "url":
    case "email":
    case "port":
      return { kind: token };
    default:
      throw new Error(`Unsupported schema type '${token}'.`);
  }
}

export function parseSchema(content: string): SchemaRule[] {
  const rules: SchemaRule[] = [];
  for (const rawLine of content.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) {
      throw new Error(`Invalid schema line (missing '='): '${line}'`);
    }
    const key = line.slice(0, eqIdx).trim();
    const spec = line.slice(eqIdx + 1).trim();
    const tokens = spec.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      throw new Error(`Missing type specification for '${key}'.`);
    }

    const type = parseTypeToken(tokens[0]);
    let required = false;
    let optional = false;
    let secret = false;
    let defaultValue: string | undefined;

    for (const mod of tokens.slice(1)) {
      if (mod === "required") required = true;
      else if (mod === "optional") optional = true;
      else if (mod === "secret") secret = true;
      else if (mod.startsWith("default=")) {
        defaultValue = mod.slice("default=".length);
        optional = true;
      }
    }

    rules.push({
      key,
      type,
      required: required || (!optional && defaultValue === undefined),
      secret,
      defaultValue,
    });
  }
  return rules;
}

function matchesType(value: string, type: SchemaType): string | null {
  switch (type.kind) {
    case "string":
      return null;
    case "int":
      return /^-?\d+$/.test(value) ? null : "Expected an integer.";
    case "number":
      return Number.isFinite(Number(value)) && value.trim() !== ""
        ? null
        : "Expected a finite number.";
    case "boolean":
      return /^(?:true|false|1|0|yes|no)$/i.test(value)
        ? null
        : "Expected a boolean (true/false/1/0/yes/no).";
    case "url":
      try {
        new URL(value);
        return null;
      } catch {
        return "Expected a valid URL.";
      }
    case "email":
      return EMAIL_RE.test(value) ? null : "Expected a valid email address.";
    case "port": {
      if (!/^\d+$/.test(value)) return "Expected an integer port between 1 and 65535.";
      const port = Number(value);
      return port >= 1 && port <= 65535 ? null : "Port must be between 1 and 65535.";
    }
    case "enum":
      return type.options.includes(value)
        ? null
        : `Expected one of: ${type.options.join(", ")}.`;
    case "regex":
      return new RegExp(type.pattern).test(value)
        ? null
        : `Value does not match pattern /${type.pattern}/.`;
  }
}

export function validateEnv(
  envValues: Record<string, string>,
  rules: readonly SchemaRule[],
  strict = false,
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const resolved: Record<string, string> = {};
  const declaredKeys = new Set(rules.map((r) => r.key));

  for (const rule of rules) {
    const raw = envValues[rule.key];
    const hasValue = raw !== undefined && raw !== "";
    if (!hasValue) {
      if (rule.defaultValue !== undefined) {
        resolved[rule.key] = rule.defaultValue;
        continue;
      }
      if (rule.required) {
        issues.push({
          key: rule.key,
          code: "MISSING_REQUIRED",
          message: `Missing required variable '${rule.key}'.`,
          valuePreview: "<missing>",
        });
      }
      continue;
    }

    const typeErr = matchesType(raw, rule.type);
    if (typeErr) {
      issues.push({
        key: rule.key,
        code: "INVALID_TYPE",
        message: `${rule.key}: ${typeErr}`,
        valuePreview: rule.secret ? redactValue(raw) : raw,
      });
    } else {
      resolved[rule.key] = raw;
    }
  }

  if (strict) {
    for (const key of Object.keys(envValues)) {
      if (!declaredKeys.has(key)) {
        issues.push({
          key,
          code: "UNDECLARED_KEY",
          message: `Undeclared variable '${key}' not listed in schema.`,
          valuePreview: redactValue(envValues[key]),
        });
      }
    }
  }

  return { valid: issues.length === 0, issues, resolved };
}

export function inferTypeName(value: string): string {
  if (/^(?:true|false)$/i.test(value)) return "boolean";
  if (/^\d+$/.test(value)) {
    const num = Number(value);
    if (num >= 1 && num <= 65535 && value.length <= 5) return "int";
    return "int";
  }
  if (/^-?\d+\.\d+$/.test(value)) return "number";
  if (EMAIL_RE.test(value)) return "email";
  try {
    new URL(value);
    return "url";
  } catch {
    return "string";
  }
}

export function generateSchemaFromEnv(values: Record<string, string>): string {
  const lines = ["# Generated by envvault init"];
  for (const [key, value] of Object.entries(values)) {
    const isSecret = SECRET_KEY_RE.test(key);
    const inferred = key.endsWith("_PORT") || key === "PORT" ? "port" : inferTypeName(value);
    const suffix = isSecret ? "required secret" : "required";
    lines.push(`${key}=${inferred} ${suffix}`);
  }
  return lines.join("\n") + "\n";
}

export function generateExampleFromEnv(values: Record<string, string>): string {
  const lines = ["# Safe example environment file generated by envvault init"];
  for (const [key, value] of Object.entries(values)) {
    if (SECRET_KEY_RE.test(key)) {
      lines.push(`${key}=replace_with_${key.toLowerCase()}`);
    } else if (/^(?:true|false)$/i.test(value) || /^\d+$/.test(value)) {
      lines.push(`${key}=${value}`);
    } else {
      lines.push(`${key}=your_${key.toLowerCase()}`);
    }
  }
  return lines.join("\n") + "\n";
}
