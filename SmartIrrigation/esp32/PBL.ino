#include <WiFi.h>
#include <WiFiClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <math.h>

// =====================================
// 1. WIFI DAN IP ADDRESS
// =====================================

const char* WIFI_SSID = "ESP32-Net";
const char* WIFI_PASSWORD = "PASSWORD_WIFI";

// IP statis ESP32
IPAddress local_IP(192, 168, 10, 50);
IPAddress gateway_IP(192, 168, 10, 1);
IPAddress subnet(255, 255, 255, 0);
IPAddress primaryDNS(8, 8, 8, 8);

// IP laptop yang menjalankan Node.js
// Ganti sesuai IPv4 laptop sebenarnya
const char* GATEWAY_IP = "192.168.10.2";

const uint16_t GATEWAY_PORT = 3000;
const char* DEVICE_ID = "esp32-01";

// =====================================
// 2. KONFIGURASI PIN
// =====================================

#define DHTPIN 17
#define DHTTYPE DHT22

#define SOIL_PIN 34
#define PUMP_PIN 26

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

// =====================================
// 3. KALIBRASI SENSOR
// =====================================

const int SOIL_DRY = 3000;
const int SOIL_WET = 1200;

#define PUMP_ON HIGH
#define PUMP_OFF LOW

// =====================================
// 4. OBJEK
// =====================================

DHT dht(DHTPIN, DHTTYPE);

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  OLED_RESET
);

WiFiClient gateway;

bool oledReady = false;
bool pumpState = false;

int soilPercent = 0;

float temperature = NAN;
float humidity = NAN;

bool dhtValid = false;

unsigned long lastSensorRead = 0;
unsigned long lastWiFiAttempt = 0;
unsigned long lastGatewayAttempt = 0;

const unsigned long SENSOR_INTERVAL = 3000;
const unsigned long RECONNECT_INTERVAL = 3000;

// =====================================
// 5. KONTROL POMPA
// =====================================

void setPump(bool state) {
  pumpState = state;

  digitalWrite(
    PUMP_PIN,
    pumpState ? PUMP_ON : PUMP_OFF
  );

  Serial.print("Status pompa: ");
  Serial.println(pumpState ? "MENYALA" : "MATI");
}

// =====================================
// 6. KIRIM JSON
// =====================================

void sendJSON(JsonDocument &doc) {
  if (!gateway.connected()) return;

  serializeJson(doc, gateway);
  gateway.println();
}

// =====================================
// 7. REGISTRASI ESP32
// =====================================

void registerDevice() {
  StaticJsonDocument<200> doc;

  doc["type"] = "register";
  doc["from"] = DEVICE_ID;
  doc["device"] = "SmartIrrigation";
  doc["protocol"] = "1.0";

  sendJSON(doc);

  Serial.println("Registrasi ESP32 dikirim");
}

// =====================================
// 8. KIRIM DATA SENSOR
// =====================================

void sendSensorData() {
  if (!gateway.connected()) return;

  StaticJsonDocument<300> doc;

  doc["type"] = "sensor";
  doc["from"] = DEVICE_ID;
  doc["soil"] = soilPercent;

  if (dhtValid) {
    doc["temp"] = temperature;
    doc["hum"] = humidity;
  } else {
    doc["temp"] = nullptr;
    doc["hum"] = nullptr;
  }

  doc["waterLevel"] = "NOT_INSTALLED";
  doc["pump"] = pumpState ? 1 : 0;
  doc["timestamp"] = millis();

  sendJSON(doc);

  Serial.println("Data sensor dikirim ke Gateway");
}

// =====================================
// 9. MEMBACA PERINTAH DASHBOARD
// =====================================

void handleGatewayMessage(String message) {
  StaticJsonDocument<300> doc;

  DeserializationError error = deserializeJson(doc, message);

  if (error) {
    Serial.println("JSON tidak valid");
    return;
  }

  const char* type = doc["type"] | "";

  if (strcmp(type, "command") != 0) return;

  const char* command = doc["cmd"] | "";
  const char* requestId = doc["requestId"] | "";

  if (strcmp(command, "PUMP_ON") == 0) {
    setPump(true);
  }
  else if (strcmp(command, "PUMP_OFF") == 0) {
    setPump(false);
  }
  else {
    Serial.println("Perintah tidak dikenal");
    return;
  }

  // ACK ke Gateway
  StaticJsonDocument<250> ack;

  ack["type"] = "ack";
  ack["from"] = DEVICE_ID;
  ack["cmd"] = command;
  ack["requestId"] = requestId;
  ack["pump"] = pumpState ? 1 : 0;
  ack["status"] = "success";

  sendJSON(ack);
  updateOLED();
}

// =====================================
// 10. MEMBACA PESAN TCP
// =====================================

void readGatewayMessages() {
  while (gateway.connected() && gateway.available()) {
    String message = gateway.readStringUntil('\n');
    message.trim();

    if (message.length() > 0) {
      handleGatewayMessage(message);
    }
  }
}

// =====================================
// 11. MEMBACA SENSOR
// =====================================

