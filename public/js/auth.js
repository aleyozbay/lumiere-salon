const AUTH_KEY = 'lumier_token';
const USER_KEY = 'lumier_user';

function getToken() {
  return localStorage.getItem(AUTH_KEY);
}

function getUser() {
  const raw = localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

function setAuth(token, user) {
  localStorage.setItem(AUTH_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearAuth() {
  localStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(USER_KEY);
}

function authHeaders() {
  const token = getToken();
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { ...authHeaders(), ...options.headers },
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: res.ok ? 'Yanıt okunamadı' : 'Sunucu hatası — terminalde python3 server.py yeniden başlatın' };
  }
  return { res, data };
}

function formatPrice(price) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(price);
}

function formatDate(dateStr) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function statusLabel(status) {
  const labels = { pending: 'Beklemede', confirmed: 'Onaylandı', cancelled: 'İptal' };
  return labels[status] || status;
}

function showToast(el, message, type = '') {
  if (!el) return;
  el.textContent = message;
  el.className = `toast show ${type}`;
  setTimeout(() => el.classList.remove('show'), 4000);
}

function requireRole(role) {
  const user = getUser();
  if (!user || user.role !== role) {
    window.location.href = role === 'admin' ? '/admin.html' : '/uye.html';
    return null;
  }
  return user;
}
