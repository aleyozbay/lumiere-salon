const API = '/api';

let services = [];

const navbar = document.getElementById('navbar');
const navToggle = document.getElementById('navToggle');
const navLinks = document.getElementById('navLinks');
const servicesGrid = document.getElementById('servicesGrid');
const toast = document.getElementById('toast');

document.addEventListener('DOMContentLoaded', () => {
  initNavbar();
  loadServices();
  initNavLinks();
});

function initNavbar() {
  window.addEventListener('scroll', () => {
    navbar.classList.toggle('scrolled', window.scrollY > 50);
  });

  navToggle.addEventListener('click', () => {
    navLinks.classList.toggle('open');
  });
}

function initNavLinks() {
  document.querySelectorAll('.nav-links a').forEach((link) => {
    link.addEventListener('click', () => navLinks.classList.remove('open'));
  });
}

async function loadServices() {
  try {
    const res = await fetch(`${API}/services`);
    services = await res.json();
    renderServicesGrid();
  } catch {
    servicesGrid.innerHTML = '<p class="empty-state">Hizmetler yüklenemedi. Sunucunun çalıştığından emin olun.</p>';
  }
}

function renderServicesGrid() {
  servicesGrid.innerHTML = services
    .map(
      (s, i) => `
    <article class="service-card" style="animation-delay: ${i * 0.08}s">
      <img src="${s.image_url || 'images/salon-interior.jpg'}" alt="${s.name}" class="service-card-image">
      <div class="service-card-body">
        <h3>${s.icon} ${s.name}</h3>
        <p>${s.description}</p>
        <div class="service-meta">
          <span class="duration">⏱ ${s.duration} dk</span>
          <span class="price">${formatPrice(s.price)}</span>
        </div>
        <a href="uye.html?service=${s.id}" class="btn btn-primary btn-book">Randevu Al</a>
      </div>
    </article>
  `
    )
    .join('');
}

function formatPrice(price) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(price);
}

function showToast(message, type = '') {
  toast.textContent = message;
  toast.className = `toast show ${type}`;
  setTimeout(() => toast.classList.remove('show'), 4000);
}
