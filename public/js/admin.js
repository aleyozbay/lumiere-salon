const API = '/api';
const toast = document.getElementById('toast');

const titles = {
  dashboard: 'Dashboard',
  appointments: 'Randevular',
  members: 'Üyeler',
  services: 'Hizmetler',
};

let editingServiceId = null;

document.addEventListener('DOMContentLoaded', async () => {
  const user = await requireAdmin();
  if (!user) return;

  document.getElementById('sidebarName').textContent = user.name;
  document.getElementById('sidebarEmail').textContent = user.email;

  initNavigation();
  initLogout();
  initMobileToggle();
  initServiceModal();
  loadDashboard();
});

async function requireAdmin() {
  const user = getUser();
  const token = getToken();

  if (!user || !token || user.role !== 'admin') {
    window.location.href = 'admin.html';
    return null;
  }

  const { res, data } = await apiFetch(`${API}/auth/me`);
  if (!res.ok) {
    clearAuth();
    window.location.href = 'admin.html';
    return null;
  }

  return data.user;
}

function initNavigation() {
  document.querySelectorAll('.nav-item').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const section = link.dataset.section;
      document.querySelectorAll('.nav-item').forEach((l) => l.classList.remove('active'));
      link.classList.add('active');
      document.querySelectorAll('.panel-section').forEach((s) => s.classList.remove('active'));
      document.getElementById(`sec-${section}`).classList.add('active');
      document.getElementById('pageTitle').textContent = titles[section];
      document.getElementById('sidebar').classList.remove('open');

      if (section === 'appointments') loadAllAppointments();
      if (section === 'members') loadMembers();
      if (section === 'services') loadServices();
    });
  });
}

function initLogout() {
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await apiFetch(`${API}/auth/logout`, { method: 'POST' });
    clearAuth();
    window.location.href = 'admin.html';
  });
}

