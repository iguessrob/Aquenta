// Settings: text size. Loaded in <head> after the stylesheets so the saved size shows right away.
// Only text grows; the page layout, printed pages and exported images keep their normal size.
(function () {
  const STORAGE_KEY = 'aquentaTextSize';
  const MIN = 100; // percent of the normal size
  const MAX = 130;
  const STEP = 5;
  const OLD_SIZES = { normal: 100, large: 115, 'extra-large': 130 }; // saved before the slider

  function getSavedSize() {
    let saved = '';
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (error) { /* storage is blocked: use Normal */ }
    const percent = OLD_SIZES[saved] || Number(saved) || MIN;
    return Math.min(MAX, Math.max(MIN, percent));
  }

  function applySize(percent) {
    document.documentElement.style.setProperty('--text-scale', percent / 100);
  }

  function saveSize(percent) {
    applySize(percent);
    try { localStorage.setItem(STORAGE_KEY, percent); } catch (error) { /* storage is blocked: lasts until the page closes */ }
  }

  window.AquentaTextSize = { MIN, MAX, STEP, get: getSavedSize, set: saveSize };

  // Pages reached with the Back button or open in another tab follow the new size too
  window.addEventListener('pageshow', (event) => { if (event.persisted) applySize(getSavedSize()); });
  window.addEventListener('storage', () => applySize(getSavedSize()));

  // Turns "14px" into "calc(14px * var(--text-scale, 1))" in the site's own stylesheets
  function makeTextScalable(rules) {
    Array.from(rules).forEach((rule) => {
      if (rule.styleSheet) {
        try { makeTextScalable(rule.styleSheet.cssRules); } catch (error) { /* outside stylesheet, such as Google Fonts */ }
        return;
      }
      if (rule.style && /^[\d.]+(px|rem)$/.test(rule.style.fontSize)) {
        rule.style.setProperty('font-size', `calc(${rule.style.fontSize} * var(--text-scale, 1))`, rule.style.getPropertyPriority('font-size'));
      }
      if (rule.cssRules && rule.cssRules.length) makeTextScalable(rule.cssRules);
    });
  }

  applySize(getSavedSize());
  Array.from(document.styleSheets).forEach((sheet) => {
    try { makeTextScalable(sheet.cssRules); } catch (error) { /* outside stylesheet */ }
  });

  const style = document.createElement('style');
  style.textContent = `
    :where(body) { font-size: calc(16px * var(--text-scale, 1)); }
    @media print { :root { --text-scale: 1 !important; } }
    .profile-dropdown { width: max-content; min-width: 180px; }
    .profile-dropdown-item { font-family: inherit; }
  `;
  document.head.appendChild(style);

  function addSettingsLink() {
    const dropdown = document.querySelector('.profile-dropdown');
    if (!dropdown) return;

    const link = document.createElement('a');
    link.href = dropdown.id === 'profileDropdown' ? '/concessioner/settings.html' : '/settings.html';
    link.className = 'profile-dropdown-item';
    link.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <line x1="4" y1="7" x2="20" y2="7"></line>
        <line x1="4" y1="17" x2="20" y2="17"></line>
        <circle cx="9" cy="7" r="3" fill="white"></circle>
        <circle cx="15" cy="17" r="3" fill="white"></circle>
      </svg>
      <span>Settings</span>
    `;

    dropdown.insertBefore(link, dropdown.querySelector('.logout'));
  }

  // Waits for admin-topbar.js to add Landing Page Editor first, so Settings goes below it
  document.addEventListener('DOMContentLoaded', () => setTimeout(addSettingsLink, 0));
})();
