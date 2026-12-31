(function () {
  const DEFAULT_API_BASE_URL = window.location.protocol === 'file:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://localhost:5024/api'
    : 'https://aquenta.onrender.com/api';

  function getApiBaseUrl() {
    let url = DEFAULT_API_BASE_URL;

    if (window.AQUENTA_API_BASE_URL && typeof window.AQUENTA_API_BASE_URL === 'string') {
      url = window.AQUENTA_API_BASE_URL;
    } else {
      const stored = localStorage.getItem('AQUENTA_API_BASE_URL');
      if (stored && typeof stored === 'string') {
        url = stored;
      }
    }

    url = url.replace(/\/$/, '');

    // Auto-fix: Ensure /api is appended if missing (except for localhost where it might be explicit)
    if (!url.toLowerCase().endsWith('/api')) {
      url += '/api';
    }

    return url;
  }

  function redirectToAuth() {
    try {
      localStorage.removeItem('aquentaUser');
      localStorage.removeItem('aquentaLoggedIn');
      localStorage.removeItem('aquentaLoginTime');
      sessionStorage.clear();
    } catch (error) {
      // ignore storage cleanup failures
    }

    if (window.location.protocol === 'file:') {
      window.location.replace('auth.html');
      return;
    }

    window.location.replace('/auth');
  }

  async function request(path, options) {
    const baseUrl = getApiBaseUrl();
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const fullUrl = `${baseUrl}${normalizedPath}`;
    let response;
    try {
      response = await fetch(fullUrl, {
        headers: {
          'Content-Type': 'application/json',
          ...(options && options.headers ? options.headers : {}),
          ...(() => {
            const userJson = localStorage.getItem('aquentaUser');
            if (userJson) {
              try {
                const user = JSON.parse(userJson);
                if (user.token) {
                  return { 'Authorization': `Bearer ${user.token}` };
                }
              } catch (e) { /* ignore */ }
            }
            return {};
          })()
        },
        ...options,
      });
    } catch (error) {
      console.error(error);
      throw new Error('Could not connect. Check your internet connection and try again.');
    }

    if (!response.ok) {
      let friendlyMessage = '';
      try {
        const errorText = await response.text();
        // Server faults can carry internal details, so only their general message is shown
        if (errorText && response.status < 500) {
          try {
            const errorObj = JSON.parse(errorText);
            if (errorObj && errorObj.message) {
              friendlyMessage = errorObj.message;
            } else if (errorObj && errorObj.error) {
              friendlyMessage = errorObj.error;
            }
          } catch (e) {
            // Not a JSON, maybe a short plain text (less than 200 chars and doesn't look like server HTML error)
            if (errorText.length < 200 && !errorText.toLowerCase().includes('<html>') && !errorText.toLowerCase().includes('<!doctype') && !errorText.includes('stack trace')) {
              friendlyMessage = errorText;
            }
          }
        }
      } catch (err) {
        // no-op
      }

      if (!friendlyMessage) {
        if (response.status === 400) {
          friendlyMessage = "Invalid request. Please check your inputs.";
        } else if (response.status === 401 || response.status === 403) {
          friendlyMessage = "You do not have permission to perform this action.";
        } else if (response.status === 404) {
          friendlyMessage = "The requested resource was not found.";
        } else if (response.status >= 500) {
          friendlyMessage = "A system error occurred. Please try again later.";
        } else {
          friendlyMessage = 'Something went wrong. Please try again.';
        }
      }

      if ((response.status === 401 || response.status === 403) && !/\/User\/login$/i.test(normalizedPath)) {
        redirectToAuth();
      }

      throw new Error(friendlyMessage);
    }

    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return response.json();
    }

    return response.text();
  }

  function escapeHtml(unsafe) {
    if (unsafe === null || unsafe === undefined) return '';
    return String(unsafe)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  window.AquentaApiClient = {
    getApiBaseUrl,
    request,
    get: (path) => request(path, { method: 'GET' }),
    post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
    put: (path, body) => request(path, { method: 'PUT', body: JSON.stringify(body) }),
    delete: (path) => request(path, { method: 'DELETE' }),
    escapeHtml,
    // Convenience helpers for landing page content
    getLandingPage: () => request('/landingpage/home', { method: 'GET' }),
    saveLandingPage: (payload) => request('/landingpage/home', { method: 'PUT', body: JSON.stringify(payload) })
  };
  
  // Also expose to window for easier access in other scripts
  window.escapeHtml = escapeHtml;
})();
