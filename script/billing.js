const sidebar = document.getElementById('sidebar');
const mobileOverlay = document.getElementById('mobileOverlay');
const menuBtn = document.getElementById('menuBtn');
const closeSidebar = document.getElementById('closeSidebar');

let billingCache = [];
let concessionerCache = [];
let userCache = [];
let periodCache = [];
let tariffsCache = [];
let districtCache = [];
let filteredBilling = [];
let currentBillingPage = 1;
const savingRows = new Set();
let isRenderingRows = false;
let billingEditRowKey = null;

const BILLING_PAGE_SIZE = 25;

/**
 * Show a notification message.
 * @param {string} message - The message to display
 * @param {string} type - 'success', 'error', or 'info'
 * @param {number} duration - Duration in milliseconds (default: 4000)
 */
function notifyBilling(message, type = 'info') {
  if (typeof window.showNotification === 'function') {
    window.showNotification(message, type);
  } else {
    console.warn('showNotification not found on window, falling back to alert');
    alert(message);
  }
}

function validatePresentReading(rowData, rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) {
    return {
      isValid: true,
      reading: 0,
      hasValue: false,
      message: '',
    };
  }

  const reading = Number(raw);
  if (!Number.isFinite(reading) || reading < 0) {
    return {
      isValid: false,
      reading: 0,
      hasValue: true,
      message: 'Present reading must be a valid non-negative number.',
    };
  }

  if (rowData?.meterReplaced) {
    if (reading < rowData.newMeterStart) {
      return {
        isValid: false,
        reading: 0,
        hasValue: true,
        message: `Present reading is lower than the new meter's starting reading (${rowData.newMeterStart}).`,
      };
    }
  } else if (rowData?.previous !== '' && reading < toNumber(rowData?.previous, 0)) {
    return {
      isValid: false,
      reading: 0,
      hasValue: true,
      message: `Present reading is lower than the previous reading (${rowData.previous}). If the meter was replaced, click the pencil and choose Meter replaced.`,
    };
  }

  return {
    isValid: true,
    reading,
    hasValue: true,
    message: '',
  };
}

// Water used: with a replaced meter, the rest of the old one plus what the new one shows
function getRowUsage(row, present) {
  const previous = toNumber(row.previous, 0);
  if (!row.meterReplaced) return Math.max(0, present - previous);
  return Math.max(0, row.oldMeterFinal - previous) + Math.max(0, present - row.newMeterStart);
}

const BLANK_PREVIOUS_MESSAGE = 'Please enter the previous reading. For a new meter, enter 0.';

function validateBillingReadingPair(previousValue, presentValue, meterReplaced = false) {
  const previousRaw = String(previousValue ?? '').trim();
  const presentRaw = String(presentValue ?? '').trim();

  const hasPrevious = previousRaw !== '';
  const hasPresent = presentRaw !== '';

  if (!hasPrevious) {
    return {
      isValid: false,
      previous: '',
      present: 0,
      message: BLANK_PREVIOUS_MESSAGE,
    };
  }

  if (hasPrevious) {
    const previous = Number(previousRaw);
    if (!Number.isFinite(previous) || previous < 0) {
      return {
        isValid: false,
        previous: 0,
        present: 0,
        message: 'Previous reading must be a valid non-negative number.',
      };
    }
  }

  if (hasPresent) {
    const present = Number(presentRaw);
    if (!Number.isFinite(present) || present < 0) {
      return {
        isValid: false,
        previous: hasPrevious ? Number(previousRaw) : '',
        present: 0,
        message: 'Present reading must be a valid non-negative number.',
      };
    }
  }

  if (!meterReplaced && hasPrevious && hasPresent && Number(presentRaw) < Number(previousRaw)) {
    return {
      isValid: false,
      previous: Number(previousRaw),
      present: Number(presentRaw),
      message: 'Present reading must be greater than or equal to Previous reading.',
    };
  }

  return {
    isValid: true,
    previous: hasPrevious ? Number(previousRaw) : '',
    present: hasPresent ? Number(presentRaw) : '',
    message: '',
  };
}

function setReadingValidationState(input, validation) {
  if (!input) return;

  if (validation.isValid || !validation.hasValue) {
    input.classList.remove('is-invalid');
    input.removeAttribute('title');
    return;
  }

  input.classList.add('is-invalid');
  input.setAttribute('title', validation.message);
}

function setRowEditingState(input, isEditing) {
  if (!input) return;

  input.readOnly = !isEditing;
  input.classList.toggle('is-editing', isEditing);
}

function getBillingEditModalElements() {
  return {
    modal: document.getElementById('billingEditModal'),
    title: document.getElementById('billingEditTitle'),
    account: document.getElementById('billingEditAccount'),
    name: document.getElementById('billingEditName'),
    previous: document.getElementById('billingEditPrevious'),
    present: document.getElementById('billingEditPresent'),
    replaced: document.getElementById('billingEditReplaced'),
    meterFields: document.getElementById('billingEditMeterFields'),
    oldFinal: document.getElementById('billingEditOldFinal'),
    newStart: document.getElementById('billingEditNewStart'),
    newNumber: document.getElementById('billingEditNewNumber'),
    usage: document.getElementById('billingEditUsage'),
    message: document.getElementById('billingEditMessage'),
    saveBtn: document.getElementById('billingEditSaveBtn'),
  };
}

function setBillingEditMessage(message, type = '') {
  const { message: messageEl } = getBillingEditModalElements();
  if (!messageEl) return;

  messageEl.textContent = message || '';
  messageEl.className = `billing-edit-message${type ? ` ${type}` : ''}`;
}

function toggleBillingEditModal(show) {
  const { modal } = getBillingEditModalElements();
  if (!modal) return;

  modal.classList.toggle('show', show);
  modal.setAttribute('aria-hidden', show ? 'false' : 'true');
  document.body.style.overflow = show ? 'hidden' : '';
}

// What the Meter replaced part of the window says right now
function readMeterReplacement(previousValue, presentValue) {
  const { replaced, oldFinal, newStart, newNumber } = getBillingEditModalElements();
  if (!replaced?.checked) {
    return { meterReplaced: false, oldMeterFinal: null, newMeterStart: null, newMeterNumber: null, message: '' };
  }

  const finalRaw = String(oldFinal?.value ?? '').trim();
  const startRaw = String(newStart?.value ?? '').trim();
  const isReading = (raw) => raw !== '' && Number.isInteger(Number(raw)) && Number(raw) >= 0;
  let message = '';
  if (!isReading(finalRaw)) message = 'Please enter the final reading of the old meter.';
  else if (!isReading(startRaw)) message = 'Please enter the starting reading of the new meter. It is usually 0.';
  else if (Number(finalRaw) < toNumber(previousValue, 0)) message = `The old meter's final reading cannot be lower than the previous reading (${toNumber(previousValue, 0)}).`;
  else if (String(presentValue ?? '').trim() !== '' && Number(presentValue) < Number(startRaw)) message = `Present reading cannot be lower than the new meter's starting reading (${Number(startRaw)}).`;

  return {
    meterReplaced: true,
    oldMeterFinal: Number(finalRaw),
    newMeterStart: Number(startRaw),
    newMeterNumber: String(newNumber?.value ?? '').trim() || null,
    message,
  };
}

function updateMeterFields() {
  const { previous, present, replaced, meterFields, usage } = getBillingEditModalElements();
  if (!replaced || !meterFields) return;
  meterFields.hidden = !replaced.checked;

  const meter = readMeterReplacement(previous?.value, present?.value);
  const ready = meter.meterReplaced && !meter.message && String(present?.value ?? '').trim() !== '';
  const oldUsage = ready ? meter.oldMeterFinal - toNumber(previous?.value, 0) : 0;
  const newUsage = ready ? Number(present.value) - meter.newMeterStart : 0;
  if (usage) usage.textContent = ready ? `Water used: ${oldUsage} on the old meter + ${newUsage} on the new meter = ${oldUsage + newUsage} m³` : '';
}

function openBillingEditModal(rowKey) {
  const rowData = filteredBilling.find((row) => row.rowKey === toNumber(rowKey, 0));
  if (!rowData) return;

  rowData.isEditing = true;
  renderBillingRows(filteredBilling);

  billingEditRowKey = rowData.rowKey;
  const { title, account, name, previous, present, replaced, oldFinal, newStart, newNumber } = getBillingEditModalElements();

  if (title) title.textContent = rowData.hasExistingBilling ? 'Edit Billing Readings' : 'Enter Billing Readings';
  if (account) account.textContent = rowData.accountNumber || `#${rowData.concessionerId}`;
  if (name) name.textContent = rowData.concessionerName || 'Unknown';
  if (previous) previous.value = String(rowData.previous ?? '');
  if (present) present.value = getRowDisplayValue(rowData);
  if (replaced) replaced.checked = rowData.meterReplaced;
  if (oldFinal) oldFinal.value = rowData.meterReplaced ? String(rowData.oldMeterFinal) : '';
  if (newStart) newStart.value = rowData.meterReplaced ? String(rowData.newMeterStart) : '0';
  if (newNumber) newNumber.value = rowData.newMeterNumber || '';
  updateMeterFields();

  setBillingEditMessage('', '');
  toggleBillingEditModal(true);

  window.setTimeout(() => {
    present?.focus();
    present?.select();
  }, 0);
}

