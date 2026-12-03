#include <WiFi.h>
#include <WebServer.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include "web_ui.h"

// ============================================================================
// Wi-Fi Configuration
// Leave YOUR_WIFI_SSID as-is to use the ESP32's own Wi-Fi hotspot:
//   SSID: ESP32-AC-Monitor | Pass: 12345678 | URL: http://192.168.4.1
// Or enter your router Wi-Fi below to access it on your local network too.
// ============================================================================
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* AP_SSID       = "ESP32-AC-Monitor";
const char* AP_PASSWORD   = "12345678";

// Pin assignments
constexpr int PIN_VOLTAGE = 34;   // ZMPT101B OUT -> GPIO 34
constexpr int PIN_CURRENT = 35;   // ACS712 OUT   -> GPIO 35
constexpr int PIN_RELAY   = 23;   // Relay IN     -> GPIO 23
constexpr int PIN_BUZZER  = 25;   // Buzzer +     -> GPIO 25 (Buzzer - -> GND)
constexpr int PIN_TEMP    = 4;    // DS18B20 DATA -> GPIO 4 (with 4.7k pull-up to 3.3V)

// Sampling & timing settings
constexpr unsigned long RMS_WINDOW_MS    = 200;  // ~10 cycles at 50 Hz
constexpr unsigned long REPORT_PERIOD_MS = 500;
constexpr unsigned long TRIP_HOLD_MS     = 2000; // Minimum trip hold before auto-reset
constexpr float ADC_RESOLUTION_MAX       = 4095.0f;
constexpr float ADC_REF_VOLTS            = 3.3f;

// Calibration & sensor scaling
constexpr float VOLTAGE_SCALE       = 644.75f;
constexpr float ACS_SENSITIVITY_V_A = 0.185f; // 0.185 (5A), 0.100 (20A), 0.066 (30A)
constexpr float CURRENT_SCALE       = 1.0f / ACS_SENSITIVITY_V_A;
constexpr float CURRENT_CALIBRATION = 0.43f / 7.6f;

// Over-voltage trip & reset thresholds
constexpr float OVER_VOLTAGE_V    = 130.0f; // Trip above 130.0 V
constexpr float HYSTERESIS_V      = 3.0f;   // Resets at or below (130.0 - 3.0) = 127.0 V
constexpr bool RELAY_ACTIVE_LOW   = true;
constexpr bool BUZZER_ACTIVE_HIGH = true;

WebServer server(80);
OneWire oneWireBus(PIN_TEMP);
DallasTemperature ds18b20(&oneWireBus);

// Runtime thresholds (initialized from your exact constants above)
float overVoltageV        = OVER_VOLTAGE_V;
float hysteresisV         = HYSTERESIS_V;
unsigned long tripHoldMs  = TRIP_HOLD_MS;
bool forceTripMode        = false;
bool buzzerMuted          = false;

bool relayTripped = false;
unsigned long lastTripTimeMs = 0;
unsigned long lastReportMs = 0;
float lastValidTempC = 25.0f; // Room temperature fallback if sensor glitches
bool hasValidTemp = false;

// Latest readings exposed to the web page
float latestVoltageV = 0.0f;
float latestCurrentA = 0.0f;
uint8_t latestRelayLevel = HIGH;
bool latestBuzzerOn = false;

void applyRelayOutput(bool tripped) {
  uint8_t level = RELAY_ACTIVE_LOW ? (tripped ? LOW : HIGH) : (tripped ? HIGH : LOW);
  latestRelayLevel = level;
  digitalWrite(PIN_RELAY, level);
}

void applyBuzzerOutput(bool tripped) {
  bool active = tripped && !buzzerMuted;
  latestBuzzerOn = active;
  if (active) {
    if (BUZZER_ACTIVE_HIGH) {
      tone(PIN_BUZZER, 2000);
      digitalWrite(PIN_BUZZER, HIGH);
    } else {
      digitalWrite(PIN_BUZZER, LOW);
    }
  } else {
    noTone(PIN_BUZZER);
    digitalWrite(PIN_BUZZER, BUZZER_ACTIVE_HIGH ? LOW : HIGH);
  }
}

