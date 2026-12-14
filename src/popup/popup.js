import { DEFAULT_OPTIONS, MESSAGE_TYPES, STORAGE_KEY } from '../core/constants.js';
import { normalizeOptions } from '../core/groupingPlanner.js';

const optionsForm = document.getElementById('options-form');
const summaryText = document.getElementById('summary-text');
const skippedText = document.getElementById('skipped-text');
const groupBtn = document.getElementById('group-btn');
const statusBanner = document.getElementById('status-banner');

const confirmDialog = document.getElementById('confirm-dialog');
const confirmSummary = document.getElementById('confirm-summary');
const confirmBucketList = document.getElementById('confirm-bucket-list');

let currentWindowId = undefined;
let latestPreview = null;

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function readFormOptions() {
  const formData = new FormData(optionsForm);
  return normalizeOptions({
    scope: formData.get('scope'),
    singleTabDomains: formData.get('singleTabDomains'),
    tabGroups: formData.get('tabGroups'),
  });
}

function applyOptionsToForm(options) {
  for (const [name, value] of Object.entries(options)) {
    const input = optionsForm.querySelector(`input[name="${name}"][value="${value}"]`);
    if (input) {
      input.checked = true;
    }
  }
}

async function loadSavedOptions() {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    return normalizeOptions(stored[STORAGE_KEY] || DEFAULT_OPTIONS);
  } catch {
    return { ...DEFAULT_OPTIONS };
  }
}

async function saveOptions(options) {
  try {
    await chrome.storage.local.set({ [STORAGE_KEY]: options });
  } catch {
    // Non-fatal if storage is unavailable
  }
}

function showStatus(message, isError = false) {
  statusBanner.textContent = message;
  statusBanner.classList.toggle('is-error', isError);
  statusBanner.hidden = false;
}

function clearStatus() {
  statusBanner.hidden = true;
  statusBanner.textContent = '';
  statusBanner.classList.remove('is-error');
}

function renderPreview(response) {
  if (!response || !response.ok) {
    summaryText.textContent = response?.error || 'Could not inspect open tabs.';
    skippedText.hidden = true;
    groupBtn.disabled = true;
    return;
  }

  if (response.isIncognitoWindow) {
    summaryText.textContent = 'Incognito windows are ignored.';
    skippedText.textContent = 'Switch to a regular Chrome window or select "all windows".';
    skippedText.hidden = false;
    groupBtn.disabled = true;
    return;
  }

  const { summary } = response.plan;
  const skippedParts = [];
  if (summary.skipped.pinned > 0) {
    skippedParts.push(`${summary.skipped.pinned} pinned`);
  }
  if (summary.skipped.grouped > 0) {
    skippedParts.push(`${summary.skipped.grouped} in tab groups`);
  }

  if (skippedParts.length > 0) {
    skippedText.textContent = `Untouched: ${skippedParts.join(', ')}.`;
    skippedText.hidden = false;
  } else {
    skippedText.hidden = true;
  }

  if (summary.totalEligibleTabs === 0) {
    summaryText.textContent = 'No eligible tabs to group.';
    groupBtn.disabled = true;
    return;
  }

  if (summary.windowsToCreate === 0) {
    summaryText.textContent = 'Tabs are already grouped by domain.';
    groupBtn.disabled = true;
    return;
  }

  summaryText.textContent = `Ready to move ${pluralize(summary.tabsToMove, 'tab')} into ${pluralize(summary.windowsToCreate, 'new window')}.`;
  groupBtn.disabled = false;
}

async function refreshPreview() {
  const options = readFormOptions();
  summaryText.textContent = 'Scanning open tabs…';
  groupBtn.disabled = true;

  try {
    const response = await chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.PREVIEW_PLAN,
      options,
      currentWindowId,
    });
    latestPreview = response;
    renderPreview(response);
  } catch (err) {
    latestPreview = null;
    renderPreview({ ok: false, error: err.message });
  }
}

function openConfirmationDialog() {
  if (!latestPreview || !latestPreview.ok) return;

  const { plan } = latestPreview;
  const bucketsToCreate = plan.buckets.filter((b) => !b.alreadyGrouped);
  if (bucketsToCreate.length === 0) return;

  confirmSummary.textContent = `This will create ${pluralize(bucketsToCreate.length, 'new browser window')} and move ${pluralize(plan.summary.tabsToMove, 'tab')}.`;

  confirmBucketList.textContent = '';
  for (const bucket of bucketsToCreate) {
    const li = document.createElement('li');
    li.className = 'bucket-item';

    const labelSpan = document.createElement('span');
    labelSpan.className = 'bucket-label';
    labelSpan.textContent = bucket.label;
    labelSpan.title = bucket.label;

    const countSpan = document.createElement('span');
    countSpan.className = 'bucket-count';
    countSpan.textContent = pluralize(bucket.tabIds.length, 'tab');

    li.append(labelSpan, countSpan);
    confirmBucketList.append(li);
  }

  confirmDialog.showModal();
}

async function executeGrouping() {
  const options = readFormOptions();
  groupBtn.disabled = true;
  clearStatus();

  try {
    const response = await chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.EXECUTE_PLAN,
      options,
      currentWindowId,
    });

    if (!response || !response.ok) {
      showStatus(response?.error || 'Failed to group tabs.', true);
      await refreshPreview();
      return;
    }

    const { windowsCreated, tabsMoved, errors } = response.result;
    if (errors.length > 0) {
      showStatus(
        `Created ${pluralize(windowsCreated, 'window')} (${pluralize(tabsMoved, 'tab')}), with ${pluralize(errors.length, 'warning')}.`,
        true,
      );
    } else {
      showStatus(
        `Done! Created ${pluralize(windowsCreated, 'window')} with ${pluralize(tabsMoved, 'tab')}.`,
      );
    }

    await refreshPreview();
  } catch (err) {
    showStatus(err.message || 'Unexpected error while grouping tabs.', true);
    await refreshPreview();
  }
}

optionsForm.addEventListener('change', async () => {
  clearStatus();
  const options = readFormOptions();
  await saveOptions(options);
  await refreshPreview();
});

groupBtn.addEventListener('click', () => {
  clearStatus();
  openConfirmationDialog();
});

confirmDialog.addEventListener('close', () => {
  const choice = confirmDialog.returnValue;
  confirmDialog.returnValue = '';
  if (choice === 'confirm') {
    executeGrouping();
  }
});

async function init() {
  try {
    const currentWindow = await chrome.windows.getCurrent();
    currentWindowId = currentWindow?.id;
  } catch {
    currentWindowId = undefined;
  }

  const savedOptions = await loadSavedOptions();
  applyOptionsToForm(savedOptions);
  await refreshPreview();
}

init();
