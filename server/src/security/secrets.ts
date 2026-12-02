import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Format : IV (12 octets) ‖ étiquette (16 octets) ‖ texte chiffré.
const IV = 12;
const TAG = 16;

/** `context` lie le chiffré à son usage : recopié ailleurs, il ne se déchiffre pas. */
export function encryptSecret(plain: string, key: Buffer, context: string): Buffer {
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG });
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function decryptSecret(blob: Buffer, key: Buffer, context: string): string {
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, blob.subarray(0, IV), { authTagLength: TAG });
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(blob.subarray(IV, IV + TAG));
    return Buffer.concat([decipher.update(blob.subarray(IV + TAG)), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("déchiffrement impossible");
  }
}

export const randomToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest();
