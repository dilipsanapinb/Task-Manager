/**
 * Thin client for the TeamPulse (NestJS) backend API.
 *
 * Auth model: the server logs in once with the configured bot credentials and
 * caches the returned JWT. On a 401 it transparently re-authenticates once and
 * retries the request (tokens expire, backend restarts, etc.).
 */

const DEFAULT_TIMEOUT_MS = 20_000;

export class TeamPulseApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'TeamPulseApiError';
    this.status = status;
    this.body = body;
  }
}

export class TeamPulseClient {
  /**
   * @param {object} opts
   * @param {string} opts.baseUrl  e.g. http://192.168.1.37:5001/api
   * @param {string} opts.email    bot account email
   * @param {string} opts.password bot account password
   */
  constructor({ baseUrl, email, password }) {
    if (!baseUrl) throw new Error('TEAMPULSE_API_URL is required');
    if (!email) throw new Error('TEAMPULSE_EMAIL is required');
    if (!password) throw new Error('TEAMPULSE_PASSWORD is required');
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.email = email;
    this.password = password;
    this.token = null;
    this.currentUser = null;
    this._loginPromise = null;
  }

  async login() {
    // Collapse concurrent logins into a single request.
    if (this._loginPromise) return this._loginPromise;
    this._loginPromise = (async () => {
      const res = await this._raw('POST', '/auth/login', {
        body: { email: this.email, password: this.password },
        auth: false,
      });
      this.token = res.accessToken;
      this.currentUser = res.user;
      return res;
    })().finally(() => {
      this._loginPromise = null;
    });
    return this._loginPromise;
  }

  async ensureAuth() {
    if (!this.token) await this.login();
    return this.currentUser;
  }

  async _raw(method, path, { body, auth = true, query } = {}) {
    const url = new URL(this.baseUrl + path);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
      }
    }
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && this.token) headers.Authorization = `Bearer ${this.token}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      throw new TeamPulseApiError(
        `Network error calling ${method} ${path}: ${err.message}. Is the backend reachable at ${this.baseUrl}?`,
        0,
        null,
      );
    }
    clearTimeout(timer);

    const text = await res.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      const msg =
        (parsed && typeof parsed === 'object' && (parsed.message || parsed.error)) ||
        `${res.status} ${res.statusText}`;
      throw new TeamPulseApiError(
        Array.isArray(msg) ? msg.join('; ') : String(msg),
        res.status,
        parsed,
      );
    }
    return parsed;
  }

  /** Authenticated request with one automatic re-login on 401. */
  async request(method, path, opts = {}) {
    await this.ensureAuth();
    try {
      return await this._raw(method, path, opts);
    } catch (err) {
      if (err instanceof TeamPulseApiError && err.status === 401) {
        this.token = null;
        await this.login();
        return await this._raw(method, path, opts);
      }
      throw err;
    }
  }

  // --- Task endpoints -------------------------------------------------------

  listTasks(filters = {}) {
    return this.request('GET', '/tasks', { query: filters });
  }

  getTask(id) {
    return this.request('GET', `/tasks/${id}`);
  }

  updateTask(id, patch) {
    return this.request('PATCH', `/tasks/${id}`, { body: patch });
  }

  addComment(id, content) {
    return this.request('POST', `/tasks/${id}/comments`, { body: { content } });
  }

  listActivities(id) {
    return this.request('GET', `/tasks/${id}/activities`);
  }
}