async function saveBillingEditModal() {
  if (!billingEditRowKey) return;

  const rowData = filteredBilling.find((row) => row.rowKey === billingEditRowKey);
  if (!rowData) {
    setBillingEditMessage('The selected billing row could not be found.', 'error');
    return;
  }

  const { previous, present, saveBtn } = getBillingEditModalElements();
  const meter = readMeterReplacement(previous?.value, present?.value);
  const validation = validateBillingReadingPair(previous?.value, present?.value, meter.meterReplaced);

  if (!validation.isValid || meter.message) {
    setBillingEditMessage(validation.isValid ? meter.message : validation.message, 'error');
    return;
  }

  if (validation.present === '' && (!rowData.hasExistingBilling || meter.meterReplaced)) {
    setBillingEditMessage('Please enter the present reading.', 'error');
    return;
  }

  const updatedPrevious = validation.previous === '' ? '' : validation.previous;
  const updatedPresent = validation.present === '' ? rowData.present : validation.present;

  const edited = { ...rowData, ...meter, previous: updatedPrevious, present: updatedPresent };

  savingRows.add(rowData.rowKey);
  if (saveBtn) saveBtn.disabled = true;

  try {
    await persistRowReading(edited, updatedPresent);
    rowData.isEditing = false;
    rowData.draftPresent = '';
    toggleBillingEditModal(false);
    billingEditRowKey = null;
    await loadBilling();
    notifyBilling(meter.meterReplaced ? 'Readings saved with the meter replacement.' : 'Billing readings updated successfully.', 'success', 2200);
  } catch (error) {
    console.error(error);
    setBillingEditMessage(error.message || 'Failed to update billing readings.', 'error');
  } finally {
    savingRows.delete(rowData.rowKey);
    if (saveBtn) saveBtn.disabled = false;
  }
}

function getRowDisplayValue(row) {
  const draftValue = String(row?.draftPresent ?? '').trim();
  if (draftValue !== '') return draftValue;

  const presentValue = row?.present;
  if (presentValue !== undefined && presentValue !== null && String(presentValue).trim() !== '') {
    return String(presentValue);
  }

  return '';
}

function clearBillingRowEditState() {
  if (!billingEditRowKey) return;

  const rowData = filteredBilling.find((row) => row.rowKey === billingEditRowKey);
  if (rowData) {
    rowData.isEditing = false;
    renderBillingRows(filteredBilling);
  }

  billingEditRowKey = null;
}

function normalizeReadingValue(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';

  const numeric = Number(raw);
  return Number.isFinite(numeric) ? String(numeric) : raw;
}

function isRowSavable(row) {
  if (!row) return false;

  const draftValue = String(row.draftPresent ?? '').trim();
  if (!draftValue) return false;

  const validation = validatePresentReading(row, draftValue);
  if (!validation.isValid || !validation.hasValue) return false;

  if (row.hasExistingBilling) {
    return validation.reading !== toNumber(row.present, 0);
  }

  return true;
}

function getVisibleRows(rows) {
  const startIndex = (currentBillingPage - 1) * BILLING_PAGE_SIZE;
  return rows.slice(startIndex, startIndex + BILLING_PAGE_SIZE);
}

function getBillingPaginationMeta(rows) {
  const totalRecords = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / BILLING_PAGE_SIZE));
  const safePage = Math.min(Math.max(currentBillingPage, 1), totalPages);
  const startIndex = totalRecords === 0 ? 0 : (safePage - 1) * BILLING_PAGE_SIZE + 1;
  const endIndex = totalRecords === 0 ? 0 : Math.min(safePage * BILLING_PAGE_SIZE, totalRecords);

  return {
    totalRecords,
    totalPages,
    currentPage: safePage,
    startIndex,
    endIndex,
  };
}

function renderPaginationFooter(rows) {
  const meta = getBillingPaginationMeta(rows);

  if (!rows.length) {
    return '';
  }

  return `
    <div class="billing-pagination">
      <div class="billing-pagination-summary">
        Showing ${meta.startIndex} to ${meta.endIndex} of ${meta.totalRecords} records
      </div>
      <div class="billing-pagination-controls" aria-label="Billing pagination">
        <button class="billing-page-btn" data-role="prev-page" ${meta.currentPage <= 1 ? 'disabled' : ''} aria-label="Previous page">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>
        <button class="billing-page-btn billing-page-btn-active" data-role="page-number" aria-current="page">
          ${meta.currentPage}
        </button>
        <button class="billing-page-btn" data-role="next-page" ${meta.currentPage >= meta.totalPages ? 'disabled' : ''} aria-label="Next page">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
        </button>
      </div>
    </div>
  `;
}

function renderPaginationHost(rows) {
  const host = document.querySelector('.billing-pagination-host');
  if (!host) return;

  host.innerHTML = renderPaginationFooter(rows);
}

function getFilledReadingCount() {
  let count = 0;
  filteredBilling.forEach((row) => {
    if (isRowSavable(row)) {
      count += 1;
    }
  });

  return count;
}

function updateSaveButtonCount() {
  const saveBtn = document.getElementById('saveReadingsBtn');
  if (!saveBtn) return;

  saveBtn.textContent = `Save All Readings (${getFilledReadingCount()})`;
}

async function persistRowReading(row, readingValue) {
  const api = getApi();
  const currentReading = toNumber(readingValue, 0);
  const billAmount = row.isMotherMeter
    ? 0
    : getBillingAmountForRow(row.isActive, row.categoryId, getRowUsage(row, currentReading), true);
  const penalty = row.isMotherMeter ? 0 : row.penalty;

  const payload = {
    billingId: row.billingId,
    concessionerID: row.concessionerId,
    userId: row.userId,
    periodId: row.periodId,
    prevReading: row.previous === '' ? null : row.previous,
    currentReading,
    billAmount,
    penalty,
    billStatus: row.billStatus,
    oldMeterFinal: row.meterReplaced ? row.oldMeterFinal : null,
    newMeterStart: row.meterReplaced ? row.newMeterStart : null,
    newMeterNumber: row.meterReplaced ? row.newMeterNumber : null,
    createdAt: row.createdAt || new Date().toISOString(),
  };

  if (row.hasExistingBilling && row.billingId > 0) {
    await api.put('/Billing', payload);
    return;
  }

  await api.post('/Billing', {
    concessionerID: payload.concessionerID,
    userId: payload.userId,
    periodId: payload.periodId,
    prevReading: payload.prevReading,
    currentReading: payload.currentReading,
    billAmount: payload.billAmount,
    penalty: payload.penalty,
    billStatus: payload.billStatus,
    oldMeterFinal: payload.oldMeterFinal,
    newMeterStart: payload.newMeterStart,
    newMeterNumber: payload.newMeterNumber,
    createdAt: new Date().toISOString(),
  });
}

async function saveReadingFromInput(input) {
  if (!input) return;

  const rowKey = toNumber(input.getAttribute('data-row-key'), 0);
  if (rowKey <= 0 || savingRows.has(rowKey)) return;

  const rowData = filteredBilling.find((row) => row.rowKey === rowKey);
  if (!rowData) return;

  const validation = validatePresentReading(rowData, input.value);
  setReadingValidationState(input, validation);

  if (!validation.hasValue) {
    if (rowData.hasExistingBilling && rowData.isEditing) {
      rowData.isEditing = false;
      rowData.draftPresent = '';
      renderBillingRows(filteredBilling);
    }
    return;
  }

  if (!validation.isValid) {
    notifyBilling(validation.message, 'error');
    return;
  }

  const normalizedInput = normalizeReadingValue(input.value);
  const normalizedSaved = normalizeReadingValue(rowData.present);

  if (normalizedInput === normalizedSaved) {
    if (rowData.isEditing) {
      rowData.isEditing = false;
      rowData.draftPresent = '';
      renderBillingRows(filteredBilling);
    }
    return;
  }

  if (rowData.previous === '') {
    notifyBilling(BLANK_PREVIOUS_MESSAGE, 'error');
    return;
  }

  savingRows.add(rowKey);
  input.disabled = true;

  try {
    await persistRowReading(rowData, validation.reading);
    await loadBilling();
    notifyBilling('Reading saved successfully.', 'success', 2200);
  } catch (error) {
    console.error(error);
    notifyBilling(error.message || 'Failed to save billing reading.', 'error');
  } finally {
    input.disabled = false;
    savingRows.delete(rowKey);
  }
}

