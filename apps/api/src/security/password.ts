// Reutilizado de Betech (apps/api/src/security/password.ts): scrypt N=2^17, r=8, p=1, cola acotada.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const CURRENT_SCRYPT_PARAMETERS = Object.freeze({
  N: 2 ** 17,
  r: 8,
  p: 1,
  keyLength: 64
});

export const SCRYPT_MAXMEM_BYTES = 256 * 1024 * 1024;
export const MAX_CONCURRENT_PASSWORD_HASHES = 2;
const MAX_QUEUED_PASSWORD_HASHES = 8;
const SALT_LENGTH = 16;
const ALLOWED_SCRYPT_COSTS = new Set([2 ** 14, 2 ** 15, 2 ** 16, 2 ** 17]);

interface EncodedPassword {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

class PasswordHashQueue {
  private active = 0;
  private readonly waiters: Array<() => void> = [];

  async run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.active >= MAX_CONCURRENT_PASSWORD_HASHES) {
      if (this.waiters.length >= MAX_QUEUED_PASSWORD_HASHES) {
        throw new PasswordHashCapacityError();
      }
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    } else {
      this.active += 1;
    }

    try {
      return await operation();
    } finally {
      const next = this.waiters.shift();
      if (next) {
        next();
      } else {
        this.active -= 1;
      }
    }
  }
}

export class PasswordHashCapacityError extends Error {
  constructor() {
    super("Password hashing capacity is temporarily exhausted");
    this.name = "PasswordHashCapacityError";
  }
}

const hashQueue = new PasswordHashQueue();
let dummyHashPromise: Promise<string> | undefined;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const hash = await hashQueue.run(() => derive(password, salt, CURRENT_SCRYPT_PARAMETERS));
  return [
    "scrypt",
    "v1",
    CURRENT_SCRYPT_PARAMETERS.N,
    CURRENT_SCRYPT_PARAMETERS.r,
    CURRENT_SCRYPT_PARAMETERS.p,
    salt.toString("base64url"),
    hash.toString("base64url")
  ].join("$");
}

export async function verifyPassword(
  password: string,
  encoded: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  const parsed = parseEncodedPassword(encoded);
  if (!parsed) {
    await compare(password, await getDummyHash());
    return { valid: false, needsRehash: false };
  }

  const candidate = await compare(password, parsed);
  const valid = candidate.length === parsed.hash.length
    && timingSafeEqual(candidate, parsed.hash);
  return {
    valid,
    needsRehash: valid && !hasCurrentParameters(parsed)
  };
}

export async function getDummyPasswordHash(): Promise<string> {
  return getDummyHash();
}

function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(randomBytes(32).toString("base64url"));
  return dummyHashPromise;
}

function parseEncodedPassword(encoded: string): EncodedPassword | undefined {
  const parts = encoded.split("$");
  if (parts.length !== 7 || parts[0] !== "scrypt" || parts[1] !== "v1") {
    return undefined;
  }

  const N = Number(parts[2]);
  const r = Number(parts[3]);
  const p = Number(parts[4]);
  if (!ALLOWED_SCRYPT_COSTS.has(N) || r !== 8 || p !== 1) {
    return undefined;
  }

  try {
    const salt = Buffer.from(parts[5] ?? "", "base64url");
    const hash = Buffer.from(parts[6] ?? "", "base64url");
    if (salt.length !== SALT_LENGTH || hash.length !== CURRENT_SCRYPT_PARAMETERS.keyLength) {
      return undefined;
    }
    return { N, r, p, salt, hash };
  } catch {
    return undefined;
  }
}

function hasCurrentParameters(parsed: EncodedPassword): boolean {
  return parsed.N === CURRENT_SCRYPT_PARAMETERS.N
    && parsed.r === CURRENT_SCRYPT_PARAMETERS.r
    && parsed.p === CURRENT_SCRYPT_PARAMETERS.p
    && parsed.hash.length === CURRENT_SCRYPT_PARAMETERS.keyLength;
}

function compare(password: string, encoded: string): Promise<Buffer>;
function compare(password: string, encoded: EncodedPassword): Promise<Buffer>;
function compare(password: string, encoded: string | EncodedPassword): Promise<Buffer> {
  const parsed = typeof encoded === "string" ? parseEncodedPassword(encoded) : encoded;
  if (!parsed) {
    throw new Error("Cannot compare against an invalid password hash");
  }
  return hashQueue.run(() => derive(password, parsed.salt, parsed));
}

function derive(
  password: string,
  salt: Buffer,
  parameters: Pick<EncodedPassword, "N" | "r" | "p"> | typeof CURRENT_SCRYPT_PARAMETERS
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      CURRENT_SCRYPT_PARAMETERS.keyLength,
      {
        N: parameters.N,
        r: parameters.r,
        p: parameters.p,
        maxmem: SCRYPT_MAXMEM_BYTES
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(Buffer.from(derivedKey));
      }
    );
  });
}