float sampleTrueRmsPinVolts(int analogPin) {
  // Discard first read after channel switch
  (void)analogRead(analogPin);

  unsigned long windowStart = millis();
  long adcSum = 0;
  unsigned long sampleCount = 0;

  while (millis() - windowStart < RMS_WINDOW_MS) {
    adcSum += analogRead(analogPin);
    sampleCount++;
  }
  float dcOffset = (sampleCount > 0) ? ((float)adcSum / (float)sampleCount) : 0.0f;

  windowStart = millis();
  double squaredSum = 0.0;
  unsigned long rmsCount = 0;

  while (millis() - windowStart < RMS_WINDOW_MS) {
    float acDelta = (float)analogRead(analogPin) - dcOffset;
    squaredSum += (double)acDelta * (double)acDelta;
    rmsCount++;
  }

  if (rmsCount == 0) return 0.0f;
  float rmsCounts = sqrt(squaredSum / (double)rmsCount);
  return (rmsCounts / ADC_RESOLUTION_MAX) * ADC_REF_VOLTS;
}

float readLoadCurrentAmps(bool isTripped) {
  if (isTripped) {
    return 0.0f;
  }

  float rawCurrentA = sampleTrueRmsPinVolts(PIN_CURRENT) * CURRENT_SCALE * CURRENT_CALIBRATION;
  if (rawCurrentA < 0.05f) {
    return 0.0f;
  }
  return rawCurrentA;
}

float readRoomTemperatureC() {
  ds18b20.requestTemperatures();
  float temp = ds18b20.getTempCByIndex(0);

  // Retry once if disconnected or noise occurs
  if (temp == DEVICE_DISCONNECTED_C || temp < -55.0f || temp > 125.0f) {
    delay(20);
    ds18b20.requestTemperatures();
    temp = ds18b20.getTempCByIndex(0);
  }

  if (temp != DEVICE_DISCONNECTED_C && temp >= -55.0f && temp <= 125.0f) {
    lastValidTempC = temp;
    hasValidTemp = true;
    return temp;
  }

  // Return last measured room temperature (or 25.0 C default) instead of N/A
  return lastValidTempC;
}

void updateOverVoltageState(float voltageV, unsigned long nowMs) {
  if (forceTripMode) {
    if (!relayTripped) {
      relayTripped = true;
      lastTripTimeMs = nowMs;
    }
  } else if (!relayTripped) {
    if (voltageV > overVoltageV) {
      relayTripped = true;
      lastTripTimeMs = nowMs;
    }
  } else {
    bool holdElapsed = (nowMs - lastTripTimeMs) >= tripHoldMs;
    if (holdElapsed && voltageV <= (overVoltageV - hysteresisV)) {
      relayTripped = false;
    }
  }

  applyRelayOutput(relayTripped);
  applyBuzzerOutput(relayTripped);
}

void printTelemetry(float voltageV, float currentA, float tempC) {
  Serial.print("Voltage: ");
  Serial.print(voltageV, 1);
  Serial.print(" V | Current: ");
  Serial.print(currentA, 2);
  Serial.print(" A | Temp: ");
  Serial.print(tempC, 1);
  Serial.print(" C");
  if (!hasValidTemp) {
    Serial.print(" (check DS18B20 wiring/4.7k pull-up)");
  }
  Serial.print(" | ");
  Serial.println(relayTripped
                     ? "Relay trip due to over voltage condition"
                     : "Normal condition (Relay reset)");
}

void handleRoot() {
  server.send_P(200, "text/html", WEB_UI_HTML);
}

void handleTelemetry() {
  unsigned long nowMs = millis();
  unsigned long elapsedHold = relayTripped ? (nowMs - lastTripTimeMs) : tripHoldMs;
  unsigned long holdRemainingMs = (relayTripped && elapsedHold < tripHoldMs)
                                    ? (tripHoldMs - elapsedHold)
                                    : 0;

  String activeIp = (WiFi.status() == WL_CONNECTED)
                      ? WiFi.localIP().toString()
                      : WiFi.softAPIP().toString();
  long rssi = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : 0;

  String json = "{";
  json += "\"voltage\":" + String(latestVoltageV, 1) + ",";
  json += "\"current\":" + String(latestCurrentA, 2) + ",";
  json += "\"power\":" + String(latestVoltageV * latestCurrentA, 1) + ",";
  json += "\"tempC\":" + String(lastValidTempC, 1) + ",";
  json += "\"hasValidTemp\":" + String(hasValidTemp ? "true" : "false") + ",";
  json += "\"tripped\":" + String(relayTripped ? "true" : "false") + ",";
  json += "\"overV\":" + String(overVoltageV, 1) + ",";
  json += "\"hystV\":" + String(hysteresisV, 1) + ",";
  json += "\"resetV\":" + String(overVoltageV - hysteresisV, 1) + ",";
  json += "\"holdMs\":" + String(tripHoldMs) + ",";
  json += "\"holdRemainingMs\":" + String(holdRemainingMs) + ",";
  json += "\"relayLevel\":\"" + String(latestRelayLevel == HIGH ? "HIGH" : "LOW") + "\",";
  json += "\"buzzerOn\":" + String(latestBuzzerOn ? "true" : "false") + ",";
  json += "\"buzzerMuted\":" + String(buzzerMuted ? "true" : "false") + ",";
  json += "\"manualOverride\":\"" + String(forceTripMode ? "FORCE_TRIP" : "AUTO") + "\",";
  json += "\"rssi\":" + String(rssi) + ",";
  json += "\"ip\":\"" + activeIp + "\"";
  json += "}";

  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.send(200, "application/json", json);
}

