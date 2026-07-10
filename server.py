#!/usr/bin/env python3
"""Kuaför randevu sitesi — Python API sunucusu."""

import hashlib
import json
import os
import secrets
import sqlite3
from datetime import datetime, timedelta
from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

# --- Yapılandırma ve Çevresel Değişkenler ---
PORT = int(os.environ.get('PORT', 3000))  # Sunucunun çalışacağı port (varsayılan: 3000)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))  # Projenin ana dizini
PUBLIC_DIR = os.path.join(BASE_DIR, 'public')  # Statik dosyaların (HTML, CSS, JS) bulunduğu dizin
DB_PATH = os.path.join(BASE_DIR, 'kuafor.db')  # SQLite veritabanı dosya yolu
WORK_HOURS = {'start': 9, 'end': 19}  # Salonun çalışma saatleri (09:00 - 19:00)

# Varsayılan hizmet görsellerinin yolları
SERVICE_IMAGES = {
    'Kadın Saç Kesimi': '/images/service-women-cut.jpg',
    'Erkek Saç Kesimi': '/images/service-men-cut.jpg',
    'Saç Boyama': '/images/service-color.jpg',
    'Fön & Şekillendirme': '/images/service-blowdry.jpg',
    'Keratin Bakım': '/images/service-keratin.jpg',
    'Manikür & Pedikür': '/images/service-manicure.jpg',
    'Saç Maskesi': '/images/service-mask.jpg',
    'Gelin Saçı': '/images/service-bridal.jpg',
}


def hash_password(password):
    """Kullanıcı şifrelerini güvenli hale getirmek için SHA-256 ile tuzlayarak (salt) şifreler."""
    salt = 'lumieresalon2026'
    return hashlib.sha256(f'{salt}{password}'.encode()).hexdigest()


