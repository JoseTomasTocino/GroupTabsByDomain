import {
  BUCKET_KEYS,
  BUCKET_LABELS,
  DEFAULT_OPTIONS,
  TAB_GROUP_ID_NONE,
} from './constants.js';
import { classifyTabUrl } from './domainClassifier.js';

/**
 * Normalizes user options with safe defaults.
 *
 * @param {Partial<typeof DEFAULT_OPTIONS>} [rawOptions]
 */
export function normalizeOptions(rawOptions = {}) {
  return {
    scope: rawOptions.scope === 'all' ? 'all' : DEFAULT_OPTIONS.scope,
    singleTabDomains:
      rawOptions.singleTabDomains === 'standalone'
        ? 'standalone'
        : DEFAULT_OPTIONS.singleTabDomains,
    tabGroups: rawOptions.tabGroups === 'split' ? 'split' : DEFAULT_OPTIONS.tabGroups,
    mode: rawOptions.mode === 'windows' ? 'windows' : DEFAULT_OPTIONS.mode,
  };
}

/**
 * Builds a deterministic, strategy-agnostic grouping plan from a list of Chrome tabs.
 *
 * @param {Array<{
 *   id: number,
 *   windowId: number,
 *   url?: string,
 *   pendingUrl?: string,
 *   pinned?: boolean,
 *   incognito?: boolean,
 *   groupId?: number,
 *   index?: number,
 * }>} tabs
 * @param {Partial<typeof DEFAULT_OPTIONS>} [rawOptions]
 */
export function buildGroupingPlan(tabs, rawOptions = {}) {
  const options = normalizeOptions(rawOptions);

  const skipped = {
    incognito: 0,
    pinned: 0,
    grouped: 0,
  };

  /** @type {Map<number, number>} windowId -> total non-incognito tabs in that window */
  const totalTabsPerWindow = new Map();

  for (const tab of tabs) {
    if (tab.incognito) continue;
    totalTabsPerWindow.set(tab.windowId, (totalTabsPerWindow.get(tab.windowId) || 0) + 1);
  }

  /** @type {typeof tabs} */
  const eligibleTabs = [];

  for (const tab of tabs) {
    if (tab.incognito) {
      skipped.incognito += 1;
      continue;
    }

    if (tab.pinned) {
      skipped.pinned += 1;
      continue;
    }

    const isInTabGroup = typeof tab.groupId === 'number' && tab.groupId !== TAB_GROUP_ID_NONE;
    if (isInTabGroup && options.tabGroups === 'keep') {
      skipped.grouped += 1;
      continue;
    }

    eligibleTabs.push(tab);
  }

  /** @type {Map<string, { key: string, label: string, kind: 'domain' | 'special' | 'single', tabs: typeof tabs }>} */
  const initialBuckets = new Map();

  for (const tab of eligibleTabs) {
    const classification = classifyTabUrl(tab.url || tab.pendingUrl || '');
    let bucket = initialBuckets.get(classification.key);
    if (!bucket) {
      bucket = {
        key: classification.key,
        label: classification.label,
        kind: classification.kind,
        tabs: [],
      };
      initialBuckets.set(classification.key, bucket);
    }
    bucket.tabs.push(tab);
  }

  /** @type {Array<{ key: string, label: string, kind: 'domain' | 'special' | 'single', tabs: typeof tabs, tabIds: number[], alreadyGrouped: boolean }>} */
  const finalBuckets = [];
  /** @type {typeof tabs} */
  const singleTabDomainTabs = [];

  for (const bucket of initialBuckets.values()) {
    if (
      bucket.kind === 'domain' &&
      bucket.tabs.length === 1 &&
      options.singleTabDomains === 'together'
    ) {
      singleTabDomainTabs.push(bucket.tabs[0]);
      continue;
    }

    finalBuckets.push({
      ...bucket,
      tabIds: bucket.tabs.map((t) => t.id),
      alreadyGrouped: isBucketAlreadyDedicatedWindow(bucket.tabs, totalTabsPerWindow),
    });
  }

  if (singleTabDomainTabs.length > 0) {
    finalBuckets.push({
      key: BUCKET_KEYS.SINGLE_TAB_DOMAINS,
      label: BUCKET_LABELS.SINGLE_TAB_DOMAINS,
      kind: 'single',
      tabs: singleTabDomainTabs,
      tabIds: singleTabDomainTabs.map((t) => t.id),
      alreadyGrouped: isBucketAlreadyDedicatedWindow(singleTabDomainTabs, totalTabsPerWindow),
    });
  }

  // Sort buckets for predictable presentation:
  // multi-tab domains (largest first, then alphabetical), then single-tab bucket, then special bucket.
  const kindOrder = { domain: 0, single: 1, special: 2 };
  finalBuckets.sort((a, b) => {
    if (kindOrder[a.kind] !== kindOrder[b.kind]) {
      return kindOrder[a.kind] - kindOrder[b.kind];
    }
    if (b.tabs.length !== a.tabs.length) {
      return b.tabs.length - a.tabs.length;
    }
    return a.label.localeCompare(b.label);
  });

  const bucketsToCreate = finalBuckets.filter((b) => !b.alreadyGrouped);
  const tabsToMove = bucketsToCreate.reduce((sum, b) => sum + b.tabIds.length, 0);

  return {
    options,
    buckets: finalBuckets,
    summary: {
      totalEligibleTabs: eligibleTabs.length,
      tabsToMove,
      totalTargetWindows: finalBuckets.length,
      windowsToCreate: bucketsToCreate.length,
      alreadyGroupedWindows: finalBuckets.length - bucketsToCreate.length,
      skipped,
    },
  };
}

/**
 * Returns true if all tabs in the bucket already live in the same window
 * and that window contains no other tabs (pinned, grouped, or other domains).
 *
 * @param {Array<{ windowId: number }>} bucketTabs
 * @param {Map<number, number>} totalTabsPerWindow
 */
function isBucketAlreadyDedicatedWindow(bucketTabs, totalTabsPerWindow) {
  if (bucketTabs.length === 0) return true;
  const firstWindowId = bucketTabs[0].windowId;
  const allSameWindow = bucketTabs.every((t) => t.windowId === firstWindowId);
  if (!allSameWindow) return false;
  return totalTabsPerWindow.get(firstWindowId) === bucketTabs.length;
}
