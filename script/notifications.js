// Alerts for every page: showNotification(message, 'success' | 'error' | 'warning' | 'info')
(function () {
  const ICONS = {
    success: '<circle cx="12" cy="12" r="10"></circle><path d="m8 12.5 2.7 2.7L16 9.5"></path>',
    error: '<circle cx="12" cy="12" r="10"></circle><path d="M12 7v6"></path><path d="M12 16.5v.01"></path>',
    warning: '<path d="M12 3 2 20h20L12 3z"></path><path d="M12 10v4"></path><path d="M12 17v.01"></path>',
    info: '<circle cx="12" cy="12" r="10"></circle><path d="M12 11v6"></path><path d="M12 7.5v.01"></path>',
  };

  const TITLES = { success: 'Done', error: 'Not completed', warning: 'Please check', info: 'Note' };

  // Technical details are for the developer console, never for the person using the page
  const TECHNICAL = /failed to fetch|networkerror|load failed|\bapi\b|localhost|https?:|internal server|exception|npgsql|\bsql\b|cannot read|is not (a function|defined|valid json)|unexpected (token|end)|undefined|unknown error/i;

  function getSafeMessage(message, type) {
    const text = String(message ?? '').trim();
    if (type !== 'success' && (!text || TECHNICAL.test(text))) {
      return 'Something went wrong. Please try again.';
    }
    return text;
  }

  function getContainer() {
    let container = document.getElementById('notificationContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'notificationContainer';
      container.className = 'notification-container';
      document.body.appendChild(container);
    }
    return container;
  }

  window.showNotification = function (message, type = 'success') {
    const kind = ICONS[type] ? type : 'info';
    const text = getSafeMessage(message, kind);
    const container = getContainer();

    // The same message again replaces the old one instead of piling up
    Array.from(container.children).forEach((item) => {
      if (item.querySelector('.notification-message')?.textContent === text) item.remove();
    });

    const notification = document.createElement('div');
    notification.className = `notification notification-${kind}`;
    notification.setAttribute('role', kind === 'error' || kind === 'warning' ? 'alert' : 'status');
    notification.innerHTML = `
      <svg class="notification-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[kind]}</svg>
      <span class="notification-body">
        <span class="notification-title">${TITLES[kind]}</span>
        <span class="notification-message"></span>
      </span>
      <button type="button" class="notification-close" aria-label="Close">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg>
      </button>
    `;
    notification.querySelector('.notification-message').textContent = text;

    const close = () => {
      notification.classList.add('notification-leaving');
      setTimeout(() => notification.remove(), 200);
    };

    // Problems stay longer than good news, and nothing closes while the mouse is on it
    const duration = kind === 'success' || kind === 'info' ? 5000 : 10000;
    let timer = setTimeout(close, duration);
    notification.addEventListener('mouseenter', () => clearTimeout(timer));
    notification.addEventListener('mouseleave', () => {
      clearTimeout(timer);
      timer = setTimeout(close, 2000);
    });
    notification.querySelector('.notification-close').addEventListener('click', () => {
      clearTimeout(timer);
      close();
    });

    container.appendChild(notification);
  };
})();
