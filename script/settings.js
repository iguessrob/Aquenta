// Settings page: the text size slider. text-size.js applies and remembers the size.
document.addEventListener('DOMContentLoaded', () => {
  const slider = document.getElementById('textSizeSlider');
  const value = document.getElementById('textSizeValue');
  const { MIN, MAX, STEP } = window.AquentaTextSize;

  function showValue() {
    const percent = Number(slider.value);
    const label = percent === MIN ? 'Normal' : `${percent - MIN}% larger`;
    value.textContent = label;
    slider.setAttribute('aria-valuetext', label);
    slider.style.setProperty('--filled', `${((percent - MIN) / (MAX - MIN)) * 100}%`);
  }

  function showSavedSize() {
    slider.value = window.AquentaTextSize.get();
    showValue();
  }

  slider.min = MIN;
  slider.max = MAX;
  slider.step = STEP;
  slider.addEventListener('input', () => {
    window.AquentaTextSize.set(Number(slider.value));
    showValue();
  });
  showSavedSize();
  window.addEventListener('pageshow', showSavedSize);
  window.addEventListener('storage', showSavedSize);

  // Sidebar on small screens. On customer pages concessioner-guard.js already does this.
  if (!document.body.classList.contains('settings-admin')) return;
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('mobileOverlay');
  const toggleSidebar = (open) => {
    sidebar.classList.toggle('open', open);
    overlay.classList.toggle('active', open);
  };
  document.getElementById('menuBtn').addEventListener('click', () => toggleSidebar(true));
  document.getElementById('closeSidebar').addEventListener('click', () => toggleSidebar(false));
  overlay.addEventListener('click', () => toggleSidebar(false));
});
