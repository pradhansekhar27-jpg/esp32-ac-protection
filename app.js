(() => {
  const MAX_HISTORY = 90;
  const MAX_LOG_LINES = 140;

  const state = {
    mode: "sim", // "sim" | "serial"
    targetVoltage: 115.0,
    roomTempC: 25.0,
    measuredVoltage: 115.0,
    measuredCurrent: 0.87,
    measuredPower: 100.0,
    measuredTemp: 25.0,
    underV: 100.0,
    overV: 125.0,
    hystV: 1.0,
    loadWatts: 100,
    relayActiveLow: true,
    buzzerAudioEnabled: false,
    simNoise: true,
    tripState: "STATE_NORMAL", // "STATE_NORMAL" | "STATE_TRIP_UNDERVOLTAGE" | "STATE_TRIP_OVERVOLTAGE"
    sweepActive: false,
    sweepPhase: 0,
    logPaused: false,
    activeChartTab: "scope",
    history: [],
    flowOffset: 0,
    serialPort: null,
    serialReader: null,
    serialPipeClosed: null,
    serialConnected: false,
    wifiTimer: null,
    wifiUrl: "http://192.168.4.1",
    audioCtx: null,
    osc: null,
    gainNode: null,
  };

  // DOM Elements
  const el = {
    btnModeSim: document.getElementById("btnModeSim"),
    btnModeSerial: document.getElementById("btnModeSerial"),
    btnModeWifi: document.getElementById("btnModeWifi"),
    btnConnectSerial: document.getElementById("btnConnectSerial"),
    connPanel: document.getElementById("connPanel"),
    wifiConnectRow: document.getElementById("wifiConnectRow"),
    inputEspIp: document.getElementById("inputEspIp"),
    btnConnectWifi: document.getElementById("btnConnectWifi"),
    connMsg: document.getElementById("connMsg"),
    serialDot: document.getElementById("serialDot"),
    serialBtnText: document.getElementById("serialBtnText"),
    globalStatusBadge: document.getElementById("globalStatusBadge"),
    globalStatusText: document.getElementById("globalStatusText"),

    kpiVoltage: document.getElementById("kpiVoltage"),
    kpiPrimaryVoltage: document.getElementById("kpiPrimaryVoltage"),
    safeBandMarker: document.getElementById("safeBandMarker"),
    voltageIndicator: document.getElementById("voltageIndicator"),
    lblUnder: document.getElementById("lblUnder"),
    lblOver: document.getElementById("lblOver"),

    kpiCurrent: document.getElementById("kpiCurrent"),
    currentBarFill: document.getElementById("currentBarFill"),
    kpiLoadLabel: document.getElementById("kpiLoadLabel"),
    kpiCurrentNote: document.getElementById("kpiCurrentNote"),

    kpiPower: document.getElementById("kpiPower"),
    kpiBulbStateText: document.getElementById("kpiBulbStateText"),

    kpiTemp: document.getElementById("kpiTemp"),
    tempBarFill: document.getElementById("tempBarFill"),
    kpiTempNote: document.getElementById("kpiTempNote"),

    kpiRelayState: document.getElementById("kpiRelayState"),
    kpiGpioLevel: document.getElementById("kpiGpioLevel"),
    kpiBuzzerState: document.getElementById("kpiBuzzerState"),

    schematicTripTag: document.getElementById("schematicTripTag"),
    svgPrimaryText: document.getElementById("svgPrimaryText"),
    svgSecondaryText: document.getElementById("svgSecondaryText"),
    svgZmptRead: document.getElementById("svgZmptRead"),
    svgAcsRead: document.getElementById("svgAcsRead"),
    svgTempRead: document.getElementById("svgTempRead"),
    svgBuzzerBox: document.getElementById("svgBuzzerBox"),
    svgBuzzerCone: document.getElementById("svgBuzzerCone"),
    svgBuzzerWave1: document.getElementById("svgBuzzerWave1"),
    svgBuzzerWave2: document.getElementById("svgBuzzerWave2"),
    svgBuzzerStatus: document.getElementById("svgBuzzerStatus"),
    relayArm: document.getElementById("relayArm"),
    svgRelayLabel: document.getElementById("svgRelayLabel"),
    wireNcToAcs: document.getElementById("wireNcToAcs"),
    wireAcsToBulb: document.getElementById("wireAcsToBulb"),
    wireBulbTop: document.getElementById("wireBulbTop"),
    bulbAura: document.getElementById("bulbAura"),
    bulbGlass: document.getElementById("bulbGlass"),
    bulbFilament: document.getElementById("bulbFilament"),
    svgBulbStatus: document.getElementById("svgBulbStatus"),
    svgEspDecision: document.getElementById("svgEspDecision"),
    flowDot1: document.getElementById("flowDot1"),
    flowDot2: document.getElementById("flowDot2"),
    flowDot3: document.getElementById("flowDot3"),

    tabScope: document.getElementById("tabScope"),
    tabHistory: document.getElementById("tabHistory"),
    scopeCanvas: document.getElementById("scopeCanvas"),
    historyCanvas: document.getElementById("historyCanvas"),

    sliderVoltage: document.getElementById("sliderVoltage"),
    sliderVoltageVal: document.getElementById("sliderVoltageVal"),
    btnSweep: document.getElementById("btnSweep"),
    inputUnderV: document.getElementById("inputUnderV"),
    inputOverV: document.getElementById("inputOverV"),
    inputHystV: document.getElementById("inputHystV"),
    selectLoadWatts: document.getElementById("selectLoadWatts"),
    chkRelayActiveLow: document.getElementById("chkRelayActiveLow"),
    chkBuzzerAudio: document.getElementById("chkBuzzerAudio"),
    chkSimNoise: document.getElementById("chkSimNoise"),

    serialLog: document.getElementById("serialLog"),
    btnPauseLog: document.getElementById("btnPauseLog"),
    btnClearLog: document.getElementById("btnClearLog"),

    codePreview: document.getElementById("codePreview"),
    btnCopyCode: document.getElementById("btnCopyCode"),
    btnDownloadCode: document.getElementById("btnDownloadCode"),
  };

  function generateInoCode() {
    const underStr = state.underV.toFixed(1) + "f";
    const overStr = state.overV.toFixed(1) + "f";
    const hystStr = state.hystV.toFixed(1) + "f";
    const activeLowStr = state.relayActiveLow ? "true" : "false";
    const expectedAmps = (state.loadWatts / 115.0).toFixed(2);
    const resetLow = (state.underV + state.hystV).toFixed(0);
    const resetHigh = (state.overV - state.hystV).toFixed(0);

    return `#include <Arduino.h>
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
constexpr float CURRENT_CALIBRATION = 0.43f / 7.6f; // For ${state.loadWatts}W @ 115V, expected current is ~${expectedAmps}A

// Voltage window & trip thresholds
// Normal (bulb ON / NC closed): ${state.underV.toFixed(0)}V to ${state.overV.toFixed(0)}V
// Trip   (bulb OFF / NC open) : < ${state.underV.toFixed(0)}V or > ${state.overV.toFixed(0)}V
constexpr float UNDER_VOLTAGE_V    = ${underStr};
constexpr float OVER_VOLTAGE_V     = ${overStr};
constexpr float HYSTERESIS_V       = ${hystStr};  // Resets inside ${resetLow}V .. ${resetHigh}V to prevent chatter
constexpr bool  RELAY_ACTIVE_LOW   = ${activeLowStr};  // true: LOW energizes relay coil (opens NC)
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
      Serial.println("NORMAL (${state.underV.toFixed(0)}-${state.overV.toFixed(0)}V) - Light ON");
      break;
    case STATE_TRIP_UNDERVOLTAGE:
      Serial.println("TRIPPED (Under-voltage < ${state.underV.toFixed(0)}V) - Light OFF");
      break;
    case STATE_TRIP_OVERVOLTAGE:
      Serial.println("TRIPPED (Over-voltage > ${state.overV.toFixed(0)}V) - Light OFF");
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
  applyRelayOutput(true);   // Keep NC open at boot until voltage is confirmed
  applyBuzzerOutput(false); // Keep buzzer silent until first measurement loop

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
}`;
  }

  function refreshCodePreview() {
    el.codePreview.textContent = generateInoCode();
  }

  function updateBuzzerSound(shouldSound) {
    if (!state.buzzerAudioEnabled || !shouldSound) {
      if (state.gainNode && state.audioCtx) {
        state.gainNode.gain.setTargetAtTime(0, state.audioCtx.currentTime, 0.02);
      }
      return;
    }

    try {
      if (!state.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        state.audioCtx = new AudioCtx();
        state.osc = state.audioCtx.createOscillator();
        state.gainNode = state.audioCtx.createGain();
        state.osc.type = "square";
        state.osc.frequency.value = 2000;
        state.gainNode.gain.value = 0;
        state.osc.connect(state.gainNode);
        state.gainNode.connect(state.audioCtx.destination);
        state.osc.start();
      }
      if (state.audioCtx.state === "suspended") {
        state.audioCtx.resume();
      }
      state.gainNode.gain.setTargetAtTime(0.03, state.audioCtx.currentTime, 0.02);
    } catch (_) {
      // Ignore if audio context is unavailable
    }
  }

  function evaluateProtection(voltageV) {
    if (voltageV < state.underV) {
      state.tripState = "STATE_TRIP_UNDERVOLTAGE";
    } else if (voltageV > state.overV) {
      state.tripState = "STATE_TRIP_OVERVOLTAGE";
    } else if (state.tripState !== "STATE_NORMAL") {
      if (voltageV >= state.underV + state.hystV && voltageV <= state.overV - state.hystV) {
        state.tripState = "STATE_NORMAL";
      }
    }
  }

  function stepSimulation() {
    if (state.mode !== "sim") return;

    if (state.sweepActive) {
      state.sweepPhase += 0.09;
      const swept = 110 + 28 * Math.sin(state.sweepPhase);
      state.targetVoltage = Math.round(swept * 2) / 2;
      el.sliderVoltage.value = state.targetVoltage;
      el.sliderVoltageVal.textContent = `${state.targetVoltage.toFixed(1)} V`;
    }

    const jitter = state.simNoise && state.targetVoltage > 3 ? (Math.random() - 0.5) * 0.55 : 0;
    const v = Math.max(0, state.targetVoltage + jitter);
    state.measuredVoltage = v < 3.0 ? 0.0 : v;

    // Room temperature stays steady at ~25.0 C room ambient
    const tempJitter = state.simNoise ? (Math.random() - 0.5) * 0.2 : 0;
    state.measuredTemp = state.roomTempC + tempJitter;

    evaluateProtection(state.measuredVoltage);

    const tripped = state.tripState !== "STATE_NORMAL";
    if (tripped || state.measuredVoltage < 3.0) {
      state.measuredCurrent = 0.0;
      state.measuredPower = 0.0;
    } else {
      const rBulb = (115.0 * 115.0) / state.loadWatts;
      const i = state.measuredVoltage / rBulb;
      state.measuredCurrent = i < 0.05 ? 0.0 : i;
      state.measuredPower = state.measuredVoltage * state.measuredCurrent;
    }

    updateBuzzerSound(tripped);
    recordHistoryPoint();
    updateUI();
    emitSimulatedSerialLine();
  }

  function recordHistoryPoint() {
    state.history.push({
      v: state.measuredVoltage,
      i: state.measuredCurrent,
      tripped: state.tripState !== "STATE_NORMAL",
    });
    if (state.history.length > MAX_HISTORY) {
      state.history.shift();
    }
  }

  function appendLogLine(text, kind = "ok") {
    if (state.logPaused) return;
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    const row = document.createElement("div");
    row.className = "log-line";

    const timeSpan = document.createElement("span");
    timeSpan.className = "log-time";
    timeSpan.textContent = `[${ts}]`;

    const msgSpan = document.createElement("span");
    msgSpan.className = `log-${kind}`;
    msgSpan.textContent = text;

    row.appendChild(timeSpan);
    row.appendChild(msgSpan);
    el.serialLog.appendChild(row);

    while (el.serialLog.children.length > MAX_LOG_LINES) {
      el.serialLog.removeChild(el.serialLog.firstChild);
    }
    el.serialLog.scrollTop = el.serialLog.scrollHeight;
  }

  function emitSimulatedSerialLine() {
    const isTripped = state.tripState !== "STATE_NORMAL";
    let statusMsg = `NORMAL (${state.underV.toFixed(0)}-${state.overV.toFixed(0)}V) - Light ON`;
    let kind = "ok";
    if (state.tripState === "STATE_TRIP_UNDERVOLTAGE") {
      statusMsg = `TRIPPED (Under-voltage < ${state.underV.toFixed(0)}V) - Light OFF`;
      kind = "under";
    } else if (state.tripState === "STATE_TRIP_OVERVOLTAGE") {
      statusMsg = `TRIPPED (Over-voltage > ${state.overV.toFixed(0)}V) - Light OFF`;
      kind = "over";
    }
    const line = `Voltage: ${state.measuredVoltage.toFixed(1)} V | Current: ${state.measuredCurrent.toFixed(2)} A | Power: ${state.measuredPower.toFixed(1)} W | Temp: ${state.measuredTemp.toFixed(1)} C | Buzzer: ${isTripped ? "ON" : "OFF"} | Status: ${statusMsg}`;
    appendLogLine(line, kind);
  }

  function updateUI() {
    const v = state.measuredVoltage;
    const i = state.measuredCurrent;
    const p = state.measuredPower;
    const tC = state.measuredTemp;
    const isTripped = state.tripState !== "STATE_NORMAL";
    const isUnder = state.tripState === "STATE_TRIP_UNDERVOLTAGE";

    // KPI Cards
    el.kpiVoltage.textContent = v.toFixed(1);
    el.kpiPrimaryVoltage.textContent = `${(v * 2.0).toFixed(1)} V`;

    const barMax = 160;
    const safeLeft = Math.max(0, Math.min(100, (state.underV / barMax) * 100));
    const safeRight = Math.max(safeLeft, Math.min(100, (state.overV / barMax) * 100));
    el.safeBandMarker.style.left = `${safeLeft}%`;
    el.safeBandMarker.style.width = `${safeRight - safeLeft}%`;
    el.voltageIndicator.style.left = `${Math.max(0, Math.min(100, (v / barMax) * 100))}%`;
    el.lblUnder.textContent = `${state.underV.toFixed(0)}V`;
    el.lblOver.textContent = `${state.overV.toFixed(0)}V`;

    el.kpiCurrent.textContent = i.toFixed(2);
    el.currentBarFill.style.width = `${Math.min(100, (i / 3.0) * 100)}%`;
    el.kpiLoadLabel.textContent = `${state.loadWatts}W Bulb`;
    el.kpiCurrentNote.textContent = isTripped ? "Relay NC open (0 A)" : "Circuit closed via NC";

    el.kpiPower.textContent = p.toFixed(1);
    el.kpiBulbStateText.textContent = isTripped
      ? "Bulb OFF \u2014 supply disconnected by relay"
      : `${state.loadWatts}W bulb glowing normally`;

    el.kpiTemp.textContent = tC.toFixed(1);
    el.tempBarFill.style.width = `${Math.max(5, Math.min(100, ((tC - 10) / 55) * 100))}%`;
    const tF = (tC * 9) / 5 + 32;
    el.kpiTempNote.textContent = `${tF.toFixed(1)} \u00B0F \u2022 Room temperature`;

    // Relay & Buzzer readout
    const gpioIsHigh = state.relayActiveLow ? !isTripped : isTripped;
    el.kpiRelayState.textContent = isTripped ? "NC OPEN" : "NC CLOSED";
    el.kpiGpioLevel.textContent = gpioIsHigh ? "HIGH" : "LOW";
    el.kpiBuzzerState.textContent = isTripped ? "ALARM ON" : "OFF";
    el.kpiBuzzerState.style.color = isTripped ? "#f87171" : "#34d399";

    // Status pill & schematic badge
    el.globalStatusBadge.className = "status-pill";
    if (!isTripped) {
      el.globalStatusBadge.classList.add("status-normal");
      el.globalStatusText.textContent = "NORMAL \u2022 LIGHT ON";
      el.schematicTripTag.className = "badge badge-normal";
      el.schematicTripTag.textContent = `${state.underV.toFixed(0)}V \u2013 ${state.overV.toFixed(0)}V OK`;
    } else if (isUnder) {
      el.globalStatusBadge.classList.add("status-under");
      el.globalStatusText.textContent = "TRIPPED \u2022 UNDER-VOLTAGE";
      el.schematicTripTag.className = "badge badge-trip";
      el.schematicTripTag.textContent = `< ${state.underV.toFixed(0)}V TRIP`;
    } else {
      el.globalStatusBadge.classList.add("status-over");
      el.globalStatusText.textContent = "TRIPPED \u2022 OVER-VOLTAGE";
      el.schematicTripTag.className = "badge badge-trip";
      el.schematicTripTag.textContent = `> ${state.overV.toFixed(0)}V TRIP`;
    }

    // SVG Schematic updates
    el.svgPrimaryText.textContent = `${(v * 2.0).toFixed(1)} V`;
    el.svgSecondaryText.textContent = `${v.toFixed(1)} V AC`;
    el.svgZmptRead.textContent = `GPIO 34: ${v.toFixed(1)}V`;
    el.svgAcsRead.textContent = `GPIO 35: ${i.toFixed(2)}A`;
    el.svgTempRead.textContent = `GPIO 4: ${tC.toFixed(1)} C`;

    const activeColor = isTripped ? "#475569" : "#10b981";
    el.wireNcToAcs.setAttribute("stroke", activeColor);
    el.wireAcsToBulb.setAttribute("stroke", activeColor);
    el.wireBulbTop.setAttribute("stroke", activeColor);

    if (isTripped) {
      el.relayArm.setAttribute("x2", "528");
      el.relayArm.setAttribute("y2", "107");
      el.relayArm.setAttribute("stroke", "#ef4444");
      el.svgRelayLabel.textContent = "NC OPEN (TRIP)";
      el.svgRelayLabel.setAttribute("fill", "#f87171");

      el.bulbAura.setAttribute("opacity", "0");
      el.bulbGlass.setAttribute("fill", "#1e293b");
      el.bulbGlass.setAttribute("stroke", "#475569");
      el.bulbGlass.removeAttribute("filter");
      el.bulbFilament.setAttribute("stroke", "#64748b");
      el.svgBulbStatus.textContent = "OFF (TRIPPED)";
      el.svgBulbStatus.setAttribute("fill", "#f87171");

      el.svgBuzzerBox.setAttribute("stroke", "#ef4444");
      el.svgBuzzerBox.setAttribute("fill", "rgba(239, 68, 68, 0.16)");
      el.svgBuzzerCone.setAttribute("stroke", "#f87171");
      el.svgBuzzerStatus.textContent = "GPIO 25: ALARM ON";
      el.svgBuzzerStatus.setAttribute("fill", "#fca5a5");

      el.svgEspDecision.textContent = isUnder
        ? `Window ${state.underV.toFixed(0)}-${state.overV.toFixed(0)}V: TRIP (< ${state.underV.toFixed(0)}V)`
        : `Window ${state.underV.toFixed(0)}-${state.overV.toFixed(0)}V: TRIP (> ${state.overV.toFixed(0)}V)`;
      el.svgEspDecision.setAttribute("fill", isUnder ? "#fbbf24" : "#f87171");
    } else {
      el.relayArm.setAttribute("x2", "526");
      el.relayArm.setAttribute("y2", "128");
      el.relayArm.setAttribute("stroke", "#10b981");
      el.svgRelayLabel.textContent = "NC CLOSED";
      el.svgRelayLabel.setAttribute("fill", "#10b981");

      const brightness = Math.max(0.45, Math.min(1.0, v / 120.0));
      el.bulbAura.setAttribute("opacity", (brightness * 0.9).toFixed(2));
      el.bulbGlass.setAttribute("fill", "#fef08a");
      el.bulbGlass.setAttribute("stroke", "#f59e0b");
      el.bulbGlass.setAttribute("filter", "url(#softGlow)");
      el.bulbFilament.setAttribute("stroke", "#b45309");
      el.svgBulbStatus.textContent = "GLOWING";
      el.svgBulbStatus.setAttribute("fill", "#fbbf24");

      el.svgBuzzerBox.setAttribute("stroke", "#475569");
      el.svgBuzzerBox.setAttribute("fill", "#131c31");
      el.svgBuzzerCone.setAttribute("stroke", "#64748b");
      el.svgBuzzerStatus.textContent = "GPIO 25: OFF";
      el.svgBuzzerStatus.setAttribute("fill", "#94a3b8");

      el.svgEspDecision.textContent = `Window ${state.underV.toFixed(0)}-${state.overV.toFixed(0)}V: PASS (Light ON)`;
      el.svgEspDecision.setAttribute("fill", "#10b981");
    }

    if (state.activeChartTab === "history") {
      drawHistoryChart();
    }
  }

  function animateVisuals() {
    const isTripped = state.tripState !== "STATE_NORMAL";
    const flowing = !isTripped && state.measuredCurrent > 0.04;
    [el.flowDot1, el.flowDot2, el.flowDot3].forEach((dot) => {
      dot.setAttribute("opacity", flowing ? "1" : "0");
    });

    if (flowing) {
      state.flowOffset = (state.flowOffset + 1.8) % 300;
      const d1 = 430 + (state.flowOffset % 300);
      const d2 = 430 + ((state.flowOffset + 100) % 300);
      const d3 = 430 + ((state.flowOffset + 200) % 300);
      el.flowDot1.setAttribute("cx", d1.toFixed(1));
      el.flowDot2.setAttribute("cx", d2.toFixed(1));
      el.flowDot3.setAttribute("cx", d3.toFixed(1));
    }

    // Pulse buzzer sound waves when tripped
    if (isTripped) {
      const pulse = (Math.sin(performance.now() * 0.015) + 1) * 0.5;
      el.svgBuzzerWave1.setAttribute("opacity", (0.35 + pulse * 0.65).toFixed(2));
      el.svgBuzzerWave2.setAttribute("opacity", (0.2 + (1 - pulse) * 0.8).toFixed(2));
    } else {
      el.svgBuzzerWave1.setAttribute("opacity", "0");
      el.svgBuzzerWave2.setAttribute("opacity", "0");
    }

    if (state.activeChartTab === "scope") {
      drawScopeChart();
    }

    requestAnimationFrame(animateVisuals);
  }

  function drawScopeChart() {
    const canvas = el.scopeCanvas;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const midY = h / 2;

    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += w / 8) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += h / 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.strokeStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    const t = performance.now() * 0.004;
    const vPeak = state.measuredVoltage * Math.SQRT2;
    const iPeak = state.measuredCurrent * Math.SQRT2;
    const vScale = (h * 0.42) / 230.0;
    const iScale = (h * 0.36) / 3.0;

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const phase = (x / w) * Math.PI * 6 - t;
      const y = midY - Math.sin(phase) * vPeak * vScale;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = "#a78bfa";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 3) {
      const phase = (x / w) * Math.PI * 6 - t;
      const y = midY - Math.sin(phase) * iPeak * iScale;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px Consolas, monospace";
    ctx.fillText(`Vpeak: ${vPeak.toFixed(1)} V (${state.measuredVoltage.toFixed(1)} Vrms)`, 12, 18);
    ctx.fillText(`Ipeak: ${iPeak.toFixed(2)} A (${state.measuredCurrent.toFixed(2)} Arms)`, 12, 36);
  }

  function drawHistoryChart() {
    const canvas = el.historyCanvas;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const maxV = 160;

    ctx.clearRect(0, 0, w, h);

    const yOver = h - (state.overV / maxV) * h;
    const yUnder = h - (state.underV / maxV) * h;

    ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
    ctx.fillRect(0, yOver, w, yUnder - yOver);

    ctx.strokeStyle = "rgba(239, 68, 68, 0.65)";
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, yOver);
    ctx.lineTo(w, yOver);
    ctx.moveTo(0, yUnder);
    ctx.lineTo(w, yUnder);
    ctx.stroke();
    ctx.setLineDash([]);

    if (state.history.length < 2) return;

    const stepX = w / (MAX_HISTORY - 1);

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    state.history.forEach((pt, idx) => {
      const x = idx * stepX;
      const y = h - Math.min(1, pt.v / maxV) * h;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.strokeStyle = "#a78bfa";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    state.history.forEach((pt, idx) => {
      const x = idx * stepX;
      const y = h - Math.min(1, pt.i / 3.0) * h;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px Consolas, monospace";
    ctx.fillText(`Over Trip: ${state.overV.toFixed(0)}V`, 10, Math.max(14, yOver - 5));
    ctx.fillText(`Under Trip: ${state.underV.toFixed(0)}V`, 10, Math.min(h - 6, yUnder + 13));
  }

  // Web Serial API integration for real ESP32 hardware
  function parseSerialTelemetryLine(line) {
    const vMatch = line.match(/Voltage:\s*([0-9.]+)\s*V/i);
    const iMatch = line.match(/Current:\s*([0-9.]+)\s*A/i);
    if (!vMatch || !iMatch) return false;

    const v = parseFloat(vMatch[1]);
    const i = parseFloat(iMatch[1]);
    const tMatch = line.match(/Temp:\s*([0-9.-]+)\s*C/i);
    state.measuredTemp = tMatch ? parseFloat(tMatch[1]) : 25.0;

    state.measuredVoltage = v;
    state.measuredCurrent = i;
    state.measuredPower = v * i;

    if (/under-voltage|under voltage/i.test(line)) {
      state.tripState = "STATE_TRIP_UNDERVOLTAGE";
      appendLogLine(line, "under");
    } else if (/over-voltage|over voltage/i.test(line)) {
      state.tripState = "STATE_TRIP_OVERVOLTAGE";
      appendLogLine(line, "over");
    } else {
      state.tripState = "STATE_NORMAL";
      appendLogLine(line, "ok");
    }

    updateBuzzerSound(state.tripState !== "STATE_NORMAL");
    recordHistoryPoint();
    updateUI();
    return true;
  }

  function showConnMsg(text, kind = "") {
    el.connPanel.classList.remove("hidden");
    el.connMsg.className = "conn-msg" + (kind ? ` ${kind}` : "");
    el.connMsg.textContent = text;
  }

  function hideConnPanelIfIdle() {
    if (state.mode === "sim" && !el.connMsg.textContent) {
      el.connPanel.classList.add("hidden");
    }
  }

  async function connectSerial() {
    if (!("serial" in navigator)) {
      const msg = "USB Serial is not available in this embedded view or browser. Open http://localhost:8080 in standalone Google Chrome / Microsoft Edge, or switch to Wi-Fi IP mode.";
      showConnMsg(msg, "err");
      appendLogLine(msg, "over");
      return;
    }

    if (state.serialConnected) {
      await disconnectSerial();
      return;
    }

    stopWifiPolling();

    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      state.serialPort = port;
      state.serialConnected = true;
      setMode("serial");

      el.serialDot.classList.add("connected");
      el.serialBtnText.textContent = "Disconnect ESP32";
      showConnMsg("Connected to ESP32 over USB Serial (115200 baud).", "ok");
      appendLogLine("Connected to ESP32 USB Serial at 115200 baud.", "sys");

      const textDecoder = new TextDecoderStream();
      state.serialPipeClosed = port.readable.pipeTo(textDecoder.writable);
      const reader = textDecoder.readable.getReader();
      state.serialReader = reader;

      let buffer = "";
      while (state.serialConnected) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";
        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (trimmed && !parseSerialTelemetryLine(trimmed)) {
            appendLogLine(trimmed, "sys");
          }
        }
      }
    } catch (err) {
      let friendly = `Serial error: ${err.message}`;
      if (err.name === "NotFoundError") {
        friendly = "No COM port selected. Plug in your ESP32 with a data USB cable and pick its COM port.";
      } else if (err.name === "NetworkError" || /failed to open/i.test(err.message)) {
        friendly = "Could not open COM port. Close Arduino IDE Serial Monitor / Plotter (only one app can use the COM port at a time) and retry.";
      } else if (err.name === "SecurityError") {
        friendly = "Web Serial blocked by embedded browser permissions. Open http://localhost:8080 directly in Chrome or Edge.";
      }
      showConnMsg(friendly, "err");
      appendLogLine(friendly, "over");
      await disconnectSerial(true);
    }
  }

  async function disconnectSerial(keepMsg = false) {
    state.serialConnected = false;
    try {
      if (state.serialReader) {
        await state.serialReader.cancel();
        state.serialReader = null;
      }
      if (state.serialPipeClosed) {
        await state.serialPipeClosed.catch(() => {});
        state.serialPipeClosed = null;
      }
      if (state.serialPort) {
        await state.serialPort.close();
        state.serialPort = null;
      }
    } catch (_) {
      // Ignore cleanup errors
    }
    el.serialDot.classList.remove("connected");
    el.serialBtnText.textContent = "Connect ESP32 (USB)";
    if (!keepMsg) {
      showConnMsg("USB Serial disconnected.", "");
    }
    appendLogLine("Serial port disconnected.", "sys");
  }

  function stopWifiPolling() {
    if (state.wifiTimer) {
      clearInterval(state.wifiTimer);
      state.wifiTimer = null;
    }
    el.btnConnectWifi.textContent = "Connect Wi-Fi";
  }

  async function pollWifiOnce() {
    try {
      const res = await fetch(`${state.wifiUrl}/api/telemetry`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = await res.json();

      state.measuredVoltage = Number(d.voltage) || 0;
      state.measuredCurrent = Number(d.current) || 0;
      state.measuredPower = Number(d.power) || (state.measuredVoltage * state.measuredCurrent);
      state.measuredTemp = typeof d.tempC === "number" ? d.tempC : 25.0;
      state.tripState = d.tripped ? "STATE_TRIP_OVERVOLTAGE" : "STATE_NORMAL";

      showConnMsg(`Connected to ESP32 Wi-Fi (${d.ip || state.wifiUrl})`, "ok");
      updateBuzzerSound(!!d.tripped);
      recordHistoryPoint();
      updateUI();

      const statusMsg = d.tripped ? "Relay trip due to over voltage condition" : "Normal condition (Relay reset)";
      appendLogLine(
        `Voltage: ${state.measuredVoltage.toFixed(1)} V | Current: ${state.measuredCurrent.toFixed(2)} A | Temp: ${state.measuredTemp.toFixed(1)} C | ${statusMsg}`,
        d.tripped ? "over" : "ok"
      );
    } catch (err) {
      showConnMsg(`Cannot reach ${state.wifiUrl}/api/telemetry (${err.message}). Make sure esp32_wifi_protection.ino is flashed and your PC is on the same Wi-Fi or ESP32-AC-Monitor hotspot.`, "err");
    }
  }

  function toggleWifiConnect() {
    if (state.wifiTimer) {
      stopWifiPolling();
      showConnMsg("Wi-Fi polling stopped.", "");
      return;
    }
    let raw = (el.inputEspIp.value || "").trim();
    if (!raw) raw = "http://192.168.4.1";
    if (!/^https?:\/\//i.test(raw)) raw = `http://${raw}`;
    state.wifiUrl = raw.replace(/\/+$/, "");

    setMode("wifi");
    if (window.location.protocol === "https:" && state.wifiUrl.startsWith("http://")) {
      showConnMsg(`Browsers block HTTP requests (${state.wifiUrl}) from an HTTPS page like GitHub Pages. Use 'USB Serial' on GitHub Pages, or open ${state.wifiUrl} / http://localhost:8080 directly for Wi-Fi mode.`, "err");
      return;
    }
    el.btnConnectWifi.textContent = "Disconnect Wi-Fi";
    showConnMsg(`Connecting to ${state.wifiUrl}...`, "");
    pollWifiOnce();
    state.wifiTimer = setInterval(pollWifiOnce, 600);
  }

  function setMode(newMode) {
    state.mode = newMode;
    el.btnModeSim.classList.toggle("active", newMode === "sim");
    el.btnModeSerial.classList.toggle("active", newMode === "serial");
    el.btnModeWifi.classList.toggle("active", newMode === "wifi");

    if (newMode === "sim") {
      stopWifiPolling();
      el.wifiConnectRow.classList.add("hidden");
      el.connMsg.textContent = "";
      hideConnPanelIfIdle();
    } else if (newMode === "serial") {
      stopWifiPolling();
      el.connPanel.classList.remove("hidden");
      el.wifiConnectRow.classList.add("hidden");
      if (!state.serialConnected) {
        showConnMsg("Close Arduino IDE Serial Monitor, open http://localhost:8080 in Chrome/Edge, then click 'Connect ESP32 (USB)'.", "");
      }
    } else if (newMode === "wifi") {
      el.connPanel.classList.remove("hidden");
      el.wifiConnectRow.classList.remove("hidden");
      if (!state.wifiTimer) {
        showConnMsg("Flash esp32_wifi_protection.ino to your ESP32, join 'ESP32-AC-Monitor' (or your router), and click Connect Wi-Fi.", "");
      }
    }
  }

  // Event bindings
  el.btnModeSim.addEventListener("click", () => setMode("sim"));
  el.btnModeSerial.addEventListener("click", () => setMode("serial"));
  el.btnModeWifi.addEventListener("click", () => setMode("wifi"));
  el.btnConnectSerial.addEventListener("click", connectSerial);
  el.btnConnectWifi.addEventListener("click", toggleWifiConnect);

  el.sliderVoltage.addEventListener("input", (e) => {
    state.sweepActive = false;
    el.btnSweep.classList.remove("active-sweep");
    el.btnSweep.textContent = "Run Auto Voltage Sweep Test";
    state.targetVoltage = parseFloat(e.target.value);
    el.sliderVoltageVal.textContent = `${state.targetVoltage.toFixed(1)} V`;
    stepSimulation();
  });

  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sweepActive = false;
      el.btnSweep.classList.remove("active-sweep");
      el.btnSweep.textContent = "Run Auto Voltage Sweep Test";
      setMode("sim");
      state.targetVoltage = parseFloat(btn.dataset.preset);
      el.sliderVoltage.value = state.targetVoltage;
      el.sliderVoltageVal.textContent = `${state.targetVoltage.toFixed(1)} V`;
      stepSimulation();
    });
  });

  el.btnSweep.addEventListener("click", () => {
    setMode("sim");
    state.sweepActive = !state.sweepActive;
    el.btnSweep.classList.toggle("active-sweep", state.sweepActive);
    el.btnSweep.textContent = state.sweepActive
      ? "Stop Auto Voltage Sweep"
      : "Run Auto Voltage Sweep Test";
  });

  function syncSettingsFromInputs() {
    const u = parseFloat(el.inputUnderV.value);
    const o = parseFloat(el.inputOverV.value);
    const h = parseFloat(el.inputHystV.value);
    if (!Number.isNaN(u)) state.underV = u;
    if (!Number.isNaN(o)) state.overV = Math.max(state.underV + 2, o);
    if (!Number.isNaN(h)) state.hystV = Math.max(0, h);
    state.loadWatts = parseInt(el.selectLoadWatts.value, 10) || 100;
    state.relayActiveLow = el.chkRelayActiveLow.checked;
    state.buzzerAudioEnabled = el.chkBuzzerAudio.checked;
    state.simNoise = el.chkSimNoise.checked;
    refreshCodePreview();
    stepSimulation();
  }

  [
    el.inputUnderV,
    el.inputOverV,
    el.inputHystV,
    el.selectLoadWatts,
    el.chkRelayActiveLow,
    el.chkBuzzerAudio,
    el.chkSimNoise,
  ].forEach((input) => input.addEventListener("change", syncSettingsFromInputs));

  el.tabScope.addEventListener("click", () => {
    state.activeChartTab = "scope";
    el.tabScope.classList.add("active");
    el.tabHistory.classList.remove("active");
    el.scopeCanvas.classList.remove("hidden");
    el.historyCanvas.classList.add("hidden");
  });

  el.tabHistory.addEventListener("click", () => {
    state.activeChartTab = "history";
    el.tabHistory.classList.add("active");
    el.tabScope.classList.remove("active");
    el.historyCanvas.classList.remove("hidden");
    el.scopeCanvas.classList.add("hidden");
    drawHistoryChart();
  });

  el.btnPauseLog.addEventListener("click", () => {
    state.logPaused = !state.logPaused;
    el.btnPauseLog.textContent = state.logPaused ? "Resume" : "Pause";
  });

  el.btnClearLog.addEventListener("click", () => {
    el.serialLog.innerHTML = "";
  });

  el.btnCopyCode.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(generateInoCode());
      el.btnCopyCode.textContent = "Copied!";
      setTimeout(() => {
        el.btnCopyCode.textContent = "Copy Code";
      }, 1500);
    } catch (_) {
      appendLogLine("Clipboard copy blocked by browser.", "sys");
    }
  });

  el.btnDownloadCode.addEventListener("click", () => {
    const blob = new Blob([generateInoCode()], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "esp32_protection.ino";
    a.click();
    URL.revokeObjectURL(url);
  });

  // Init
  refreshCodePreview();
  appendLogLine("Simulator initialized (230V -> 115V, 100W bulb, DS18B20 GPIO 4, Buzzer GPIO 25).", "sys");
  stepSimulation();
  setInterval(stepSimulation, 500);
  requestAnimationFrame(animateVisuals);
})();
