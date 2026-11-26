
// ============================================================
// gateway.js — SmartIrrigation Gateway
// Gabungan Jobsheet 2 + Protokol JSON SmartIrrigation
//
// TCP       : port 3000 (ESP32)
// HTTP/WS   : port 8080 (Dashboard)
// ============================================================

const net = require("net");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer, WebSocket } = require("ws");

const TCP_PORT = 3000;
const HTTP_PORT = 8080;
const DEVICE_TIMEOUT = 15000;

const tcpClients = new Map();
const webClients = new Set();
const devices = {};
const history = [];

let tcpCounter = 0;

// ============================================================
// UTILITAS
// ============================================================

function broadcastWeb(data) {
    const message = JSON.stringify(data);

    for (const ws of webClients) {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(message);
        }
    }
}

function sendWeb(ws, data) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    }
}

function sendToTcp(deviceId, data) {
    let sent = false;

    for (const client of tcpClients.values()) {
        if (client.name === deviceId && !client.socket.destroyed) {
            client.socket.write(JSON.stringify(data) + "\n");
            sent = true;
        }
    }

    return sent;
}

function isDeviceOnline(deviceId) {
    return [...tcpClients.values()].some(
        client => client.name === deviceId
    );
}

// ============================================================
// BAGIAN 1 — TCP SERVER UNTUK ESP32
// ============================================================

const tcpServer = net.createServer((socket) => {
    const id = ++tcpCounter;
    const client = { socket, name: null };

    tcpClients.set(id, client);

    console.log(`[TCP] Client #${id} terhubung`);

    let buffer = "";

    socket.on("data", (data) => {
        buffer += data.toString();

        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
            if (line.trim()) {
                handleTcpMessage(id, line.trim());
            }
        }
    });

    function closeClient() {
        if (!tcpClients.has(id)) return;

        tcpClients.delete(id);

        console.log(
            `[TCP] Client #${id} (${client.name || "belum terdaftar"}) terputus`
        );

        if (client.name && !isDeviceOnline(client.name)) {
            if (devices[client.name]) {
                devices[client.name].online = false;
            }

            broadcastWeb({
                type: "device",
                id: client.name,
                online: false
            });
        }
    }

    socket.on("close", closeClient);
    socket.on("end", closeClient);

    socket.on("error", (err) => {
        console.log("[TCP] Error:", err.message);
        closeClient();
    });
});

// ============================================================
// MEMPROSES PESAN JSON DARI ESP32
// ============================================================

function handleTcpMessage(clientId, raw) {
    const client = tcpClients.get(clientId);
    if (!client) return;

    let data;

    try {
        data = JSON.parse(raw);
    } catch {
        console.log("[TCP] JSON tidak valid:", raw);
        return;
    }

    console.log("\n[TCP] Pesan ESP32:", data);

    // Registrasi ESP32
    if (data.type === "register") {
        if (!data.from) {
            console.log("[TCP] Registrasi ditolak: ID kosong");
            return;
        }

        client.name = data.from;

        devices[data.from] = {
            online: true,
            lastSeen: Date.now(),
            pump: null
        };

        console.log(`[TCP] ESP32 terdaftar: ${data.from}`);

        broadcastWeb({
            type: "device",
            id: data.from,
            online: true
        });

        return;
    }

    // Pesan selain registrasi harus berasal dari perangkat terdaftar
    if (!client.name) {
        console.log("[TCP] Perangkat belum melakukan registrasi");
        return;
    }

    devices[client.name].lastSeen = Date.now();

    // Data sensor
    if (data.type === "sensor") {
        const sensorData = {
            ...data,
            from: client.name,
            timestamp: data.timestamp || new Date().toISOString()
        };

        history.push(sensorData);

        if (history.length > 60) {
            history.shift();
        }

        console.log("[SENSOR] Data diterima:", sensorData);

        broadcastWeb({
            ...sensorData,
            type: "sensor"
        });

        return;
    }

    // Respons perintah pompa
    if (data.type === "ack") {
        if (data.pump !== undefined && devices[client.name]) {
            devices[client.name].pump = data.pump;
        }

        console.log("[ACK] Respons ESP32:", data);
        broadcastWeb(data);
        return;
    }

    // Pesan error ESP32
    if (data.type === "error") {
        console.log("[ESP32 ERROR]", data.message);
        broadcastWeb(data);
    }
}

