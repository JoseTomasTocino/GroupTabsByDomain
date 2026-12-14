/**
 * Executes a GroupingPlan by placing each non-grouped bucket into its own
 * Chrome browser window (default window size).
 *
 * Accepts an injectable `chromeApi` for unit testing.
 *
 * @param {ReturnType<import('../core/groupingPlanner.js').buildGroupingPlan>} plan
 * @param {typeof chrome} [chromeApi]
 */
export async function executeWindowGroupingPlan(plan, chromeApi = null) {
  const createWindow = (opts) =>
    chromeApi ? chromeApi.windows.create(opts) : chrome.windows.create(opts);
  const moveTabs = (tabIds, opts) =>
    chromeApi ? chromeApi.tabs.move(tabIds, opts) : chrome.tabs.move(tabIds, opts);

  let windowsCreated = 0;
  let tabsMoved = 0;
  const errors = [];

  for (const bucket of plan.buckets) {
    if (bucket.alreadyGrouped || bucket.tabIds.length === 0) {
      continue;
    }

    const [firstTabId, ...restTabIds] = bucket.tabIds;

    try {
      const createdWindow = await createWindow({
        tabId: firstTabId,
        focused: false,
      });

      if (!createdWindow || typeof createdWindow.id !== 'number') {
        errors.push(`Could not create window for ${bucket.label}`);
        continue;
      }

      windowsCreated += 1;
      tabsMoved += 1;

      if (restTabIds.length > 0) {
        try {
          await moveTabs(restTabIds, {
            windowId: createdWindow.id,
            index: -1,
          });
          tabsMoved += restTabIds.length;
        } catch {
          // If one tab in the batch was closed mid-flight, fall back to moving individually.
          for (const tabId of restTabIds) {
            try {
              await moveTabs(tabId, {
                windowId: createdWindow.id,
                index: -1,
              });
              tabsMoved += 1;
            } catch (tabErr) {
              errors.push(`Skipped tab ${tabId} (${bucket.label}): ${tabErr.message}`);
            }
          }
        }
      }
    } catch (err) {
      errors.push(`Failed to group "${bucket.label}": ${err.message}`);
    }
  }

  return {
    windowsCreated,
    tabsMoved,
    errors,
  };
}
