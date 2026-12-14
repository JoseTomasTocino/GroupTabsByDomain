import test from 'node:test';
import assert from 'node:assert/strict';

import { BUCKET_KEYS, TAB_GROUP_ID_NONE } from '../src/core/constants.js';
import { classifyTabUrl } from '../src/core/domainClassifier.js';
import { buildGroupingPlan } from '../src/core/groupingPlanner.js';
import { executeWindowGroupingPlan } from '../src/strategies/windowStrategy.js';

test('classifyTabUrl handles standard web domains and special URLs', () => {
  assert.deepEqual(classifyTabUrl('https://GitHub.com/user/repo'), {
    kind: 'domain',
    key: 'github.com',
    label: 'github.com',
  });

  assert.deepEqual(classifyTabUrl('https://mail.google.com/mail/u/0/'), {
    kind: 'domain',
    key: 'mail.google.com',
    label: 'mail.google.com',
  });

  assert.deepEqual(classifyTabUrl('http://localhost:3000/dashboard'), {
    kind: 'domain',
    key: 'localhost',
    label: 'localhost',
  });

  for (const specialUrl of [
    'chrome://extensions',
    'chrome://newtab/',
    'chrome-extension://abcdef/popup.html',
    'about:blank',
    'file:///C:/Users/Jose/notes.txt',
    'data:text/html,<h1>Hi</h1>',
    '',
    null,
    undefined,
  ]) {
    const res = classifyTabUrl(specialUrl);
    assert.equal(res.kind, 'special', `Expected special for ${String(specialUrl)}`);
    assert.equal(res.key, BUCKET_KEYS.SPECIAL);
  }
});

test('groups multi-tab domains and combines single-tab domains when singleTabDomains=together', () => {
  const tabs = [
    { id: 1, windowId: 10, url: 'https://github.com/a', groupId: TAB_GROUP_ID_NONE },
    { id: 2, windowId: 10, url: 'https://github.com/b', groupId: TAB_GROUP_ID_NONE },
    { id: 3, windowId: 10, url: 'https://example.com', groupId: TAB_GROUP_ID_NONE },
    { id: 4, windowId: 10, url: 'https://news.ycombinator.com', groupId: TAB_GROUP_ID_NONE },
  ];

  const plan = buildGroupingPlan(tabs, { singleTabDomains: 'together' });

  assert.equal(plan.summary.totalEligibleTabs, 4);
  assert.equal(plan.summary.windowsToCreate, 2);

  const githubBucket = plan.buckets.find((b) => b.key === 'github.com');
  const singleBucket = plan.buckets.find((b) => b.key === BUCKET_KEYS.SINGLE_TAB_DOMAINS);

  assert.deepEqual(githubBucket.tabIds, [1, 2]);
  assert.deepEqual(singleBucket.tabIds, [3, 4]);
});

test('gives single-tab domains standalone windows when singleTabDomains=standalone', () => {
  const tabs = [
    { id: 1, windowId: 10, url: 'https://github.com/a', groupId: TAB_GROUP_ID_NONE },
    { id: 2, windowId: 10, url: 'https://example.com', groupId: TAB_GROUP_ID_NONE },
    { id: 3, windowId: 10, url: 'chrome://settings', groupId: TAB_GROUP_ID_NONE },
    { id: 4, windowId: 10, url: 'about:blank', groupId: TAB_GROUP_ID_NONE },
  ];

  const plan = buildGroupingPlan(tabs, { singleTabDomains: 'standalone' });

  assert.equal(plan.summary.windowsToCreate, 3);
  assert.ok(plan.buckets.some((b) => b.key === 'github.com' && b.tabIds.length === 1));
  assert.ok(plan.buckets.some((b) => b.key === 'example.com' && b.tabIds.length === 1));
  // Special URLs are ALWAYS grouped together even when singleTabDomains=standalone
  const specialBucket = plan.buckets.find((b) => b.key === BUCKET_KEYS.SPECIAL);
  assert.deepEqual(specialBucket.tabIds, [3, 4]);
});

test('keeps subdomains separate by exact hostname', () => {
  const tabs = [
    { id: 1, windowId: 10, url: 'https://mail.google.com', groupId: TAB_GROUP_ID_NONE },
    { id: 2, windowId: 10, url: 'https://mail.google.com/chat', groupId: TAB_GROUP_ID_NONE },
    { id: 3, windowId: 10, url: 'https://docs.google.com/doc/1', groupId: TAB_GROUP_ID_NONE },
    { id: 4, windowId: 10, url: 'https://docs.google.com/doc/2', groupId: TAB_GROUP_ID_NONE },
  ];

  const plan = buildGroupingPlan(tabs);
  assert.equal(plan.buckets.length, 2);
  assert.deepEqual(
    plan.buckets.map((b) => b.key).sort(),
    ['docs.google.com', 'mail.google.com'],
  );
});

