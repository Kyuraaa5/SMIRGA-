# SmartIrrigation Node.js Gateway

Gateway ini menjembatani:
- ESP32 -> Node.js melalui TCP JSON, port **3000**
- Browser -> Node.js melalui WebSocket, port **8080**
- Dashboard dilayani oleh HTTP pada port **8080**

## 1. Persiapan
Install Node.js LTS, lalu buka terminal di folder ini:

```bash
npm install
npm start
```

Jika berhasil, terminal menampilkan:
- TCP listening pada port 3000
- Dashboard pada http://localhost:8080

## 2. Pasang dashboard
Salin file dashboard yang sudah ada ke folder `public` dengan struktur:
```text
public/
  index.html
  css/style.css
  js/app.js
```
Pastikan path CSS dan JS pada HTML sesuai struktur tersebut. Buka dashboard melalui
`http://localhost:8080`, bukan `file://` atau Live Server.

## 3. Format TCP JSON
Setiap pesan harus berupa satu JSON per baris dan diakhiri newline `\n`.

Registrasi:
```json
{"type":"register","from":"esp32-01","led":0}
```

Data sensor:
```json
{"type":"sensor","from":"esp32-01","to":"web","soil":48,"temp":29.1,"hum":70.2,"led":0}
```

ACK:
```json
{"type":"ack","from":"esp32-01","to":"web","cmd":"PUMP_ON","pump":1}
```

## 4. WebSocket browser
URL WebSocket:
```js
const ws = new WebSocket(`ws://${location.host}`);
```

Kirim perintah:
```js
ws.send(JSON.stringify({
  type: "command",
  to: "esp32-01",
  cmd: "PUMP_ON"
}));
```

Pesan masuk dari gateway:
- `hello`: daftar device dan history awal
- `sensor`: pembacaan sensor
- `device`: status online/offline
- `ack`: konfirmasi perintah
- `error`: pesan kesalahan

## 5. Endpoint pemeriksaan
Buka `http://localhost:8080/health` untuk melihat status gateway, browser, dan device.

## Catatan penting
- TCP menggunakan delimiter newline `\n`; jangan mengirim JSON beruntun tanpa pemisah.
- Port 3000 dan 8080 perlu diizinkan pada Windows Firewall untuk jaringan Private.
- Untuk akses dari HP, gunakan `http://IP-LAPTOP:8080` dan pastikan HP serta laptop berada di Wi-Fi yang sama.
- Gateway ini adalah kerangka integrasi. File dashboard perlu disalin ke `public` dan JavaScript dashboard perlu ditambahkan handler WebSocket agar data aktual mengubah UI.
- Nama field sensor yang didukung: `soil` atau `moisture`, `temp` atau `temperature`, `hum` atau `humidity`.
