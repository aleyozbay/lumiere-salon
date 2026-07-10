const API = '/api';
const toast = document.getElementById('toast');

function redirectToPanel() {
  const params = new URLSearchParams(window.location.search);
  const service = params.get('service');
  window.location.href = service ? `uye-panel.html?service=${service}` : 'uye-panel.html';
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = getUser();
  if (user?.role === 'member' && getToken()) {
    const { res } = await apiFetch(`${API}/auth/me`);
    if (res.ok) {
      redirectToPanel();
      return;
    }
    clearAuth();
  }

  document.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const isLogin = tab.dataset.tab === 'login';
      document.getElementById('loginForm').hidden = !isLogin;
      document.getElementById('registerForm').hidden = isLogin;
    });
  });

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;

    const { res, data } = await apiFetch(`${API}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) {
      showToast(toast, data.error || 'Giriş başarısız', 'error');
      return;
    }

    if (data.user.role !== 'member') {
      showToast(toast, 'Admin hesabı ile üye paneline giriş yapılamaz', 'error');
      return;
    }

    setAuth(data.token, data.user);
    redirectToPanel();
  });

  document.getElementById('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('regName').value.trim(),
      email: document.getElementById('regEmail').value.trim(),
      phone: document.getElementById('regPhone').value.trim(),
      password: document.getElementById('regPassword').value,
    };

    const { res, data } = await apiFetch(`${API}/auth/register`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      showToast(toast, data.error || 'Kayıt başarısız', 'error');
      return;
    }

    setAuth(data.token, data.user);
    redirectToPanel();
  });
});
