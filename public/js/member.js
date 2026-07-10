const API = '/api';
const toast = document.getElementById('toast');

let services = [];
let selectedServiceId = null;
let selectedTime = null;
let appointments = [];

const titles = {
  dashboard: 'Hoş Geldiniz',
  appointments: 'Randevularım',
  booking: 'Yeni Randevu',
  profile: 'Profilim',
  contact: 'İletişim',
};

document.addEventListener('DOMContentLoaded', async () => {
  const user = await requireMember();
  if (!user) return;

  document.getElementById('sidebarName').textContent = user.name;
  document.getElementById('sidebarEmail').textContent = user.email;
  document.getElementById('profileName').value = user.name;
  document.getElementById('profileEmail').value = user.email;
  document.getElementById('profilePhone').value = user.phone || '—';

  initNavigation();
  initLogout();
  initMobileToggle();
  initMemberBooking();
  await loadServices();
  await loadAppointments();
  handleServiceFromUrl();
});

async function requireMember() {
  const user = getUser();
  const token = getToken();

  if (!user || !token || user.role !== 'member') {
    window.location.href = 'uye.html';
    return null;
  }

  const { res, data } = await apiFetch(`${API}/auth/me`);
  if (!res.ok) {
    clearAuth();
    window.location.href = 'uye.html';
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
    });
  });
}

function initLogout() {
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await apiFetch(`${API}/auth/logout`, { method: 'POST' });
    clearAuth();
    window.location.href = 'uye.html';
  });
}

function initMobileToggle() {
  document.getElementById('mobileToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });
}

async function loadServices() {
  const res = await fetch(`${API}/services`);
  services = await res.json();
  renderMemberServiceSelect();

  const today = new Date().toISOString().split('T')[0];
  document.getElementById('memberDate').min = today;
  document.getElementById('memberDate').value = today;
}

function renderMemberServiceSelect() {
  const container = document.getElementById('memberServiceSelect');
  container.innerHTML = services
    .map(
      (s) => `
    <label class="service-option" data-id="${s.id}">
      <input type="radio" name="service">
      <img src="${s.image_url || 'images/salon-interior.jpg'}" alt="${s.name}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;">
      <div class="details">
        <strong>${s.name}</strong>
        <span>${s.duration} dk · ${formatPrice(s.price)}</span>
      </div>
    </label>
  `
    )
    .join('');

  container.querySelectorAll('.service-option').forEach((opt) => {
    opt.addEventListener('click', () => {
      selectedServiceId = parseInt(opt.dataset.id, 10);
      container.querySelectorAll('.service-option').forEach((o) => o.classList.remove('selected'));
      opt.classList.add('selected');
      selectedTime = null;
      loadMemberTimeSlots();
    });
  });
}

async function loadMemberTimeSlots() {
  const date = document.getElementById('memberDate').value;
  const container = document.getElementById('memberTimeSlots');

  if (!selectedServiceId || !date) {
    container.innerHTML = '<p class="hint">Önce bir hizmet seçin</p>';
    return;
  }

  container.innerHTML = '<p class="hint">Yükleniyor...</p>';
  const res = await fetch(`${API}/available-slots?date=${date}&serviceId=${selectedServiceId}`);
  const slots = await res.json();

  if (!slots.length) {
    container.innerHTML = '<p class="hint">Bu tarihte müsait saat yok</p>';
    return;
  }

  container.innerHTML = slots
    .map(
      (t) =>
        `<button type="button" class="time-slot ${selectedTime === t ? 'selected' : ''}" data-time="${t}">${t}</button>`
    )
    .join('');

  container.querySelectorAll('.time-slot').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedTime = btn.dataset.time;
      container.querySelectorAll('.time-slot').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });
}