// ============================================================
// BAGIAN 2 — HTTP SERVER UNTUK DASHBOARD
// ============================================================

const PUBLIC_DIR = path.join(__dirname, "public");

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon"
};

const httpServer = http.createServer((req, res) => {
    let requestedPath;

    try {
        requestedPath = decodeURIComponent(
            new URL(req.url, "http://localhost").pathname
        );
    } catch {
        res.writeHead(400);
        return res.end("Bad Request");
    }

    if (requestedPath === "/") {
        requestedPath = "/index.html";
    }

    const filePath = path.resolve(
        PUBLIC_DIR,
        "." + requestedPath
    );

    if (
        filePath !== PUBLIC_DIR &&
        !filePath.startsWith(PUBLIC_DIR + path.sep)
    ) {
        res.writeHead(403);
        return res.end("Forbidden");
    }

    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404, {
                "Content-Type": "text/plain"
            });
            return res.end("File tidak ditemukan: " + requestedPath);
        }

        const ext = path.extname(filePath).toLowerCase();

        res.writeHead(200, {
            "Content-Type": MIME_TYPES[ext] || "application/octet-stream"
        });

        res.end(content);
    });
});

// ============================================================
// BAGIAN 3 — WEBSOCKET UNTUK DASHBOARD
// ============================================================

const wss = new WebSocketServer({ server: httpServer });

wss.on("connection", (ws) => {
    webClients.add(ws);

    console.log(`[WS] Dashboard terhubung (${webClients.size} browser)`);

    // Kirim kondisi awal ke dashboard
    sendWeb(ws, {
        type: "hello",
        devices,
        history
    });

    ws.on("message", (raw) => {
        handleWebMessage(ws, raw.toString());
    });

    ws.on("close", () => {
        webClients.delete(ws);
        console.log("[WS] Dashboard terputus");
    });

    ws.on("error", (err) => {
        console.log("[WS] Error:", err.message);
    });
});

// ============================================================
// MEMPROSES PERINTAH DARI DASHBOARD
// ============================================================

function handleWebMessage(ws, raw) {
    let data;

    try {
        data = JSON.parse(raw);
    } catch {
        return sendWeb(ws, {
            type: "error",
            message: "JSON tidak valid"
        });
    }

    console.log("\n[WS] Pesan dashboard:", data);

    if (data.type === "ping") {
        return sendWeb(ws, { type: "pong" });
    }

    if (data.type !== "command") return;

    const validCommands = ["PUMP_ON", "PUMP_OFF"];

    if (!validCommands.includes(data.cmd)) {
        return sendWeb(ws, {
            type: "error",
            requestId: data.requestId,
            message: "Perintah pompa tidak dikenal"
        });
    }

    const deviceId = data.to || "esp32-01";

    const command = {
        type: "command",
        from: "web",
        to: deviceId,
        cmd: data.cmd,
        requestId: data.requestId || `pump-${Date.now()}`
    };

    if (!sendToTcp(deviceId, command)) {
        return sendWeb(ws, {
            type: "error",
            requestId: command.requestId,
            message: `Device ${deviceId} sedang offline`
        });
    }

    console.log(`[ROUTE] Perintah ${data.cmd} dikirim ke ${deviceId}`);
}

// ============================================================
// STATUS PERANGKAT OTOMATIS OFFLINE
// ============================================================

setInterval(() => {
    for (const [deviceId, device] of Object.entries(devices)) {
        if (
            device.online &&
            Date.now() - device.lastSeen > DEVICE_TIMEOUT
        ) {
            device.online = false;

            broadcastWeb({
                type: "device",
                id: deviceId,
                online: false
            });

            console.log(`[DEVICE] ${deviceId} dianggap offline`);
        }
    }
}, 5000);

// ============================================================
// MENJALANKAN SERVER
// ============================================================

tcpServer.listen(TCP_PORT, "0.0.0.0", () => {
    console.log(`[TCP] Listening port ${TCP_PORT} (ESP32)`);
});

httpServer.listen(HTTP_PORT, "0.0.0.0", () => {
    console.log(`[HTTP/WS] Dashboard: http://localhost:${HTTP_PORT}`);
});
