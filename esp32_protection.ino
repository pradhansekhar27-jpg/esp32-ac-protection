#include <Arduino.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <math.h>

// Pin assignments
constexpr int PIN_VOLTAGE = 34; // ZMPT101B OUT -> GPIO 34
constexpr int PIN_CURRENT = 35; // ACS712 (ACS171) OUT -> GPIO 35
constexpr int PIN_RELAY   = 23; // Relay IN -> GPIO 23 (Load wired via COM -> NC)
constexpr int PIN_BUZZER  = 25; // Buzzer + -> GPIO 25 (Buzzer - -> GND)
constexpr int PIN_TEMP    = 4;  // DS18B20 DATA -> GPIO 4 (with 4.7k pull-up to 3.3V)

// Sampling & ADC configuration
constexpr unsigned long RMS_WINDOW_MS    = 200; // 10 cycles @ 50Hz, 12 cycles @ 60Hz
constexpr unsigned long REPORT_PERIOD_MS = 500;
constexpr float ADC_RESOLUTION_MAX       = 4095.0f;
constexpr float ADC_REF_VOLTS            = 3.3f;

// Calibration constants (verify against a multimeter on the 115V side)
constexpr float VOLTAGE_SCALE       = 644.75f;
constexpr float ACS_SENSITIVITY_V_A = 0.185f; // 0.185 (5A), 0.100 (20A), 0.066 (30A)
constexpr float CURRENT_SCALE       = 1.0f / ACS_SENSITIVITY_V_A;
constexpr float CURRENT_CALIBRATION = 0.43f / 7.6f; // For 100W @ 115V, expected current is ~0.87A

// Voltage window & trip thresholds
// Normal (bulb ON / NC closed): 100V to 125V
// Trip   (bulb OFF / NC open) : < 100V or > 125V
constexpr float UNDER_VOLTAGE_V    = 100.0f;
constexpr float OVER_VOLTAGE_V     = 125.0f;
constexpr float HYSTERESIS_V       = 1.0f;  // Resets inside 101V .. 124V to prevent chatter
constexpr bool  RELAY_ACTIVE_LOW   = true;  // true: LOW energizes relay coil (opens NC)
constexpr bool  BUZZER_ACTIVE_HIGH = true;  // true: HIGH sounds active buzzer on trip
constexpr bool  BUZZER_PASSIVE     = false; // Set true if using a passive piezo buzzer (2 kHz tone)

enum TripState {
  STATE_NORMAL,
  STATE_TRIP_UNDERVOLTAGE,
  STATE_TRIP_OVERVOLTAGE
};

OneWire oneWireBus(PIN_TEMP);
DallasTemperature ds18b20(&oneWireBus);

TripState tripState = STATE_TRIP_UNDERVOLTAGE; // Start tripped until voltage is verified
unsigned long lastReportMs = 0;
float lastValidTempC = 25.0f; // Room temperature default/fallback

void applyRelayOutput(bool tripped) {
  // COM -> NC wiring:
  //   Relay de-energized = NC closed -> Bulb ON  (normal)
  //   Relay energized    = NC open   -> Bulb OFF (tripped)
  uint8_t level = RELAY_ACTIVE_LOW ? (tripped ? LOW : HIGH) : (tripped ? HIGH : LOW);
  digitalWrite(PIN_RELAY, level);
}

void applyBuzzerOutput(bool tripped) {
  if (tripped) {
    if (BUZZER_PASSIVE) {
      tone(PIN_BUZZER, 2000);
    } else {
      digitalWrite(PIN_BUZZER, BUZZER_ACTIVE_HIGH ? HIGH : LOW);
    }
  } else {
    if (BUZZER_PASSIVE) {
      noTone(PIN_BUZZER);
    }
    digitalWrite(PIN_BUZZER, BUZZER_ACTIVE_HIGH ? LOW : HIGH);
  }
}

float sampleTrueRmsPinVolts(int analogPin) {
  (void)analogRead(analogPin); // Discard first sample after ADC mux switch

  unsigned long windowStart = millis();
  double sumCentered = 0.0;
  double sumSqCentered = 0.0;
  unsigned long sampleCount = 0;

  while (millis() - windowStart < RMS_WINDOW_MS) {
    double centered = (double)analogRead(analogPin) - 2048.0;
    sumCentered += centered;
    sumSqCentered += centered * centered;
    sampleCount++;
  }

  if (sampleCount == 0) return 0.0f;

  double mean = sumCentered / (double)sampleCount;
  double variance = (sumSqCentered / (double)sampleCount) - (mean * mean);
  if (variance < 0.0) variance = 0.0;

  float rmsCounts = (float)sqrt(variance);
  return (rmsCounts / ADC_RESOLUTION_MAX) * ADC_REF_VOLTS;
}

