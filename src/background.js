import { MESSAGE_TYPES } from './core/constants.js';
import { buildGroupingPlan, normalizeOptions } from './core/groupingPlanner.js';
import { executeWindowGroupingPlan } from './strategies/windowStrategy.js';

/**
 * Resolves the target tabs for the requested scope while always ignoring
 * incognito windows and non-normal windows (e.g. DevTools, app popups).
 *
 * @param {'current' | 'all'} scope
 * @param {number | undefined} currentWindowId
 */
async function collectScopedTabs(scope, currentWindowId) {
  if (scope === 'all') {
    const windows = await chrome.windows.getAll({
      populate: true,
      windowTypes: ['normal'],
    });

    const tabs = [];
    for (const win of windows) {
      if (win.incognito || !Array.isArray(win.tabs)) continue;
      tabs.push(...win.tabs);
    }
    return { tabs, isIncognitoWindow: false };
  }

  let targetWindow = null;
  if (typeof currentWindowId === 'number') {
    try {
      targetWindow = await chrome.windows.get(currentWindowId, { populate: true });
    } catch {
      targetWindow = null;
    }
  }

  if (!targetWindow) {
    targetWindow = await chrome.windows.getLastFocused({
      populate: true,
      windowTypes: ['normal'],
    });
  }

  if (!targetWindow) {
    return { tabs: [], isIncognitoWindow: false };
  }

  if (targetWindow.incognito) {
    return { tabs: [], isIncognitoWindow: true };
  }

  return {
    tabs: Array.isArray(targetWindow.tabs) ? targetWindow.tabs : [],
    isIncognitoWindow: false,
  };
}

/**
 * Strategy dispatcher — structured so future modes (e.g., native Chrome Tab Groups)
 * can be added cleanly alongside the default window strategy.
 */
async function executePlanByMode(plan) {
  switch (plan.options.mode) {
    case 'windows':
    default:
      return executeWindowGroupingPlan(plan, chrome);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  if (message.type === MESSAGE_TYPES.PREVIEW_PLAN) {
    const options = normalizeOptions(message.options);
    collectScopedTabs(options.scope, message.currentWindowId)
      .then(({ tabs, isIncognitoWindow }) => {
        const plan = buildGroupingPlan(tabs, options);
        sendResponse({ ok: true, plan, isIncognitoWindow });
      })
      .catch((error) => {
        sendResponse({ ok: false, error: error.message || 'Failed to inspect tabs.' });
      });
    return true;
  }

  if (message.type === MESSAGE_TYPES.EXECUTE_PLAN) {
    const options = normalizeOptions(message.options);
    collectScopedTabs(options.scope, message.currentWindowId)
      .then(async ({ tabs, isIncognitoWindow }) => {
        if (isIncognitoWindow) {
          sendResponse({
            ok: true,
            isIncognitoWindow: true,
            plan: buildGroupingPlan([], options),
            result: { windowsCreated: 0, tabsMoved: 0, errors: [] },
          });
          return;
        }
        const plan = buildGroupingPlan(tabs, options);
        const result = await executePlanByMode(plan);
        sendResponse({ ok: true, isIncognitoWindow: false, plan, result });
      })
      .catch((error) => {
        sendResponse({ ok: false, error: error.message || 'Failed to group tabs.' });
      });
    return true;
  }

  return false;
});