def get_db():
    """SQLite veritabanı bağlantısı oluşturur ve satırlara isimle erişim (Row) özelliğini açar."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def row_to_dict(row):
    """Veritabanından gelen nesneleri JSON olarak gönderebilmek için Python sözlüğüne (dict) çevirir."""
    return dict(row) if row else None


def init_db():
    """Veritabanı tablolarını oluşturur, eksik sütunları günceller ve başlangıç verilerini yükler."""
    conn = get_db()
    # Tablolar yoksa oluşturuluyor (Kullanıcılar, Oturumlar, Hizmetler, Randevular)
    conn.executescript('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            phone TEXT,
            password_hash TEXT NOT NULL,
            role TEXT DEFAULT 'member',
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            expires_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS services (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT,
            duration INTEGER NOT NULL,
            price REAL NOT NULL,
            icon TEXT DEFAULT '✂️',
            image_url TEXT
        );

        CREATE TABLE IF NOT EXISTS appointments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            customer_name TEXT NOT NULL,
            customer_phone TEXT NOT NULL,
            customer_email TEXT,
            service_id INTEGER NOT NULL,
            appointment_date TEXT NOT NULL,
            appointment_time TEXT NOT NULL,
            notes TEXT,
            status TEXT DEFAULT 'pending',
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (service_id) REFERENCES services(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        );
    ''')

    # Veritabanı şemasında eski sürümlerden kalan eksik sütunlar varsa (Migration) geriye dönük ekleme yapar
    for col, sql in [
        ('user_id', 'ALTER TABLE appointments ADD COLUMN user_id INTEGER'),
        ('image_url', 'ALTER TABLE services ADD COLUMN image_url TEXT'),
    ]:
        try:
            conn.execute(f'SELECT {col} FROM {"appointments" if col == "user_id" else "services"} LIMIT 1')
        except sqlite3.OperationalError:
            try:
                conn.execute(sql)
                conn.commit()
            except sqlite3.OperationalError:
                pass

    # Eğer hizmetler tablosu boşsa, varsayılan salon hizmetlerini veritabanına ekler
    count = conn.execute('SELECT COUNT(*) FROM services').fetchone()[0]
    if count == 0:
        services = [
            ('Kadın Saç Kesimi', 'Yüz şeklinize uygun modern ve klasik kesim modelleri', 45, 350, '💇‍♀️', SERVICE_IMAGES['Kadın Saç Kesimi']),
            ('Erkek Saç Kesimi', 'Profesyonel erkek saç kesimi ve şekillendirme', 30, 200, '💇‍♂️', SERVICE_IMAGES['Erkek Saç Kesimi']),
            ('Saç Boyama', 'Kaliteli boyalarla doğal ve canlı renkler', 120, 800, '🎨', SERVICE_IMAGES['Saç Boyama']),
            ('Fön & Şekillendirme', 'Özel günler için profesyonel fön ve styling', 60, 400, '✨', SERVICE_IMAGES['Fön & Şekillendirme']),
            ('Keratin Bakım', 'Yıpranmış saçlara derin nem ve onarım', 90, 1200, '💆‍♀️', SERVICE_IMAGES['Keratin Bakım']),
            ('Manikür & Pedikür', 'El ve ayak bakımı, oje uygulaması', 75, 450, '💅', SERVICE_IMAGES['Manikür & Pedikür']),
            ('Saç Maskesi', 'Besleyici ve onarıcı saç maskesi uygulaması', 45, 300, '🌿', SERVICE_IMAGES['Saç Maskesi']),
            ('Gelin Saçı', 'Düğün ve özel günler için saç tasarımı', 120, 1500, '👰', SERVICE_IMAGES['Gelin Saçı']),
        ]
        conn.executemany(
            'INSERT INTO services (name, description, duration, price, icon, image_url) VALUES (?, ?, ?, ?, ?, ?)',
            services
        )
        conn.commit()
    else:
        # Mevcut hizmetlerin görsel yolları boş kalmışsa onları günceller
        for name, url in SERVICE_IMAGES.items():
            conn.execute('UPDATE services SET image_url = ? WHERE name = ? AND (image_url IS NULL OR image_url = "")', (url, name))
        conn.commit()

    # Sistemde hiç yönetici (admin) yoksa varsayılan admin hesabını tanımlar
    admin = conn.execute("SELECT id FROM users WHERE email = 'admin@lumieresalon.com'").fetchone()
    if not admin:
        conn.execute(
            'INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
            ('Salon Yöneticisi', 'admin@lumieresalon.com', '02165550000', hash_password('admin123'), 'admin')
        )
        conn.commit()

    conn.close()


def get_token_from_headers(handler):
    """HTTP istek başlıklarından (Headers) yetkilendirme token'ını (Bearer veya Custom) ayıklar."""
    auth = handler.headers.get('Authorization', '')
    if auth.startswith('Bearer '):
        return auth[7:]
    return handler.headers.get('X-Auth-Token')


def get_user_from_token(token):
    """Token bilgisine karşılık gelen geçerli ve süresi dolmamış bir kullanıcı olup olmadığını kontrol eder."""
    if not token:
        return None
    conn = get_db()
    row = conn.execute('''
        SELECT u.* FROM users u
        JOIN sessions s ON s.user_id = u.id
        WHERE s.token = ? AND s.expires_at > datetime('now')
    ''', (token,)).fetchone()
    conn.close()
    return row_to_dict(row)


def require_auth(handler, role=None):
    """İsteği atan kullanıcının oturum açıp açmadığını ve rolünün (admin/member) yetkili olup olmadığını doğrular."""
    token = get_token_from_headers(handler)
    user = get_user_from_token(token)
    if not user:
        return None, 401  # Oturum açılmamışsa Yetkisiz (401) hatası döndürür
    if role and user['role'] != role:
        return None, 403  # Rol eşleşmiyorsa Yasaklı Giriş (403) hatası döndürür
    return user, None