function initMobileToggle() {
  document.getElementById('mobileToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });
}

async function loadDashboard() {
  const [statsRes, apptRes] = await Promise.all([
    apiFetch(`${API}/admin/stats`),
    apiFetch(`${API}/admin/appointments`),
  ]);

  if (statsRes.res.ok) {
    const s = statsRes.data;
    document.getElementById('statTotal').textContent = s.totalAppointments;
    document.getElementById('statPending').textContent = s.pendingAppointments;
    document.getElementById('statConfirmed').textContent = s.confirmedAppointments;
    document.getElementById('statMembers').textContent = s.totalMembers;
    document.getElementById('statToday').textContent = s.todayAppointments;
  }

  if (apptRes.res.ok) {
    const recent = apptRes.data.slice(0, 5);
    document.getElementById('recentAppointments').innerHTML = recent.length
      ? recent.map(renderRow).join('')
      : '<tr><td colspan="5" class="empty-state">Henüz randevu yok</td></tr>';
  }
}

async function loadAllAppointments() {
  const { res, data } = await apiFetch(`${API}/admin/appointments`);
  if (!res.ok) return;

  document.getElementById('allAppointments').innerHTML = data.length
    ? data.map(renderAdminRow).join('')
    : '<tr><td colspan="7" class="empty-state">Henüz randevu yok</td></tr>';

  document.querySelectorAll('.status-select').forEach((select) => {
    select.addEventListener('change', async () => {
      const id = select.dataset.id;
      const { res, data } = await apiFetch(`${API}/admin/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: select.value }),
      });

      if (!res.ok) {
        showToast(toast, data.error || 'Güncellenemedi', 'error');
        return;
      }

      showToast(toast, 'Randevu durumu güncellendi', 'success');
      loadDashboard();
    });
  });
}

function renderRow(a) {
  return `
    <tr>
      <td><strong>${a.customer_name}</strong></td>
      <td>${a.service_name}</td>
      <td>${formatDate(a.appointment_date)}</td>
      <td>${a.appointment_time}</td>
      <td><span class="status-badge status-${a.status}">${statusLabel(a.status)}</span></td>
    </tr>
  `;
}

function renderAdminRow(a) {
  return `
    <tr>
      <td><strong>${a.customer_name}</strong></td>
      <td>${a.customer_phone}</td>
      <td>${a.service_name}</td>
      <td>${formatDate(a.appointment_date)}</td>
      <td>${a.appointment_time}</td>
      <td><span class="status-badge status-${a.status}">${statusLabel(a.status)}</span></td>
      <td>
        <select class="status-select" data-id="${a.id}">
          <option value="pending" ${a.status === 'pending' ? 'selected' : ''}>Beklemede</option>
          <option value="confirmed" ${a.status === 'confirmed' ? 'selected' : ''}>Onaylandı</option>
          <option value="cancelled" ${a.status === 'cancelled' ? 'selected' : ''}>İptal</option>
        </select>
      </td>
    </tr>
  `;
}

async function loadMembers() {
  const { res, data } = await apiFetch(`${API}/admin/users`);
  if (!res.ok) return;

  document.getElementById('membersList').innerHTML = data.length
    ? data
        .map(
          (m) => `
      <tr>
        <td><strong>${m.name}</strong></td>
        <td>${m.email}</td>
        <td>${m.phone || '—'}</td>
        <td>${m.created_at ? new Date(m.created_at).toLocaleDateString('tr-TR') : '—'}</td>
      </tr>
    `
        )
        .join('')
    : '<tr><td colspan="4" class="empty-state">Henüz kayıtlı üye yok</td></tr>';
}

async function loadServices() {
  const res = await fetch(`${API}/services`);
  const services = await res.json();

  document.getElementById('adminServicesGrid').innerHTML = services.length
    ? services.map(renderAdminServiceRow).join('')
    : '<p class="empty-state">Henüz hizmet yok. Yeni hizmet ekleyin.</p>';

  document.querySelectorAll('.price-input').forEach((input) => {
    input.addEventListener('change', () => saveServicePrice(input.dataset.id, input.value));
  });

  document.querySelectorAll('.edit-service-btn').forEach((btn) => {
    btn.addEventListener('click', () => openEditService(btn.dataset.id, services));
  });
}

function renderAdminServiceRow(s) {
  return `
    <div class="admin-service-row">
      <img src="${s.image_url || 'images/salon-interior.jpg'}" alt="${s.name}" class="admin-service-thumb">
      <div class="admin-service-info">
        <h3>${s.icon} ${s.name}</h3>
        <p>${s.description}</p>
        <span class="duration">⏱ ${s.duration} dk</span>
      </div>
      <div class="admin-service-price">
        <label>Fiyat (₺)</label>
        <input type="number" class="price-input" data-id="${s.id}" value="${s.price}" min="0" step="0.01">
        <span class="price-display">${formatPrice(s.price)}</span>
      </div>
      <button type="button" class="btn btn-outline btn-sm edit-service-btn" data-id="${s.id}">Düzenle</button>
    </div>
  `;
}

async function saveServicePrice(id, price) {
  const numPrice = parseFloat(price);
  if (isNaN(numPrice) || numPrice < 0) {
    showToast(toast, 'Geçersiz fiyat', 'error');
    return;
  }

  const url = `${API}/admin/services/${id}`;
  let result = await apiFetch(url, {
    method: 'PATCH',
    body: JSON.stringify({ price: numPrice }),
  });

  if (!result.res.ok) {
    result = await apiFetch(url, {
      method: 'POST',
      body: JSON.stringify({ price: numPrice }),
    });
  }

  if (!result.res.ok) {
    showToast(toast, result.data.error || 'Fiyat güncellenemedi', 'error');
    return;
  }

  showToast(toast, 'Fiyat güncellendi', 'success');
  loadServices();
}

function initServiceModal() {
  const modal = document.getElementById('serviceModal');
  const form = document.getElementById('serviceForm');

  document.getElementById('addServiceBtn').addEventListener('click', () => openNewService());
  document.getElementById('closeServiceModal').addEventListener('click', closeServiceModal);
  document.getElementById('cancelServiceBtn').addEventListener('click', closeServiceModal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeServiceModal();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const payload = {
      name: document.getElementById('serviceName').value.trim(),
      description: document.getElementById('serviceDesc').value.trim(),
      duration: parseInt(document.getElementById('serviceDuration').value, 10),
      price: parseFloat(document.getElementById('servicePrice').value),
      icon: document.getElementById('serviceIcon').value.trim() || '✂️',
    };

    const saveBtn = document.getElementById('saveServiceBtn');
    const isEdit = !!editingServiceId;
    const url = isEdit ? `${API}/admin/services/${editingServiceId}` : `${API}/admin/services`;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Kaydediliyor...';

    let result = await apiFetch(url, {
      method: isEdit ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    });

    if (!result.res.ok && isEdit) {
      result = await apiFetch(url, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    saveBtn.disabled = false;
    saveBtn.textContent = 'Kaydet';

    if (!result.res.ok) {
      showToast(toast, result.data.error || 'Kaydedilemedi', 'error');
      return;
    }

    showToast(toast, result.data.message, 'success');
    closeServiceModal();
    loadServices();
  });
}

function openNewService() {
  editingServiceId = null;
  document.getElementById('serviceModalTitle').textContent = 'Yeni Hizmet Ekle';
  document.getElementById('serviceForm').reset();
  document.getElementById('serviceModal').hidden = false;
}

function openEditService(id, services) {
  const s = services.find((item) => item.id === parseInt(id, 10));
  if (!s) return;

  editingServiceId = s.id;
  document.getElementById('serviceModalTitle').textContent = 'Hizmeti Düzenle';
  document.getElementById('serviceName').value = s.name;
  document.getElementById('serviceDesc').value = s.description;
  document.getElementById('serviceDuration').value = s.duration;
  document.getElementById('servicePrice').value = s.price;
  document.getElementById('serviceIcon').value = s.icon || '✂️';
  document.getElementById('serviceModal').hidden = false;
}

function closeServiceModal() {
  editingServiceId = null;
  document.getElementById('serviceModal').hidden = true;
}
