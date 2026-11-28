// Thin wrapper around fetch for the PHP API: sends the session cookie and CSRF token,
// turns non-2xx responses into thrown errors, and reports expired sessions.

let csrfToken = '';
let onUnauthorized = () => {};

export function setCsrfToken(token) {
  csrfToken = token || '';
}

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(`/api/${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'X-CSRF-Token': csrfToken } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON response (e.g. server misconfiguration).
  }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('auth.php')) onUnauthorized(data?.reason);
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data);
  }
  return data;
}

export const api = {
  me: () => request('auth.php?action=me'),
  login: (username, password) => request('auth.php?action=login', { method: 'POST', body: { username, password } }),
  logout: () => request('auth.php?action=logout', { method: 'POST', body: {} }),

  applicants: (seasonId) => request(`applicants.php${seasonId ? `?season=${seasonId}` : ''}`),
  searchApplicants: (q, signal) => request(`applicants.php?q=${encodeURIComponent(q)}`, { signal }),
  getApplicant: (id, signal) => request(`applicants.php?id=${encodeURIComponent(id)}`, { signal }),
  uploadApplicants: (payload) => request('applicants.php', { method: 'POST', body: payload }),
  lookupApplicant: (studentId) => request(`applicants.php?lookup=${encodeURIComponent(studentId)}`),
  removedApplicants: (seasonId) => request(`applicants.php?view=removed&season=${seasonId}`),
  restoreApplicants: (seasonId, studentIds) => request('applicants.php', { method: 'POST', body: { seasonId, action: 'restore', studentIds } }),

  evaluations: (signal) => request('evaluations.php', { signal }),
  myEvaluations: (signal) => request('evaluations.php?mine=1', { signal }),
  getEvaluation: (studentId, signal) => request(`evaluations.php?studentId=${encodeURIComponent(studentId)}`, { signal }),
  saveEvaluation: (studentId, changes) =>
    request('evaluations.php', { method: 'POST', body: { studentId, ...changes } }),
  releaseEvaluation: (studentId) => request('evaluations.php', { method: 'POST', body: { action: 'release', studentId } }),
  reassignEvaluation: (studentId, targetUserId) => request('evaluations.php', { method: 'POST', body: { action: 'reassign', studentId, targetUserId } }),

  seasons: () => request('seasons.php'),
  seasonAction: (body) => request('seasons.php', { method: 'POST', body }),
  exportUrl: (seasonId) => `/api/export.php?season=${seasonId}`,

  audit: (filters = {}) => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '' && v !== undefined && v !== null)).toString();
    return request(`audit.php${query ? `?${query}` : ''}`);
  },

  emailTemplates: () => request('email-templates.php'),
  emailTemplateAction: (body) => request('email-templates.php', { method: 'POST', body }),
  emails: () => request('email-campaigns.php'),
  emailDetail: (id) => request(`email-campaigns.php?view=detail&id=${id}`),
  emailPlaceholders: () => request('email-campaigns.php?view=placeholders'),
  emailApplicants: () => request('email-campaigns.php?view=applicants'),
  emailAction: (body) => request('email-campaigns.php', { method: 'POST', body }),
  emailExportUrl: (campaignId) => `/api/export.php?type=emails&campaign=${campaignId}`,

  prApplicants: () => request('pr.php'),
  prCalls: (studentId) => request(`pr.php?view=calls&studentId=${encodeURIComponent(studentId)}`),
  prAction: (body) => request('pr.php', { method: 'POST', body }),

  users: () => request('users.php'),
  userAction: (body) => request('users.php', { method: 'POST', body })
};