test('ignores pinned tabs and incognito tabs', () => {
  const tabs = [
    { id: 1, windowId: 10, url: 'https://github.com/a', pinned: true, groupId: TAB_GROUP_ID_NONE },
    { id: 2, windowId: 10, url: 'https://github.com/b', pinned: false, groupId: TAB_GROUP_ID_NONE },
    { id: 3, windowId: 10, url: 'https://github.com/c', pinned: false, groupId: TAB_GROUP_ID_NONE },
    { id: 4, windowId: 99, url: 'https://secret.com', incognito: true, groupId: TAB_GROUP_ID_NONE },
  ];

  const plan = buildGroupingPlan(tabs);
  assert.equal(plan.summary.skipped.pinned, 1);
  assert.equal(plan.summary.skipped.incognito, 1);
  assert.equal(plan.summary.totalEligibleTabs, 2);
  assert.equal(plan.summary.windowsToCreate, 1);
  assert.deepEqual(plan.buckets[0].tabIds, [2, 3]);
});

test('respects tabGroups option (keep vs split)', () => {
  const tabs = [
    { id: 1, windowId: 10, url: 'https://github.com/a', groupId: 42 },
    { id: 2, windowId: 10, url: 'https://example.com/a', groupId: 42 },
    { id: 3, windowId: 10, url: 'https://github.com/b', groupId: TAB_GROUP_ID_NONE },
    { id: 4, windowId: 10, url: 'https://github.com/c', groupId: TAB_GROUP_ID_NONE },
  ];

  const keepPlan = buildGroupingPlan(tabs, { tabGroups: 'keep' });
  assert.equal(keepPlan.summary.skipped.grouped, 2);
  assert.equal(keepPlan.summary.totalEligibleTabs, 2);
  assert.deepEqual(keepPlan.buckets[0].tabIds, [3, 4]);

  const splitPlan = buildGroupingPlan(tabs, { tabGroups: 'split', singleTabDomains: 'standalone' });
  assert.equal(splitPlan.summary.skipped.grouped, 0);
  assert.equal(splitPlan.summary.totalEligibleTabs, 4);
  const githubBucket = splitPlan.buckets.find((b) => b.key === 'github.com');
  assert.deepEqual(githubBucket.tabIds, [1, 3, 4]);
});

test('marks buckets that already occupy a dedicated window as alreadyGrouped', () => {
  const tabs = [
    { id: 1, windowId: 10, url: 'https://github.com/a', groupId: TAB_GROUP_ID_NONE },
    { id: 2, windowId: 10, url: 'https://github.com/b', groupId: TAB_GROUP_ID_NONE },
    { id: 3, windowId: 20, url: 'https://example.com/a', groupId: TAB_GROUP_ID_NONE },
    { id: 4, windowId: 20, url: 'https://mozilla.org/a', groupId: TAB_GROUP_ID_NONE },
  ];

  const plan = buildGroupingPlan(tabs, { scope: 'all', singleTabDomains: 'standalone' });
  const githubBucket = plan.buckets.find((b) => b.key === 'github.com');
  assert.equal(githubBucket.alreadyGrouped, true);
  assert.equal(plan.summary.alreadyGroupedWindows, 1);
  assert.equal(plan.summary.windowsToCreate, 2);
});

test('executeWindowGroupingPlan creates windows and moves remaining tabs', async () => {
  const createdWindows = [];
  const movedCalls = [];
  let nextWinId = 100;

  const mockChrome = {
    windows: {
      async create(opts) {
        const win = { id: nextWinId++, ...opts };
        createdWindows.push(win);
        return win;
      },
    },
    tabs: {
      async move(tabIds, moveProps) {
        movedCalls.push({ tabIds, moveProps });
      },
    },
  };

  const tabs = [
    { id: 1, windowId: 10, url: 'https://github.com/1', groupId: TAB_GROUP_ID_NONE },
    { id: 2, windowId: 10, url: 'https://github.com/2', groupId: TAB_GROUP_ID_NONE },
    { id: 3, windowId: 10, url: 'https://github.com/3', groupId: TAB_GROUP_ID_NONE },
    { id: 4, windowId: 10, url: 'chrome://settings', groupId: TAB_GROUP_ID_NONE },
  ];

  const plan = buildGroupingPlan(tabs);
  const result = await executeWindowGroupingPlan(plan, mockChrome);

  assert.equal(result.windowsCreated, 2);
  assert.equal(result.tabsMoved, 4);
  assert.equal(result.errors.length, 0);

  assert.deepEqual(createdWindows, [
    { id: 100, tabId: 1, focused: false },
    { id: 101, tabId: 4, focused: false },
  ]);
  assert.deepEqual(movedCalls, [
    { tabIds: [2, 3], moveProps: { windowId: 100, index: -1 } },
  ]);
});
