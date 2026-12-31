(function () {
  const sidebar = document.getElementById('sidebar');
  const mobileOverlay = document.getElementById('mobileOverlay');
  const menuBtn = document.getElementById('menuBtn');
  const closeSidebarBtn = document.getElementById('closeSidebar');
  const navItems = document.querySelectorAll('.nav-item');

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

  if (menuBtn) menuBtn.addEventListener('click', openSidebar);
  if (closeSidebarBtn) closeSidebarBtn.addEventListener('click', closeSidebar);
  if (mobileOverlay) mobileOverlay.addEventListener('click', closeSidebar);

  navItems.forEach((item) => {
    item.addEventListener('click', () => {
      if (window.innerWidth < 1024) closeSidebar();
    });
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth >= 1024) closeSidebar();
  });

  function parseQueryParam(name) {
    const params = new URLSearchParams(window.location.search);
    return params.get(name);
  }

  function formatStatusClass(status) {
    if (!status) return 'status-active';
    const key = String(status).toLowerCase();
    if (key === 'active' || key === 'paid') return 'status-active';
    if (key === 'disconnected' || key === 'unpaid') return 'status-disconnected';
    if (key === 'inactive') return 'status-inactive';
    if (key === 'delinquent') return 'status-delinquent';
    return 'status-active';
  }

  function getApi() {
    if (!window.AquentaApiClient) {
      throw new Error('The page did not load completely. Please refresh the page.');
    }
    return window.AquentaApiClient;
  }
  const PAGE_SIZE = 25;
  const MOTHER_METER = 'Mother Meter';

  // Each account type shows only the fields it needs
  function showFieldsForType(form, type) {
    form.querySelectorAll('[data-for]').forEach((el) => { el.hidden = !el.dataset.for.split(',').includes(type); });
    form.querySelectorAll('[data-mother-text]').forEach((el) => {
      if (!el.dataset.concessionerText) el.dataset.concessionerText = el.textContent;
      const texts = { [MOTHER_METER]: el.dataset.motherText, Admin: el.dataset.adminText };
      el.textContent = texts[type] || el.dataset.concessionerText;
    });
    const nameInput = form.querySelector('[name="firstName"]');
    if (nameInput) nameInput.placeholder = type === MOTHER_METER ? 'Example: Purok 1 Main' : 'Enter first name';
  }

  // The account number also tells, for when the server has not sent the type
  function getAccountType(concessioner) {
    const isMother = pickValue(concessioner, ['accountType', 'AccountType'], '') === MOTHER_METER
      || /^ACC-MOTHER-/i.test(String(pickValue(concessioner, ['accountNumber', 'AccountNumber'], '')).trim());
    return isMother ? MOTHER_METER : 'Concessioner';
  }

  function getMotherMeters(concessioners) {
    return (concessioners || []).filter((c) => getAccountType(c) === MOTHER_METER);
  }

  // Mother meter accounts all follow ACC-MOTHER-0001, ACC-MOTHER-0002, ...
  const MOTHER_ACCOUNT_FORMAT = /^ACC-MOTHER-(\d{4,})$/i;

  function getNextMotherAccountNumber(concessioners) {
    const highest = (concessioners || []).reduce((max, c) => {
      const match = MOTHER_ACCOUNT_FORMAT.exec(String(pickValue(c, ['accountNumber', 'AccountNumber'], '')).trim());
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return `ACC-MOTHER-${String(highest + 1).padStart(4, '0')}`;
  }

  function normalizeById(items, idKeys) {
    const map = new Map();
    items.forEach((item) => {
      const id = idKeys.map((k) => item[k]).find((v) => typeof v !== 'undefined' && v !== null);
      if (typeof id !== 'undefined' && id !== null) {
        map.set(Number(id), item);
      }
    });
    return map;
  }

  function pickValue(obj, keys, fallback = '') {
    for (const key of keys) {
      if (typeof obj[key] !== 'undefined' && obj[key] !== null) {
        return obj[key];
      }
    }
    return fallback;
  }

  function getSortedUniqueNames(items, nameKeys) {
    return [...new Set((items || [])
      .map((item) => String(pickValue(item, nameKeys, '')).trim())
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
  }

  function populateSelectOptions(selectEl, values) {
    if (!selectEl) return;

    const placeholderText = selectEl.options.length > 0
      ? selectEl.options[0].textContent
      : 'Select option';

    selectEl.innerHTML = '';

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = placeholderText;
    selectEl.appendChild(placeholder);

    values.forEach((value) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      selectEl.appendChild(option);
    });
  }

  async function hydrateConcessionerLookupSelects(isEditPage = false) {
    const lookups = await fetchLookups();
    const districtValues = getSortedUniqueNames(lookups.districts, ['districtName', 'DistrictName']);
    const rateValues = getSortedUniqueNames(lookups.categories, ['categoryName', 'CategoryName']);
    const membershipValues = getSortedUniqueNames(lookups.memberships, ['membershipName', 'MembershipName']);

    const districtSelect = document.getElementById(isEditPage ? 'editDistrict' : 'district');
    const rateSelect = document.getElementById(isEditPage ? 'editRateClassification' : 'rateClassification');
    const membershipSelect = document.getElementById(isEditPage ? 'editMembership' : 'membership');

    populateSelectOptions(districtSelect, districtValues);
    populateSelectOptions(rateSelect, rateValues);
    populateSelectOptions(membershipSelect, membershipValues);
    return lookups;
  }

  // The next number follows the highest account number of that purok, such as 02-0007 after 02-0006
  async function getNextAccountNumberForDistrict(district) {
    if (!district) return '';
    const lookups = await fetchLookups();
    const purokId = findLookupIdByName(lookups.districts, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], ['districtName', 'DistrictName'], district) || 0;
    const accountNumbers = lookups.concessioners.map((c) => String(pickValue(c, ['accountNumber', 'AccountNumber'], '')).trim());

    const highest = accountNumbers.reduce((max, accountNumber) => {
      const match = /^(\d+)-(\d+)$/.exec(accountNumber);
      return match && Number(match[1]) === purokId ? Math.max(max, Number(match[2])) : max;
    }, 0);

    // Older accounts may be written without the dash, so skip any number with the same digits
    const usedDigits = new Set(accountNumbers.map((accountNumber) => accountNumber.replace(/\D+/g, '')));
    const purokTwo = String(purokId).padStart(2, '0');
    let next = highest + 1;
    while (usedDigits.has(purokTwo + String(next).padStart(4, '0'))) next += 1;
    return `${purokTwo}-${String(next).padStart(4, '0')}`;
  }

  async function fetchLookups() {
    const api = getApi();
    const [concessioners, users, categories, districts, memberships] = await Promise.all([
      api.get('/Concessioner'),
      api.get('/User'),
      api.get('/Category'),
      api.get('/District'),
      api.get('/Membership'),
    ]);

    const userMap = normalizeById(users || [], ['userId', 'UserId', 'userid']);
    const categoryMap = normalizeById(categories || [], ['categoryId', 'CategoryId', 'categoryID', 'CategoryID']);
    const districtMap = normalizeById(districts || [], ['districtId', 'DistrictId', 'districtID', 'DistrictID']);
    const membershipMap = normalizeById(memberships || [], ['membershipId', 'MembershipId', 'membershipID', 'MembershipID']);

    return {
      concessioners: concessioners || [],
      users: users || [],
      categories: categories || [],
      districts: districts || [],
      memberships: memberships || [],
      userMap,
      categoryMap,
      districtMap,
      membershipMap,
    };
  }

  function mapConcessionerToCustomer(concessioner, lookups) {
    const concessionerId = Number(pickValue(concessioner, ['concessionerId', 'ConcessionerId', 'concessionerID', 'ConcessionerID'], 0));
    const userId = Number(pickValue(concessioner, ['userId', 'UserId', 'userID', 'UserID'], 0));
    const categoryId = Number(pickValue(concessioner, ['categoryId', 'CategoryId', 'categoryID', 'CategoryID'], 0));
    const membershipId = Number(pickValue(concessioner, ['membershipId', 'MembershipId', 'membershipID', 'MembershipID'], 0));
    const districtId = Number(pickValue(concessioner, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], 0));

    const user = lookups.userMap.get(userId) || {};
    const category = lookups.categoryMap.get(categoryId) || {};
    const membership = lookups.membershipMap.get(membershipId) || {};
    const district = lookups.districtMap.get(districtId) || {};

    const firstName = pickValue(user, ['firstName', 'FirstName'], '');
    const lastName = pickValue(user, ['lastName', 'LastName'], '');
    const accountNumber = pickValue(concessioner, ['accountNumber', 'AccountNumber'], '');

    return {
      concessionerId,
      userId,
      categoryId,
      membershipId,
      districtId,
      accountNumber,
      accountType: getAccountType(concessioner),
      firstName,
      lastName,
      // "N/A" means there is no last name to show
      fullName: [String(lastName).trim().replace(/^n\/a$/i, ''), firstName].filter(Boolean).join(', '),
      address: pickValue(concessioner, ['address', 'Address'], ''),
      email: pickValue(concessioner, ['emailAddress', 'EmailAddress'], ''),
      contactNumber: pickValue(concessioner, ['contactNumber', 'ContactNumber'], ''),
      meterNumber: pickValue(concessioner, ['meterNumber', 'MeterNumber'], ''),
      districtSequence: String(pickValue(concessioner, ['accountOrder', 'AccountOrder'], '')),
      rateClassification: pickValue(category, ['categoryName', 'CategoryName'], ''),
      connectionStatus: pickValue(concessioner, ['status', 'Status'], ''),
      membership: pickValue(membership, ['membershipName', 'MembershipName'], ''),
      district: pickValue(district, ['districtName', 'DistrictName'], ''),
      raw: concessioner,
    };
  }

  async function getCustomers() {
    const lookups = await fetchLookups();
    return lookups.concessioners.map((c) => mapConcessionerToCustomer(c, lookups));
  }

  async function getCustomerByConcessionerId(concessionerId) {
    const all = await getCustomers();
    return all.find((c) => Number(c.concessionerId) === Number(concessionerId)) || null;
  }

  function findLookupIdByName(items, idKeys, nameKeys, name) {
    const target = String(name || '').trim().toLowerCase();
    const matched = items.find((item) => {
      const itemName = String(pickValue(item, nameKeys, '')).trim().toLowerCase();
      return itemName === target;
    });

    if (!matched) return null;
    return Number(pickValue(matched, idKeys, 0));
  }

  async function ensureConcessionerUser(data) {
    const api = getApi();
    const users = await api.get('/User');
    const newUsername = (String(data.lastName || '').trim() + String(data.accountNumber || '').trim()).replace(/\s+/g, '');
    // Nobody signs in as a mother meter, so its login gets a password that is never shown
    const newPassword = data.accountType === MOTHER_METER
      ? Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('')
      : (String(data.lastName || '').trim() + '@STB').replace(/\s+/g, '');

    let existing = (users || []).find((u) => {
      const username = String(pickValue(u, ['userName', 'UserName', 'username', 'Username'], '')).trim().toLowerCase();
      return username === newUsername.toLowerCase();
    });

    if (existing) {
      return Number(pickValue(existing, ['userId', 'UserId'], 0));
    }

    await api.post('/User', {
      userId: 0,
      userName: newUsername,
      pass: newPassword, // Changed from 'password' to 'pass' to match UserModel
      firstName: data.firstName,
      lastName: data.lastName,
      userRole: 'Concessioner',
      createdAt: new Date().toISOString(),
      isDeleted: false,
    });

    const refreshed = await api.get('/User');
    existing = (refreshed || []).find((u) => {
      const username = String(pickValue(u, ['userName', 'UserName', 'username', 'Username'], '')).trim().toLowerCase();
      return username === newUsername.toLowerCase();
    });

    if (!existing) {
      throw new Error('Failed to create concessioner user account.');
    }

    return Number(pickValue(existing, ['userId', 'UserId'], 0));
  }

  async function createCustomer(data) {
    const api = getApi();
    const lookups = await fetchLookups();

    const districtId = findLookupIdByName(lookups.districts, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], ['districtName', 'DistrictName'], data.district);
    const categoryId = findLookupIdByName(lookups.categories, ['categoryId', 'CategoryId', 'categoryID', 'CategoryID'], ['categoryName', 'CategoryName'], data.rateClassification);
    const membershipId = findLookupIdByName(lookups.memberships, ['membershipId', 'MembershipId', 'membershipID', 'MembershipID'], ['membershipName', 'MembershipName'], data.membership);

    if (!districtId) throw new Error('The selected district was not found. Please refresh the page.');
    if (!categoryId) throw new Error('The selected rate classification was not found. Please refresh the page.');
    if (!membershipId) throw new Error('The selected membership was not found. Please refresh the page.');

    const userId = await ensureConcessionerUser(data);

    await api.post('/Concessioner', {
      concessionerId: 0,
      userId,
      categoryId,
      membershipId,
      districtId,
      accountNumber: data.accountNumber,
      accountOrder: Number(data.districtSequence || 0),
      meterNumber: data.meterNumber,
      address: data.address,
      contactNumber: data.contactNumber,
      emailAddress: data.email,
      status: data.connectionStatus,
      accountType: data.accountType,
    });

    const createdList = await getCustomers();
    const created = createdList.find((c) => String(c.accountNumber).trim().toLowerCase() === String(data.accountNumber).trim().toLowerCase());
    if (!created) {
      throw new Error('The customer was saved. Please refresh the page to see the record.');
    }
    return created;
  }

  async function updateCustomer(concessionerId, updates) {
    const api = getApi();
    const lookups = await fetchLookups();

    const existing = await api.get(`/Concessioner/${concessionerId}`);
    if (!existing) {
      throw new Error('Customer not found.');
    }

    const districtId = findLookupIdByName(lookups.districts, ['districtId', 'DistrictId', 'districtID', 'DistrictID'], ['districtName', 'DistrictName'], updates.district);
    const categoryId = findLookupIdByName(lookups.categories, ['categoryId', 'CategoryId', 'categoryID', 'CategoryID'], ['categoryName', 'CategoryName'], updates.rateClassification);
    const membershipId = findLookupIdByName(lookups.memberships, ['membershipId', 'MembershipId', 'membershipID', 'MembershipID'], ['membershipName', 'MembershipName'], updates.membership);

    if (!districtId) throw new Error('The selected district was not found. Please refresh the page.');
    if (!categoryId) throw new Error('The selected rate classification was not found. Please refresh the page.');
    if (!membershipId) throw new Error('The selected membership was not found. Please refresh the page.');

    const userId = Number(pickValue(existing, ['userId', 'UserId'], 0));
    const user = await api.get(`/User/${userId}`);

    const newUsername = (String(updates.lastName || '').trim() + String(updates.accountNumber || '').trim()).replace(/\s+/g, '');

    await api.put('/User', {
      userId,
      userName: updates.accountType === MOTHER_METER ? pickValue(user, ['userName', 'UserName'], newUsername) : newUsername,
      firstName: updates.firstName,
      lastName: updates.lastName,
      userRole: pickValue(user, ['userRole', 'UserRole'], 'Concessioner'),
      createdAt: pickValue(user, ['createdAt', 'CreatedAt'], new Date().toISOString()),
      isDeleted: Boolean(pickValue(user, ['isDeleted', 'IsDeleted'], false)),
    });

    await api.put('/Concessioner', {
      concessionerId: Number(pickValue(existing, ['concessionerId', 'ConcessionerId'], concessionerId)),
      userId,
      categoryId,
      membershipId,
      districtId,
      accountNumber: updates.accountNumber,
      accountOrder: Number(updates.districtSequence || 0),
      meterNumber: updates.meterNumber,
      address: updates.address,
      contactNumber: updates.contactNumber,
      emailAddress: updates.email,
      status: updates.connectionStatus,
    });

    const refreshed = await getCustomerByConcessionerId(concessionerId);
    if (!refreshed) throw new Error('Customer updated but failed to reload record.');
    return refreshed;
  }

  async function initCustomerListPage() {
    const tbody = document.getElementById('customerTableBody');
    if (!tbody) return;

    const searchInput = document.getElementById('customerSearchInput');
    const totalCountEl = document.getElementById('customerTotalCount');
    const rateClassFilter = document.getElementById('rateClassFilter');
    const districtFilter = document.getElementById('districtFilter');
    const statusFilter = document.getElementById('statusFilter');

    let allCustomers = [];
    let visibleCustomers = [];
    let currentPage = 1;
    const PAGE_SIZE = 10;

    function renderTable(rows) {
      tbody.innerHTML = '';
      
      const totalPages = Math.ceil(rows.length / PAGE_SIZE) || 1;
      if (currentPage > totalPages) currentPage = totalPages;
      if (currentPage < 1) currentPage = 1;

      const startIndex = (currentPage - 1) * PAGE_SIZE;
      const paginatedRows = rows.slice(startIndex, startIndex + PAGE_SIZE);

      paginatedRows.forEach((customer) => {
        const tr = document.createElement('tr');
        const statusClass = formatStatusClass(customer.connectionStatus);
        const statusLabel = customer.connectionStatus || 'Active';

        tr.innerHTML = `
          <td>${escapeHtml(customer.accountNumber || '')}</td>
          <td>${escapeHtml(customer.fullName || '')}</td>
          <td>${escapeHtml(customer.district || '')}</td>
          <td>${escapeHtml(customer.rateClassification || '')}</td>
          <td><span class="status-pill ${escapeHtml(statusClass)}">${escapeHtml(statusLabel)}</span></td>
          <td class="action-cell">
            <div class="cr-action">
              <a href="view-customer.html?id=${encodeURIComponent(customer.concessionerId)}" class="cr-icon-btn view-btn" aria-label="View concessioner">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"></path>
                  <circle cx="12" cy="12" r="3"></circle>
                </svg>
              </a>
              <a href="edit-concessioner.html?id=${encodeURIComponent(customer.concessionerId)}" class="cr-icon-btn edit-btn" aria-label="Edit concessioner">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 20h9"></path>
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path>
                </svg>
              </a>
            </div>
          </td>`;
        tbody.appendChild(tr);
      });

      updatePaginationUI(rows.length);
    }

    function updatePaginationUI(totalCount) {
      const paginationText = document.getElementById('paginationText');
      const currentPageBtn = document.getElementById('currentPageBtn');
      const prevBtn = document.getElementById('prevPageBtn');
      const nextBtn = document.getElementById('nextPageBtn');

      const totalPages = Math.ceil(totalCount / PAGE_SIZE) || 1;
      
      if (paginationText) {
        paginationText.textContent = `Page ${currentPage} of ${totalPages}`;
      }
      if (currentPageBtn) {
        currentPageBtn.textContent = String(currentPage);
      }
      if (prevBtn) {
        prevBtn.disabled = currentPage <= 1;
      }
      if (nextBtn) {
        nextBtn.disabled = currentPage >= totalPages;
      }
    }

    function applyAllFilters() {
      const term = (searchInput && searchInput.value ? searchInput.value : '').trim().toLowerCase();
      const rateValue = (rateClassFilter && rateClassFilter.value ? rateClassFilter.value : 'ALL').toLowerCase();
      const districtValue = (districtFilter && districtFilter.value ? districtFilter.value : 'ALL').toLowerCase();
      const statusValue = (statusFilter && statusFilter.value ? statusFilter.value : 'ALL').toLowerCase();

      visibleCustomers = allCustomers.filter((c) => {
        const account = (c.accountNumber || '').toLowerCase();
        const name = (c.fullName || '').toLowerCase();
        const matchesSearch = !term || account.includes(term) || name.includes(term);

        const rate = (c.rateClassification || '').toLowerCase();
        const matchesRate = rateValue === 'all' || rate === rateValue;

        const district = (c.district || '').toLowerCase();
        const matchesDistrict = districtValue === 'all' || district === districtValue;

        const status = (c.connectionStatus || '').toLowerCase();
        const matchesStatus = statusValue === 'all' || status === statusValue;

        return matchesSearch && matchesRate && matchesDistrict && matchesStatus;
      });

      visibleCustomers.sort((a, b) => String(a.accountNumber || '').localeCompare(String(b.accountNumber || ''), undefined, { numeric: true, sensitivity: 'base' }));

      currentPage = 1;
      // The mother meter stays in the list but is not a member
      if (totalCountEl) totalCountEl.textContent = String(visibleCustomers.filter((c) => c.accountType !== MOTHER_METER).length);
      renderTable(visibleCustomers);
    }

    try {
      allCustomers = await getCustomers();
      applyAllFilters();
    } catch (error) {
      console.error(error);
      window.showNotification('Could not load the customer records. Please refresh the page.', 'error');
    }

    if (searchInput) searchInput.addEventListener('input', applyAllFilters);
    if (rateClassFilter) rateClassFilter.addEventListener('change', applyAllFilters);
    if (districtFilter) districtFilter.addEventListener('change', applyAllFilters);
    if (statusFilter) statusFilter.addEventListener('change', applyAllFilters);

    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');

    if (prevPageBtn) {
      prevPageBtn.addEventListener('click', () => {
        if (currentPage > 1) {
          currentPage--;
          renderTable(visibleCustomers);
        }
      });
    }

    if (nextPageBtn) {
      nextPageBtn.addEventListener('click', () => {
        const totalPages = Math.ceil(visibleCustomers.length / PAGE_SIZE) || 1;
        if (currentPage < totalPages) {
          currentPage++;
          renderTable(visibleCustomers);
        }
      });
    }
  }

  async function initAddConcessionerPage() {
    const form = document.getElementById('concessionerForm');
    if (!form) return;

    let lookups;
    try {
      lookups = await hydrateConcessionerLookupSelects(false);
    } catch (error) {
      console.error('Failed to load rate class/membership options from API.', error);
    }

    const districtSelect = document.getElementById('district');
    const accountNumberInput = document.getElementById('accountNumber');
    let lastSuggestedAccountNumber = '';
    const getChosenType = () => form.querySelector('[name="accountType"]:checked')?.value || 'Concessioner';
    const isMotherMeterChosen = () => getChosenType() === MOTHER_METER;

    async function suggestAccountNumber() {
      const currentValue = String(accountNumberInput?.value || '').trim();
      if (!accountNumberInput || getChosenType() === 'Admin' || (currentValue && currentValue !== lastSuggestedAccountNumber)) return;
      const districtValue = String(districtSelect?.value || '').trim();
      const wasMotherMeter = isMotherMeterChosen();
      const suggestion = wasMotherMeter
        ? getNextMotherAccountNumber(lookups?.concessioners)
        : await getNextAccountNumberForDistrict(districtValue);
      if (wasMotherMeter !== isMotherMeterChosen() || String(accountNumberInput.value).trim() !== currentValue) return;
      accountNumberInput.value = suggestion;
      lastSuggestedAccountNumber = suggestion;
    }

    function applyAccountType() {
      const isMotherMeter = isMotherMeterChosen();
      showFieldsForType(form, getChosenType());
      // A customer number typed earlier does not fit a mother meter, so it is replaced
      if (isMotherMeter && accountNumberInput) accountNumberInput.value = '';

      const existing = getMotherMeters(lookups?.concessioners);
      const warning = document.getElementById('motherMeterWarning');
      if (warning) {
        warning.hidden = !isMotherMeter || existing.length === 0;
        warning.textContent = `You already have ${existing.length === 1 ? 'a mother meter' : `${existing.length} mother meters`} (${existing
          .map((c) => pickValue(c, ['accountNumber', 'AccountNumber'], '')).join(', ')}). The dashboard adds all mother meter readings together, so only add another one if it measures a separate water source.`;
      }
      suggestAccountNumber();
    }

    form.querySelectorAll('[name="accountType"]').forEach((el) => el.addEventListener('change', applyAccountType));
    applyAccountType();

    if (districtSelect) {
      districtSelect.addEventListener('change', suggestAccountNumber);
    }

    const showPassword = document.getElementById('showAdminPassword');
    const applyPasswordVisibility = () => ['adminPassword', 'adminPasswordConfirm'].forEach((id) => {
      document.getElementById(id).type = showPassword.checked ? 'text' : 'password';
    });
    showPassword?.addEventListener('change', applyPasswordVisibility);

    async function submitAdmin(formData) {
      const value = (name) => String(formData.get(name) || '').trim();
      const admin = { firstName: value('firstName'), lastName: value('lastName'), userName: value('adminUsername'), pass: value('adminPassword') };

      if (Object.values(admin).some((item) => !item) || !value('adminPasswordConfirm')) {
        window.showNotification('Please fill in all required fields.', 'warning');
        return;
      }
      if (admin.pass.length < 8) {
        window.showNotification('Password must be at least 8 characters.', 'warning');
        return;
      }
      if (admin.pass !== value('adminPasswordConfirm')) {
        window.showNotification('The two passwords do not match.', 'warning');
        return;
      }

      const submitButton = form.querySelector('button[type="submit"]');
      submitButton.disabled = true;
      try {
        await getApi().post('/User', { userId: 0, ...admin, userRole: 'Admin', createdAt: new Date().toISOString(), isDeleted: false });
        form.reset();
        applyPasswordVisibility();
        applyAccountType();
        window.showNotification('Admin account created. They can now sign in with their username and password.', 'success');
      } catch (error) {
        console.error(error);
        window.showNotification(error.message || 'Failed to add admin account.', 'error');
      } finally {
        submitButton.disabled = false;
      }
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();

      const formData = new FormData(form);
      if (getChosenType() === 'Admin') {
        await submitAdmin(formData);
        return;
      }

      const data = {
        accountNumber: String(formData.get('accountNumber') || '').trim(),
        firstName: String(formData.get('firstName') || '').trim(),
        lastName: String(formData.get('lastName') || '').trim(),
        address: String(formData.get('address') || '').trim(),
        email: String(formData.get('email') || '').trim(),
        contactNumber: String(formData.get('contactNumber') || '').trim(),
        meterNumber: String(formData.get('meterNumber') || '').trim(),
        connectionType: String(formData.get('connectionType') || '').trim(),
        district: String(formData.get('district') || '').trim(),
        districtSequence: String(formData.get('districtSequence') || '').trim(),
        rateClassification: String(formData.get('rateClassification') || '').trim(),
        connectionStatus: String(formData.get('connectionStatus') || '').trim(),
        membership: String(formData.get('membership') || '').trim(),
      };

      data.accountType = isMotherMeterChosen() ? MOTHER_METER : 'Concessioner';
      if (data.accountType === MOTHER_METER) {
        // Hidden for a mother meter: clear anything typed, and fill what the database needs
        const pickOption = (id, name) => {
          const values = [...document.getElementById(id).options].map((o) => o.value).filter(Boolean);
          return values.includes(name) ? name : values[0] || '';
        };
        Object.assign(data, { lastName: '', address: '', email: '', contactNumber: '' });
        data.rateClassification = pickOption('rateClassification', 'Commercial');
        data.membership = pickOption('membership', 'Full Subsidy');
      }

      const requiredFields = ['accountNumber', 'firstName', 'lastName', 'district', 'districtSequence', 'rateClassification', 'connectionStatus', 'membership'];
      const missing = requiredFields.filter((key) => !data[key] && !(key === 'lastName' && data.accountType === MOTHER_METER));
      if (missing.length > 0) {
        window.showNotification('Please fill in all required fields.', 'warning');
        return;
      }

      if (!/^\d+$/.test(data.districtSequence) || Number(data.districtSequence) <= 0) {
        window.showNotification('Account Order is required and must be a positive whole number.', 'warning');
        return;
      }

      if (data.accountType === MOTHER_METER && !MOTHER_ACCOUNT_FORMAT.test(data.accountNumber)) {
        window.showNotification(`Mother meter account numbers must look like ${getNextMotherAccountNumber(lookups?.concessioners)}.`, 'warning');
        return;
      }

      const normalizedAccount = data.accountNumber.trim().toUpperCase();
      const numericNormalizedAccount = normalizedAccount.replace(/\D+/g, '');
      const duplicate = (lookups?.concessioners || []).some((c) => {
        const accountRaw = String(pickValue(c, ['accountNumber', 'AccountNumber'], '')).trim();
        const account = accountRaw.toUpperCase();
        const numericExisting = account.replace(/\D+/g, '');
        const isDeleted = !!pickValue(c, ['isDeleted', 'IsDeleted'], false);
        if (!account || isDeleted) return false;
        if (account === normalizedAccount) return true;
        // ACC-MOTHER-0002 and 0002 are different accounts, so digits are only compared between concessioners
        if (data.accountType === MOTHER_METER || getAccountType(c) === MOTHER_METER) return false;
        return (numericExisting && numericNormalizedAccount && numericExisting === numericNormalizedAccount);
      });
      if (duplicate) {
        window.showNotification('Account number already exists. Please choose a different account number.', 'warning');
        return;
      }

      try {
        const created = await createCustomer(data);
        window.location.href = `/customer/view-customer.html?id=${encodeURIComponent(created.concessionerId)}`;
      } catch (error) {
        console.error(error);
        window.showNotification(error.message || 'Failed to add concessioner.', 'error');
      }
    });
  }

  async function initEditConcessionerPage() {
    const form = document.getElementById('editConcessionerForm');
    if (!form) return;

    try {
      await hydrateConcessionerLookupSelects(true);
    } catch (error) {
      console.error('Failed to load rate class/membership options from API.', error);
    }

    const concessionerId = Number(parseQueryParam('id'));
    const header = document.querySelector('.customer-header');

    if (!concessionerId) {
      if (header) {
        const msg = document.createElement('p');
        msg.className = 'customer-header-subtitle';
        msg.textContent = 'No concessioner ID provided. Please return to the list and select a customer.';
        header.appendChild(msg);
      }
      form.querySelectorAll('input, select, button').forEach((el) => { el.disabled = true; });
      return;
    }

    let customer;
    try {
      customer = await getCustomerByConcessionerId(concessionerId);
    } catch (error) {
      console.error(error);
    }

    if (!customer) {
      if (header) {
        const msg = document.createElement('p');
        msg.className = 'customer-header-subtitle';
        msg.textContent = `Customer with Concessioner ID #${concessionerId} was not found.`;
        header.appendChild(msg);
      }
      form.querySelectorAll('input, select, button').forEach((el) => {
        if (el.type !== 'button' && el.type !== 'submit') el.disabled = true;
      });
      return;
    }

    const isMotherMeter = customer.accountType === MOTHER_METER;
    showFieldsForType(form, customer.accountType);
    const typeEl = document.getElementById('editAccountType');
    if (typeEl) typeEl.textContent = customer.accountType;

    const setValue = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.value = value || '';
    };

    setValue('editFirstName', customer.firstName);
    setValue('editLastName', customer.lastName);
    setValue('editAddress', customer.address);
    setValue('editEmail', customer.email);
    setValue('editContactNumber', customer.contactNumber);
    setValue('editAccountNumber', customer.accountNumber);
    setValue('editMeterNumber', customer.meterNumber);
    setValue('editDistrict', customer.district);
    setValue('editDistrictSequence', customer.districtSequence);
    setValue('editRateClassification', customer.rateClassification);
    setValue('editConnectionStatus', customer.connectionStatus);
    setValue('editMembership', customer.membership);

    const editDistrictSelect = document.getElementById('editDistrict');
    const editAccountNumberInput = document.getElementById('editAccountNumber');
    const originalDistrict = String(customer.district || '').trim();
    const originalAccountNumber = String(customer.accountNumber || '').trim();
    let lastEditSuggestedAccountNumber = '';

    if (editDistrictSelect && !isMotherMeter) {
      editDistrictSelect.addEventListener('change', async () => {
        const districtValue = String(editDistrictSelect.value || '').trim();
        if (!districtValue) {
          return;
        }

        const nextNumber = await getNextAccountNumberForDistrict(districtValue);
        const currentValue = String(editAccountNumberInput?.value || '').trim();
        const shouldAutoFill = !currentValue || currentValue === originalAccountNumber || currentValue === lastEditSuggestedAccountNumber;
        if (editAccountNumberInput && nextNumber && shouldAutoFill) {
          editAccountNumberInput.value = nextNumber;
          lastEditSuggestedAccountNumber = nextNumber;
        }
      });
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const formData = new FormData(form);

      const updates = {
        accountNumber: String(formData.get('accountNumber') || '').trim(),
        firstName: String(formData.get('firstName') || '').trim(),
        lastName: String(formData.get('lastName') || '').trim(),
        address: String(formData.get('address') || '').trim(),
        email: String(formData.get('email') || '').trim(),
        contactNumber: String(formData.get('contactNumber') || '').trim(),
        meterNumber: String(formData.get('meterNumber') || '').trim(),
        connectionType: String(formData.get('connectionType') || '').trim(),
        district: String(formData.get('district') || '').trim(),
        districtSequence: String(formData.get('districtSequence') || '').trim(),
        rateClassification: String(formData.get('rateClassification') || '').trim(),
        connectionStatus: String(formData.get('connectionStatus') || '').trim(),
        membership: String(formData.get('membership') || '').trim(),
      };

      updates.accountType = customer.accountType;
      const requiredFields = ['accountNumber', 'firstName', 'lastName', 'district', 'districtSequence', 'rateClassification', 'connectionStatus', 'membership'];
      const missing = requiredFields.filter((key) => !updates[key] && !(key === 'lastName' && isMotherMeter));
      if (missing.length > 0) {
        window.showNotification('Please fill in all required fields.', 'warning');
        return;
      }

      if (!/^\d+$/.test(updates.districtSequence) || Number(updates.districtSequence) <= 0) {
        window.showNotification('Account Order is required and must be a positive whole number.', 'warning');
        return;
      }

      if (isMotherMeter && updates.accountNumber !== originalAccountNumber && !MOTHER_ACCOUNT_FORMAT.test(updates.accountNumber)) {
        window.showNotification('Mother meter account numbers must look like ACC-MOTHER-0001.', 'warning');
        return;
      }

      try {
        const updated = await updateCustomer(concessionerId, updates);
        window.location.href = `/customer/view-customer.html?id=${encodeURIComponent(updated.concessionerId)}`;
      } catch (error) {
        console.error(error);
        window.showNotification(error.message || 'Failed to save changes.', 'error');
      }
    });
  }

  async function initViewCustomerPage() {
    const nameEl = document.getElementById('customerName');
    if (!nameEl) return;

    const accountEl = document.getElementById('customerAccountNumber');
    const addressEl = document.getElementById('customerAddress');
    const rateClassPill = document.getElementById('customerRateClassPill');
    const statusValueEl = document.getElementById('customerStatusValue');
    const districtValueEl = document.getElementById('customerDistrictValue');
    const meterNumberEl = document.getElementById('customerMeterNumber');
    const phoneEl = document.getElementById('customerPhone');
    const emailEl = document.getElementById('customerEmail');
    const editLink = document.getElementById('editCustomerLink');
    const header = document.querySelector('.customer-header');

    const concessionerId = Number(parseQueryParam('id'));
    if (!concessionerId) {
      if (header) {
        const msg = document.createElement('p');
        msg.className = 'customer-header-subtitle';
        msg.textContent = 'No concessioner ID provided. Please return to the list and select a customer.';
        header.appendChild(msg);
      }
      return;
    }

    let customer;
    try {
      customer = await getCustomerByConcessionerId(concessionerId);
    } catch (error) {
      console.error(error);
    }

    if (!customer) {
      if (header) {
        const msg = document.createElement('p');
        msg.className = 'customer-header-subtitle';
        msg.textContent = `Customer with Concessioner ID #${concessionerId} was not found.`;
        header.appendChild(msg);
      }
      return;
    }

    const renderValueOrDash = (value) => {
      const trimmed = String(value || '').trim();
      return trimmed || '-';
    };

    nameEl.textContent = customer.fullName || `${customer.firstName || ''} ${customer.lastName || ''}`.trim();
    if (accountEl) accountEl.textContent = customer.accountNumber || '';
    if (addressEl) addressEl.textContent = customer.address || '';

    if (rateClassPill) {
      // Show connection status in the pill (green when active)
      rateClassPill.textContent = customer.connectionStatus || '';
      rateClassPill.className = `status-pill ${formatStatusClass(customer.connectionStatus)}`;
    }

    // Display the rate classification in the small labeled field (was previously labeled "Status")
    if (statusValueEl) statusValueEl.textContent = customer.accountType === MOTHER_METER ? 'Mother Meter (tracking only)' : customer.rateClassification || '';
    if (districtValueEl) districtValueEl.textContent = customer.district || '';
    if (meterNumberEl) meterNumberEl.textContent = renderValueOrDash(customer.meterNumber);
    if (phoneEl) phoneEl.textContent = renderValueOrDash(customer.contactNumber);
    if (emailEl) emailEl.textContent = customer.email || '';
    const membershipValueEl = document.getElementById('customerMembershipValue');
    if (membershipValueEl) membershipValueEl.textContent = customer.membership || '';
    if (customer.accountType === MOTHER_METER) {
      // No rate, membership or login to show for a mother meter
      const typeLabel = statusValueEl?.previousElementSibling;
      if (typeLabel) typeLabel.textContent = 'Account Type:';
      membershipValueEl?.closest('.profile-row')?.style.setProperty('display', 'none');
      document.getElementById('resetPasswordBtn')?.style.setProperty('display', 'none');
    }
    if (editLink) editLink.href = `edit-concessioner.html?id=${encodeURIComponent(customer.concessionerId)}`;

    // Add Reset Password button logic
    const profileActions = document.querySelector('.profile-actions');
    if (profileActions) {
      const existingReset = document.getElementById('resetPasswordBtn');
      if (!existingReset) {
        const resetBtn = document.createElement('button');
        resetBtn.id = 'resetPasswordBtn';
        resetBtn.type = 'button';
        resetBtn.className = 'profile-action-btn profile-action-reset btn-compact';
        resetBtn.textContent = 'Reset Password';
        resetBtn.addEventListener('click', async () => {
          const confirmMsg = `Are you sure you want to reset ${customer.fullName || 'this customer'}'s password?`;
          if (window.confirm(confirmMsg)) {
            try {
              const api = getApi();
              const newPassword = (String(customer.lastName || '').trim() + '@STB').replace(/\s+/g, '');
              
              // We need the user record to update it
              const user = await api.get(`/User/${customer.userId}`);
              if (!user) throw new Error('User record not found.');

              await api.put('/User', {
                ...user,
                pass: newPassword
              });

              if (window.showNotification) {
                window.showNotification('Password has been reset to the default: ' + newPassword, 'success');
              } else {
                window.alert('Password has been reset to the default: ' + newPassword);
              }
            } catch (error) {
              console.error('Reset password failed:', error);
              if (window.showNotification) {
                window.showNotification(error.message || 'Could not reset the password.', 'error');
              } else {
                window.alert('Failed to reset password: ' + (error.message || 'Unknown error'));
              }
            }
          }
        });
        profileActions.appendChild(resetBtn);
      }

      const existingDelete = document.getElementById('deleteConcessionerBtn');
      if (!existingDelete) {
        const deleteBtn = document.createElement('button');
        deleteBtn.id = 'deleteConcessionerBtn';
        deleteBtn.type = 'button';
        deleteBtn.className = 'profile-action-btn profile-action-delete btn-compact';
        deleteBtn.dataset.customerName = customer.fullName || `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || 'this concessioner';
        deleteBtn.textContent = 'Delete Concessioner';
        deleteBtn.addEventListener('click', () => {
          const deleteModal = document.getElementById('deleteConcessionerModal');
          const deleteDescription = document.getElementById('deleteConcessionerDescription');
          if (deleteDescription) {
            deleteDescription.textContent = `Are you sure you want to delete ${deleteBtn.dataset.customerName || 'this concessioner'}? This action will hide the record from all lists.`;
          }
          if (deleteModal) {
            deleteModal.classList.add('active');
          }
        });
        profileActions.appendChild(deleteBtn);
      }
    }
  }

  const pageType = document.body ? document.body.getAttribute('data-page') : null;
  if (pageType === 'customer-list') {
    initCustomerListPage();
  } else if (pageType === 'add-concessioner') {
    initAddConcessionerPage();
  } else if (pageType === 'edit-concessioner') {
    initEditConcessionerPage();
  } else if (pageType === 'view-customer') {
    initViewCustomerPage();
  }
})();
