export interface IssuedInvitation {
  link: string;
  expiresAt: string;
  id?: string;
  delivery?: 'accepted' | 'not_confirmed';
}

export function isIssuedInvitation(value: unknown): value is IssuedInvitation {
  if (typeof value !== 'object' || value === null || !('link' in value) || !('expiresAt' in value) ||
      typeof value.link !== 'string' || typeof value.expiresAt !== 'string' ||
      ('id' in value && (typeof value.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.id))) ||
      ('delivery' in value && value.delivery !== 'accepted' && value.delivery !== 'not_confirmed') ||
      !Number.isFinite(Date.parse(value.expiresAt))) {
    return false;
  }
  let link: URL;
  try {
    link = new URL(value.link);
  } catch (error: unknown) {
    if (error instanceof TypeError) return false;
    throw error;
  }
  return (link.protocol === 'https:' || link.protocol === 'http:') &&
    link.pathname === '/invitacion' && link.hash.length > 1;
}