class SalonHandler(SimpleHTTPRequestHandler):
    """API isteklerini ve statik web sayfalarını işleyen ana sunucu yönlendiricisi."""
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def end_headers(self):
        """CORS (Farklı Origin Girişleri) izinlerini ayarlayarak tarayıcı engellemelerini önler."""
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Auth-Token')
        super().end_headers()

    def do_OPTIONS(self):
        """Preflight (ön kontrol) isteklerine başarılı yanıt (204) döner."""
        self.send_response(204)
        self.end_headers()

    def read_json(self):
        """Gelen HTTP istek gövdesindeki (body) JSON verisini okur ve Python sözlüğüne çevirir."""
        length = int(self.headers.get('Content-Length', 0))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode('utf-8'))

    def do_GET(self):
        """Gelen GET isteklerini yakalar ve ilgili API fonksiyonuna veya statik dosyaya yönlendirir."""
        parsed = urlparse(self.path)
        path = parsed.path.rstrip('/')

        # Sabit API rotaları eşleştirmesi
        routes = {
            '/api/services': self.handle_get_services,
            '/api/auth/me': self.handle_auth_me,
            '/api/member/appointments': self.handle_member_appointments,
            '/api/admin/stats': self.handle_admin_stats,
            '/api/admin/appointments': self.handle_admin_appointments,
            '/api/admin/users': self.handle_admin_users,
            '/api/admin/services': self.handle_get_services,
        }

        # Dinamik parametre alan rota (Boş randevu saatlerini listeleme)
        if path == '/api/available-slots':
            return self.handle_get_slots(parse_qs(parsed.query))

        if path in routes:
            return routes[path]()

        # Eğer API rotası değilse public klasöründeki HTML/CSS/JS dosyalarını sunar
        super().do_GET()

    def do_POST(self):
        """Gelen POST (Veri ekleme / İşlem tetikleme) isteklerini yönlendirir."""
        path = urlparse(self.path).path.rstrip('/')

        # URL sonundaki ID'ye göre hizmet güncelleme kontrolü
        if path.startswith('/api/admin/services/'):
            service_id = path.rsplit('/', 1)[-1]
            if service_id.isdigit():
                return self.handle_admin_update_service(service_id)

        routes = {
            '/api/auth/register': self.handle_register,
            '/api/auth/login': self.handle_login,
            '/api/auth/logout': self.handle_logout,
            '/api/member/appointments': self.handle_create_member_appointment,
            '/api/admin/services': self.handle_admin_create_service,
        }
        if path in routes:
            return routes[path]()
        self.send_error(404)

    def do_PATCH(self):
        """Gelen PATCH (Kısmi güncelleme / İptal etme) isteklerini yönlendirir."""
        path = urlparse(self.path).path.rstrip('/')

        # Yönetici: Randevu durumunu güncelleme (Onaylama/İptal)
        if path.startswith('/api/admin/appointments/'):
            appt_id = path.split('/')[-1]
            return self.handle_admin_update_appointment(appt_id)

        # Yönetici: Hizmet detaylarını güncelleme
        if path.startswith('/api/admin/services/'):
            service_id = path.split('/')[-1]
            return self.handle_admin_update_service(service_id)

        # Üye: Kendi randevusunu iptal etme
        if path.startswith('/api/member/appointments/') and path.endswith('/cancel'):
            appt_id = path.split('/')[-2]
            return self.handle_member_cancel_appointment(appt_id)

        self.send_error(404)

    def send_json(self, data, status=200):
        """İstemciye (Frontend) JSON formatında standart HTTP yanıtı gönderir."""
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', len(body))
        self.end_headers()
        self.wfile.write(body)

    def handle_get_services(self):
        """Tüm hizmetleri fiyata göre artan sırada veritabanından çekip listeler."""
        conn = get_db()
        rows = conn.execute('SELECT * FROM services ORDER BY price ASC').fetchall()
        conn.close()
        self.send_json([row_to_dict(r) for r in rows])

    def handle_get_slots(self, query):
        """Belirli bir tarih ve hizmet için kuaförün boş olan randevu saatlerini hesaplar."""
        date = query.get('date', [''])[0]
        service_id = query.get('serviceId', [''])[0]

        if not date or not service_id:
            return self.send_json({'error': 'Tarih ve hizmet seçimi gerekli'}, 400)

        conn = get_db()
        service = conn.execute('SELECT duration FROM services WHERE id = ?', (service_id,)).fetchone()
        if not service:
            conn.close()
            return self.send_json({'error': 'Hizmet bulunamadı'}, 404)

        # İptal edilmemiş ve o tarihte rezerve edilmiş saatleri getirir
        booked = [
            r['appointment_time']
            for r in conn.execute(
                'SELECT appointment_time FROM appointments WHERE appointment_date = ? AND status != ?',
                (date, 'cancelled')
            ).fetchall()
        ]
        conn.close()

        # Çalışma saatleri arasında 30'ar dakikalık dilimler halinde boş slotları üretir
        duration = service['duration']
        slots = []
        for hour in range(WORK_HOURS['start'], WORK_HOURS['end']):
            for minute in (0, 30):
                time_str = f'{hour:02d}:{minute:02d}'
                end_minutes = hour * 60 + minute + duration
                # Hizmet süresi kapanış saatini geçmiyorsa ve saat dolu değilse listeye ekler
                if end_minutes <= WORK_HOURS['end'] * 60 and time_str not in booked:
                    slots.append(time_str)

        self.send_json(slots)

    def handle_register(self):
        """Yeni üye kaydı oluşturur ve otomatik olarak oturum açıp token üretir."""
        body = self.read_json()
        name = body.get('name', '').strip()
        email = body.get('email', '').strip().lower()
        phone = body.get('phone', '').strip()
        password = body.get('password', '')

        if not all([name, email, phone, password]) or len(password) < 6:
            return self.send_json({'error': 'Tüm alanları doldurun (şifre en az 6 karakter)'}, 400)

        conn = get_db()
        existing = conn.execute('SELECT id FROM users WHERE email = ?', (email,)).fetchone()
        if existing:
            conn.close()
            return self.send_json({'error': 'Bu e-posta zaten kayıtlı'}, 409)

        # Yeni kullanıcıyı kaydet
        cursor = conn.execute(
            'INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
            (name, email, phone, hash_password(password), 'member')
        )
        user_id = cursor.lastrowid
        
        # 7 gün geçerli güvenli bir oturum token'ı oluştur
        token = secrets.token_hex(32)
        expires = (datetime.utcnow() + timedelta(days=7)).isoformat()
        conn.execute('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', (token, user_id, expires))
        conn.commit()
        
        user = conn.execute('SELECT id, name, email, phone, role FROM users WHERE id = ?', (user_id,)).fetchone()
        conn.close()

        self.send_json({'message': 'Kayıt başarılı!', 'token': token, 'user': row_to_dict(user)}, 201)

    def handle_login(self):
        """Kullanıcı girişini doğrular ve başarılı ise yeni bir oturum token'ı döner."""
        body = self.read_json()
        email = body.get('email', '').strip().lower()
        password = body.get('password', '')

        conn = get_db()
        user = conn.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()
        if not user or user['password_hash'] != hash_password(password):
            conn.close()
            return self.send_json({'error': 'E-posta veya şifre hatalı'}, 401)

        # Giriş başarılı; oturum token'ı oluştur
        token = secrets.token_hex(32)
        expires = (datetime.utcnow() + timedelta(days=7)).isoformat()
        conn.execute('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', (token, user['id'], expires))
        conn.commit()
        conn.close()

        # Şifre hash bilgisini hariç tutarak kullanıcı verilerini istemciye gönderir
        safe_user = {k: user[k] for k in ('id', 'name', 'email', 'phone', 'role')}
        self.send_json({'message': 'Giriş başarılı', 'token': token, 'user': safe_user})

    def handle_logout(self):
        """Aktif oturum token'ını veritabanından silerek çıkış işlemini gerçekleştirir."""
        token = get_token_from_headers(self)
        if token:
            conn = get_db()
            conn.execute('DELETE FROM sessions WHERE token = ?', (token,))
            conn.commit()
            conn.close()
        self.send_json({'message': 'Çıkış yapıldı'})

    def handle_auth_me(self):
        """O an istek atan kullanıcının token geçerliliğini kontrol edip profil bilgilerini döner."""
        user, err = require_auth(self)
        if err:
            return self.send_json({'error': 'Oturum gerekli'}, err)
        safe = {k: user[k] for k in ('id', 'name', 'email', 'phone', 'role')}
        self.send_json({'user': safe})

    def handle_member_appointments(self):
        """Giriş yapmış olan üyenin geçmiş ve gelecek tüm randevularını listeler."""
        user, err = require_auth(self, 'member')
        if err:
            return self.send_json({'error': 'Üye girişi gerekli'}, err)

        conn = get_db()
        rows = conn.execute('''
            SELECT a.*, s.name as service_name, s.price, s.duration, s.image_url
            FROM appointments a JOIN services s ON a.service_id = s.id
            WHERE a.user_id = ?
            ORDER BY a.appointment_date DESC, a.appointment_time DESC
        ''', (user['id'],)).fetchall()
        conn.close()
        self.send_json([row_to_dict(r) for r in rows])

    def handle_create_member_appointment(self):
        """Üye adına yeni bir randevu oluşturur (Çakışma kontrolü içerir)."""
        user, err = require_auth(self, 'member')
        if err:
            return self.send_json({'error': 'Randevu almak için giriş yapın'}, err)

        body = self.read_json()
        service_id = body.get('serviceId')
        date = body.get('appointmentDate')
        time = body.get('appointmentTime')
        notes = body.get('notes', '').strip()

        if not all([service_id, date, time]):
            return self.send_json({'error': 'Hizmet, tarih ve saat gerekli'}, 400)

        conn = get_db()
        service = conn.execute('SELECT * FROM services WHERE id = ?', (service_id,)).fetchone()
        if not service:
            conn.close()
            return self.send_json({'error': 'Hizmet bulunamadı'}, 404)

        # Aynı gün ve saatte başka bir aktif randevu var mı kontrolü
        existing = conn.execute(
            'SELECT id FROM appointments WHERE appointment_date = ? AND appointment_time = ? AND status != ?',
            (date, time, 'cancelled')
        ).fetchone()
        if existing:
            conn.close()
            return self.send_json({'error': 'Bu saat dolu, lütfen başka bir saat seçin'}, 409)

        # Randevuyu kaydet
        cursor = conn.execute('''
            INSERT INTO appointments (user_id, customer_name, customer_phone, customer_email, service_id, appointment_date, appointment_time, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ''', (user['id'], user['name'], user['phone'], user['email'], service_id, date, time, notes))
        conn.commit()

        appointment = conn.execute('''
            SELECT a.*, s.name as service_name, s.price, s.duration
            FROM appointments a JOIN services s ON a.service_id = s.id WHERE a.id = ?
        ''', (cursor.lastrowid,)).fetchone()
        conn.close()

        self.send_json({'message': 'Randevunuz başarıyla oluşturuldu!', 'appointment': row_to_dict(appointment)}, 201)

    def handle_member_cancel_appointment(self, appt_id):
        """Üyenin kendi randevusunu iptal etmesini sağlar."""
        user, err = require_auth(self, 'member')
        if err:
            return self.send_json({'error': 'Üye girişi gerekli'}, err)

        conn = get_db()
        appt = conn.execute('SELECT * FROM appointments WHERE id = ? AND user_id = ?', (appt_id, user['id'])).fetchone()
        if not appt:
            conn.close()
            return self.send_json({'error': 'Randevu bulunamadı'}, 404)

        if appt['status'] == 'cancelled':
            conn.close()
            return self.send_json({'error': 'Randevu zaten iptal edilmiş'}, 400)

        # Durumu iptal edildi olarak güncelle
        conn.execute("UPDATE appointments SET status = 'cancelled' WHERE id = ?", (appt_id,))
        conn.commit()
        conn.close()
        self.send_json({'message': 'Randevunuz iptal edildi'})

    def handle_admin_stats(self):
        """Yönetici paneli için toplam, bekleyen, onaylanan randevular ve üye sayı istatistiklerini hesaplar."""
        user, err = require_auth(self, 'admin')
        if err:
            return self.send_json({'error': 'Admin girişi gerekli'}, err)

        conn = get_db()
        stats = {
            'totalAppointments': conn.execute('SELECT COUNT(*) FROM appointments').fetchone()[0],
            'pendingAppointments': conn.execute("SELECT COUNT(*) FROM appointments WHERE status = 'pending'").fetchone()[0],
            'confirmedAppointments': conn.execute("SELECT COUNT(*) FROM appointments WHERE status = 'confirmed'").fetchone()[0],
            'totalMembers': conn.execute("SELECT COUNT(*) FROM users WHERE role = 'member'").fetchone()[0],
            'todayAppointments': conn.execute(
                "SELECT COUNT(*) FROM appointments WHERE appointment_date = date('now') AND status != 'cancelled'"
            ).fetchone()[0],
        }
        conn.close()
        self.send_json(stats)

    def handle_admin_appointments(self):
        """Yöneticinin tüm üyelerin randevularını toplu olarak görebilmesini sağlar."""
        user, err = require_auth(self, 'admin')
        if err:
            return self.send_json({'error': 'Admin girişi gerekli'}, err)

        conn = get_db()
        rows = conn.execute('''
            SELECT a.*, s.name as service_name, s.price, s.duration, u.email as member_email
            FROM appointments a
            JOIN services s ON a.service_id = s.id
            LEFT JOIN users u ON a.user_id = u.id
            ORDER BY a.appointment_date DESC, a.appointment_time DESC
        ''').fetchall()
        conn.close()
        self.send_json([row_to_dict(r) for r in rows])

    def handle_admin_users(self):
        """Yöneticinin sisteme kayıtlı tüm 'member' (üye) kullanıcıları listelemesini sağlar."""
        user, err = require_auth(self, 'admin')
        if err:
            return self.send_json({'error': 'Admin girişi gerekli'}, err)

        conn = get_db()
        rows = conn.execute(
            "SELECT id, name, email, phone, created_at FROM users WHERE role = 'member' ORDER BY created_at DESC"
        ).fetchall()
        conn.close()
        self.send_json([row_to_dict(r) for r in rows])

    def handle_admin_update_appointment(self, appt_id):
        """Yöneticinin bir randevuyu onaylamasını (confirmed) veya iptal etmesini (cancelled) sağlar."""
        user, err = require_auth(self, 'admin')
        if err:
            return self.send_json({'error': 'Admin girişi gerekli'}, err)

        body = self.read_json()
        status = body.get('status')
        if status not in ('pending', 'confirmed', 'cancelled'):
            return self.send_json({'error': 'Geçersiz durum'}, 400)

        conn = get_db()
        appt = conn.execute('SELECT id FROM appointments WHERE id = ?', (appt_id,)).fetchone()
        if not appt:
            conn.close()
            return self.send_json({'error': 'Randevu bulunamadı'}, 404)

        conn.execute('UPDATE appointments SET status = ? WHERE id = ?', (status, appt_id))
        conn.commit()
        updated = conn.execute('''
            SELECT a.*, s.name as service_name FROM appointments a
            JOIN services s ON a.service_id = s.id WHERE a.id = ?
        ''', (appt_id,)).fetchone()
        conn.close()
        self.send_json({'message': 'Randevu güncellendi', 'appointment': row_to_dict(updated)})

    def handle_admin_create_service(self):
        """Yöneticinin sisteme yeni bir kuaför hizmeti (Örn: Saç sakal yıkama vb.) eklemesini sağlar."""
        user, err = require_auth(self, 'admin')
        if err:
            return self.send_json({'error': 'Admin girişi gerekli'}, err)

        body = self.read_json()
        name = body.get('name', '').strip()
        description = body.get('description', '').strip()
        duration = body.get('duration')
        price = body.get('price')
        icon = body.get('icon', '✂️').strip() or '✂️'
        image_url = body.get('imageUrl', '/images/salon-interior.jpg').strip() or '/images/salon-interior.jpg'

        if not name or not description or not duration or price is None:
            return self.send_json({'error': 'Hizmet adı, açıklama, süre ve fiyat gerekli'}, 400)

        try:
            duration = int(duration)
            price = float(price)
        except (TypeError, ValueError):
            return self.send_json({'error': 'Süre ve fiyat sayı olmalı'}, 400)

        if duration <= 0 or price < 0:
            return self.send_json({'error': 'Geçersiz süre veya fiyat'}, 400)

        conn = get_db()
        cursor = conn.execute(
            'INSERT INTO services (name, description, duration, price, icon, image_url) VALUES (?, ?, ?, ?, ?, ?)',
            (name, description, duration, price, icon, image_url)
        )
        conn.commit()
        service = conn.execute('SELECT * FROM services WHERE id = ?', (cursor.lastrowid,)).fetchone()
        conn.close()

        self.send_json({'message': 'Hizmet eklendi', 'service': row_to_dict(service)}, 201)

    def handle_admin_update_service(self, service_id):
        """Yöneticinin mevcut bir hizmetin adını, fiyatını, süresini veya ikonunu güncellemesini sağlar."""
        user, err = require_auth(self, 'admin')
        if err:
            return self.send_json({'error': 'Admin girişi gerekli'}, err)

        body = self.read_json()
        conn = get_db()
        service = conn.execute('SELECT * FROM services WHERE id = ?', (service_id,)).fetchone()
        if not service:
            conn.close()
            return self.send_json({'error': 'Hizmet bulunamadı'}, 404)

        # Gelen verileri oku, eğer boş bırakılmışsa eski değerlerini koru
        name = body.get('name', service['name']).strip()
        description = body.get('description', service['description']).strip()
        icon = body.get('icon', service['icon']).strip() or '✂️'
        duration = body.get('duration', service['duration'])
        price = body.get('price', service['price'])

        try:
            duration = int(duration)
            price = float(price)
        except (TypeError, ValueError):
            conn.close()
            return self.send_json({'error': 'Süre ve fiyat sayı olmalı'}, 400)

        if not name or not description or duration <= 0 or price < 0:
            conn.close()
            return self.send_json({'error': 'Geçersiz hizmet bilgileri'}, 400)

        conn.execute(
            'UPDATE services SET name = ?, description = ?, duration = ?, price = ?, icon = ? WHERE id = ?',
            (name, description, duration, price, icon, service_id)
        )
        conn.commit()
        updated = conn.execute('SELECT * FROM services WHERE id = ?', (service_id,)).fetchone()
        conn.close()

        self.send_json({'message': 'Hizmet güncellendi', 'service': row_to_dict(updated)})


# --- Uygulamanın Başlatılması ---
if __name__ == '__main__':
    init_db()  # Veritabanını hazırla
    server = HTTPServer(('', PORT), SalonHandler)  # Sunucuyu yapılandır
    # Konsola bilgilendirme mesajlarını yazdır
    print(f'✨ Kuaför randevu sitesi http://localhost:{PORT} adresinde çalışıyor')
    print(f'   Admin: admin@lumieresalon.com / admin123')
    print(f'   Admin giriş: http://localhost:{PORT}/admin.html')
    print(f'   Admin panel: http://localhost:{PORT}/admin-panel.html')
    print(f'   Üye giriş: http://localhost:{PORT}/uye.html')
    print(f'   Üye panel: http://localhost:{PORT}/uye-panel.html')
    print('   Durdurmak için Ctrl+C')
    server.serve_forever()  # Sunucuyu sürekli dinleme modunda başlat