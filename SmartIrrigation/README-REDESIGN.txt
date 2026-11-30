SMARTIRRIGATION REDESIGN - 4 HALAMAN

Isi:
- Overview: tiga kartu sensor, grafik kelembapan tanah, tombol pompa bulat, status perangkat.
- Monitoring: grafik kelembapan tanah, suhu udara, kelembapan udara.
- Kontrol Pompa: tombol power bulat besar, status, dan log ACK.
- Perangkat: status ESP32, TCP Gateway, WebSocket, dan alamat IP.

Integrasi:
- WebSocket memakai ws://<hostname>:8080
- Perintah pompa tetap: {type:"command", to:"esp32-01", cmd:"PUMP_ON"|"PUMP_OFF", requestId}
- Pembacaan sensor tetap memakai properti soil, temp, hum, pump dari pesan type sensor.
- Gateway.js dan firmware ESP32 tidak diubah.
- Grafik digambar dengan Canvas lokal di app.js, tanpa CDN dan tanpa Chart.js.
- Bootstrap Icons dipertahankan dari CSS lokal (font tertanam data URI); tidak perlu internet.

CARA MEMASANG:
1. Cadangkan folder gateway/public project lama.
2. Ganti folder gateway/public dengan folder gateway/public dari paket ini.
3. Jangan ganti gateway.js, package.json, package-lock.json, node_modules, atau folder esp32.
4. Dari folder gateway jalankan: npm start
5. Buka http://localhost:8080 di laptop, atau http://192.168.20.10:8080 dari perangkat lain.
6. Pastikan browser membuka lewat server, bukan file index.html langsung.

Catatan:
- Grafik hanya menggambar data sensor yang diterima selama sesi berjalan / riwayat yang dikirim Gateway.
- IP ESP32 di panel Perangkat ditampilkan sebagai 192.168.10.50 sesuai konfigurasi proyek saat ini.
- Status pompa berubah berdasarkan data sensor/ACK ESP32. Tombol dinonaktifkan jika Gateway atau ESP32 offline.

PATCH: Perbaikan badge status agar label tidak bertumpuk/terduplikasi.
