import { BUCKET_KEYS, BUCKET_LABELS } from './constants.js';

/**
 * Classifies a tab URL into either a standard web domain or the shared
 * special/internal pages bucket.
 *
 * @param {string | undefined | null} rawUrl
 * @returns {{ kind: 'domain' | 'special', key: string, label: string }}
 */
export function classifyTabUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return {
      kind: 'special',
      key: BUCKET_KEYS.SPECIAL,
      label: BUCKET_LABELS.SPECIAL,
    };
  }

  try {
    const parsed = new URL(rawUrl);
    const isWebProtocol = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    const hostname = parsed.hostname ? parsed.hostname.toLowerCase() : '';

    if (!isWebProtocol || !hostname) {
      return {
        kind: 'special',
        key: BUCKET_KEYS.SPECIAL,
        label: BUCKET_LABELS.SPECIAL,
      };
    }

    return {
      kind: 'domain',
      key: hostname,
      label: hostname,
    };
  } catch {
    return {
      kind: 'special',
      key: BUCKET_KEYS.SPECIAL,
      label: BUCKET_LABELS.SPECIAL,
    };
  }
}
