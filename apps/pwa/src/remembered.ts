/**
 * Whom Google's sign-in left on this device: the id only, never the token beside it. The key and the fields are those of Firebase,
 * read as in the loan app. Any doubt is null, and then nothing opens before the sign-in has said who is there.
 */
export function rememberedBy(apiKey: string, storage: Pick<Storage, 'getItem'>): string | null {
  try {
    const user: unknown = JSON.parse(storage.getItem(`firebase:authUser:${apiKey}:[DEFAULT]`) ?? 'null');
    if (typeof user !== 'object' || user === null) return null;
    const {uid, apiKey: key, appName} = user as Record<string, unknown>;
    return typeof uid === 'string' && uid.length > 0 && uid.length <= 128 && key === apiKey && appName === '[DEFAULT]' ? uid : null;
  } catch { return null; }
}
