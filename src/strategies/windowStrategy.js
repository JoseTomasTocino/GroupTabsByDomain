/**
 * Executes a GroupingPlan by placing each non-grouped bucket into its own
 * Chrome browser window (default window size).
 *
 * Accepts an injectable `chromeApi` for unit testing.
 *
 * @param {ReturnType<import('../core/groupingPlanner.js').buildGroupingPlan>} plan
 * @param {typeof chrome} [chromeApi]
 */
export async function executeWindowGroupingPlan(plan, chromeApi = chrome) {
  let windowsCreated = 0;
  let tabsMoved = 0;
  const errors = [];

  for (const bucket of plan.buckets) {
    if (bucket.alreadyGrouped || bucket.tabIds.length === 0) {
      continue;
    }

    const [firstTabId, ...restTabIds] = bucket.tabIds;

    try {
      const createdWindow = await chromeApi.windows.create({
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
          await chromeApi.tabs.move(restTabIds, {
            windowId: createdWindow.id,
            index: -1,
          });
          tabsMoved += restTabIds.length;
        } catch {
          // If one tab in the batch was closed mid-flight, fall back to moving individually.
          for (const tabId of restTabIds) {
            try {
              await chromeApi.tabs.move(tabId, {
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
