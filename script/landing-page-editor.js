(function () {
  const API_PATH = '/landingpage/home';

  const blankState = {
    settings: {
      officeName: '',
      addressLine1: '',
      officeHoursWeekdays: '',
      landlineNumber: '',
      emailAddress: '',
      googleMapsEmbedUrl: ''
    },
    faqs: []
  };

  const els = {
    form: document.getElementById('landingPageForm'),
    faqList: document.getElementById('faqEditorList'),
    addFaqBtn: document.getElementById('addFaqBtn'),
    saveContactBtn: document.getElementById('saveContactBtn'),
    updateMapBtn: document.getElementById('updateMapBtn'),
    previewMap: document.getElementById('previewMapFrame'),
    sidebar: document.getElementById('sidebar'),
    mobileOverlay: document.getElementById('mobileOverlay'),
    menuBtn: document.getElementById('menuBtn'),
    closeSidebarBtn: document.getElementById('closeSidebar'),
    // Modals
    addFaqModal: document.getElementById('addFaqModal'),
    addFaqForm: document.getElementById('addFaqForm'),
    editFaqModal: document.getElementById('editFaqModal'),
    editFaqForm: document.getElementById('editFaqForm'),
    deleteFaqModal: document.getElementById('deleteFaqModal'),
    confirmDeleteBtn: document.getElementById('confirmDeleteBtn')
  };

  let state = clone(blankState);
  let editingFaqIndex = -1;
  let deletingFaqIndex = -1;

  function openSidebar() {
    if (!els.sidebar || !els.mobileOverlay) return;
    els.sidebar.classList.add('open');
    els.mobileOverlay.classList.add('active');
  }

  function closeSidebar() {
    if (!els.sidebar || !els.mobileOverlay) return;
    els.sidebar.classList.remove('open');
    els.mobileOverlay.classList.remove('active');
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function escape(value) {
    return window.AquentaApiClient && typeof window.AquentaApiClient.escapeHtml === 'function'
      ? window.AquentaApiClient.escapeHtml(value)
      : String(value ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#039;');
  }

  function setStatus(message, type = 'info') {
    if (window.showNotification) {
      window.showNotification(message, type === 'info' ? 'success' : type);
    }
  }

  function mapApiSettingsToEditor(settings) {
    return {
      officeName: settings && (settings.officeName || settings.OfficeName) ? (settings.officeName || settings.OfficeName) : '',
      addressLine1: settings && (settings.addressLine1 || settings.Address || settings.address) ? (settings.addressLine1 || settings.Address || settings.address) : '',
      officeHoursWeekdays: settings && (settings.officeHoursWeekdays || settings.OfficeHours || settings.officeHours) ? (settings.officeHoursWeekdays || settings.OfficeHours || settings.officeHours) : '',
      landlineNumber: settings && (settings.landlineNumber || settings.LandlineNumber) ? (settings.landlineNumber || settings.LandlineNumber) : '',
      emailAddress: settings && (settings.emailAddress || settings.EmailAddress) ? (settings.emailAddress || settings.EmailAddress) : '',
      googleMapsEmbedUrl: settings && (settings.googleMapsEmbedUrl || settings.googleMapsEmbedCode || settings.GoogleMapsEmbedCode || settings.googleMapsEmbed)
        ? (settings.googleMapsEmbedUrl || settings.googleMapsEmbedCode || settings.GoogleMapsEmbedCode || settings.googleMaps_embed || settings.googleMapsEmbed)
        : ''
    };
  }

  function mapEditorSettingsToApi(settings) {
    return {
      LandingPageSettingsID: settings && settings.landingPageSettingsID ? settings.landingPageSettingsID : 0,
      OfficeName: (settings && settings.officeName ? settings.officeName : '').trim(),
      Address: (settings && settings.addressLine1 ? settings.addressLine1 : '').trim(),
      OfficeHours: (settings && settings.officeHoursWeekdays ? settings.officeHoursWeekdays : '').trim(),
      LandlineNumber: (settings && settings.landlineNumber ? settings.landlineNumber : '').trim(),
      EmailAddress: (settings && settings.emailAddress ? settings.emailAddress : '').trim(),
      GoogleMapsEmbedCode: (settings && settings.googleMapsEmbedUrl ? settings.googleMapsEmbedUrl : '').trim()
    };
  }

  function mapFaqsToEditor(faqs) {
    return Array.isArray(faqs)
      ? faqs.map((faq, index) => ({
          landingPageFaqID: faq && (faq.landingPageFaqID || faq.LandingPageFaqID) ? (faq.landingPageFaqID || faq.LandingPageFaqID) : 0,
          question: faq && (faq.question || faq.Question) ? (faq.question || faq.Question) : '',
          answer: faq && (faq.answer || faq.Answer) ? (faq.answer || faq.Answer) : '',
          sortOrder: faq && (faq.sortOrder || faq.SortOrder) ? (faq.sortOrder || faq.SortOrder) : index + 1
        }))
      : [];
  }

  function mapFaqsToApi(faqs) {
    return Array.isArray(faqs)
      ? faqs.map((faq, index) => ({
          LandingPageFaqID: faq && faq.landingPageFaqID ? faq.landingPageFaqID : 0,
          Question: (faq && faq.question ? faq.question : '').trim(),
          Answer: (faq && faq.answer ? faq.answer : '').trim(),
          SortOrder: faq && faq.sortOrder ? faq.sortOrder : index + 1
        })).filter((faq) => faq.Question || faq.Answer)
      : [];
  }

  function extractIframeSrc(embedCode) {
    if (!embedCode) return '';

    const temp = document.createElement('div');
    temp.innerHTML = embedCode;
    const iframe = temp.querySelector('iframe');
    if (iframe && iframe.getAttribute('src')) {
      return iframe.getAttribute('src');
    }

    const srcMatch = String(embedCode).match(/src=["']([^"']+)["']/i);
    return srcMatch ? srcMatch[1] : '';
  }

  function mapFaqRowsToState() {
    // No longer used - FAQs are now managed via modals and state object
    // Kept for backward compatibility
    return state.faqs;
  }

  function getSettingsFromForm() {
    return {
      officeName: document.getElementById('officeNameField').value.trim(),
      addressLine1: document.getElementById('addressLine1Field').value.trim(),
      officeHoursWeekdays: document.getElementById('officeHoursWeekdaysField').value.trim(),
      landlineNumber: document.getElementById('landlineNumberField').value.trim(),
      emailAddress: document.getElementById('emailAddressField').value.trim(),
      googleMapsEmbedUrl: document.getElementById('googleMapsEmbedUrlField').value.trim()
    };
  }

  function getFaqsFromForm() {
    // FAQs are now managed via modals and stored in state.faqs
    return state.faqs.filter((item) => item.question || item.answer);
  }

  function syncStateFromForm() {
    // Sync only settings (not FAQs) since FAQs are managed via modals
    state.settings = getSettingsFromForm();
    // state.faqs is already managed by modal handlers
  }

  function renderFaqRows() {
    if (!els.faqList) return;

    els.faqList.innerHTML = state.faqs.length ? state.faqs.map((faq, index) => `
      <article class="faq-editor-row" data-index="${index}" data-faq-id="${faq.landingPageFaqID || 0}">
        <div class="faq-editor-row-header">
          <strong>FAQ ${index + 1}</strong>
          <div class="faq-row-actions">
            <button type="button" class="icon-btn" data-action="move-up" title="Move up" aria-label="Move FAQ up"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 19V5"></path><path d="M5 12l7-7 7 7"></path></svg></button>
            <button type="button" class="icon-btn" data-action="move-down" title="Move down" aria-label="Move FAQ down"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14"></path><path d="M19 12l-7 7-7-7"></path></svg></button>
            <button type="button" class="icon-btn" data-action="edit" title="Edit" aria-label="Edit FAQ"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg></button>
            <button type="button" class="icon-btn danger" data-action="delete" title="Delete" aria-label="Delete FAQ"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14H6L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg></button>
          </div>
        </div>
        <div class="preview-block">
          <strong>Q: ${escape(faq.question)}</strong>
          <p style="margin: 8px 0 0; white-space: pre-wrap;">${escape(faq.answer)}</p>
        </div>
      </article>
    `).join('') : `
      <div class="empty-state">
        Add at least one FAQ so the landing page has content to display.
      </div>
    `;

    els.faqList.querySelectorAll('.faq-editor-row').forEach((row) => {
      const index = Number(row.dataset.index);

      row.querySelector('[data-action="move-up"]').addEventListener('click', () => moveFaq(index, -1));
      row.querySelector('[data-action="move-down"]').addEventListener('click', () => moveFaq(index, 1));
      row.querySelector('[data-action="edit"]').addEventListener('click', () => showEditFaqModal(index));
      row.querySelector('[data-action="delete"]').addEventListener('click', () => showDeleteConfirmModal(index));
    });
  }

  function moveFaq(index, direction) {
    syncStateFromForm();

    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= state.faqs.length) {
      return;
    }

    const [item] = state.faqs.splice(index, 1);
    state.faqs.splice(targetIndex, 0, item);
    renderFaqRows();
    updatePreview();
  }

  function removeFaq(index) {
    syncStateFromForm();
    state.faqs.splice(index, 1);
    renderFaqRows();
    updatePreview();
  }

  function addFaq() {
    syncStateFromForm();
    state.faqs.push({ landingPageFaqID: 0, question: '', answer: '', sortOrder: state.faqs.length + 1 });
    renderFaqRows();
    updatePreview();
  }

  // Modal Management Functions
  function showModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('visible');
    }
  }

  function hideModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('visible');
    }
  }

  function showAddFaqModal() {
    document.getElementById('addFaqQuestion').value = '';
    document.getElementById('addFaqAnswer').value = '';
    editingFaqIndex = -1;
    showModal('addFaqModal');
  }

  function showEditFaqModal(index) {
    const faq = state.faqs[index];
    if (!faq) return;

    document.getElementById('editFaqQuestion').value = faq.question || '';
    document.getElementById('editFaqAnswer').value = faq.answer || '';
    editingFaqIndex = index;
    showModal('editFaqModal');
  }

  function showDeleteConfirmModal(index) {
    deletingFaqIndex = index;
    showModal('deleteFaqModal');
  }

  function handleAddFaq(event) {
    event.preventDefault();
    const question = document.getElementById('addFaqQuestion').value.trim();
    const answer = document.getElementById('addFaqAnswer').value.trim();

    if (!question || !answer) {
      setStatus('Question and Answer are required', 'error');
      return;
    }

    syncStateFromForm();
    state.faqs.push({
      landingPageFaqID: 0,
      question,
      answer,
      sortOrder: state.faqs.length + 1
    });

    renderFaqRows();
    updatePreview();
    hideModal('addFaqModal');
    setStatus('FAQ added', 'success');
  }

  function handleEditFaq(event) {
    event.preventDefault();
    if (editingFaqIndex < 0) return;

    const question = document.getElementById('editFaqQuestion').value.trim();
    const answer = document.getElementById('editFaqAnswer').value.trim();

    if (!question || !answer) {
      setStatus('Question and Answer are required', 'error');
      return;
    }

    syncStateFromForm();
    state.faqs[editingFaqIndex] = {
      ...state.faqs[editingFaqIndex],
      question,
      answer
    };

    renderFaqRows();
    updatePreview();
    hideModal('editFaqModal');
    setStatus('FAQ updated', 'success');
    editingFaqIndex = -1;
  }

  function handleDeleteFaq() {
    if (deletingFaqIndex < 0) return;

    syncStateFromForm();
    state.faqs.splice(deletingFaqIndex, 1);
    renderFaqRows();
    updatePreview();
    hideModal('deleteFaqModal');
    setStatus('FAQ deleted', 'success');
    deletingFaqIndex = -1;
  }

  function applyState(nextState) {
    const editorSettings = mapApiSettingsToEditor(nextState && nextState.settings ? nextState.settings : null);
    state = {
      settings: { ...clone(blankState).settings, ...editorSettings },
      faqs: Array.isArray(nextState && nextState.faqs) && nextState.faqs.length ? mapFaqsToEditor(nextState.faqs) : clone(blankState).faqs
    };

    document.getElementById('officeNameField').value = state.settings.officeName || '';
    document.getElementById('addressLine1Field').value = state.settings.addressLine1 || '';
    document.getElementById('officeHoursWeekdaysField').value = state.settings.officeHoursWeekdays || '';
    document.getElementById('landlineNumberField').value = state.settings.landlineNumber || '';
    document.getElementById('emailAddressField').value = state.settings.emailAddress || '';
    document.getElementById('googleMapsEmbedUrlField').value = state.settings.googleMapsEmbedUrl || '';

    renderFaqRows();
    updatePreview();
  }

  function updatePreview() {
    syncStateFromForm();
    const formSettings = state.settings;

    if (!els.previewMap) {
      return;
    }

    const mapSrc = extractIframeSrc(formSettings.googleMapsEmbedUrl || '');

    if (mapSrc) {
      els.previewMap.src = mapSrc;
      els.previewMap.removeAttribute('srcdoc');
    } else {
      els.previewMap.src = '';
      els.previewMap.removeAttribute('srcdoc');
    }
  }

  async function fetchLandingPageWithRetry(maxAttempts = 4, delayMs = 600) {
    if (!(window.AquentaApiClient && typeof window.AquentaApiClient.getLandingPage === 'function')) {
      throw new Error('The page did not load completely. Please refresh the page.');
    }

    let lastError = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await window.AquentaApiClient.getLandingPage();
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }

    throw lastError || new Error('Failed to load landing page content.');
  }

  async function loadContent() {
    try {
      const payload = await fetchLandingPageWithRetry();
      if (payload) {
        applyState(payload);
        return;
      }
    } catch (error) {
      console.error('Failed to load landing page content from API:', error);
    }

    applyState(blankState);
    setStatus('Could not load the landing page content. Please refresh the page.', 'warning');
  }

  async function saveContent() {
    const settings = getSettingsFromForm();
    const faqs = getFaqsFromForm();
    const payload = {
      settings: mapEditorSettingsToApi(settings),
      faqs: mapFaqsToApi(faqs)
    };

    if (window.AquentaApiClient && typeof window.AquentaApiClient.saveLandingPage === 'function') {
      try {
        await window.AquentaApiClient.saveLandingPage(payload);
        await loadContent();
        setStatus('Landing page saved.', 'success');
        return;
      } catch (error) {
        const errorMessage = error && error.message ? error.message : String(error);
        console.error('Failed to save landing page content to API:', error);
        setStatus(errorMessage, 'error');
        return;
      }
    }

    setStatus('The page did not load completely. Please refresh the page.', 'warning');
  }

  function resetContent() {
    applyState(blankState);
    setStatus('Reset to blank fields.', 'info');
  }

  function bindFormEvents() {
    const fieldIds = [
      'officeNameField', 'addressLine1Field', 'officeHoursWeekdaysField',
      'landlineNumberField', 'emailAddressField', 'googleMapsEmbedUrlField'
    ];

    fieldIds.forEach((id) => {
      const field = document.getElementById(id);
      if (field) {
        field.addEventListener('input', updatePreview);
        field.addEventListener('change', updatePreview);
      }
    });

    // Add FAQ button
    els.addFaqBtn.addEventListener('click', showAddFaqModal);

    // Add FAQ form submission
    els.addFaqForm.addEventListener('submit', handleAddFaq);

    // Edit FAQ form submission
    els.editFaqForm.addEventListener('submit', handleEditFaq);

    // Delete confirmation
    els.confirmDeleteBtn.addEventListener('click', handleDeleteFaq);

    // Save contact button
    els.saveContactBtn.addEventListener('click', (e) => {
      e.preventDefault();
      saveContent();
    });

    // Update map button
    els.updateMapBtn.addEventListener('click', (e) => {
      e.preventDefault();
      updatePreview();
      saveContent();
    });

    // Form submission
    els.form.addEventListener('submit', (event) => {
      event.preventDefault();
      saveContent();
    });

    // Modal close buttons and overlay clicks
    document.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const modalId = e.target.dataset.modalClose;
        hideModal(modalId);
      });
    });

    // Close modal when clicking overlay
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          hideModal(overlay.id);
        }
      });
    });
  }

  function bindSidebarControls() {
    if (els.menuBtn) {
      els.menuBtn.addEventListener('click', openSidebar);
    }

    if (els.closeSidebarBtn) {
      els.closeSidebarBtn.addEventListener('click', closeSidebar);
    }

    if (els.mobileOverlay) {
      els.mobileOverlay.addEventListener('click', closeSidebar);
    }

    window.addEventListener('resize', () => {
      if (window.innerWidth >= 1024) {
        closeSidebar();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindSidebarControls();
    bindFormEvents();
    loadContent();
  });
})();