void readSensors() {

  // Soil moisture
  int soilRaw = analogRead(SOIL_PIN);

  soilPercent = map(
    soilRaw,
    SOIL_DRY,
    SOIL_WET,
    0,
    100
  );

  soilPercent = constrain(soilPercent, 0, 100);

  // DHT22
  delay(100);

  float newHumidity = dht.readHumidity();
  float newTemperature = dht.readTemperature();

  if (!isnan(newHumidity) && !isnan(newTemperature)) {

    humidity = newHumidity;
    temperature = newTemperature;
    dhtValid = true;

    Serial.println("DHT22 berhasil dibaca!");

  } else {

    Serial.println("DHT22 gagal dibaca!");

    // Nilai terakhir tetap dipertahankan.
    // dhtValid tetap true jika sebelumnya pernah berhasil.
  }

  Serial.println("\n===== SMART IRRIGATION =====");

  Serial.print("Soil: ");
  Serial.print(soilPercent);
  Serial.println("%");

  Serial.print("Temperature: ");
  if (dhtValid) {
    Serial.print(temperature);
    Serial.println(" C");
  } else {
    Serial.println("Belum tersedia");
  }

  Serial.print("Humidity: ");
  if (dhtValid) {
    Serial.print(humidity);
    Serial.println("%");
  } else {
    Serial.println("Belum tersedia");
  }

  Serial.print("Pump: ");
  Serial.println(pumpState ? "ON" : "OFF");

  Serial.println("============================");

  updateOLED();
}

// =====================================
// 12. OLED
// =====================================

void updateOLED() {
  if (!oledReady) return;

  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(1);
  display.setCursor(2, 0);
  display.println("SMART IRRIGATION");

  display.drawLine(0, 11, 128, 11, SSD1306_WHITE);

  display.setCursor(0, 17);
  display.print("Soil     : ");
  display.print(soilPercent);
  display.println("%");

  display.setCursor(0, 29);
  display.print("Temp     : ");

  if (dhtValid) {
    display.print(temperature, 1);
    display.println(" C");
  } else {
    display.println("-- C");
  }

  display.setCursor(0, 41);
  display.print("Humidity : ");

  if (dhtValid) {
    display.print(humidity, 1);
    display.println("%");
  } else {
    display.println("-- %");
  }

  display.drawLine(0, 53, 128, 53, SSD1306_WHITE);

  display.setCursor(0, 56);
  display.print("PUMP: ");
  display.print(pumpState ? "ON" : "OFF");

  display.setCursor(78, 56);
  display.print(gateway.connected() ? "ONLINE" : "OFFLINE");

  display.display();
}

// =====================================
// 13. KONEKSI GATEWAY
// =====================================

void connectGateway() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (gateway.connected()) return;

  unsigned long now = millis();

  if (now - lastGatewayAttempt < RECONNECT_INTERVAL) {
    return;
  }

  lastGatewayAttempt = now;

  Serial.println("Menghubungkan ke Gateway...");

  if (gateway.connect(GATEWAY_IP, GATEWAY_PORT)) {

    Serial.println("Gateway berhasil terhubung!");

    registerDevice();
    updateOLED();

  } else {

    Serial.println("Gateway gagal terhubung");
  }
}

// =====================================
// 14. SETUP
// =====================================

void setup() {
  Serial.begin(115200);

  pinMode(PUMP_PIN, OUTPUT);
  digitalWrite(PUMP_PIN, PUMP_OFF);

  analogReadResolution(12);

  dht.begin();

  Wire.begin(21, 22);

  if (display.begin(
        SSD1306_SWITCHCAPVCC,
        0x3C
      )) {

    oledReady = true;

    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(10, 20);
    display.println("SMART IRRIGATION");
    display.setCursor(20, 35);
    display.println("Initializing...");
    display.display();

  } else {

    Serial.println("OLED tidak terdeteksi!");
  }

  // IP STATIS
  if (!WiFi.config(
        local_IP,
        gateway_IP,
        subnet,
        primaryDNS
      )) {

    Serial.println("Konfigurasi IP gagal!");
  }

  // WIFI
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  Serial.println("Menghubungkan ke Wi-Fi...");
}

// =====================================
// 15. LOOP
// =====================================

void loop() {
  unsigned long now = millis();

  // WIFI TERPUTUS
  if (WiFi.status() != WL_CONNECTED) {

    if (gateway.connected()) {
      gateway.stop();
    }

    setPump(false);

    if (now - lastWiFiAttempt >= RECONNECT_INTERVAL) {
      lastWiFiAttempt = now;

      Serial.println("Wi-Fi terputus, mencoba ulang...");
      WiFi.reconnect();
    }

    updateOLED();
    delay(10);
    return;
  }

  // INFORMASI JARINGAN
  static bool ipPrinted = false;

  if (!ipPrinted) {

    Serial.println("\n===== INFORMASI JARINGAN =====");

    Serial.print("IP ESP32: ");
    Serial.println(WiFi.localIP());

    Serial.print("IP Router: ");
    Serial.println(WiFi.gatewayIP());

    Serial.print("Subnet: ");
    Serial.println(WiFi.subnetMask());

    Serial.println("==============================");

    ipPrinted = true;
  }

  // KONEKSI GATEWAY
  connectGateway();

  // PERINTAH DASHBOARD
  readGatewayMessages();

  // PENGAMAN TCP
  if (!gateway.connected() && pumpState) {
    setPump(false);
    updateOLED();
  }

  // SENSOR SETIAP 3 DETIK
  if (now - lastSensorRead >= SENSOR_INTERVAL) {

    lastSensorRead = now;

    readSensors();
    sendSensorData();
  }

  delay(10);
}
