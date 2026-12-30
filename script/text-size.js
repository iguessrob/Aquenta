// Settings: text size. Loaded in <head> after the stylesheets so the saved size shows right away.
// Only text grows; the page layout, printed pages and exported images keep their normal size.
(function () {
  const STORAGE_KEY = 'aquentaTextSize';
  const SIZES = [
    { id: 'normal', label: 'Normal', scale: 1 },
    { id: 'large', label: 'Large', scale: 1.15 },
    { id: 'extra-large', label: 'Extra large', scale: 1.3 },
  ];

  function getSavedSize() {
    let saved = '';
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (error) { /* storage is blocked: use Normal */ }
    return SIZES.find((size) => size.id === saved) || SIZES[0];
  }

  function applySize(size) {
    document.documentElement.style.setProperty('--text-scale', size.scale);
  }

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
    .settings-dialog { margin: auto; width: min(420px, calc(100vw - 32px)); padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px; color: #111827; font-family: inherit; }
    .settings-dialog::backdrop { background: rgba(15, 23, 42, 0.45); }
    .settings-dialog h2 { font-size: calc(20px * var(--text-scale, 1)); font-weight: 600; margin: 0 0 16px; }
    .settings-dialog fieldset { border: 0; margin: 0; padding: 0; }
    .settings-dialog legend { font-size: calc(15px * var(--text-scale, 1)); font-weight: 600; padding: 0; margin-bottom: 4px; }
    .settings-dialog p { font-size: calc(13px * var(--text-scale, 1)); color: #475569; margin: 0 0 8px; }
    .settings-dialog label { display: flex; align-items: center; gap: 12px; min-height: 44px; cursor: pointer; }
    .settings-dialog input { width: 18px; height: 18px; accent-color: #0e58ad; }
    .settings-dialog button { display: block; margin: 16px 0 0 auto; min-height: 40px; padding: 0 24px; border: 0; border-radius: 8px; background: #0e58ad; color: #fff; font-size: calc(14px * var(--text-scale, 1)); font-weight: 500; font-family: inherit; cursor: pointer; }
    .settings-dialog button:hover { background: #0b478c; }
  `;
  document.head.appendChild(style);

  function createDialog() {
    const dialog = document.createElement('dialog');
    dialog.className = 'settings-dialog';
    dialog.setAttribute('aria-labelledby', 'settingsTitle');
    dialog.innerHTML = `
      <h2 id="settingsTitle">Settings</h2>
      <fieldset>
        <legend>Text size</legend>
        <p>The change shows right away and is remembered on this device.</p>
        ${SIZES.map((size) => `<label style="font-size: ${Math.round(16 * size.scale)}px"><input type="radio" name="textSize" value="${size.id}"> ${size.label}</label>`).join('')}
      </fieldset>
      <button type="button">Done</button>
    `;
    dialog.addEventListener('change', (event) => {
      const size = SIZES.find((item) => item.id === event.target.value);
      if (!size) return;
      applySize(size);
      try { localStorage.setItem(STORAGE_KEY, size.id); } catch (error) { /* storage is blocked: lasts until the page closes */ }
    });
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    document.body.appendChild(dialog);
    return dialog;
  }

  function addSettingsButton() {
    const dropdown = document.querySelector('.profile-dropdown');
    if (!dropdown) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'profile-dropdown-item';
    button.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <line x1="4" y1="7" x2="20" y2="7"></line>
        <line x1="4" y1="17" x2="20" y2="17"></line>
        <circle cx="9" cy="7" r="3" fill="white"></circle>
        <circle cx="15" cy="17" r="3" fill="white"></circle>
      </svg>
      <span>Settings</span>
    `;

    let dialog;
    button.addEventListener('click', () => {
      document.body.click(); // closes the dropdown
      dialog = dialog || createDialog();
      dialog.querySelector(`[value="${getSavedSize().id}"]`).checked = true;
      dialog.showModal();
    });
    dropdown.insertBefore(button, dropdown.querySelector('.logout'));
  }

  // Waits for admin-topbar.js to add Landing Page Editor first, so Settings goes below it
  document.addEventListener('DOMContentLoaded', () => setTimeout(addSettingsButton, 0));
})();
