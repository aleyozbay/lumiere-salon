# Lumière Salon — Kuaför Randevu Sitesi

HTML, CSS, JavaScript ile hazırlanmış modern bir kuaför randevu web sitesi. Veriler SQLite veritabanında saklanır.

## Özellikler

- Görsel açıdan zengin ana site (galeri, hizmet fotoğrafları)
- Ayrı **üye paneli** (kayıt, giriş, randevu alma, iptal)
- Ayrı **admin paneli** (dashboard, randevu yönetimi, üye listesi)
- SQLite veritabanı
- Responsive tasarım

## Kurulum

```bash
cd /Users/aleynaozbay/Desktop/kuafor
python3 server.py
```

## Sayfalar

| URL | Açıklama |
|-----|----------|
| http://localhost:3000 | Ana site |
| http://localhost:3000/uye.html | Üye paneli |
| http://localhost:3000/admin.html | Admin paneli |

## Demo Hesaplar

**Admin:** admin@lumieresalon.com / admin123

**Üye:** Kayıt formundan yeni hesap oluşturun.

## Proje Yapısı

```
web/
├── server.py
├── public/
│   ├── index.html       # Ana site
│   ├── uye.html         # Üye paneli
│   ├── admin.html       # Admin paneli
│   ├── images/          # Salon görselleri
│   ├── css/
│   └── js/
└── kuafor.db            # Otomatik oluşur
```
