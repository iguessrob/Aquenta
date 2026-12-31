const sidebar = document.getElementById('sidebar');
const mobileOverlay = document.getElementById('mobileOverlay');
const menuBtn = document.getElementById('menuBtn');
const closeSidebar = document.getElementById('closeSidebar');

let paymentCache = [];
let billingCache = [];
let concessionerCache = [];
let userCache = [];
let periodCache = [];
let filteredPaymentRows = [];
let currentPaymentPage = 1;

const PAYMENT_PAGE_SIZE = 25;
let isSavingPayment = false;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pick(obj, keys, fallback = undefined) {
  for (const key of keys) {
    if (typeof obj?.[key] !== 'undefined' && obj[key] !== null) {
      return obj[key];
    }
  }

  return fallback;
}

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getApi() {
  if (!window.AquentaApiClient) {
    throw new Error('The page did not load completely. Please refresh the page.');
  }

  return window.AquentaApiClient;
}

// showNotification comes from admin-topbar.js

function formatPeso(value) {
  const num = toNumber(value);
  if (num <= 0) return '--';
  return `₱ ${num.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime(value) {
  const date = new Date(value || 0);
  if (Number.isNaN(date.getTime())) return '--';

  return date.toLocaleString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getPeriodStart(period) {
  const val = pick(period, ['periodStart', 'PeriodStart'], null);
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getPeriodEnd(period) {
  const val = pick(period, ['periodEnd', 'PeriodEnd'], null);
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatPeriodOption(period) {
  const start = getPeriodStart(period);
  if (!start) return `Period ${pick(period, ['periodId', 'PeriodId'], '')}`;
  return start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}


function formatPeriodCover(period) {
  if (!period) return '--';

  const start = getPeriodStart(period);
  const end = getPeriodEnd(period);
  if (!start || !end) return '--';

  const toShort = (d) => {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = String(d.getFullYear()).slice(-2);
    return `${month}/${day}/${year}`;
  };

  return `${toShort(start)} - ${toShort(end)}`;
}

// The mother meter only tracks water; it is never billed or paid
function isMotherMeterConcessioner(concessioner) {
  // The account number also tells, for when the server has not sent the type
  return pick(concessioner, ['accountType', 'AccountType'], '') === 'Mother Meter'
    || /^ACC-MOTHER-/i.test(String(pick(concessioner, ['accountNumber', 'AccountNumber'], '')).trim());
}

function getConcessionerDisplayName(concessioner, user) {
  // "N/A" means there is no last name to show
  const lastName = String(pick(user, ['lastName', 'LastName'], '')).trim().replace(/^n\/a$/i, '');
  const firstName = String(pick(user, ['firstName', 'FirstName'], '')).trim();

  if (lastName || firstName) {
    return `${lastName}${lastName && firstName ? ', ' : ''}${firstName}`;
  }

  return String(pick(user, ['userName', 'UserName'], '')).trim() || '--';
}

function deriveStatus(amountPaid, totalDue) {
  if (amountPaid >= totalDue && totalDue > 0) return 'paid';
  if (amountPaid > 0 && amountPaid < totalDue) return 'partial';
  return 'unpaid';
}

function normalizeBillStatus(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function getStatusClassName(status) {
  return String(status || 'unknown')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

function validateAmountPaidInput(rawValue) {
  const text = String(rawValue ?? '').trim();

  if (!text) {
    return {
      hasValue: false,
      isValid: false,
      value: 0,
      message: 'Amount Paid is required.',
    };
  }

  const value = Number(text);
  if (!Number.isFinite(value) || value < 0.01) {
    return {
      hasValue: true,
      isValid: false,
      value: 0,
      message: 'Amount Paid must be at least ₱0.01.',
    };
  }

  return {
    hasValue: true,
    isValid: true,
    value,
    message: '',
  };
}

function getPaymentCacheEntry(billingId) {
  const normalizedId = toNumber(billingId, 0);
  return paymentCache.find((payment) => toNumber(pick(payment, ['billingId', 'BillingId'], 0), 0) === normalizedId) || null;
}

function getRenderedPaymentRow(billingId) {
  const normalizedId = toNumber(billingId, 0);
  return filteredPaymentRows.find((row) => toNumber(row?.billingId, 0) === normalizedId) || null;
}

function getConcessionerIdForPayment(payment) {
  // Try to get concessionerID directly from the payment
  const directId = toNumber(pick(payment, ['concessionerId', 'ConcessionerId', 'concessionerID', 'ConcessionerID'], 0), 0);
  if (directId > 0) return directId;

  // Look it up via the linked billing
  const billingId = toNumber(pick(payment, ['billingId', 'BillingId', 'billingID', 'BillingID'], 0), 0);
  if (billingId <= 0) return 0;

  const billing = billingCache.find((b) =>
    toNumber(pick(b, ['billingId', 'BillingId', 'billingID', 'BillingID'], 0), 0) === billingId
  );
  return toNumber(pick(billing, ['concessionerId', 'ConcessionerId', 'concessionerID', 'ConcessionerID'], 0), 0);
}

function buildPaymentActionButtons(row) {
  const billingId = row.billingId;
  return `
    <button class="payment-action-btn edit-btn" data-role="edit-payment" data-billing-id="${billingId}" title="Payment and status" aria-label="Payment and status">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M12 20h9"></path>
        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path>
      </svg>
    </button>
    <button class="payment-action-btn delete-btn" data-role="clear-payment" data-billing-id="${billingId}" title="Undo the latest payment" aria-label="Undo the latest payment">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6l-1 14H6L5 6"></path>
        <path d="M10 11v6"></path>
        <path d="M14 11v6"></path>
        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
      </svg>
    </button>
  `;
}

function formatAmount(value) {
  return `₱ ${toNumber(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function roundCentavos(value) {
  return Math.round(value * 100) / 100;
}

// Bills are due on the 20th of the month after the billing month
function isPastDue(row) {
  const period = periodCache.find((item) => toNumber(pick(item, ['periodId', 'PeriodId'], 0), 0) === row.periodId);
  const end = getPeriodEnd(period);
  return !!end && new Date() >= new Date(end.getFullYear(), end.getMonth() + 1, 20);
}

// One entry per bill: total paid and the date of the latest payment
function groupPaymentsByBilling(payments) {
  const byBilling = new Map();
  payments.forEach((payment) => {
    const billingId = toNumber(pick(payment, ['billingId', 'BillingId'], 0), 0);
    const amount = toNumber(pick(payment, ['amountPaid', 'AmountPaid'], 0), 0);
    const date = amount > 0 ? pick(payment, ['datePaid', 'DatePaid'], null) : null;

    const entry = byBilling.get(billingId);
    if (!entry) {
      byBilling.set(billingId, { ...payment, amountPaid: amount, datePaid: date });
      return;
    }

    entry.amountPaid += amount;
    if (date && (!entry.datePaid || new Date(date) > new Date(entry.datePaid))) entry.datePaid = date;
  });
  return [...byBilling.values()];
}

function getPaymentPaginationMeta(rows) {
  const totalRecords = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / PAYMENT_PAGE_SIZE));
  const safePage = Math.min(Math.max(currentPaymentPage, 1), totalPages);
  const startIndex = totalRecords === 0 ? 0 : (safePage - 1) * PAYMENT_PAGE_SIZE + 1;
  const endIndex = totalRecords === 0 ? 0 : Math.min(safePage * PAYMENT_PAGE_SIZE, totalRecords);

  return {
    totalRecords,
    totalPages,
    currentPage: safePage,
    startIndex,
    endIndex,
  };
}

function renderPaginationFooter(rows) {
  const meta = getPaymentPaginationMeta(rows);
  if (!rows.length) return '';

  return `
    <div class="payment-pagination">
      <div class="payment-pagination-summary">
        Showing ${meta.startIndex} to ${meta.endIndex} of ${meta.totalRecords} records
      </div>
      <div class="payment-pagination-controls" aria-label="Payment pagination">
        <button class="payment-page-btn" data-role="prev-page" ${meta.currentPage <= 1 ? 'disabled' : ''} aria-label="Previous page">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>
        <button class="payment-page-btn payment-page-btn-active" data-role="page-number" aria-current="page">
          ${meta.currentPage}
        </button>
        <button class="payment-page-btn" data-role="next-page" ${meta.currentPage >= meta.totalPages ? 'disabled' : ''} aria-label="Next page">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
        </button>
      </div>
    </div>
  `;
}

function renderPaginationHost(rows) {
  const host = document.querySelector('.payment-pagination-host');
  if (!host) return;

  host.innerHTML = renderPaginationFooter(rows);
}

function buildPaymentRows(periodFilter = 0) {
  const periodMap = new Map(periodCache.map((period) => [toNumber(pick(period, ['periodId', 'PeriodId'], 0), 0), period]));
  const userMap = new Map(userCache.map((user) => [toNumber(pick(user, ['userId', 'UserId', 'userID', 'UserID'], 0), 0), user]));
  const selectedPeriodId = periodFilter > 0 ? periodFilter : toNumber(document.getElementById('paymentPeriodFilter')?.value, 0);

  // Map billings by concessioner and period
  const billingByConcessionerAndPeriod = new Map();
  billingCache.forEach((b) => {
    const cid = toNumber(pick(b, ['concessionerID', 'ConcessionerID', 'concessionerId', 'ConcessionerId'], 0), 0);
    const pid = toNumber(pick(b, ['periodId', 'PeriodId', 'periodID', 'PeriodID'], 0), 0);
    if (!billingByConcessionerAndPeriod.has(cid)) billingByConcessionerAndPeriod.set(cid, new Map());
    billingByConcessionerAndPeriod.get(cid).set(pid, b);
  });

  // Map payments by billing
  const paymentByBilling = new Map();
  paymentCache.forEach((p) => {
    const bid = toNumber(pick(p, ['billingId', 'BillingId', 'billingID', 'BillingID'], 0), 0);
    paymentByBilling.set(bid, p);
  });

  // Closed accounts stay on the list while they still owe
  const owing = new Set(paymentCache
    .filter((p) => normalizeBillStatus(pick(p, ['billStatus', 'BillStatus'], '')) !== 'paid')
    .map((p) => getConcessionerIdForPayment(p)));

  return concessionerCache
    .filter(c => {
      if (isMotherMeterConcessioner(c)) return false;
      const status = String(pick(c, ['status', 'Status'], '')).trim().toLowerCase();
      return status === '' || status === 'active'
        || owing.has(toNumber(pick(c, ['concessionerId', 'ConcessionerId', 'concessionerID', 'ConcessionerID'], 0), 0));
    })
    .map((concessioner) => {
      const concessionerId = toNumber(pick(concessioner, ['concessionerId', 'ConcessionerId', 'concessionerID', 'ConcessionerID'], 0), 0);
      const userId = toNumber(pick(concessioner, ['userId', 'UserId', 'userID', 'UserID'], 0), 0);
      const user = userMap.get(userId) || null;

      // Find billing for selected period (or latest if none selected)
      let targetPeriodId = selectedPeriodId;
      if (targetPeriodId <= 0) {
        // Fallback to latest period in cache
        const sortedPeriods = [...periodCache].sort((a, b) => (getPeriodStart(b)?.getTime() || 0) - (getPeriodStart(a)?.getTime() || 0));
        targetPeriodId = sortedPeriods[0] ? toNumber(pick(sortedPeriods[0], ['periodId', 'PeriodId'], 0), 0) : 0;
      }

      const billing = (billingByConcessionerAndPeriod.get(concessionerId) || new Map()).get(targetPeriodId) || null;
      const billingId = billing ? toNumber(pick(billing, ['billingId', 'BillingId', 'billingID', 'BillingID'], 0), 0) : 0;
      const payment = billingId > 0 ? paymentByBilling.get(billingId) : null;
      const period = periodMap.get(targetPeriodId) || null;

      const amount = billing ? toNumber(pick(billing, ['billAmount', 'BillAmount'], 0), 0) : 0;
      const arrears = payment ? toNumber(pick(payment, ['arrears', 'Arrears'], 0), 0) : 0;
      const lpRf = billing ? toNumber(pick(billing, ['lpRf', 'LpRf', 'lpRF', 'LPRF', 'penalty', 'Penalty'], 0), 0) : 0;
      const total = amount + arrears + lpRf;

      const amountPaid = payment ? toNumber(pick(payment, ['amountPaid', 'AmountPaid'], 0), 0) : 0;
      const billBalance = billing ? toNumber(pick(billing, ['balance', 'Balance'], 0), 0) : 0;
      const balance = arrears + billBalance;
      const status = billing ? normalizeBillStatus(pick(billing, ['displayStatus', 'DisplayStatus', 'billStatus', 'BillStatus'], deriveStatus(amountPaid, total))) : 'no bill';

      return {
        paymentId: payment ? toNumber(pick(payment, ['paymentId', 'PaymentId'], 0), 0) : 0,
        billingId,
        concessionerId,
        datePaid: payment ? pick(payment, ['datePaid', 'DatePaid'], null) : null,
        accountNumber: String(pick(concessioner, ['accountNumber', 'AccountNumber'], '--')).trim() || '--',
        name: getConcessionerDisplayName(concessioner, user),
        periodId: targetPeriodId,
        periodCover: formatPeriodCover(period),
        amount,
        arrears,
        lpRf,
        total,
        amountPaid,
        balance,
        billBalance,
        districtId: toNumber(pick(concessioner, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], 0), 0),
        accountOrder: toNumber(pick(concessioner, ['accountOrder', 'AccountOrder'], 0), 0),
        status,
      };
    })
    .sort((a, b) => {
      if (a.districtId !== b.districtId) {
        return a.districtId - b.districtId;
      }
      if (a.accountOrder !== b.accountOrder) {
        return a.accountOrder - b.accountOrder;
      }
      return String(a.accountNumber).localeCompare(String(b.accountNumber), undefined, { numeric: true, sensitivity: 'base' });
    });
}

