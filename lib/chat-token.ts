/**
 * Love Bazar — chat access tokens. SERVER ONLY (node:crypto).
 *
 * A guest customer has no account, so the conversation access token
 * IS the credential: 32 random bytes, base64url, shown to the
 * customer exactly once (kept in their browser's localStorage).
 * Only its SHA-256 hash is stored (chat_conversations.access_token_hash),
 * so a database leak does not hand out live chat access, and the
 * seller reading their own conversation row sees only the hash.
 *
 * Never import this into a client component.
 */
import { createHash, randomBytes } from "node:crypto";

export function generateChatToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashChatToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
