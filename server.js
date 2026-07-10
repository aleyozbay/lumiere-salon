// Gerekli kütüphaneleri projeye dahil et
const express = require('express');
const cors = require('cors');
const path = require('path');

// SQLite veritabanı bağlantısını al
const db = require('./database');

// Express uygulamasını oluştur
const app = express();

// Sunucunun çalışacağı port
const PORT = process.env.PORT || 3000;

// CORS desteği (Frontend-Backend haberleşmesi için)
app.use(cors());

// JSON verilerini okuyabilmek için middleware
app.use(express.json());

// public klasöründeki statik dosyaları yayınla
app.use(express.static(path.join(__dirname, 'public')));

// Kuaför çalışma saatleri
const WORK_HOURS = {
  start: 9, // 09:00
  end: 19,  // 19:00
};

// Randevu aralığı (30 dakika)
const SLOT_INTERVAL = 30;

/* =====================================================
   HİZMETLERİ LİSTELE
   GET /api/services
===================================================== */
app.get('/api/services', (req, res) => {
  try {
    // Hizmetleri fiyata göre sırala
    const services = db
      .prepare('SELECT * FROM services ORDER BY price ASC')
      .all();

    res.json(services);
  } catch (err) {
    res.status(500).json({
      error: 'Hizmetler yüklenemedi',
    });
  }
});

/* =====================================================
   MÜSAİT RANDEVU SAATLERİNİ GETİR
   GET /api/available-slots
===================================================== */
app.get('/api/available-slots', (req, res) => {
  const { date, serviceId } = req.query;

  // Gerekli bilgiler gönderilmiş mi kontrol et
  if (!date || !serviceId) {
    return res.status(400).json({
      error: 'Tarih ve hizmet seçimi gerekli',
    });
  }

  // Seçilen hizmeti veritabanından çek
  const service = db
    .prepare('SELECT duration FROM services WHERE id = ?')
    .get(serviceId);

  if (!service) {
    return res.status(404).json({
      error: 'Hizmet bulunamadı',
    });
  }

  // O gün dolu olan saatleri getir
  const booked = db
    .prepare(
      'SELECT appointment_time FROM appointments WHERE appointment_date = ? AND status != ?'
    )
    .all(date, 'cancelled')
    .map((a) => a.appointment_time);

  const slots = [];

  // Çalışma saatleri arasında uygun zamanları hesapla
  for (let hour = WORK_HOURS.start; hour < WORK_HOURS.end; hour++) {
    for (let minute of [0, 30]) {
      const time =
        `${String(hour).padStart(2, '0')}:` +
        `${String(minute).padStart(2, '0')}`;

      // Hizmet süresi bitiş saati hesaplanıyor
      const endMinutes =
        hour * 60 + minute + service.duration;

      // İşletme kapanmadan bitecek ve dolu değilse ekle
      if (
        endMinutes <= WORK_HOURS.end * 60 &&
        !booked.includes(time)
      ) {
        slots.push(time);
      }
    }
  }

  res.json(slots);
});

/* =====================================================
   YENİ RANDEVU OLUŞTUR
   POST /api/appointments
===================================================== */
app.post('/api/appointments', (req, res) => {
  const {
    customerName,
    customerPhone,
    customerEmail,
    serviceId,
    appointmentDate,
    appointmentTime,
    notes,
  } = req.body;

  // Zorunlu alan kontrolü
  if (
    !customerName ||
    !customerPhone ||
    !serviceId ||
    !appointmentDate ||
    !appointmentTime
  ) {
    return res.status(400).json({
      error: 'Lütfen tüm zorunlu alanları doldurun',
    });
  }

  // Hizmet gerçekten var mı?
  const service = db
    .prepare('SELECT * FROM services WHERE id = ?')
    .get(serviceId);

  if (!service) {
    return res.status(404).json({
      error: 'Hizmet bulunamadı',
    });
  }

  // Aynı tarih ve saatte başka randevu var mı?
  const existing = db
    .prepare(
      'SELECT id FROM appointments WHERE appointment_date = ? AND appointment_time = ? AND status != ?'
    )
    .get(
      appointmentDate,
      appointmentTime,
      'cancelled'
    );

  if (existing) {
    return res.status(409).json({
      error:
        'Bu saat dolu, lütfen başka bir saat seçin',
    });
  }

  try {
    // Randevuyu veritabanına kaydet
    const result = db
      .prepare(
        `INSERT INTO appointments
        (
          customer_name,
          customer_phone,
          customer_email,
          service_id,
          appointment_date,
          appointment_time,
          notes
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        customerName,
        customerPhone,
        customerEmail || '',
        serviceId,
        appointmentDate,
        appointmentTime,
        notes || ''
      );

    // Oluşturulan randevunun detaylarını getir
    const appointment = db
      .prepare(
        `SELECT a.*, s.name as service_name,
                s.price, s.duration
         FROM appointments a
         JOIN services s
         ON a.service_id = s.id
         WHERE a.id = ?`
      )
      .get(result.lastInsertRowid);

    res.status(201).json({
      message: 'Randevunuz başarıyla oluşturuldu!',
      appointment,
    });
  } catch (err) {
    res.status(500).json({
      error: 'Randevu oluşturulamadı',
    });
  }
});

/* =====================================================
   TÜM RANDEVULARI LİSTELE
   GET /api/appointments
===================================================== */
app.get('/api/appointments', (req, res) => {
  try {
    const appointments = db
      .prepare(
        `SELECT a.*, s.name as service_name,
                s.price, s.duration
         FROM appointments a
         JOIN services s
         ON a.service_id = s.id
         ORDER BY a.appointment_date DESC,
                  a.appointment_time DESC`
      )
      .all();

    res.json(appointments);
  } catch (err) {
    res.status(500).json({
      error: 'Randevular yüklenemedi',
    });
  }
});

/* =====================================================
   SUNUCUYU BAŞLAT
===================================================== */
app.listen(PORT, () => {
  console.log(
    `✨ Kuaför randevu sitesi http://localhost:${PORT} adresinde çalışıyor`
  );
});