function populatePeriodFilter() {
  const select = document.getElementById('paymentPeriodFilter');
  if (!select) return;

  const current = select.value;
  const sorted = [...periodCache].sort((a, b) => {
    const ad = getPeriodStart(a);
    const bd = getPeriodStart(b);
    if (!ad || !bd) return 0;
    return bd.getTime() - ad.getTime();
  });

  select.innerHTML = sorted
    .map((period) => {
      const id = toNumber(pick(period, ['periodId', 'PeriodId'], 0), 0);
      if (id <= 0) return '';
      return `<option value="${id}">${formatPeriodOption(period)}</option>`;
    })
    .join('');

  if (current && select.querySelector(`option[value="${current}"]`)) {
    select.value = current;
  }
}


function renderRows() {
  const tbody = document.getElementById('paymentRows');
  if (!tbody) return;

  const search = String(document.getElementById('paymentSearch')?.value || '').trim().toLowerCase();
  const periodFilter = toNumber(document.getElementById('paymentPeriodFilter')?.value, 0);
  const statusFilter = String(document.getElementById('paymentStatusFilter')?.value || 'all').trim().toLowerCase();

  const rows = buildPaymentRows(periodFilter).filter((row) => {
    const matchesSearch = !search
      || String(row.name).toLowerCase().includes(search)
      || String(row.accountNumber).toLowerCase().includes(search);

    const matchesStatus = statusFilter === 'all' || row.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  filteredPaymentRows = rows;
  const meta = getPaymentPaginationMeta(rows);
  currentPaymentPage = meta.currentPage;
  const pageRows = rows.slice((meta.currentPage - 1) * PAYMENT_PAGE_SIZE, meta.currentPage * PAYMENT_PAGE_SIZE);

  if (!pageRows.length) {
    tbody.innerHTML = '<tr><td colspan="12" class="empty-cell">No payment records found.</td></tr>';
    renderPaginationHost(rows);
    return;
  }

  tbody.innerHTML = pageRows.map((row) => `
    <tr class="${row.amountPaid > 0 ? 'saved-row' : ''}" data-row-key="${row.billingId}">
      <td>${row.datePaid ? escapeHtml(formatDateTime(row.datePaid)) : '--'}</td>
      <td>${escapeHtml(row.accountNumber || '--')}</td>
      <td>${escapeHtml(row.name || '--')}</td>
      <td>${escapeHtml(row.periodCover || '--')}</td>
      <td>${escapeHtml(formatPeso(row.amount))}</td>
      <td>${escapeHtml(formatPeso(row.arrears))}</td>
      <td>${escapeHtml(formatPeso(row.lpRf))}</td>
      <td>${escapeHtml(formatPeso(row.total))}</td>
      <td>${escapeHtml(formatPeso(row.amountPaid))}</td>
      <td>${escapeHtml(formatPeso(row.balance))}</td>
      <td><span class="status-pill ${escapeHtml(getStatusClassName(row.status))}">${escapeHtml(String(row.status || '--').toUpperCase())}</span></td>
      <td>
        <div class="payment-actions">
          ${buildPaymentActionButtons(row)}
        </div>
      </td>
    </tr>
  `).join('');

  renderPaginationHost(rows);
}

function setupSidebar() {
  function openSidebar() {
    sidebar.classList.add('open');
    mobileOverlay.classList.add('active');
  }

  function closeSidebarFunc() {
    sidebar.classList.remove('open');
    mobileOverlay.classList.remove('active');
  }

  if (menuBtn) menuBtn.addEventListener('click', openSidebar);
  if (closeSidebar) closeSidebar.addEventListener('click', closeSidebarFunc);
  if (mobileOverlay) mobileOverlay.addEventListener('click', closeSidebarFunc);

  window.addEventListener('resize', () => {
    if (window.innerWidth >= 1024) closeSidebarFunc();
  });
}

function setupFilters() {
  const search = document.getElementById('paymentSearch');
  const month = document.getElementById('paymentMonthFilter');
  const period = document.getElementById('paymentPeriodFilter');
  const status = document.getElementById('paymentStatusFilter');

  if (search) {
    search.addEventListener('input', () => {
      currentPaymentPage = 1;
      renderRows();
    });
  }


  if (period) {
    period.addEventListener('change', () => {
      currentPaymentPage = 1;
      renderRows();
    });
  }

  if (status) {
    status.addEventListener('change', () => {
      currentPaymentPage = 1;
      renderRows();
    });
  }
}

// Nothing else can be typed or clicked in the table until the save and reload finish
function setPaymentTableLocked(isLocked) {
  isSavingPayment = isLocked;
  document.getElementById('paymentTableLoading')?.classList.toggle('active', isLocked);
  document.getElementById('paymentTableWrap')?.toggleAttribute('inert', isLocked);
}

let paymentDialogRow = null;
let paymentDialogChoice = ''; // set only when the admin picks a status, never by the amount typed

function setPaymentDialogError(message) {
  const error = document.getElementById('paymentDialogError');
  error.textContent = message;
  error.hidden = !message;
}

function openPaymentDialog(row) {
  paymentDialogRow = row;
  document.getElementById('paymentDialogName').textContent = row.name;
  document.getElementById('paymentDialogAccount').textContent = `${row.accountNumber} · ${row.periodCover}`;
  document.getElementById('paymentDialogArrears').textContent = formatAmount(row.arrears);
  document.getElementById('paymentDialogBill').textContent = formatAmount(row.amount + row.lpRf);
  document.getElementById('paymentDialogPaid').textContent = formatAmount(row.amountPaid);
  document.getElementById('paymentDialogDue').textContent = formatAmount(row.balance);
  document.getElementById('paymentDialogAmount').value = '';
  paymentDialogChoice = '';
  setPaymentDialogError('');
  updatePaymentDialog();
  document.getElementById('paymentDialog').showModal();
  document.getElementById('paymentDialogAmount').focus();
}

// Shows what the bill will look like once the typed amount is saved
function updatePaymentDialog() {
  const row = paymentDialogRow;
  const select = document.getElementById('paymentDialogStatus');
  const billTotal = roundCentavos(row.amount + row.lpRf);
  const isMarkedPaid = row.status === 'paid' && row.amountPaid < billTotal;
  const choice = paymentDialogChoice || (isMarkedPaid ? 'paid' : 'open');
  const amount = Math.max(0, toNumber(document.getElementById('paymentDialogAmount').value, 0));

  // Older bills are paid first, so only the rest reaches this bill
  const forThisBill = Math.min(row.billBalance, Math.max(0, amount - row.arrears));
  const paidAfter = roundCentavos(row.amountPaid + forThisBill);
  const canChoose = paidAfter > 0 && paidAfter < billTotal;
  const isPaid = paidAfter >= billTotal || (canChoose && choice === 'paid');
  const left = roundCentavos(billTotal - paidAfter);

  const openLabel = isPastDue(row) ? 'Overdue' : paidAfter > 0 ? 'Partial' : 'Pending';
  select.innerHTML = `<option value="open">${openLabel}</option><option value="paid">Paid</option>`;
  select.value = isPaid ? 'paid' : 'open';
  select.disabled = !canChoose;

  document.getElementById('paymentDialogAfter').textContent = formatAmount(Math.max(0, roundCentavos(row.balance - amount)));

  let help = '';
  if (canChoose && isPaid) help = `No late fee for this bill. The remaining ${formatAmount(left)} is still added to the next bill as arrears.`;
  else if (canChoose) help = `Choose Paid to accept this payment and avoid the late fee. The ${formatAmount(left)} left stays as arrears.`;
  else if (paidAfter <= 0 && row.arrears > 0 && amount > 0) help = 'This amount goes to the older unpaid bills first.';
  document.getElementById('paymentDialogHelp').textContent = help;

  return { statusChange: canChoose && isPaid !== isMarkedPaid ? isPaid : null };
}

async function savePaymentDialog() {
  const row = paymentDialogRow;
  if (!row || isSavingPayment) return;

  const input = document.getElementById('paymentDialogAmount');
  const { statusChange } = updatePaymentDialog();
  const hasAmount = input.value.trim() !== '' || !input.validity.valid;
  if (!hasAmount && statusChange === null) {
    setPaymentDialogError('Type the amount received, or change the status.');
    input.focus();
    return;
  }

  const validation = validateAmountPaidInput(input.value);
  if (hasAmount && !validation.isValid) {
    setPaymentDialogError(validation.message);
    input.focus();
    return;
  }

  const api = getApi();
  const saveButton = document.getElementById('paymentDialogSave');
  let savedSomething = false;

  setPaymentTableLocked(true);
  setPaymentDialogError('');
  saveButton.disabled = true;
  saveButton.textContent = 'Saving...';
  try {
    if (hasAmount) {
      await api.post('/Payment/distribute', {
        concessionerID: row.concessionerId,
        amountPaid: validation.value,
        currentBillingID: row.billingId,
      });
      savedSomething = true;
    }
    if (statusChange !== null) await api.put(`/Billing/${row.billingId}/paid?isPaid=${statusChange}`);

    document.getElementById('paymentDialog').close();
    showNotification(hasAmount ? 'Payment saved.' : 'Bill status updated.', 'success');
    await loadData();
  } catch (error) {
    console.error(error);
    const message = error?.message || 'Could not save the payment. Please try again.';
    if (savedSomething) {
      // Part of it is saved: close, so saving again cannot record the payment twice
      document.getElementById('paymentDialog').close();
      showNotification(`Only part of the change was saved. ${message}`, 'warning');
      await loadData().catch(console.error);
    } else {
      setPaymentDialogError(message);
    }
  } finally {
    saveButton.disabled = false;
    saveButton.textContent = 'Save';
    setPaymentTableLocked(false);
  }
}

function setupPaymentDialog() {
  const dialog = document.getElementById('paymentDialog');
  const close = () => { if (!isSavingPayment) dialog.close(); };

  document.getElementById('paymentDialogForm').addEventListener('submit', (event) => {
    event.preventDefault();
    savePaymentDialog();
  });
  document.getElementById('paymentDialogAmount').addEventListener('input', () => {
    setPaymentDialogError('');
    updatePaymentDialog();
  });
  document.getElementById('paymentDialogStatus').addEventListener('change', (event) => {
    paymentDialogChoice = event.target.value;
    setPaymentDialogError('');
    updatePaymentDialog();
  });
  document.getElementById('paymentDialogCancel').addEventListener('click', close);
  document.getElementById('paymentDialogClose').addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { if (isSavingPayment) event.preventDefault(); });
}

function setupRowActions() {
  const container = document.querySelector('.payment-container');
  if (!container) return;

  container.addEventListener('click', (event) => {
    const editBtn = event.target.closest('[data-role="edit-payment"]');
    if (editBtn) {
      const billingId = toNumber(editBtn.getAttribute('data-billing-id'), 0);
      const row = billingId > 0 ? getRenderedPaymentRow(billingId) : null;
      if (!row) {
        showNotification('This customer has no bill for this month. Choose a month that has a bill.', 'error');
        return;
      }

      openPaymentDialog(row);
      return;
    }

    const clearBtn = event.target.closest('[data-role="clear-payment"]');
    if (clearBtn) {
      const billingId = toNumber(clearBtn.getAttribute('data-billing-id'), 0);
      const payment = getPaymentCacheEntry(billingId);
      if (!payment) return;

      const concessionerId = getConcessionerIdForPayment(payment);
      if (concessionerId <= 0) {
        showNotification('Could not determine the concessioner for this payment.', 'error');
        return;
      }

      const name = getRenderedPaymentRow(billingId)?.name || 'this customer';
      if (!confirm(`Undo the latest payment of ${name}? Earlier payments will not change.`)) {
        return;
      }

      if (isSavingPayment) return;
      setPaymentTableLocked(true);
      (async () => {
        try {
          const api = getApi();
          await api.post('/Payment/reverse-distribution', {
            concessionerID: concessionerId,
          });
          await loadData();
          showNotification('Latest payment undone.', 'success');
        } catch (error) {
          console.error(error);
          const errorMsg = error?.response?.message || error?.message || 'Failed to undo the payment.';
          showNotification(errorMsg, 'error');
        } finally {
          setPaymentTableLocked(false);
        }
      })();
    }
  });
}

function setupPaginationActions() {
  const container = document.querySelector('.payment-container');
  if (!container) return;

  container.addEventListener('click', (event) => {
    const prevPageBtn = event.target.closest('[data-role="prev-page"]');
    if (prevPageBtn) {
      const meta = getPaymentPaginationMeta(filteredPaymentRows);
      if (meta.currentPage > 1) {
        currentPaymentPage = meta.currentPage - 1;
        renderRows();
      }
      return;
    }

    const nextPageBtn = event.target.closest('[data-role="next-page"]');
    if (nextPageBtn) {
      const meta = getPaymentPaginationMeta(filteredPaymentRows);
      if (meta.currentPage < meta.totalPages) {
        currentPaymentPage = meta.currentPage + 1;
        renderRows();
      }
    }
  });
}

async function loadData() {
  const loadingOverlay = document.getElementById('paymentTableLoading');
  if (loadingOverlay) loadingOverlay.classList.add('active');

  const api = getApi();

  try {
    const [payments, billings, concessioners, users, periods] = await Promise.all([
      api.get('/Payment'),
      api.get('/Billing'),
      api.get('/Concessioner'),
      api.get('/User'),
      api.get('/Period'),
    ]);

    paymentCache = groupPaymentsByBilling(Array.isArray(payments) ? payments : []);
    billingCache = Array.isArray(billings) ? billings : [];
    concessionerCache = Array.isArray(concessioners) ? concessioners : [];
    userCache = Array.isArray(users) ? users : [];
    periodCache = Array.isArray(periods) ? periods : [];

    populatePeriodFilter();
    renderRows();
  } finally {
    if (loadingOverlay) loadingOverlay.classList.remove('active');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  setupSidebar();
  setupFilters();
  setupRowActions();
  setupPaymentDialog();
  setupPaginationActions();

  try {
    await loadData();
  } catch (error) {
    console.error(error);
    showNotification('Could not load the payments. Please refresh the page.', 'error');
  }
});
