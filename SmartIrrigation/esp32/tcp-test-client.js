
const net = require("net");

const client = net.createConnection({
    host: "127.0.0.1",
    port: 3000
}, () => {
    console.log("[ESP32] Terhubung ke Gateway");

    send({
        type: "register",
        from: "esp32-01",
        device: "SmartIrrigation",
        protocol: "1.0"
    });
});

function send(data) {
    client.write(JSON.stringify(data) + "\n");
}

client.on("data", (buffer) => {
    const lines = buffer.toString().split("\n").filter(Boolean);

    for (const line of lines) {
        try {
            const msg = JSON.parse(line);
            console.log("[GATEWAY]", msg);

            if (msg.type === "command") {
                const pump = msg.cmd === "PUMP_ON" ? 1 : 0;

                send({
                    type: "ack",
                    from: "esp32-01",
                    cmd: msg.cmd,
                    requestId: msg.requestId,
                    pump,
                    status: "success"
                });
            }
        } catch (error) {
            console.log("[ERROR]", error.message);
        }
    }
});

client.on("error", (error) => {
    console.log("[ESP32] Error:", error.message);
});

client.on("close", () => {
    console.log("[ESP32] Koneksi terputus");
});

let soil = 58;

setInterval(() => {
    soil += Math.random() * 4 - 2;
    soil = Math.max(20, Math.min(90, soil));

    send({
        type: "sensor",
        from: "esp32-01",
        soil: Number(soil.toFixed(1)),
        temp: 29.5,
        hum: 72,
        waterLevel: "NORMAL",
        pump: 0,
        timestamp: new Date().toISOString()
    });

    console.log("[SENSOR] Soil:", soil.toFixed(1) + "%");
}, 3000);
