import { describe, expect, it } from "vitest";
import { decryptVault, encryptVault, parseVaultEnvelope, serializeVault } from "../src/crypto.js";

describe("crypto", () => {
  const pass = "vault-passphrase-fixture";
  const secretPayload = "PORT=5432\nDB_URL=postgres://localhost:5432/app\n";

  it("round-trips AES-256-GCM encryption and decryption", () => {
    const envelope = encryptVault(secretPayload, pass);
    const json = serializeVault(envelope);
    const parsed = parseVaultEnvelope(json);

    expect(parsed.format).toBe("envvault/v1");
    expect(parsed.cipher).toBe("aes-256-gcm");
    expect(parsed.kdf).toBe("scrypt");
    expect(decryptVault(parsed, pass)).toBe(secretPayload);
  });

  it("generates unique random salt and IV on every encryption", () => {
    const a = encryptVault(secretPayload, pass);
    const b = encryptVault(secretPayload, pass);
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("rejects wrong passphrase and tampered auth tag", () => {
    const env = encryptVault(secretPayload, pass);
    expect(() => decryptVault(env, "wrong-passphrase")).toThrow(/Failed to decrypt/);

    const badTag = Buffer.from(env.tag, "base64");
    badTag[0] ^= 0xff;
    expect(() => decryptVault({ ...env, tag: badTag.toString("base64") }, pass)).toThrow(
      /Failed to decrypt/,
    );
  });

  it("validates passphrase length and envelope structure", () => {
    expect(() => encryptVault("A=1", "ab")).toThrow(/at least 4/);
    expect(() => parseVaultEnvelope("{bad")).toThrow(/valid JSON/);
    expect(() => parseVaultEnvelope(JSON.stringify({ format: "legacy" }))).toThrow(/Unsupported/);
  });
});
