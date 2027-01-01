(function () {
  const sidebar = document.getElementById('sidebar');
  const mobileOverlay = document.getElementById('mobileOverlay');
  const menuBtn = document.getElementById('menuBtn');
  const closeSidebarBtn = document.getElementById('closeSidebar');
  
  const disconnectionTableBody = document.getElementById('disconnectionTableBody');
  const recordCountText = document.querySelector('.table-footer p');
  const disconnectionMonthFilter = document.getElementById('disconnectionMonthFilter');
  const disconnectionSearch = document.getElementById('disconnectionSearch');
  const disconnectionDistrictFilter = document.getElementById('disconnectionDistrictFilter');

  const PAGE_SIZE = 25;
  // Printing shows every matching customer, not only the page on screen
  let isPrinting = false;
  window.addEventListener('beforeprint', () => { isPrinting = true; renderDisconnectionList(filteredDisconnectionRows); });
  window.addEventListener('afterprint', () => { isPrinting = false; renderDisconnectionList(filteredDisconnectionRows); });
  let currentPage = 1;

  let disconnectionRows = [];
  let filteredDisconnectionRows = [];

  function getApi() {
    if (!window.AquentaApiClient) {
      throw new Error('The page did not load completely. Please refresh the page.');
    }
    return window.AquentaApiClient;
  }

  function openSidebar() {
    if (!sidebar || !mobileOverlay) return;
    sidebar.classList.add('open');
    mobileOverlay.classList.add('active');
  }

  function closeSidebar() {
    if (!sidebar || !mobileOverlay) return;
    sidebar.classList.remove('open');
    mobileOverlay.classList.remove('active');
  }

  function bindSidebar() {
    if (menuBtn) menuBtn.addEventListener('click', openSidebar);
    if (closeSidebarBtn) closeSidebarBtn.addEventListener('click', closeSidebar);
    if (mobileOverlay) mobileOverlay.addEventListener('click', closeSidebar);
  }

  function formatCurrency(amount) {
    return '₱ ' + (Number(amount) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatMonthLabel(monthCount) {
    const value = Number(monthCount) || 0;
    return `${value} ${value === 1 ? 'Month' : 'Months'}`;
  }

  function getValue(obj, keys, fallback = 0) {
    for (const key of keys) {
      if (obj[key] !== undefined && obj[key] !== null) return obj[key];
    }
    return fallback;
  }

  function getMonthCount(row) {
    return Number(getValue(row, ['unpaidBillCount', 'UnpaidBillCount'], 0)) || 0;
  }

  function populateMonthFilter(rows) {
    if (!disconnectionMonthFilter) return;

    const currentValue = disconnectionMonthFilter.value;
    const monthOptions = [...new Set(rows.map((row) => getMonthCount(row)).filter((value) => value > 0))]
      .sort((a, b) => a - b);

    disconnectionMonthFilter.innerHTML = ['<option value="">Months: All</option>']
      .concat(monthOptions.map((monthCount) => `<option value="${monthCount}">${formatMonthLabel(monthCount)}</option>`))
      .join('');

    if (currentValue && disconnectionMonthFilter.querySelector(`option[value="${currentValue}"]`)) {
      disconnectionMonthFilter.value = currentValue;
    }
  }

  function getDistrictName(row) {
    return String(getValue(row, ['districtName', 'DistrictName'], '')).trim();
  }

  function populateDistrictFilter(rows) {
    if (!disconnectionDistrictFilter) return;

    const districts = [...new Set(rows.map(getDistrictName).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    disconnectionDistrictFilter.innerHTML = ['<option value="">District: All</option>']
      .concat(districts.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`))
      .join('');
  }

  function renderDisconnectionList(rows) {
    const totalRecords = rows.length;
    const totalPages = Math.ceil(totalRecords / PAGE_SIZE) || 1;
    if (currentPage > totalPages) currentPage = totalPages;

    const start = isPrinting ? 0 : (currentPage - 1) * PAGE_SIZE;
    const end = isPrinting ? totalRecords : Math.min(start + PAGE_SIZE, totalRecords);
    const visibleRows = rows.slice(start, end);


    if (recordCountText) {
      recordCountText.textContent = totalRecords
        ? `Showing ${start + 1} to ${end} of ${totalRecords} records`
        : 'Showing 0 to 0 of 0 records';
    }

    renderPaginationUI(totalPages);

    if (!disconnectionTableBody) return;

    disconnectionTableBody.innerHTML = '';

    if (visibleRows.length === 0) {
      disconnectionTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No accounts subject to disconnection.</td></tr>';
      return;
    }
    visibleRows.forEach((c, idx) => {
      const row = document.createElement('tr');
      const rowNo = start + idx + 1;
      row.innerHTML = `
        <td style="text-align:center;">${escapeHtml(String(rowNo))}</td>
        <td>${escapeHtml(getValue(c, ['fullName', 'FullName'], ''))}</td>
        <td style="text-align:center;">${escapeHtml(getValue(c, ['lastReading', 'LastReading'], '0'))}</td>
        <td style="text-align:center;">${escapeHtml(formatMonthLabel(getMonthCount(c)))}</td>
        <td style="text-align:right;">${escapeHtml(formatCurrency(getValue(c, ['totalDebt', 'TotalDebt'])))}</td>
        <td>${escapeHtml(getValue(c, ['remarks', 'Remarks'], ''))}</td>
      `;
      disconnectionTableBody.appendChild(row);
    });
  }

  function renderPaginationUI(totalPages) {
    const pagination = document.querySelector('.pagination');
    if (!pagination) return;

    pagination.innerHTML = '';

    // Previous Button
    const prevBtn = document.createElement('button');
    prevBtn.className = 'pagination-btn';
    prevBtn.disabled = currentPage === 1;
    prevBtn.innerHTML = '<i class="fas fa-chevron-left"></i>';
    prevBtn.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        renderDisconnectionList(filteredDisconnectionRows);
      }
    });
    pagination.appendChild(prevBtn);

    // Page Numbers
    const startPage = Math.max(1, currentPage - 1);
    const endPage = Math.min(totalPages, startPage + 2);
    const finalStart = Math.max(1, endPage - 2);

    for (let i = finalStart; i <= endPage; i++) {
      const btn = document.createElement('button');
      btn.className = `pagination-btn ${i === currentPage ? 'active' : ''}`;
      btn.textContent = i;
      btn.addEventListener('click', () => {
        currentPage = i;
        renderDisconnectionList(filteredDisconnectionRows);
      });
      pagination.appendChild(btn);
    }

    // Next Button
    const nextBtn = document.createElement('button');
    nextBtn.className = 'pagination-btn';
    nextBtn.disabled = currentPage === totalPages;
    nextBtn.innerHTML = '<i class="fas fa-chevron-right"></i>';
    nextBtn.addEventListener('click', () => {
      if (currentPage < totalPages) {
        currentPage++;
        renderDisconnectionList(filteredDisconnectionRows);
      }
    });
    pagination.appendChild(nextBtn);
  }

  function applyFilters() {
    const selectedMonth = Number(disconnectionMonthFilter?.value || 0);
    const selectedDistrict = disconnectionDistrictFilter?.value || '';
    const term = String(disconnectionSearch?.value || '').trim().toLowerCase();

    currentPage = 1;
    filteredDisconnectionRows = disconnectionRows.filter((row) => {
      const rowMonthCount = getMonthCount(row);
      const matchesMonth = !selectedMonth || rowMonthCount === selectedMonth;
      const matchesDistrict = !selectedDistrict || getDistrictName(row) === selectedDistrict;
      const matchesSearch = !term
        || String(getValue(row, ['fullName', 'FullName'], '')).toLowerCase().includes(term)
        || String(getValue(row, ['accountNumber', 'AccountNumber'], '')).toLowerCase().includes(term);
      return matchesMonth && matchesDistrict && matchesSearch;
    });

    renderDisconnectionList(filteredDisconnectionRows);
  }

  async function loadDisconnectionList() {
    const loadingOverlay = document.getElementById('disconnectionTableLoading');
    if (loadingOverlay) loadingOverlay.classList.add('active');

    try {
      const api = getApi();
      const data = await api.get('/report/delinquent-customers');
      disconnectionRows = Array.isArray(data) ? data : [];
      populateMonthFilter(disconnectionRows);
      populateDistrictFilter(disconnectionRows);
      applyFilters();

    } catch (error) {
      console.error('Failed to load disconnection list:', error);
      if (disconnectionTableBody) {
        disconnectionTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:red;">Error loading data.</td></tr>';
      }
    } finally {
      if (loadingOverlay) loadingOverlay.classList.remove('active');
    }
  }

  function setupPaginationGuards() {
    // Dynamically handled by renderPaginationUI
  }

  // Same month as the other pages: the latest one with bills
  async function showLatestMonthInTitle() {
    const titleEl = document.querySelector('.disconnection-title');
    try {
      const latest = await getApi().get('/Report/latest-period-selector');
      const start = new Date(getValue(latest, ['latestPeriodStart', 'LatestPeriodStart'], null) || NaN);
      if (!titleEl || Number.isNaN(start.getTime())) return;
      titleEl.textContent = `Disconnection List ${start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
    } catch (error) {
      console.error('Failed to load the latest month:', error);
    }
  }

  async function init() {
    bindSidebar();
    setupPaginationGuards();
    if (disconnectionMonthFilter) {
      disconnectionMonthFilter.addEventListener('change', applyFilters);
    }
    if (disconnectionSearch) disconnectionSearch.addEventListener('input', applyFilters);
    if (disconnectionDistrictFilter) disconnectionDistrictFilter.addEventListener('change', applyFilters);
    await Promise.all([showLatestMonthInTitle(), loadDisconnectionList()]);
  }

  init();
})();
