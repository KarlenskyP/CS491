/**
 * Bored? Activity Finder — Frontend Logic
 *
 * Architecture:
 *   CONFIG   — constants
 *   STATE    — mutable runtime state
 *   API      — fetch helpers
 *   RENDER   — DOM manipulation
 *   HANDLERS — event callbacks
 *   INIT     — wiring
 */

/* ============================================================
   CONFIG
   ============================================================ */
const CONFIG = {
  API_BASE: '',           // empty = same origin
  ENDPOINTS: {
    RANDOM: '/api/random',
    FILTER: '/api/filter',
  },
};

/* ============================================================
   STATE
   ============================================================ */
const STATE = {
  isLoading: false,
};

/* ============================================================
   API
   ============================================================ */
const API = {
  /**
   * Fetch a random activity from the backend.
   * @returns {Promise<Object>} ActivityResponse
   */
  async fetchRandom() {
    const res = await fetch(`${CONFIG.API_BASE}${CONFIG.ENDPOINTS.RANDOM}`);
    const data = await res.json();
    if (!res.ok) {
      throw _buildError(data, res.status);
    }
    return data;
  },

  /**
   * Fetch filtered activities from the backend.
   * @param {string|null} type
   * @param {string|null} participants
   * @returns {Promise<Object>} FilteredActivitiesEnvelope { activities: [] }
   */
  async fetchFiltered(type, participants) {
    const params = new URLSearchParams();
    if (type)         params.append('type', type);
    if (participants) params.append('participants', participants);

    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${CONFIG.API_BASE}${CONFIG.ENDPOINTS.FILTER}${qs}`);
    const data = await res.json();
    if (!res.ok) {
      throw _buildError(data, res.status);
    }
    return data;
  },
};

/**
 * Build a user-friendly Error from a backend error body.
 * @param {Object} body  - Parsed JSON body (may have .error, .message, .retry_after)
 * @param {number} status
 * @returns {Error}
 */
function _buildError(body, status) {
  let message;

  switch (body?.error) {
    case 'rate_limit': {
      const wait = body.retry_after
        ? ` Please wait ${_formatSeconds(body.retry_after)} before trying again.`
        : ' Please wait a few minutes before trying again.';
      message = `⏱ Rate limit reached (100 requests / 15 min).${wait}`;
      break;
    }
    case 'not_found':
      message = '🔍 No activities found for your filters. Try a different combination!';
      break;
    case 'timeout':
      message = '⏳ The activity service is taking too long. Please try again in a moment.';
      break;
    case 'invalid_params':
      message = `⚠️ Invalid filter: ${body.message || 'Please check your selections.'}`;
      break;
    default:
      message = body?.message || `Something went wrong (HTTP ${status}). Please try again.`;
  }

  const err = new Error(message);
  err.errorCode = body?.error ?? 'unknown';
  return err;
}

/**
 * Format a number of seconds into a human-readable string.
 * @param {number} seconds
 * @returns {string}  e.g. "15 minutes" or "45 seconds"
 */
function _formatSeconds(seconds) {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `${mins} minute${mins !== 1 ? 's' : ''}`;
  }
  return `${seconds} second${seconds !== 1 ? 's' : ''}`;
}

/* ============================================================
   RENDER
   ============================================================ */
const RENDER = {
  /** Show the loading state, hide cards + error. */
  showLoading() {
    document.getElementById('loading').hidden = false;
    document.getElementById('cards-grid').innerHTML = '';
    document.getElementById('error-banner').hidden = true;
  },

  /** Hide the loading state. */
  hideLoading() {
    document.getElementById('loading').hidden = true;
  },

  /** Render one or more ActivityResponse objects into the cards grid. */
  renderCards(activities) {
    const grid = document.getElementById('cards-grid');
    grid.innerHTML = '';

    if (!activities || activities.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" role="status">
          <span class="empty-state-icon" aria-hidden="true">🤷</span>
          <p class="empty-state-title">Nothing found</p>
          <p class="empty-state-text">Try adjusting your filters or hit Surprise Me!</p>
        </div>`;
      return;
    }

    activities.forEach((activity, index) => {
      const card = _buildCard(activity, index);
      grid.appendChild(card);
    });

    // Scroll smoothly to results on mobile
    if (window.innerWidth < 768) {
      document.getElementById('results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  },

  /** Render an error message in the error banner. */
  renderError(message) {
    const banner = document.getElementById('error-banner');
    document.getElementById('error-message').textContent = message;
    banner.hidden = false;
    // Clear any stale cards
    document.getElementById('cards-grid').innerHTML = '';
  },

  /** Hide the error banner. */
  hideError() {
    document.getElementById('error-banner').hidden = true;
  },
};

/**
 * Build a single activity card DOM element.
 * @param {Object} activity  ActivityResponse
 * @param {number} index     Used for aria-label
 * @returns {HTMLElement}
 */
function _buildCard(activity, index) {
  const article = document.createElement('article');
  article.className = 'activity-card';
  article.setAttribute('role', 'listitem');
  article.setAttribute('aria-label', `Activity ${index + 1}: ${activity.activity}`);

  const typeClass = activity.type ? `type-${activity.type.toLowerCase()}` : '';
  const typeDisplay = activity.type
    ? activity.type.charAt(0).toUpperCase() + activity.type.slice(1)
    : 'Unknown';

  article.innerHTML = `
    <div class="card-header">
      <span class="type-badge ${typeClass}" aria-label="Type: ${typeDisplay}">${typeDisplay}</span>
    </div>
    <h2 class="card-title">${_escapeHTML(activity.activity)}</h2>
    <div class="card-meta">
      <div class="meta-item">
        <span class="meta-icon" aria-hidden="true">👥</span>
        <span>
          <span class="meta-label">Participants:</span>
          ${activity.participants} ${activity.participants === 1 ? 'person' : 'people'}
        </span>
      </div>
      <div class="meta-item">
        <span class="meta-icon" aria-hidden="true">💰</span>
        <span>
          <span class="meta-label">Cost:</span>
          ${_escapeHTML(activity.price_label)}
        </span>
      </div>
      <div class="meta-item">
        <span class="meta-icon" aria-hidden="true">♿</span>
        <span>
          <span class="meta-label">Accessibility:</span>
          ${_escapeHTML(activity.accessibility_label)}
        </span>
      </div>
    </div>
  `;

  return article;
}

/**
 * Minimal HTML escaping to prevent XSS from API responses.
 * @param {string} str
 * @returns {string}
 */
function _escapeHTML(str) {
  if (typeof str !== 'string') return String(str);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ============================================================
   LOADING STATE HELPERS (button management)
   ============================================================ */

/**
 * Put a button into loading state.
 * @param {HTMLButtonElement} btn
 */
function setButtonLoading(btn) {
  btn.classList.add('is-loading');
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
}

/**
 * Restore a button from loading state.
 * @param {HTMLButtonElement} btn
 */
function clearButtonLoading(btn) {
  btn.classList.remove('is-loading');
  btn.disabled = false;
  btn.removeAttribute('aria-busy');
}

/* ============================================================
   HANDLERS
   ============================================================ */
const HANDLERS = {
  async onSurpriseClick() {
    if (STATE.isLoading) return;
    STATE.isLoading = true;

    const btn = document.getElementById('surprise-btn');
    setButtonLoading(btn);
    RENDER.showLoading();
    RENDER.hideError();

    try {
      const activity = await API.fetchRandom();
      RENDER.renderCards([activity]);
    } catch (err) {
      RENDER.renderError(err.message);
    } finally {
      RENDER.hideLoading();
      clearButtonLoading(btn);
      STATE.isLoading = false;
    }
  },

  async onFilterClick() {
    if (STATE.isLoading) return;
    STATE.isLoading = true;

    const type         = document.getElementById('type-select').value || null;
    const participants = document.getElementById('participants-select').value || null;

    const btn = document.getElementById('filter-btn');
    setButtonLoading(btn);
    RENDER.showLoading();
    RENDER.hideError();

    try {
      const envelope = await API.fetchFiltered(type, participants);
      RENDER.renderCards(envelope.activities);
    } catch (err) {
      RENDER.renderError(err.message);
    } finally {
      RENDER.hideLoading();
      clearButtonLoading(btn);
      STATE.isLoading = false;
    }
  },

  onErrorDismiss() {
    RENDER.hideError();
  },
};

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('surprise-btn').addEventListener('click',  HANDLERS.onSurpriseClick);
  document.getElementById('filter-btn').addEventListener('click',    HANDLERS.onFilterClick);
  document.getElementById('error-dismiss').addEventListener('click', HANDLERS.onErrorDismiss);

  // Also trigger filter on Enter keypress inside the selects
  ['type-select', 'participants-select'].forEach((id) => {
    document.getElementById(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') HANDLERS.onFilterClick();
    });
  });
});