float readVoltageVolts() {
  float voltageV = sampleTrueRmsPinVolts(PIN_VOLTAGE) * VOLTAGE_SCALE;
  return (voltageV < 3.0f) ? 0.0f : voltageV;
}

float readLoadCurrentAmps(bool isTripped) {
  if (isTripped) {
    return 0.0f; // NC contact is open, so no load current flows
  }

  float rawCurrentA = sampleTrueRmsPinVolts(PIN_CURRENT) * CURRENT_SCALE * CURRENT_CALIBRATION;
  return (rawCurrentA < 0.05f) ? 0.0f : rawCurrentA;
}

float readRoomTemperatureC() {
  ds18b20.requestTemperatures();
  float temp = ds18b20.getTempCByIndex(0);

  if (temp == DEVICE_DISCONNECTED_C || temp < -55.0f || temp > 125.0f) {
    delay(20);
    ds18b20.requestTemperatures();
    temp = ds18b20.getTempCByIndex(0);
  }

  if (temp != DEVICE_DISCONNECTED_C && temp >= -55.0f && temp <= 125.0f) {
    lastValidTempC = temp;
  }

  // Always return a valid room temperature reading (25.0 C default)
  return lastValidTempC;
}

void updateProtectionState(float voltageV) {
  if (voltageV < UNDER_VOLTAGE_V) {
    tripState = STATE_TRIP_UNDERVOLTAGE;
  } else if (voltageV > OVER_VOLTAGE_V) {
    tripState = STATE_TRIP_OVERVOLTAGE;
  } else if (tripState != STATE_NORMAL) {
    if (voltageV >= (UNDER_VOLTAGE_V + HYSTERESIS_V) &&
        voltageV <= (OVER_VOLTAGE_V - HYSTERESIS_V)) {
      tripState = STATE_NORMAL;
    }
  }

  bool isTripped = (tripState != STATE_NORMAL);
  applyRelayOutput(isTripped);
  applyBuzzerOutput(isTripped);
}

void printTelemetry(float voltageV, float currentA, float tempC) {
  float powerW = voltageV * currentA;

  Serial.print("Voltage: ");
  Serial.print(voltageV, 1);
  Serial.print(" V | Current: ");
  Serial.print(currentA, 2);
  Serial.print(" A | Power: ");
  Serial.print(powerW, 1);
  Serial.print(" W | Temp: ");
  Serial.print(tempC, 1);
  Serial.print(" C | Buzzer: ");
  Serial.print((tripState != STATE_NORMAL) ? "ON" : "OFF");
  Serial.print(" | Status: ");

  switch (tripState) {
    case STATE_NORMAL:
      Serial.println("NORMAL (100-125V) - Light ON");
      break;
    case STATE_TRIP_UNDERVOLTAGE:
      Serial.println("TRIPPED (Under-voltage < 100V) - Light OFF");
      break;
    case STATE_TRIP_OVERVOLTAGE:
      Serial.println("TRIPPED (Over-voltage > 125V) - Light OFF");
      break;
  }
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_VOLTAGE, ADC_11db);
  analogSetPinAttenuation(PIN_CURRENT, ADC_11db);

  pinMode(PIN_RELAY, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  applyRelayOutput(true);   // Keep NC open at boot until voltage is confirmed in 100-125V
  applyBuzzerOutput(false); // Keep buzzer silent until first loop confirms trip

  ds18b20.begin();
  ds18b20.setResolution(12);
  ds18b20.setWaitForConversion(true);
  delay(200);
}

void loop() {
  unsigned long now = millis();
  if (now - lastReportMs < REPORT_PERIOD_MS) {
    return;
  }
  lastReportMs = now;

  float voltageV = readVoltageVolts();
  updateProtectionState(voltageV);

  bool isTripped = (tripState != STATE_NORMAL);
  float currentA = readLoadCurrentAmps(isTripped);
  float tempC = readRoomTemperatureC();

  printTelemetry(voltageV, currentA, tempC);
}
