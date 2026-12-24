export { decryptVault, encryptVault, parseVaultEnvelope, serializeVault } from "./crypto.js";
export type { VaultEnvelope } from "./crypto.js";
export { diffEnvFiles, runDoctorAudit } from "./diff.js";
export type { DoctorFinding, DoctorReport, DriftReport } from "./diff.js";
export { parseEnv, redactValue, serializeEnv } from "./parser.js";
export type { EnvEntry, ParsedEnv } from "./parser.js";
export {
  generateExampleFromEnv,
  generateSchemaFromEnv,
  inferTypeName,
  parseSchema,
  validateEnv,
} from "./schema.js";
export type { SchemaRule, SchemaType, ValidationIssue, ValidationResult } from "./schema.js";
