// SQLite veritabanı işlemleri için gerekli kütüphaneler
const Database = require('better-sqlite3');
const path = require('path');

// kuafor.db veritabanına bağlanılır (yoksa oluşturulur)
const db = new Database(path.join(__dirname, 'kuafor.db'));

// Veritabanı tablolarını oluştur
db.exec(`
  -- Hizmetlerin tutulduğu tablo
  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    duration INTEGER NOT NULL,
    price REAL NOT NULL,
    icon TEXT DEFAULT '✂️'
  );

  -- Müşteri randevularının tutulduğu tablo
  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT,
    
    -- Alınacak hizmetin ID'si
    service_id INTEGER NOT NULL,
    
    appointment_date TEXT NOT NULL,
    appointment_time TEXT NOT NULL,
    notes TEXT,
    
    -- Randevu durumu (pending, approved, cancelled vb.)
    status TEXT DEFAULT 'pending',
    
    -- Oluşturulma tarihi
    created_at TEXT DEFAULT (datetime('now')),
    
    -- Hizmet tablosu ile ilişki
    FOREIGN KEY (service_id) REFERENCES services(id)
  );
`);

// Hizmet tablosunda kaç kayıt olduğunu kontrol et
const serviceCount = db.prepare(
  'SELECT COUNT(*) as count FROM services'
).get();

// Eğer hizmet tablosu boşsa başlangıç verilerini ekle
if (serviceCount.count === 0) {

  // Hizmet ekleme sorgusu
  const insert = db.prepare(
    'INSERT INTO services (name, description, duration, price, icon) VALUES (?, ?, ?, ?, ?)'
  );

  // Kuaför hizmetleri listesi
  const services = [
    ['Kadın Saç Kesimi', 'Yüz şeklinize uygun modern ve klasik kesim modelleri', 45, 350, '💇‍♀️'],
    ['Erkek Saç Kesimi', 'Profesyonel erkek saç kesimi ve şekillendirme', 30, 200, '💇‍♂️'],
    ['Saç Boyama', 'Kaliteli boyalarla doğal ve canlı renkler', 120, 800, '🎨'],
    ['Fön & Şekillendirme', 'Özel günler için profesyonel fön ve styling', 60, 400, '✨'],
    ['Keratin Bakım', 'Yıpranmış saçlara derin nem ve onarım', 90, 1200, '💆‍♀️'],
    ['Manikür & Pedikür', 'El ve ayak bakımı, oje uygulaması', 75, 450, '💅'],
    ['Saç Maskesi', 'Besleyici ve onarıcı saç maskesi uygulaması', 45, 300, '🌿'],
    ['Gelin Saçı', 'Düğün ve özel günler için saç tasarımı', 120, 1500, '👰']
  ];

  // Tüm hizmetleri tek transaction içinde ekle
  const insertMany = db.transaction((items) => {
    for (const item of items) {
      insert.run(...item);
    }
  });

  // Hizmetleri veritabanına kaydet
  insertMany(services);
}

// Veritabanı nesnesini diğer dosyalarda kullanılmak üzere dışa aktar
module.exports = db;