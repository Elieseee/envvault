import { describe, expect, it } from "vitest";
import {
  generateExampleFromEnv,
  generateSchemaFromEnv,
  parseSchema,
  validateEnv,
} from "../src/schema.js";

describe("schema", () => {
  const schemaText = [
    "NAME=string required",
    "RETRIES=int default=3",
    "RATIO=number optional",
    "DEBUG=boolean default=false",
    "API_URL=url required",
    "ADMIN_EMAIL=email required",
    "PORT=port required",
    "NODE_ENV=enum(development,staging,production) required",
    "RELEASE_TAG=regex(^v\\d+\\.\\d+\\.\\d+$) optional",
    "API_TOKEN=string required secret",
  ].join("\n");

  it("validates all 9 supported schema types and fills defaults", () => {
    const rules = parseSchema(schemaText);
    const result = validateEnv(
      {
        NAME: "envvault",
        RATIO: "0.75",
        API_URL: "https://example.com/api",
        ADMIN_EMAIL: "admin@example.com",
        PORT: "3000",
        NODE_ENV: "production",
        RELEASE_TAG: "v1.0.0",
        API_TOKEN: "placeholder-value-1234",
      },
      rules,
    );

    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.resolved.RETRIES).toBe("3");
    expect(result.resolved.DEBUG).toBe("false");
  });

  it("reports missing keys, invalid types, and undeclared keys in strict mode", () => {
    const rules = parseSchema(schemaText);
    const result = validateEnv(
      {
        NAME: "app",
        API_URL: "not-a-url",
        ADMIN_EMAIL: "bad-email",
        PORT: "99999",
        NODE_ENV: "qa",
        EXTRA_VAR: "surprise",
      },
      rules,
      true,
    );

    expect(result.valid).toBe(false);
    const codes = result.issues.map((i) => i.code);
    expect(codes).toContain("MISSING_REQUIRED");
    expect(codes).toContain("INVALID_TYPE");
    expect(codes).toContain("UNDECLARED_KEY");
  });

  it("generates schema and redacted .env.example from existing env values", () => {
    const values = {
      PORT: "8080",
      API_URL: "https://example.com",
      APP_SECRET: "super-long-synthetic-value",
      ENABLE_CACHE: "true",
    };
    const schema = generateSchemaFromEnv(values);
    const example = generateExampleFromEnv(values);

    expect(schema).toContain("PORT=port required");
    expect(schema).toContain("APP_SECRET=string required secret");
    expect(schema).toContain("ENABLE_CACHE=boolean required");
    expect(example).toContain("APP_SECRET=replace_with_app_secret");
    expect(example).not.toContain("super-long-synthetic-value");
  });
});