void handleSettings() {
  if (server.hasArg("overV")) {
    float o = server.arg("overV").toFloat();
    if (o >= 50.0f && o <= 260.0f) overVoltageV = o;
  }
  if (server.hasArg("hystV")) {
    float h = server.arg("hystV").toFloat();
    if (h >= 0.0f && h <= 30.0f) hysteresisV = h;
  }
  if (server.hasArg("holdMs")) {
    long hm = server.arg("holdMs").toInt();
    if (hm >= 0 && hm <= 60000) tripHoldMs = (unsigned long)hm;
  }
  if (server.hasArg("mode")) {
    forceTripMode = (server.arg("mode") == "FORCE_TRIP");
  }
  if (server.hasArg("mute")) {
    buzzerMuted = (server.arg("mute").toInt() != 0);
  }

  updateOverVoltageState(latestVoltageV, millis());
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.send(200, "application/json", "{\"ok\":true}");
}

void setupWiFi() {
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(AP_SSID, AP_PASSWORD);

  Serial.print("ESP32 Wi-Fi AP started -> SSID: ");
  Serial.print(AP_SSID);
  Serial.print(" | Password: ");
  Serial.print(AP_PASSWORD);
  Serial.print(" | Web Page: http://");
  Serial.println(WiFi.softAPIP());

  if (String(WIFI_SSID) != "YOUR_WIFI_SSID" && strlen(WIFI_SSID) > 0) {
    Serial.print("Connecting to router Wi-Fi: ");
    Serial.println(WIFI_SSID);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

    unsigned long startWait = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - startWait < 10000) {
      delay(250);
      Serial.print(".");
    }
    Serial.println();

    if (WiFi.status() == WL_CONNECTED) {
      Serial.print("Router Wi-Fi connected -> Web Page: http://");
      Serial.println(WiFi.localIP());
    } else {
      Serial.println("Router Wi-Fi not connected; connect to ESP32-AC-Monitor AP above.");
    }
  }
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_VOLTAGE, ADC_11db);
  analogSetPinAttenuation(PIN_CURRENT, ADC_11db);

  pinMode(PIN_RELAY, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);

  relayTripped = false;
  applyRelayOutput(false);
  applyBuzzerOutput(false);

  ds18b20.begin();
  ds18b20.setResolution(12);
  ds18b20.setWaitForConversion(true);
  delay(200);

  setupWiFi();

  server.on("/", HTTP_GET, handleRoot);
  server.on("/api/telemetry", HTTP_GET, handleTelemetry);
  server.on("/api/settings", HTTP_POST, handleSettings);
  server.on("/api/settings", HTTP_GET, handleSettings);
  server.begin();
  Serial.println("Web server started on port 80.");
}

void loop() {
  server.handleClient();

  unsigned long now = millis();
  if (now - lastReportMs < REPORT_PERIOD_MS) {
    return;
  }
  lastReportMs = now;

  float mainsVoltage = sampleTrueRmsPinVolts(PIN_VOLTAGE) * VOLTAGE_SCALE;
  if (mainsVoltage < 3.0f) mainsVoltage = 0.0f;
  latestVoltageV = mainsVoltage;

  server.handleClient();
  updateOverVoltageState(mainsVoltage, now);

  float loadCurrent = readLoadCurrentAmps(relayTripped);
  latestCurrentA = loadCurrent;

  server.handleClient();
  float tempC = readRoomTemperatureC();

  printTelemetry(mainsVoltage, loadCurrent, tempC);
}
