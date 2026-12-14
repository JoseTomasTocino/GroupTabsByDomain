export const TAB_GROUP_ID_NONE = -1;

export const BUCKET_KEYS = Object.freeze({
  SPECIAL: '__special__',
  SINGLE_TAB_DOMAINS: '__single_tab_domains__',
});

export const BUCKET_LABELS = Object.freeze({
  SPECIAL: 'Special & internal pages',
  SINGLE_TAB_DOMAINS: 'Single-tab domains',
});

export const DEFAULT_OPTIONS = Object.freeze({
  scope: 'current', // 'current' | 'all'
  singleTabDomains: 'together', // 'together' | 'standalone'
  tabGroups: 'keep', // 'keep' | 'split'
  mode: 'windows', // Future-ready: 'windows' (initial) | 'tabGroups' (future)
});

export const STORAGE_KEY = 'groupTabsByDomainOptions';

export const MESSAGE_TYPES = Object.freeze({
  PREVIEW_PLAN: 'PREVIEW_PLAN',
  EXECUTE_PLAN: 'EXECUTE_PLAN',
});