function getApi() {
  if (!window.AquentaApiClient) {
    throw new Error('The page did not load completely. Please refresh the page.');
  }
  return window.AquentaApiClient;
}

function openSidebar() {
  sidebar.classList.add('open');
  mobileOverlay.classList.add('active');
}

function closeSidebarFunc() {
  sidebar.classList.remove('open');
  mobileOverlay.classList.remove('active');
}

menuBtn.addEventListener('click', openSidebar);
closeSidebar.addEventListener('click', closeSidebarFunc);
mobileOverlay.addEventListener('click', closeSidebarFunc);

const navItems = document.querySelectorAll('.nav-item');
navItems.forEach(item => {
  item.addEventListener('click', function () {
    navItems.forEach(nav => nav.classList.remove('active'));
    this.classList.add('active');
  });
});

function handleResponsiveMenu() {
  if (window.innerWidth >= 1024) closeSidebarFunc();
}
window.addEventListener('resize', handleResponsiveMenu);

const navLinks = document.querySelectorAll('.nav-item');
navLinks.forEach(link => {
  link.addEventListener('click', () => {
    if (window.innerWidth <= 1024) closeSidebarFunc();
  });
});

function pick(obj, keys, fallback = undefined) {
  for (const key of keys) {
    if (typeof obj?.[key] !== 'undefined' && obj[key] !== null) return obj[key];
  }
  return fallback;
}

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatPeso(value) {
  return `PHP ${toNumber(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function normalizeConnectionStatus(value, fallback = 'active') {
  const status = String(value ?? '').trim().toLowerCase();
  if (!status) return fallback;

  if (status === 'active' || status === 'inactive' || status === 'disconnected' || status === 'delinquent' || status === 'pending') {
    return status;
  }

  if (status === 'enabled' || status === 'current') return 'active';
  if (status === 'disabled' || status === 'closed') return 'inactive';
  if (status === 'cancelled' || status === 'canceled') return 'disconnected';

  return status;
}

function getTariffAmount(categoryId, consumption) {
  const safeConsumption = toNumber(consumption, 0);
  const category = toNumber(categoryId, 0);
  const rates = tariffsCache
    .filter((item) => toNumber(pick(item, ['categoryId', 'CategoryId'], 0), 0) === category)
    .map((item) => ({
      cubicMeter: toNumber(pick(item, ['cubicMeter', 'CubicMeter'], 0), 0),
      amount: toNumber(pick(item, ['amount', 'Amount'], 0), 0),
    }))
    .sort((a, b) => a.cubicMeter - b.cubicMeter);

  if (!rates.length) return 0;
  if (safeConsumption <= 0) return rates[0].amount;

  const exact = rates.find((rate) => rate.cubicMeter === safeConsumption);
  if (exact) return exact.amount;

  const nextBracket = rates.find((rate) => rate.cubicMeter >= safeConsumption);
  if (nextBracket) return nextBracket.amount;

  return rates[rates.length - 1].amount;
}

function getBillingAmountForRow(isActive, categoryId, consumption, hasReading) {
  const safeConsumption = Math.max(0, toNumber(consumption, 0));
  if (!isActive && safeConsumption === 0) return 0;
  if (!hasReading) return 0;
  return getTariffAmount(categoryId, safeConsumption);
}

function isMotherMeterConcessioner(concessioner) {
  // The account number also tells, for when the server has not sent the type
  return pick(concessioner, ['accountType', 'AccountType'], '') === 'Mother Meter'
    || /^ACC-MOTHER-/i.test(String(pick(concessioner, ['accountNumber', 'AccountNumber'], '')).trim());
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getConcessionerDisplayName(concessioner, user) {
  // "N/A" means there is no last name to show
  const lastName = String(pick(user, ['lastName', 'LastName'], '')).trim().replace(/^n\/a$/i, '');
  const firstName = String(pick(user, ['firstName', 'FirstName'], '')).trim();

  if (lastName || firstName) {
    return `${lastName}${lastName && firstName ? ', ' : ''}${firstName}`;
  }

  const fallbackUserName = String(pick(user, ['userName', 'UserName'], '')).trim();
  return fallbackUserName || 'Unknown';
}

function getPeriodStart(period) {
  const value = pick(period, ['periodStart', 'PeriodStart'], null);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getPeriodEnd(period) {
  const value = pick(period, ['periodEnd', 'PeriodEnd'], null);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatPeriodLabel(period) {
  const start = getPeriodStart(period);
  if (!start) return `Period ${pick(period, ['periodId', 'PeriodId'], '')}`;

  return start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function getSelectedPeriodId() {
  const select = document.querySelector('.date-input');
  const id = toNumber(select?.value, 0);
  return id > 0 ? id : 0;
}

function ensureSelectedPeriod() {
  const select = document.querySelector('.date-input');
  if (!select) return;

  const currentId = toNumber(select.value, 0);
  if (currentId > 0) return;

  const latestId = window.AquentaMonths.latestWithBills(periodCache, billingCache);
  if (latestId > 0) {
    select.value = String(latestId);
  }
}

function populatePeriodFilter() {
  const select = document.querySelector('.date-input');
  if (!select) return;

  const previousValue = select.value;
  const sorted = [...periodCache].sort((a, b) => {
    const ad = getPeriodStart(a);
    const bd = getPeriodStart(b);
    if (!ad || !bd) return 0;
    return bd.getTime() - ad.getTime();
  });

  const options = [];
  sorted.forEach((period) => {
    const periodId = toNumber(pick(period, ['periodId', 'PeriodId'], 0), 0);
    if (periodId <= 0) return;
    options.push(`<option value="${periodId}">${escapeHtml(formatPeriodLabel(period))}</option>`);
  });

  select.innerHTML = options.join('');
  if (previousValue && select.querySelector(`option[value="${previousValue}"]`)) {
    select.value = previousValue;
  } else {
    select.value = '';
  }

  ensureSelectedPeriod();
}

function populateDistrictFilter() {
  const select = document.getElementById('billingDistrictFilter');
  if (!select) return;

  const previous = select.value;
  const districts = [...districtCache]
    .map((item) => ({
      id: toNumber(pick(item, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], 0), 0),
      name: String(pick(item, ['districtName', 'DistrictName'], '')).trim(),
    }))
    .filter((item) => item.id > 0 && item.name)
    .sort((a, b) => a.id - b.id);

  const options = ['<option value="all">District: All</option>'];
  districts.forEach((district) => {
    options.push(`<option value="${escapeHtml(district.name)}">${escapeHtml(district.name)}</option>`);
  });

  select.innerHTML = options.join('');
  if (previous && select.querySelector(`option[value="${previous}"]`)) {
    select.value = previous;
  } else {
    select.value = 'all';
  }
}

function buildNormalizedRows() {
  const selectedPeriodId = getSelectedPeriodId();
  if (selectedPeriodId <= 0) return [];

  const userMap = new Map(
    userCache.map((item) => [
      toNumber(pick(item, ['userId', 'UserId', 'userID', 'UserID'], 0), 0),
      item,
    ]),
  );

  const periodOrder = new Map();
  [...periodCache]
    .sort((a, b) => {
      const ad = getPeriodStart(a);
      const bd = getPeriodStart(b);
      if (!ad || !bd) return 0;
      return ad.getTime() - bd.getTime();
    })
    .forEach((period, index) => {
      periodOrder.set(toNumber(pick(period, ['periodId', 'PeriodId'], 0), 0), index + 1);
    });

  const billingByConcessioner = new Map();
  billingCache.forEach((billing) => {
    const concessionerId = toNumber(pick(billing, ['concessionerID', 'ConcessionerID', 'concessionerId', 'ConcessionerId'], 0), 0);
    if (concessionerId <= 0) return;

    if (!billingByConcessioner.has(concessionerId)) {
      billingByConcessioner.set(concessionerId, []);
    }

    billingByConcessioner.get(concessionerId).push(billing);
  });

  const selectedOrder = periodOrder.get(selectedPeriodId) || 0;

  const rows = concessionerCache.map((concessioner) => {
    const concessionerId = toNumber(pick(concessioner, ['concessionerId', 'ConcessionerId', 'concessionerID', 'ConcessionerID'], 0), 0);
    const userId = toNumber(pick(concessioner, ['userId', 'UserId', 'userID', 'UserID'], 0), 0);
    const user = userMap.get(userId) || null;
    const billings = billingByConcessioner.get(concessionerId) || [];
    const isMotherMeter = isMotherMeterConcessioner(concessioner);

    const selectedBilling = billings.find((billing) => {
      const periodId = toNumber(pick(billing, ['periodId', 'PeriodId', 'periodID', 'PeriodID'], 0), 0);
      return periodId === selectedPeriodId;
    }) || null;

    const connectionStatus = normalizeConnectionStatus(
      pick(concessioner, ['status', 'Status', 'connectionStatus', 'ConnectionStatus'], ''),
      'active',
    );
    const isActive = !concessioner || connectionStatus === 'active';

    // Nearest earlier bill, so a skipped month does not lose the last reading
    const orderOf = (billing) => periodOrder.get(toNumber(pick(billing, ['periodId', 'PeriodId', 'periodID', 'PeriodID'], 0), 0)) || 0;
    const previousBilling = billings
      .filter((billing) => orderOf(billing) > 0 && orderOf(billing) < selectedOrder)
      .sort((a, b) => orderOf(b) - orderOf(a))[0] || null;

    // Previous reading: prefer explicit saved prevReading on selected billing.
    // If none, use the currentReading of the nearest earlier bill.
    // If there is no earlier bill, leave as empty string so the UI shows blank.
    let previous = '';
    if (selectedBilling) {
      const prevVal = pick(selectedBilling, ['prevReading', 'PrevReading'], null);
      previous = prevVal === null || prevVal === undefined ? '' : toNumber(prevVal, 0);
    } else if (previousBilling) {
      const prevCurr = pick(previousBilling, ['currentReading', 'CurrentReading'], null);
      previous = prevCurr === null || prevCurr === undefined ? '' : toNumber(prevCurr, 0);
    }

    const present = selectedBilling
      ? toNumber(pick(selectedBilling, ['currentReading', 'CurrentReading'], 0), 0)
      : '';

    const oldMeterFinal = pick(selectedBilling, ['oldMeterFinal', 'OldMeterFinal'], null);
    const newMeterStart = pick(selectedBilling, ['newMeterStart', 'NewMeterStart'], null);

    const hasReading = selectedBilling !== null || present !== '';
    // Use numeric zero for calculations when previous is blank (display-only blank).
    const previousForCalc = previous === '' ? 0 : previous;
    const storedConsumption = selectedBilling
      ? toNumber(pick(selectedBilling, ['consumption', 'Consumption'], Math.max(0, present - previousForCalc)), 0)
      : Math.max(0, present - previousForCalc);
    const catId = toNumber(pick(concessioner, ['categoryId', 'CategoryId'], 0), 0);
    const storedAmount = selectedBilling ? toNumber(pick(selectedBilling, ['billAmount', 'BillAmount'], 0), 0) : 0;
    const amount = isMotherMeter
      ? 0
      : (selectedBilling
        ? storedAmount
        : getBillingAmountForRow(isActive, catId, storedConsumption, hasReading));

    return {
      rowKey: concessionerId,
      billingId: selectedBilling ? toNumber(pick(selectedBilling, ['billingId', 'BillingId', 'billingID', 'BillingID'], 0), 0) : 0,
      concessionerId,
      userId,
      categoryId: catId,
      periodId: selectedPeriodId,
      districtId: toNumber(pick(concessioner, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], 0), 0),
      accountOrder: toNumber(pick(concessioner, ['accountOrder', 'AccountOrder'], 0), 0),
      accountNumber: String(pick(concessioner, ['accountNumber', 'AccountNumber'], '')).trim(),
      concessionerName: getConcessionerDisplayName(concessioner, user),
      previous,
      present,
      meterReplaced: oldMeterFinal !== null && newMeterStart !== null,
      oldMeterFinal: toNumber(oldMeterFinal, 0),
      newMeterStart: toNumber(newMeterStart, 0),
      newMeterNumber: pick(selectedBilling, ['newMeterNumber', 'NewMeterNumber'], '') || '',
      meterNote: window.AquentaMeter.noteHtml(selectedBilling),
      hasSavedPreviousReading: !!selectedBilling,
      hasSavedPresentReading: !!selectedBilling,
      draftPresent: '',
      isEditing: false,
      consumption: selectedBilling ? storedConsumption : (hasReading ? storedConsumption : 0),
      amount,
      isMotherMeter,
      isActive,
      connectionStatus,
      hasExistingBilling: !!selectedBilling,
      billStatus: selectedBilling ? String(pick(selectedBilling, ['billStatus', 'BillStatus'], 'Unpaid')) : 'Unpaid',
      penalty: isMotherMeter ? 0 : (selectedBilling ? toNumber(pick(selectedBilling, ['penalty', 'Penalty'], 0), 0) : 0),
      createdAt: selectedBilling ? pick(selectedBilling, ['createdAt', 'CreatedAt', 'billDate', 'BillDate'], new Date().toISOString()) : new Date().toISOString(),
    };
  });

  rows.sort((a, b) => a.concessionerId - b.concessionerId);

  return rows;
}

function renderBillingRows(rows) {
  const content = document.querySelector('.billing-content');
  if (!content) return;

  if (!rows.length) {
    content.classList.remove('has-table');
    content.innerHTML = `
      <div class="empty-state">
        <svg class="empty-state-icon" width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="11" cy="11" r="8"></circle>
          <path d="m21 21-4.35-4.35"></path>
        </svg>
        <h3 class="empty-state-title">No records found</h3>
        <p class="empty-state-message">No concessioners found for the selected filters.</p>
      </div>
    `;
    renderPaginationHost(rows);
    updateSaveButtonCount();
    return;
  }

  const paginationRows = getVisibleRows(rows);

  const bodyRows = paginationRows.map((item) => {
    const displayValue = getRowDisplayValue(item);
    const initialValidation = validatePresentReading(item, displayValue);
    const hasReading = initialValidation.hasValue && initialValidation.isValid;
    const previewConsumption = hasReading ? getRowUsage(item, toNumber(displayValue, 0)) : 0;
    const previewAmount = item.isMotherMeter
      ? 0
      : ((item.hasExistingBilling && !item.isEditing)
        ? item.amount
        : (hasReading ? getBillingAmountForRow(item.isActive, item.categoryId, previewConsumption, true) : 0));
    const account = escapeHtml(item.accountNumber || `#${item.concessionerId}`);
    const name = escapeHtml(item.concessionerName || 'Unknown');
    const presentValue = displayValue;
    const initialValue = normalizeReadingValue(presentValue);
    const savedConsumptionText = item.hasExistingBilling && !item.isEditing ? String(item.consumption ?? 0) : String(previewConsumption);
    const savedAmountText = item.hasExistingBilling && !item.isEditing ? formatPeso(item.amount) : formatPeso(previewAmount);
    const consumptionText = hasReading ? savedConsumptionText : '--';
    const amountText = hasReading ? savedAmountText : '--';
    const inputClassName = `reading-input${!initialValidation.isValid && initialValidation.hasValue ? ' is-invalid' : ''}`;
    const inputTitle = !initialValidation.isValid && initialValidation.hasValue
      ? escapeHtml(initialValidation.message)
      : '';
    const presentReadOnlyAttribute = item.hasSavedPresentReading ? 'readonly' : '';
    const previousReadOnlyAttribute = (item.hasSavedPreviousReading && !item.isEditing) ? 'readonly' : '';
    const savedRowClass = item.hasExistingBilling ? ' saved-row' : '';
    const actionsMarkup = item.hasExistingBilling
      ? `
          <button class="table-action-btn edit-btn" data-role="edit-reading" data-row-key="${item.rowKey}" title="Edit reading" aria-label="Edit reading">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path>
            </svg>
          </button>
          <button class="table-action-btn delete-btn" data-role="clear-reading" data-row-key="${item.rowKey}" title="Clear reading" aria-label="Clear reading">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6l-1 14H6L5 6"></path>
              <path d="M10 11v6"></path>
              <path d="M14 11v6"></path>
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
            </svg>
          </button>
        `
      : `
          <button class="table-action-btn edit-btn" data-role="edit-reading" data-row-key="${item.rowKey}" title="Enter readings or a replaced meter" aria-label="Enter readings or a replaced meter">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path>
            </svg>
          </button>
        `;

    return `
      <tr class="${savedRowClass}" data-row-key="${item.rowKey}">
        <td>${account}</td>
        <td>${name}</td>
        <td>
          <input
            type="number"
            class="${inputClassName}"
            data-role="current-reading"
            data-row-key="${item.rowKey}"
            data-initial-value="${initialValue}"
            value="${presentValue}"
            min="0"
            inputmode="numeric"
            ${presentReadOnlyAttribute}
            title="${inputTitle}"
          />
        </td>
        <td>
          <input
            type="number"
            class="reading-input previous-input${item.isEditing ? ' is-editing' : ''}"
            data-role="previous-reading"
            data-row-key="${item.rowKey}"
            data-initial-value="${item.previous === '' ? '' : item.previous}"
            value="${item.previous === '' ? '' : item.previous}"
            min="0"
            ${previousReadOnlyAttribute}
            inputmode="numeric"
          />
        </td>
        <td data-role="consumption">${consumptionText}${item.meterNote}</td>
        <td data-role="amount">${amountText}</td>
        <td>
          <div class="table-actions">
            ${actionsMarkup}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Saving one row redraws the table: keep the cursor where the user is already typing
  const focused = content.contains(document.activeElement) ? document.activeElement : null;
  const focusedRole = focused?.getAttribute('data-role');
  const focusedRowKey = focused?.getAttribute('data-row-key');

  isRenderingRows = true;
  content.classList.add('has-table');
  content.innerHTML = `
    <div class="table-wrapper">
      <table class="billing-table">
        <thead>
          <tr>
            <th>Account #</th>
            <th>Concessioner</th>
            <th>Present</th>
            <th>Previous</th>
            <th>Consumption</th>
            <th>Amount</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>
  `;
  if (focusedRole && focusedRowKey) {
    const input = content.querySelector(`input[data-role="${focusedRole}"][data-row-key="${focusedRowKey}"]`);
    if (input) {
      const typed = input.value;
      input.focus();
      input.value = '';
      input.value = typed; // puts the cursor at the end
    }
  }
  isRenderingRows = false;
  renderPaginationHost(rows);
  updateSaveButtonCount();
}

function applyBillingFilters(resetPage = true) {
  const searchInput = document.querySelector('.search-input');
  const districtSelect = document.getElementById('billingDistrictFilter');
  const statusSelect = document.getElementById('billingStatusFilter');

  const search = String(searchInput?.value || '').trim().toLowerCase();
  const district = String(districtSelect?.value || 'all').trim().toLowerCase();
  const statusFilter = String(statusSelect?.value || 'all').trim().toLowerCase();

  const districtNameById = new Map(
    districtCache.map((item) => [
      toNumber(pick(item, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], 0), 0),
      String(pick(item, ['districtName', 'DistrictName'], '')).trim().toLowerCase(),
    ]),
  );

  const allRows = buildNormalizedRows();

  // Keep readings that were typed but not saved yet
  const unsaved = new Map(filteredBilling
    .filter((row) => !row.hasExistingBilling && (row.draftPresent || row.previousEdited))
    .map((row) => [`${row.rowKey}-${row.periodId}`, row]));
  allRows.forEach((row) => {
    const typed = unsaved.get(`${row.rowKey}-${row.periodId}`);
    if (!typed || row.hasExistingBilling) return;
    row.draftPresent = typed.draftPresent;
    if (typed.previousEdited) {
      row.previous = typed.previous;
      row.previousEdited = true;
    }
  });

  filteredBilling = allRows.filter((item) => {
    const account = String(item.accountNumber || '').toLowerCase();
    const concessioner = String(item.concessionerName || '').toLowerCase();
    const itemDistrictId = toNumber(item.districtId, 0);
    const itemDistrictName = String(districtNameById.get(itemDistrictId) || '').trim().toLowerCase();
    const itemStatus = normalizeConnectionStatus(
      item.connectionStatus || item.status || item.billStatus || (item.isActive ? 'active' : 'inactive'),
      item.isActive ? 'active' : 'inactive',
    );

    const matchesSearch = !search || account.includes(search) || concessioner.includes(search);
    const matchesDistrict = district === 'all' || district === itemDistrictName;
    const matchesStatus = statusFilter === 'all' || itemStatus === statusFilter;

    return matchesSearch && matchesDistrict && matchesStatus;
  });

  if (resetPage) {
    currentBillingPage = 1;
  }

  renderBillingRows(filteredBilling);
}

function setupFilterListeners() {
  const searchInput = document.querySelector('.search-input');
  const districtSelect = document.getElementById('billingDistrictFilter');
  const statusSelect = document.getElementById('billingStatusFilter');
  const periodSelect = document.querySelector('.date-input');

  if (searchInput) searchInput.addEventListener('input', applyBillingFilters);
  if (districtSelect) districtSelect.addEventListener('change', applyBillingFilters);
  if (statusSelect) statusSelect.addEventListener('change', applyBillingFilters);
  if (periodSelect) periodSelect.addEventListener('change', applyBillingFilters);
}

function setupTableRowActions() {
  const content = document.querySelector('.billing-content');
  if (!content) return;

  content.addEventListener('click', async (event) => {
    const editBtn = event.target.closest('[data-role="edit-reading"]');
    if (editBtn) {
      const rowKey = editBtn.getAttribute('data-row-key');
      openBillingEditModal(rowKey);
      return;
    }

    const clearBtn = event.target.closest('[data-role="clear-reading"]');
    if (clearBtn) {
      const rowKey = clearBtn.getAttribute('data-row-key');
      const input = content.querySelector(`.reading-input[data-row-key="${rowKey}"]`);
      const rowData = filteredBilling.find((row) => row.rowKey === toNumber(rowKey, 0));
      if (rowData) {
        if (rowData.hasExistingBilling && rowData.billingId > 0) {
          billingDeleteRowKey = rowData.rowKey;
          toggleBillingDeleteModal(true);
          return;
        }

        if (input) {
          rowData.draftPresent = '';
          input.value = '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    }
  });

  content.addEventListener('input', (event) => {
    // Present reading input
    const presentInput = event.target.closest('.reading-input[data-role="current-reading"]');
    if (presentInput) {
      const rowKey = toNumber(presentInput.getAttribute('data-row-key'), 0);
      const rowData = filteredBilling.find((row) => row.rowKey === rowKey);
      if (!rowData) return;

      rowData.draftPresent = String(presentInput.value || '').trim();

      const validation = validatePresentReading(rowData, presentInput.value);
      setReadingValidationState(presentInput, validation);

      const present = validation.reading;
      const canCompute = validation.hasValue && validation.isValid;
      const consumption = canCompute ? getRowUsage(rowData, present) : 0;
      const computedAmount = rowData.isMotherMeter ? 0 : getBillingAmountForRow(rowData.isActive, rowData.categoryId, consumption, canCompute);

      const row = presentInput.closest('tr');
      if (!row) return;

      const consumptionCell = row.querySelector('[data-role="consumption"]');
      const amountCell = row.querySelector('[data-role="amount"]');
      const actionsWrap = row.querySelector('.table-actions');

      if (consumptionCell) {
        consumptionCell.textContent = canCompute ? String(consumption) : (rowData.hasExistingBilling ? String(rowData.consumption ?? 0) : '--');
      }

      if (amountCell) {
        amountCell.textContent = canCompute ? formatPeso(computedAmount) : (rowData.hasExistingBilling ? formatPeso(rowData.amount ?? 0) : '--');
      }

      // Ensure previous input has a max equal to present (if present exists)
      try {
        const prevInputEl = row.querySelector('.previous-input[data-row-key="' + rowKey + '"]');
        if (prevInputEl) {
          if (validation.hasValue) {
            prevInputEl.setAttribute('max', String(present));
            const prevVal = prevInputEl.value ? toNumber(prevInputEl.value, 0) : 0;
            if (prevVal > present) {
              // Do NOT overwrite the user's previous input while they edit Present.
              // Mark the previous input visually invalid and provide a tooltip instead.
              prevInputEl.classList.add('is-invalid');
              prevInputEl.setAttribute('title', 'Previous reading cannot be greater than Present reading.');
              if (consumptionCell) consumptionCell.textContent = '--';
              if (amountCell) amountCell.textContent = '--';
            } else {
              prevInputEl.classList.remove('is-invalid');
              prevInputEl.removeAttribute('title');
            }
          } else {
            prevInputEl.removeAttribute('max');
            prevInputEl.classList.remove('is-invalid');
            prevInputEl.removeAttribute('title');
          }
        }
      } catch (e) {
        // ignore
      }

      if (actionsWrap && rowData.hasExistingBilling) {
        actionsWrap.innerHTML = canCompute
          ? `
            <button class="table-action-btn edit-btn" data-role="edit-reading" data-row-key="${rowData.rowKey}" title="Edit reading" aria-label="Edit reading">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path>
              </svg>
            </button>
            <button class="table-action-btn delete-btn" data-role="clear-reading" data-row-key="${rowData.rowKey}" title="Clear reading" aria-label="Clear reading">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6l-1 14H6L5 6"></path>
                <path d="M10 11v6"></path>
                <path d="M14 11v6"></path>
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
              </svg>
            </button>
          `
          : '<span class="table-actions-empty">--</span>';
      }

      updateSaveButtonCount();
      return;
    }

    // Previous reading input
    const prevInput = event.target.closest('.previous-input[data-role="previous-reading"]');
    if (prevInput) {
      const rowKey = toNumber(prevInput.getAttribute('data-row-key'), 0);
      const rowData = filteredBilling.find((row) => row.rowKey === rowKey);
      if (!rowData) return;

      // Update previous in memory
      const newPrevRaw = String(prevInput.value || '').trim();
      // preserve blank as '' to indicate no previous reading
      const newPrev = newPrevRaw === '' ? '' : toNumber(newPrevRaw, 0);

      const presentInputEl = prevInput.closest('tr')?.querySelector('.reading-input[data-role="current-reading"]');

      rowData.previous = newPrev;
      rowData.previousEdited = true;

      // Re-validate present and recompute
      const presentValue = presentInputEl ? String(presentInputEl.value || '').trim() : '';
      const validation = validatePresentReading(rowData, presentValue);
      if (presentInputEl) setReadingValidationState(presentInputEl, validation);

      const canCompute = validation.hasValue && validation.isValid;
      const consumption = canCompute ? getRowUsage(rowData, validation.reading) : 0;
      const computedAmount = rowData.isMotherMeter ? 0 : getBillingAmountForRow(rowData.isActive, rowData.categoryId, consumption, canCompute);

      const row = prevInput.closest('tr');
      if (!row) return;
      const consumptionCell = row.querySelector('[data-role="consumption"]');
      const amountCell = row.querySelector('[data-role="amount"]');
      if (consumptionCell) consumptionCell.textContent = canCompute ? String(consumption) : (rowData.hasExistingBilling ? String(rowData.consumption ?? 0) : '--');
      if (amountCell) amountCell.textContent = canCompute ? formatPeso(computedAmount) : (rowData.hasExistingBilling ? formatPeso(rowData.amount ?? 0) : '--');

      updateSaveButtonCount();
    }
  });

  content.addEventListener('keydown', (event) => {
    const presentInput = event.target.closest('.reading-input[data-role="current-reading"]');
    const prevInput = event.target.closest('.previous-input[data-role="previous-reading"]');
    if ((presentInput || prevInput) && event.key === 'Enter') {
      event.preventDefault();
      setTimeout(() => {
        (presentInput || prevInput).blur();
      }, 0);
    }
  });

  content.addEventListener('blur', async (event) => {
    if (isRenderingRows) return;
    const presentInput = event.target.closest('.reading-input[data-role="current-reading"]');
    if (presentInput) {
      await saveReadingFromInput(presentInput);
      return;
    }

    const prevInput = event.target.closest('.previous-input[data-role="previous-reading"]');
    if (prevInput) {
      await savePreviousFromInput(prevInput);
    }
  }, true);

  async function savePreviousFromInput(prevInput) {
    if (!prevInput) return;

    const rowKey = toNumber(prevInput.getAttribute('data-row-key'), 0);
    if (rowKey <= 0 || savingRows.has(rowKey)) return;

    const rowData = filteredBilling.find((row) => row.rowKey === rowKey);
    if (!rowData) return;

    const newPrevRaw = String(prevInput.value || '').trim();
    if (newPrevRaw === String(prevInput.getAttribute('data-initial-value') || '') && !rowData.previousEdited) return;
    // preserve blank as '' to represent no previous reading
    const newPrev = newPrevRaw === '' ? '' : toNumber(newPrevRaw, 0);
    rowData.previous = newPrev;

    const presentStr = String(rowData.draftPresent ?? (rowData.present > 0 ? rowData.present : '')).trim();

    // If there's no present value and no existing billing, don't persist (nothing to save)
    if (!presentStr && !rowData.hasExistingBilling) return;

    if (newPrev === '') {
      notifyBilling(BLANK_PREVIOUS_MESSAGE, 'error');
      return;
    }

    // If there is a present value, validate it against the new previous
    if (presentStr) {
      const validation = validatePresentReading(rowData, presentStr);
      const presentInputEl = prevInput.closest('tr')?.querySelector('.reading-input[data-role="current-reading"]');
      if (presentInputEl) setReadingValidationState(presentInputEl, validation);
      if (!validation.isValid) {
        notifyBilling(validation.message, 'error');
        return;
      }
    }

    savingRows.add(rowKey);
    prevInput.disabled = true;

    try {
      const currentReading = toNumber(presentStr || rowData.present, 0);
      await persistRowReading(rowData, currentReading);
      await loadBilling();
      notifyBilling('Previous reading saved successfully.', 'success', 2200);
    } catch (error) {
      console.error(error);
      notifyBilling(error.message || 'Failed to save previous reading.', 'error');
    } finally {
      prevInput.disabled = false;
      savingRows.delete(rowKey);
    }
  }
}

function setupPaginationActions() {
  const billingContainer = document.querySelector('.billing-container');
  if (!billingContainer) return;

  billingContainer.addEventListener('click', (event) => {
    const prevPageBtn = event.target.closest('[data-role="prev-page"]');
    if (prevPageBtn) {
      const meta = getBillingPaginationMeta(filteredBilling);
      if (meta.currentPage > 1) {
        currentBillingPage = meta.currentPage - 1;
        renderBillingRows(filteredBilling);
      }
      return;
    }

    const nextPageBtn = event.target.closest('[data-role="next-page"]');
    if (nextPageBtn) {
      const meta = getBillingPaginationMeta(filteredBilling);
      if (meta.currentPage < meta.totalPages) {
        currentBillingPage = meta.currentPage + 1;
        renderBillingRows(filteredBilling);
      }
    }
  });
}

function formatProgressPercent(value) {
  const rounded = Number(toNumber(value, 0).toFixed(2));
  return `${rounded}%`;
}

async function getBillingProgressByZone() {
  const selectedPeriodId = getSelectedPeriodId();
  if (selectedPeriodId <= 0) return [];

  const api = getApi();
  const result = await api.get(`/Report/billing-progress-by-zone?periodId=${selectedPeriodId}`);
  const zones = Array.isArray(result) ? result : [];

  return zones
    .filter((item) => toNumber(item.totalReadings ?? item.TotalReadings, 0) > 0)
    .sort((a, b) => toNumber(itemOrZero(a, ['districtId', 'DistrictId']), 0) - toNumber(itemOrZero(b, ['districtId', 'DistrictId']), 0))
    .map((item) => {
      const total = toNumber(item.totalReadings ?? item.TotalReadings, 0);
      const completed = toNumber(item.completedReadings ?? item.CompletedReadings, 0);
      const districtId = toNumber(item.districtId ?? item.DistrictId, 0);
      const districtName = String(item.districtName ?? item.DistrictName ?? '').trim();
      const percentage = total > 0 ? (completed / total) * 100 : 0;

      return {
        zoneLabel: districtName || `Zone ${districtId}`,
        completed,
        total,
        percentage,
      };
    });
}

function itemOrZero(item, keys) {
  return pick(item, keys, 0);
}

async function renderBillingProgressModal() {
  const progressGrid = document.getElementById('billingProgressGrid');
  if (!progressGrid) return;

  let zones = [];
  try {
    zones = await getBillingProgressByZone();
  } catch (error) {
    console.error(error);
    progressGrid.innerHTML = '<div class="billing-progress-empty">Unable to load billing progress.</div>';
    return;
  }

  if (!zones.length) {
    progressGrid.innerHTML = '<div class="billing-progress-empty">No billing data available for the selected period.</div>';
    return;
  }

  progressGrid.innerHTML = zones.map((zone) => {
    const widthValue = Math.max(zone.percentage, 0);

    return `
      <div class="billing-progress-item">
        <div class="billing-progress-item-head">
          <span class="billing-progress-zone">${escapeHtml(zone.zoneLabel)}</span>
          <span class="billing-progress-count">${zone.completed}/${zone.total} Readings</span>
        </div>
        <div class="billing-progress-track">
          <div class="billing-progress-fill" style="width: ${widthValue}%"></div>
        </div>
      </div>
    `;
  }).join('');
}

function toggleBillingProgressModal(show) {
  const modal = document.getElementById('billingProgressModal');
  if (!modal) return;

  modal.classList.toggle('show', show);
  modal.setAttribute('aria-hidden', show ? 'false' : 'true');
  document.body.style.overflow = show ? 'hidden' : '';
}

function setupBillingProgressModal() {
  const modal = document.getElementById('billingProgressModal');
  if (!modal) return;

  modal.addEventListener('click', (event) => {
    if (event.target.closest('[data-role="progress-modal-close"]')) {
      toggleBillingProgressModal(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.classList.contains('show')) {
      toggleBillingProgressModal(false);
    }
  });
}

let billingDeleteRowKey = null;

function toggleBillingDeleteModal(show) {
  const modal = document.getElementById('billingDeleteModal');
  if (!modal) return;
  modal.classList.toggle('show', show);
  modal.setAttribute('aria-hidden', show ? 'false' : 'true');
  document.body.style.overflow = show ? 'hidden' : '';
}

function setupBillingDeleteModal() {
  const modal = document.getElementById('billingDeleteModal');
  if (!modal) return;

  const closeEls = modal.querySelectorAll('[data-role="billing-delete-close"]');
  closeEls.forEach((el) => {
    el.addEventListener('click', () => {
      toggleBillingDeleteModal(false);
      billingDeleteRowKey = null;
    });
  });

  const confirmBtn = document.getElementById('billingDeleteConfirmBtn');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', async () => {
      if (!billingDeleteRowKey) return;
      const rowData = filteredBilling.find((row) => row.rowKey === billingDeleteRowKey);
      if (!rowData) return;

      confirmBtn.disabled = true;
      try {
        const api = getApi();
        await api.delete(`/Billing?id=${rowData.billingId}`);
        toggleBillingDeleteModal(false);
        billingDeleteRowKey = null;
        notifyBilling('Billing record deleted successfully.', 'success', 2200);
        await loadBilling();
      } catch (error) {
        console.error(error);
        notifyBilling(error.message || 'Failed to delete billing record.', 'error');
      } finally {
        confirmBtn.disabled = false;
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.classList.contains('show')) {
      toggleBillingDeleteModal(false);
      billingDeleteRowKey = null;
    }
  });
}

function setupBillingEditModal() {
  const modal = document.getElementById('billingEditModal');
  if (!modal) return;

  modal.addEventListener('click', (event) => {
    if (event.target.closest('[data-role="billing-edit-close"]')) {
      toggleBillingEditModal(false);
      clearBillingRowEditState();
      setBillingEditMessage('', '');
    }
  });

  // Explicitly attach close handlers to Cancel/backdrop/close controls
  const closeEls = modal.querySelectorAll('[data-role="billing-edit-close"]');
  closeEls.forEach((el) => {
    el.addEventListener('click', () => {
      toggleBillingEditModal(false);
      clearBillingRowEditState();
      setBillingEditMessage('', '');
      const { previous, present } = getBillingEditModalElements();
      if (previous) previous.value = '';
      if (present) present.value = '';
    });
  });

  const saveBtn = document.getElementById('billingEditSaveBtn');
  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      await saveBillingEditModal();
    });
  }

  const previousInput = document.getElementById('billingEditPrevious');
  const presentInput = document.getElementById('billingEditPresent');

  const { replaced, oldFinal, newStart, newNumber } = getBillingEditModalElements();

  [previousInput, presentInput, replaced, oldFinal, newStart, newNumber].forEach((input) => {
    if (!input) return;
    input.addEventListener('input', () => {
      setBillingEditMessage('', '');
      updateMeterFields();
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.classList.contains('show')) {
      toggleBillingEditModal(false);
      clearBillingRowEditState();
      setBillingEditMessage('', '');
    }
  });
}

function setupActionButtons() {
  const viewProgressBtn = document.getElementById('viewProgressBtn');

  if (viewProgressBtn) {
    viewProgressBtn.addEventListener('click', async () => {
      await renderBillingProgressModal();
      toggleBillingProgressModal(true);
    });
  }
}

function setupPrintButton() {
  function getSelectedPeriodLabel() {
    const select = document.querySelector('.date-input');
    if (!select) return '';

    const selectedOption = select.options?.[select.selectedIndex];
    return String(selectedOption?.textContent || '').trim();
  }

  function getReadingSheetConcessioners() {
    return [...concessionerCache].sort((a, b) => {
      const districtA = toNumber(pick(a, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], 0), 0);
      const districtB = toNumber(pick(b, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], 0), 0);
      if (districtA !== districtB) return districtA - districtB;

      const orderA = toNumber(pick(a, ['accountOrder', 'AccountOrder'], 0), 0);
      const orderB = toNumber(pick(b, ['accountOrder', 'AccountOrder'], 0), 0);
      if (orderA !== orderB) return orderA - orderB;

      const accountA = String(pick(a, ['accountNumber', 'AccountNumber'], ''));
      const accountB = String(pick(b, ['accountNumber', 'AccountNumber'], ''));
      return accountA.localeCompare(accountB, undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  function buildBlankReadingRows(rows, startNumber = 1) {
    const selectedPeriodId = getSelectedPeriodId();

    const periodOrder = new Map();
    [...periodCache]
      .sort((a, b) => {
        const ad = getPeriodStart(a);
        const bd = getPeriodStart(b);
        if (!ad || !bd) return 0;
        return ad.getTime() - bd.getTime();
      })
      .forEach((period, index) => {
        periodOrder.set(toNumber(pick(period, ['periodId', 'PeriodId'], 0), 0), index + 1);
      });

    const selectedOrder = periodOrder.get(selectedPeriodId) || 0;

    const billingByConcessioner = new Map();
    billingCache.forEach((billing) => {
      const concessionerId = toNumber(pick(billing, ['concessionerID', 'ConcessionerID', 'concessionerId', 'ConcessionerId'], 0), 0);
      if (concessionerId <= 0) return;

      if (!billingByConcessioner.has(concessionerId)) {
        billingByConcessioner.set(concessionerId, []);
      }

      billingByConcessioner.get(concessionerId).push(billing);
    });

    const userMap = new Map(
      userCache.map((item) => [
        toNumber(pick(item, ['userId', 'UserId', 'userID', 'UserID'], 0), 0),
        item,
      ]),
    );

    const rowHtml = [];
    for (let offset = 0; offset < 25; offset += 1) {
      const rowNumber = startNumber + offset;
      const concessioner = rows[offset] || null;
      const userId = toNumber(pick(concessioner, ['userId', 'UserId', 'userID', 'UserID'], 0), 0);
      const user = userMap.get(userId) || null;
      const name = concessioner ? getConcessionerDisplayName(concessioner, user) : '';
      const meterNumber = concessioner ? pick(concessioner, ['meterNumber', 'MeterNumber'], '') : '';
      const rawStatus = String(pick(concessioner, ['status', 'Status'], '')).trim();
      const status = rawStatus.toLowerCase();
      const isActive = !concessioner || status === '' || status === 'active';
      const remarksText = isActive ? '&nbsp;' : escapeHtml(rawStatus || 'Inactive');

      const concessionerId = toNumber(pick(concessioner, ['concessionerId', 'ConcessionerId', 'concessionerID', 'ConcessionerID'], 0), 0);
      const billings = billingByConcessioner.get(concessionerId) || [];
      const selectedBilling = billings.find((billing) => {
        const periodId = toNumber(pick(billing, ['periodId', 'PeriodId', 'periodID', 'PeriodID'], 0), 0);
        return periodId === selectedPeriodId;
      }) || null;
      const previousBilling = billings
        .filter((billing) => {
          const periodId = toNumber(pick(billing, ['periodId', 'PeriodId', 'periodID', 'PeriodID'], 0), 0);
          const order = periodOrder.get(periodId) || 0;
          return order > 0 && order < selectedOrder;
        })
        .sort((a, b) => {
          const pa = toNumber(pick(a, ['periodId', 'PeriodId', 'periodID', 'PeriodID'], 0), 0);
          const pb = toNumber(pick(b, ['periodId', 'PeriodId', 'periodID', 'PeriodID'], 0), 0);
          return (periodOrder.get(pb) || 0) - (periodOrder.get(pa) || 0);
        })[0] || null;

      const previousReading = selectedBilling
        ? toNumber(pick(selectedBilling, ['prevReading', 'PrevReading'], 0), 0)
        : previousBilling
          ? toNumber(pick(previousBilling, ['currentReading', 'CurrentReading'], 0), 0)
          : '';

      const previousText = String(previousReading) === '' ? '&nbsp;' : escapeHtml(String(previousReading));
      const meterText = meterNumber ? escapeHtml(String(meterNumber)) : '&nbsp;';

      rowHtml.push(`
        <tr class="${isActive ? 'active-row' : 'inactive-row'}">
          <td class="center">${rowNumber}</td>
          <td>${name ? escapeHtml(name) : '&nbsp;'}</td>
          <td class="center meter-cell">${meterText}</td>
          <td>&nbsp;</td>
          <td class="center">${previousText}</td>
          <td>&nbsp;</td>
          <td>&nbsp;</td>
          <td>${remarksText}</td>
        </tr>
      `);
    }

    return rowHtml.join('');
  }

  function buildReadingSheetPages(periodText) {
    const concessioners = getReadingSheetConcessioners();
    const rowsPerPage = 25;
    const pageCount = Math.max(1, Math.ceil(concessioners.length / rowsPerPage));
    const pageMarkup = [];

    for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
      const start = pageIndex * rowsPerPage;
      const pageRows = concessioners.slice(start, start + rowsPerPage);
      const startNumber = start + 1;

      pageMarkup.push(`
        <section class="sheet-page ${pageIndex > 0 ? 'sheet-page-break' : ''}">
          <div class="sheet-header">
            <img src="assets/images/SJ-STBMPC-logo.png" alt="SJ-STBMPC Logo" class="sheet-logo" />
            <div class="sheet-title-wrap">
              <div class="sheet-org">St. Joseph Stb. Multi-Purpose Cooperative</div>
              <div class="sheet-org-sub">Brgy. San Jose, Sto Tomas City, Batangas</div>
              <div class="sheet-main-title">READING SHEET</div>
            </div>
            <div class="sheet-header-spacer" aria-hidden="true"></div>
          </div>

          <div class="sheet-meta">
            <div class="sheet-period">${periodText}</div>
          </div>

          <table class="sheet-table">
            <thead>
              <tr>
                <th rowspan="2" class="center w-no">No</th>
                <th rowspan="2" class="center w-name">Concessioner</th>
                <th rowspan="2" class="center w-meter">Meter<br>Number</th>
                <th colspan="2" class="center">Reading</th>
                <th rowspan="2" class="center w-consumption">Total Consumption</th>
                <th rowspan="2" class="center w-amount">Amount</th>
                <th rowspan="2" class="center w-remark">Remark</th>
              </tr>
              <tr>
                <th class="center w-reading">Present</th>
                <th class="center w-reading">Previous</th>
              </tr>
            </thead>
            <tbody>
              ${buildBlankReadingRows(pageRows, startNumber)}
            </tbody>
          </table>
        </section>
      `);
    }

    return pageMarkup.join('');
  }

  function buildReadingSheetHtml() {
    const selectedPeriodId = getSelectedPeriodId();
    const period = periodCache.find((item) => toNumber(pick(item, ['periodId', 'PeriodId'], 0), 0) === selectedPeriodId) || null;

    function padDay(day) {
      return String(day).padStart(2, '0');
    }

    function monthName(value) {
      return value.toLocaleDateString('en-US', { month: 'long' });
    }

    function buildPeriodRangeLabel() {
      if (!period) {
        const periodLabel = getSelectedPeriodLabel();
        return periodLabel ? `PERIOD COVERED: ${periodLabel}` : 'PERIOD COVERED:';
      }

      const start = getPeriodStart(period);
      const end = getPeriodEnd(period);
      if (!start || !end) {
        const periodLabel = getSelectedPeriodLabel();
        return periodLabel ? `PERIOD COVERED: ${periodLabel}` : 'PERIOD COVERED:';
      }

      const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
      if (sameMonth) {
        return `PERIOD COVERED: ${monthName(start)} ${padDay(start.getDate())} - ${padDay(end.getDate())}, ${start.getFullYear()}`;
      }

      return `PERIOD COVERED: ${monthName(start)} ${padDay(start.getDate())}, ${start.getFullYear()} - ${monthName(end)} ${padDay(end.getDate())}, ${end.getFullYear()}`;
    }

    const periodText = buildPeriodRangeLabel();

    return `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Reading Sheet</title>
        <style>
          @page {
            size: 8.5in 11in;
            margin: 14mm;
          }

          * {
            box-sizing: border-box;
          }

          body {
            margin: 0;
            color: #111;
            font-family: "Arial Narrow", Arial, "Helvetica Neue", sans-serif;
            font-size: 10px;
          }

          .sheet {
            width: 186mm;
            margin: 0 auto;
          }

          .sheet-page {
            width: 100%;
          }

          .sheet-page-break {
            break-before: page;
            page-break-before: always;
          }

          .sheet-header {
            display: grid;
            grid-template-columns: 54px 1fr 54px;
            align-items: center;
            gap: 10px;
            width: 100%;
            margin-bottom: 0;
          }

          .sheet-logo {
            width: 54px;
            height: 54px;
            object-fit: contain;
            justify-self: start;
          }

          .sheet-header-spacer {
            width: 54px;
            height: 54px;
          }

          .sheet-title-wrap {
            text-align: center;
          }

          .sheet-org {
            font-size: 12px;
            font-weight: 700;
            text-transform: uppercase;
            margin-bottom: 4px;
            letter-spacing: 0.2px;
          }

          .sheet-org-sub {
            font-size: 10px;
            margin-bottom: 0;
          }

          .sheet-main-title {
            font-size: 22px;
            font-weight: 700;
            letter-spacing: 0.5px;
            text-align: center;
            margin-top: 14px;
            margin-bottom: 12px;
          }

          .sheet-meta {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            font-size: 11px;
            font-weight: 600;
            margin-bottom: 10px;
          }

          .sheet-period {
            text-align: right;
          }

          .sheet-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            border: 1px solid #222;
          }

          .sheet-table th,
          .sheet-table td {
            border: 0.8px solid #2b2b2b;
            padding: 4px 4px;
            font-size: 10.6px;
            line-height: 1.1;
            vertical-align: middle;
            height: 26px;
          }

          .sheet-table th {
            background: #e2e2e2;
            font-weight: 700;
            text-transform: uppercase;
          }

          .sheet-table tr.inactive-row td {
            background: #ededed;
            color: #7b7b7b;
          }

          .sheet-table .center {
            text-align: center;
          }

          .sheet-table .right {
            text-align: right;
          }

          .meter-cell {
            white-space: normal;
            line-height: 1.05;
          }

          .w-no { width: 5%; }
          .w-name { width: 25%; }
          .w-meter { width: 14%; }
          .w-reading { width: 9%; }
          .w-consumption { width: 13%; }
          .w-amount { width: 11%; }
          .w-remark { width: 14%; }

          @media print {
            .sheet {
              break-inside: avoid;
            }

            .sheet-table tr.inactive-row td {
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
          }
        </style>
      </head>
      <body>
        <div class="sheet">
          ${buildReadingSheetPages(periodText)}
        </div>
      </body>
      </html>
    `;
  }

  const handlePrintReadingSheet = () => {
    const existingFrame = document.getElementById('readingSheetPrintFrame');
    if (existingFrame) {
      existingFrame.remove();
    }

    const frame = document.createElement('iframe');
    frame.id = 'readingSheetPrintFrame';
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.style.visibility = 'hidden';
    document.body.appendChild(frame);

    const frameWindow = frame.contentWindow;
    const doc = frameWindow?.document;
    if (!doc || !frameWindow) {
      notifyBilling('Unable to open print preview.', 'error');
      return;
    }

    let printTriggered = false;

    const triggerPrint = () => {
      if (printTriggered) return;
      printTriggered = true;

      try {
        frameWindow.focus();
        frameWindow.print();
      } catch (error) {
        console.error(error);
        notifyBilling('Unable to open print preview.', 'error');
      }
    };

    frame.addEventListener('load', () => {
      window.setTimeout(triggerPrint, 50);
    }, { once: true });

    doc.open();
    doc.write(buildReadingSheetHtml());
    doc.close();

    window.setTimeout(triggerPrint, 150);
  };

  document.addEventListener('click', (event) => {
    const printButton = event.target.closest('.print-btn');
    if (!printButton) return;

    event.preventDefault();
    handlePrintReadingSheet();
  });
}

async function loadBilling(isInitial = false) {
  const loadingOverlay = document.getElementById('billingTableLoading');
  if (loadingOverlay) loadingOverlay.classList.add('active');

  const api = getApi();
  try {
    const [billing, users, periods, tariffs, activeVersionResult] = await Promise.all([
      api.get('/Billing'),
      api.get('/User'),
      api.get('/Period'),
      api.get('/Tariffs/active'),
      api.get('/TariffVersion/active'),
    ]);

    let concessioners = [];
    try {
      concessioners = await api.get('/Concessioner');
    } catch (error) {
      console.error('Failed to load concessioners for billing page:', error);
      throw error;
    }

    let districts = [];
    try {
      districts = await api.get('/District');
    } catch (error) {
      console.warn('Failed to load districts for billing filter:', error);
      notifyBilling('District filter options could not be fully loaded.', 'info');
    }

    billingCache = Array.isArray(billing) ? billing : [];
    concessionerCache = Array.isArray(concessioners) ? concessioners : [];
    userCache = Array.isArray(users) ? users : [];
    periodCache = Array.isArray(periods) ? periods : [];
    tariffsCache = Array.isArray(tariffs) ? tariffs : [];
    districtCache = Array.isArray(districts) ? districts : [];

    const versionNameEl = document.getElementById('activeVersionName');
    if (versionNameEl && activeVersionResult) {
      versionNameEl.textContent = activeVersionResult.versionName || activeVersionResult.VersionName || 'Active';
    }

    if (isInitial) {
      currentBillingPage = 1;
    }

    populateDistrictFilter();
    populatePeriodFilter();
    applyBillingFilters(isInitial);
  } finally {
    if (loadingOverlay) loadingOverlay.classList.remove('active');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  setupFilterListeners();
  setupTableRowActions();
  setupPaginationActions();
  setupBillingProgressModal();
  setupBillingEditModal();
  setupBillingDeleteModal();
  setupActionButtons();
  setupPrintButton();

  try {
    await loadBilling(true);
  } catch (error) {
    console.error(error);
    notifyBilling('Could not load the bills. Please refresh the page.', 'error');
  }
});
