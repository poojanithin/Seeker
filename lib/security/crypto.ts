import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getServerEnv, requireEnv } from "@/lib/env";
import { sha256Hex } from "@/lib/security/hash";

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function getEncryptionKey(): Buffer {
  const env = getServerEnv();
  const rawKey = requireEnv(env, "TOKEN_ENCRYPTION_KEY", "platform OAuth tokens must be encrypted at rest");
  const key = Buffer.from(rawKey, "base64");

  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes");
  }

  return key;
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) {
    throw new Error("Cannot encrypt an empty secret");
  }

  const key = getEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [VERSION, iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(":");
}

export function decryptSecret(serialized: string): string {
  const [version, ivBase64, tagBase64, ciphertextBase64] = serialized.split(":");

  if (version !== VERSION || !ivBase64 || !tagBase64 || !ciphertextBase64) {
    throw new Error("Unsupported secret ciphertext format");
  }

  const key = getEncryptionKey();
  const iv = Buffer.from(ivBase64, "base64");
  const tag = Buffer.from(tagBase64, "base64");
  const ciphertext = Buffer.from(ciphertextBase64, "base64");

  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error("Invalid secret ciphertext metadata");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export function secretFingerprint(value: string): string {
  return sha256Hex(value).slice(0, 16);
}
