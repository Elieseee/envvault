import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

export interface VaultEnvelope {
  format: "envvault/v1";
  kdf: "scrypt";
  cipher: "aes-256-gcm";
  params: { N: number; r: number; p: number };
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  createdAt: string;
}

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;
const SALT_LEN = 16;
const IV_LEN = 12;

function deriveKey(passphrase: string, salt: Buffer, params = { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }): Buffer {
  if (!passphrase || passphrase.length < 4) {
    throw new Error("Passphrase must be at least 4 characters long.");
  }
  return scryptSync(passphrase, salt, KEY_LEN, params);
}

export function encryptVault(plaintext: string, passphrase: string): VaultEnvelope {
  const salt = randomBytes(SALT_LEN);
  const iv = randomBytes(IV_LEN);
  const params = { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P };
  const key = deriveKey(passphrase, salt, params);

  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    format: "envvault/v1",
    kdf: "scrypt",
    cipher: "aes-256-gcm",
    params,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
    createdAt: new Date().toISOString(),
  };
}

export function serializeVault(envelope: VaultEnvelope): string {
  return JSON.stringify(envelope, null, 2) + "\n";
}

export function parseVaultEnvelope(raw: string): VaultEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Vault file is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Vault envelope must be a JSON object.");
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.format !== "envvault/v1" || obj.cipher !== "aes-256-gcm" || obj.kdf !== "scrypt") {
    throw new Error("Unsupported vault format or cipher.");
  }
  for (const field of ["salt", "iv", "tag", "ciphertext"]) {
    if (typeof obj[field] !== "string" || !(obj[field] as string).length) {
      throw new Error(`Vault envelope missing required field '${field}'.`);
    }
  }
  const paramsObj = (obj.params ?? {}) as Record<string, unknown>;
  const N = typeof paramsObj.N === "number" ? paramsObj.N : SCRYPT_N;
  const r = typeof paramsObj.r === "number" ? paramsObj.r : SCRYPT_R;
  const p = typeof paramsObj.p === "number" ? paramsObj.p : SCRYPT_P;

  return {
    format: "envvault/v1",
    kdf: "scrypt",
    cipher: "aes-256-gcm",
    params: { N, r, p },
    salt: obj.salt as string,
    iv: obj.iv as string,
    tag: obj.tag as string,
    ciphertext: obj.ciphertext as string,
    createdAt: typeof obj.createdAt === "string" ? obj.createdAt : "",
  };
}

export function decryptVault(envelope: VaultEnvelope, passphrase: string): string {
  const salt = Buffer.from(envelope.salt, "base64");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64");
  const key = deriveKey(passphrase, salt, envelope.params);

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);

  try {
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    throw new Error("Failed to decrypt vault: wrong passphrase or tampered ciphertext.");
  }
}
