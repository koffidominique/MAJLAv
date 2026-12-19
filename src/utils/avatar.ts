const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmailForAvatar(email: string): string {
  return email.trim().toLowerCase();
}

/** Build a Gravatar URL from a normalized email without exposing the raw address. */
export async function getEmailAvatarUrl(email: string, size = 96): Promise<string | null> {
  const normalized = normalizeEmailForAvatar(email);
  if (!EMAIL_PATTERN.test(normalized) || !Number.isInteger(size) || size < 1 || size > 2048) {
    return null;
  }

  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) return null;

  try {
    const digest = await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
    const hash = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('');

    return `https://www.gravatar.com/avatar/${hash}?s=${size}&d=identicon`;
  } catch {
    return null;
  }
}
