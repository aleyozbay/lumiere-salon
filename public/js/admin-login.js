const API = '/api';
const toast = document.getElementById('toast');

document.addEventListener('DOMContentLoaded', async () => {
  const user = getUser();
  if (user?.role === 'admin' && getToken()) {
    const { res } = await apiFetch(`${API}/auth/me`);
    if (res.ok) {
      window.location.href = 'admin-panel.html';
      return;
    }
    clearAuth();
  }

  document.getElementById('adminLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = document.getElementById('adminEmail').value.trim();
    const password = document.getElementById('adminPassword').value;

    const { res, data } = await apiFetch(`${API}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) {
      showToast(toast, data.error || 'Giriş başarısız', 'error');
      return;
    }

    if (data.user.role !== 'admin') {
      showToast(toast, 'Bu panel sadece yöneticiler içindir', 'error');
      return;
    }

    setAuth(data.token, data.user);
    window.location.href = 'admin-panel.html';
  });
});