function initMemberBooking() {
  document.getElementById('memberDate').addEventListener('change', () => {
    selectedTime = null;
    loadMemberTimeSlots();
  });

  document.getElementById('memberBookingForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!selectedServiceId) {
      showToast(toast, 'Lütfen hizmet seçin', 'error');
      return;
    }
    if (!selectedTime) {
      showToast(toast, 'Lütfen saat seçin', 'error');
      return;
    }

    const { res, data } = await apiFetch(`${API}/member/appointments`, {
      method: 'POST',
      body: JSON.stringify({
        serviceId: selectedServiceId,
        appointmentDate: document.getElementById('memberDate').value,
        appointmentTime: selectedTime,
        notes: document.getElementById('memberNotes').value.trim(),
      }),
    });

    if (!res.ok) {
      showToast(toast, data.error || 'Hata oluştu', 'error');
      return;
    }

    showToast(toast, data.message, 'success');
    selectedServiceId = null;
    selectedTime = null;
    document.getElementById('memberBookingForm').reset();
    document.getElementById('memberServiceSelect').querySelectorAll('.service-option').forEach((o) => o.classList.remove('selected'));
    await loadAppointments();
    document.querySelector('[data-section="appointments"]').click();
  });
}

async function loadAppointments() {
  const { res, data } = await apiFetch(`${API}/member/appointments`);
  if (!res.ok) return;

  appointments = data;
  updateStats();
  renderUpcoming();
  renderAllAppointments();
}

function updateStats() {
  document.getElementById('statTotal').textContent = appointments.length;
  document.getElementById('statPending').textContent = appointments.filter((a) => a.status === 'pending').length;
  document.getElementById('statConfirmed').textContent = appointments.filter((a) => a.status === 'confirmed').length;
}

function renderUpcoming() {
  const today = new Date().toISOString().split('T')[0];
  const upcoming = appointments
    .filter((a) => a.appointment_date >= today && a.status !== 'cancelled')
    .slice(0, 3);

  const container = document.getElementById('upcomingList');
  if (!upcoming.length) {
    container.innerHTML = '<div class="empty-panel"><img src="images/salon-interior.jpg" alt=""><p>Yaklaşan randevunuz yok</p><button class="btn btn-primary btn-sm" onclick="document.querySelector(\'[data-section=booking]\').click()">Randevu Al</button></div>';
    return;
  }

  container.innerHTML = `<div class="appointment-cards">${upcoming.map(renderCard).join('')}</div>`;
}

function renderAllAppointments() {
  const container = document.getElementById('allAppointments');
  if (!appointments.length) {
    container.innerHTML = '<div class="empty-panel"><img src="images/salon-interior.jpg" alt=""><p>Henüz randevunuz yok</p></div>';
    return;
  }
  container.innerHTML = appointments.map(renderCard).join('');
  bindCancelButtons();
}

function renderCard(a) {
  const img = a.image_url || 'images/salon-interior.jpg';
  const canCancel = a.status !== 'cancelled';
  return `
    <div class="appointment-card">
      <img class="appointment-card-img" src="${img}" alt="${a.service_name}">
      <div class="appointment-card-info">
        <h3>${a.service_name}</h3>
        <p>${formatDate(a.appointment_date)} · ${a.appointment_time} · ${a.duration} dk</p>
        <p>${formatPrice(a.price)}</p>
      </div>
      <div class="appointment-card-actions">
        <span class="status-badge status-${a.status}">${statusLabel(a.status)}</span>
        ${canCancel ? `<button class="btn btn-danger btn-sm cancel-btn" data-id="${a.id}">İptal Et</button>` : ''}
      </div>
    </div>
  `;
}

function bindCancelButtons() {
  document.querySelectorAll('.cancel-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Randevunuzu iptal etmek istediğinize emin misiniz?')) return;

      const { res, data } = await apiFetch(`${API}/member/appointments/${btn.dataset.id}/cancel`, {
        method: 'PATCH',
      });

      if (!res.ok) {
        showToast(toast, data.error || 'İptal edilemedi', 'error');
        return;
      }

      showToast(toast, data.message, 'success');
      loadAppointments();
    });
  });
}

function handleServiceFromUrl() {
  const serviceId = new URLSearchParams(location.search).get('service');
  if (!serviceId) return;

  document.querySelector('[data-section="booking"]').click();
  setTimeout(() => {
    const opt = document.querySelector(`.service-option[data-id="${serviceId}"]`);
    if (opt) opt.click();
  }, 100);
}
