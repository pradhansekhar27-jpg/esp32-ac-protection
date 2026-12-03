#pragma once
#include <pgmspace.h>

const char WEB_UI_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ESP32 AC Over-Voltage Protection &amp; Telemetry</title>
  <style>
    :root {
      --bg: #070b14;
      --card: #0f172a;
      --card2: #162038;
      --border: #24324d;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --ok: #10b981;
      --warn: #f59e0b;
      --bad: #ef4444;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      background: radial-gradient(circle at 15% 0%, #101b33 0%, var(--bg) 60%);
      color: var(--text);
      padding: 16px;
      line-height: 1.4;
    }
    .wrap { max-width: 1240px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .topbar {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
      background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px;
    }
    h1 { font-size: 1.1rem; font-weight: 700; }
    .sub { font-size: 0.78rem; color: var(--muted); margin-top: 2px; }
    .pill {
      display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px;
      border-radius: 999px; font-size: 0.78rem; font-weight: 700; border: 1px solid transparent;
    }
    .pill-ok { background: rgba(16,185,129,.15); color: #34d399; border-color: rgba(16,185,129,.4); }
    .pill-over { background: rgba(239,68,68,.15); color: #f87171; border-color: rgba(239,68,68,.4); }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
    .kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 12px;
      padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; min-width: 0;
    }
    .klabel { font-size: 0.75rem; color: var(--muted); font-weight: 600; display: flex; justify-content: space-between; gap: 6px; }
    .pin { font-family: monospace; font-size: 0.68rem; color: #7dd3fc; background: rgba(56,189,248,.12); padding: 1px 6px; border-radius: 5px; white-space: nowrap; }
    .kval { font-family: monospace; font-size: 1.75rem; font-weight: 700; }
    .kunit { font-size: 0.82rem; color: var(--muted); margin-left: 4px; }
    .kfoot { font-size: 0.75rem; color: var(--muted); }
    .grid { display: grid; grid-template-columns: 1.45fr 1fr; gap: 14px; }
    .col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
    h2 { font-size: 0.96rem; font-weight: 700; }
    svg { width: 100%; height: auto; display: block; border-radius: 10px; border: 1px solid var(--border); background: #0b1120; }
    canvas { width: 100%; height: 200px; display: block; border-radius: 10px; border: 1px solid var(--border); background: #09101f; }
    .form { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
    .field { display: flex; flex-direction: column; gap: 4px; }
    .field label { font-size: 0.74rem; color: var(--muted); font-weight: 600; }
    .field input, .field select {
      background: #09101f; border: 1px solid var(--border); border-radius: 8px;
      color: var(--text); font-family: monospace; font-size: 0.84rem; padding: 7px 9px;
    }
    .btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
    button {
      border: 1px solid var(--border); background: var(--card2); color: var(--text);
      font-weight: 600; font-size: 0.8rem; padding: 8px 12px; border-radius: 8px; cursor: pointer;
    }
    button:hover { background: #1e293b; }
    .btn-primary { background: #0284c7; border-color: #38bdf8; }
    .btn-primary:hover { background: #0369a1; }
    .btn-danger { background: rgba(239,68,68,.18); border-color: rgba(239,68,68,.5); color: #fca5a5; }
    .log {
      background: #070b14; border: 1px solid var(--border); border-radius: 10px;
      padding: 10px; height: 175px; overflow-y: auto; font-family: monospace; font-size: 0.74rem; line-height: 1.5;
    }
    @media (max-width: 1080px) {
      .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 520px) {
      .kpis, .form { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div>
        <h1>ESP32 AC Over-Voltage Protection &amp; Telemetry</h1>
        <p class="sub" id="netInfo">Connecting to ESP32...</p>
      </div>
      <div id="statusPill" class="pill pill-ok"><span class="dot"></span><span id="statusText">NORMAL &bull; RELAY RESET</span></div>
    </header>

    <section class="kpis">
      <article class="card">
        <div class="klabel"><span>Voltage (ZMPT101B)</span><span class="pin">GPIO 34</span></div>
        <div><span class="kval" id="vVal">--.-</span><span class="kunit">V RMS</span></div>
        <div class="kfoot">Trip &gt; <strong id="vTripRef">130.0 V</strong> &bull; Reset &le; <strong id="vResetRef">127.0 V</strong></div>
      </article>
      <article class="card">
        <div class="klabel"><span>Current (ACS712)</span><span class="pin">GPIO 35</span></div>
        <div><span class="kval" id="iVal">-.--</span><span class="kunit">A RMS</span></div>
        <div class="kfoot" id="iNote">100W Bulb Load</div>
      </article>
      <article class="card">
        <div class="klabel"><span>Active Power</span><span class="pin">V &times; I</span></div>
        <div><span class="kval" id="pVal">--.-</span><span class="kunit">W</span></div>
        <div class="kfoot" id="pNote">Waiting for reading</div>
      </article>
      <article class="card">
        <div class="klabel"><span>Room Temp (DS18B20)</span><span class="pin">GPIO 4</span></div>
        <div><span class="kval" id="tVal">25.0</span><span class="kunit">&deg;C</span></div>
        <div class="kfoot" id="tNote">77.0 &deg;F &bull; Room temperature</div>
      </article>
      <article class="card">
        <div class="klabel"><span>Relay &amp; Buzzer</span><span class="pin">GPIO 23 / 25</span></div>
        <div><span class="kval" style="font-size:1.3rem" id="rVal">--</span></div>
        <div class="kfoot" id="rPin">Relay: -- | Buzzer: OFF</div>
      </article>
    </section>

    <main class="grid">
      <div class="col">
        <section class="card">
          <h2>Live Circuit State</h2>
          <svg viewBox="0 0 760 270">
            <rect x="14" y="65" width="90" height="90" rx="8" fill="#131c31" stroke="#334155"/>
            <text x="59" y="92" text-anchor="middle" fill="#94a3b8" font-size="10">230V -> 115V</text>
            <text x="59" y="112" text-anchor="middle" fill="#fbbf24" font-size="12" font-weight="700" id="svgV">115.0 V</text>
            <text x="59" y="132" text-anchor="middle" fill="#94a3b8" font-size="9">TRANSFORMER</text>

            <line x1="104" y1="90" x2="290" y2="90" stroke="#f59e0b" stroke-width="2.5"/>
            <line x1="104" y1="135" x2="640" y2="135" stroke="#94a3b8" stroke-width="2.5"/>

            <line x1="175" y1="90" x2="175" y2="175" stroke="#3b82f6" stroke-dasharray="4 3"/>
            <line x1="195" y1="135" x2="195" y2="175" stroke="#94a3b8" stroke-dasharray="4 3"/>
            <rect x="135" y="175" width="102" height="58" rx="8" fill="#172554" stroke="#3b82f6"/>
            <text x="186" y="196" text-anchor="middle" fill="#93c5fd" font-size="10" font-weight="700">ZMPT101B</text>
            <text x="186" y="214" text-anchor="middle" fill="#cbd5e1" font-size="10" id="svgZmpt">GPIO34: --</text>

            <rect x="290" y="52" width="114" height="66" rx="8" fill="#131c31" stroke="#475569"/>
            <text x="347" y="70" text-anchor="middle" fill="#cbd5e1" font-size="10" font-weight="700">RELAY (GPIO 23)</text>
            <circle cx="306" cy="90" r="4.5" fill="#fbbf24"/>
            <circle cx="388" cy="90" r="4.5" fill="#10b981"/>
            <circle cx="388" cy="74" r="3.5" fill="#64748b"/>
            <line id="svgArm" x1="306" y1="90" x2="384" y2="90" stroke="#10b981" stroke-width="3" stroke-linecap="round"/>
            <text id="svgRelay" x="347" y="110" text-anchor="middle" fill="#10b981" font-size="9.5" font-weight="700">NC CLOSED</text>

            <line id="svgW1" x1="392" y1="90" x2="440" y2="90" stroke="#10b981" stroke-width="2.5"/>
            <rect x="440" y="64" width="104" height="52" rx="8" fill="#172554" stroke="#8b5cf6"/>
            <text x="492" y="84" text-anchor="middle" fill="#c4b5fd" font-size="10" font-weight="700">ACS712</text>
            <text x="492" y="102" text-anchor="middle" fill="#cbd5e1" font-size="10" id="svgAcs">GPIO35: --</text>

            <line id="svgW2" x1="544" y1="90" x2="640" y2="90" stroke="#10b981" stroke-width="2.5"/>
            <circle id="svgBulb" cx="672" cy="112" r="24" fill="#fef08a" stroke="#f59e0b" stroke-width="2.5"/>
            <line x1="640" y1="90" x2="648" y2="112" stroke="#94a3b8" stroke-width="2"/>
            <line x1="640" y1="135" x2="648" y2="112" stroke="#94a3b8" stroke-width="2"/>
            <text x="672" y="155" text-anchor="middle" fill="#e2e8f0" font-size="10" font-weight="700">100W BULB</text>
            <text id="svgBulbTxt" x="672" y="170" text-anchor="middle" fill="#fbbf24" font-size="10">ON</text>

            <rect x="290" y="175" width="254" height="58" rx="8" fill="#0f172a" stroke="#38bdf8"/>
            <text x="417" y="196" text-anchor="middle" fill="#38bdf8" font-size="11" font-weight="700">ESP32 OVER-VOLTAGE GUARD</text>
            <text id="svgWindow" x="417" y="215" text-anchor="middle" fill="#94a3b8" font-size="10">Trip &gt; 130V | Reset &le; 127V | Hold 2s</text>

            <line x1="544" y1="194" x2="588" y2="194" stroke="#f97316" stroke-dasharray="4 3"/>
            <rect x="588" y="175" width="152" height="38" rx="7" fill="#172554" stroke="#f97316"/>
            <text id="svgTemp" x="664" y="198" text-anchor="middle" fill="#fed7aa" font-size="10" font-weight="700">DS18B20 (GPIO 4): 25.0 C</text>

            <line x1="544" y1="224" x2="588" y2="236" stroke="#ef4444" stroke-dasharray="4 3"/>
            <rect id="svgBuzBox" x="588" y="220" width="152" height="38" rx="7" fill="#131c31" stroke="#475569"/>
            <text id="svgBuz" x="664" y="243" text-anchor="middle" fill="#94a3b8" font-size="10" font-weight="700">BUZZER (GPIO 25): SILENT</text>
          </svg>
        </section>

        <section class="card">
          <h2>Voltage &amp; Current Trend</h2>
          <canvas id="trendCanvas" width="700" height="200"></canvas>
        </section>
      </div>

      <div class="col">
        <section class="card">
          <h2>Over-Voltage &amp; Relay Controls</h2>
          <div class="form">
            <div class="field">
              <label for="inOver">Over-Voltage Trip (V)</label>
              <input id="inOver" type="number" step="0.5" value="130.0" />
            </div>
            <div class="field">
              <label for="inHyst">Hysteresis (V)</label>
              <input id="inHyst" type="number" step="0.5" value="3.0" />
            </div>
            <div class="field">
              <label for="inHold">Trip Hold Time (ms)</label>
              <input id="inHold" type="number" step="100" value="2000" />
            </div>
            <div class="field">
              <label for="inMode">Protection Mode</label>
              <select id="inMode">
                <option value="AUTO">AUTO (Trip &gt; 130V)</option>
                <option value="FORCE_TRIP">FORCE TRIP (OFF)</option>
              </select>
            </div>
          </div>
          <div class="btns">
            <button class="btn-primary" id="btnSave" type="button">Apply Settings</button>
            <button class="btn-danger" id="btnTripNow" type="button">Manual Trip</button>
            <button id="btnAutoMode" type="button">Resume Auto</button>
            <button id="btnMuteBuz" type="button">Mute Buzzer</button>
          </div>
          <div class="kfoot" id="holdStatus">Trip hold status: Ready</div>
        </section>

        <section class="card">
          <h2>Live Telemetry Log</h2>
          <div id="logBox" class="log"></div>
        </section>
      </div>
    </main>
  </div>

  <script>
    const hist = [];
    let syncedInputs = false;
    let buzzerMuted = false;

    function addLog(msg, color) {
      const box = document.getElementById("logBox");
      const d = document.createElement("div");
      d.style.color = color || "#cbd5e1";
      d.textContent = "[" + new Date().toTimeString().slice(0, 8) + "] " + msg;
      box.appendChild(d);
      while (box.children.length > 60) box.removeChild(box.firstChild);
      box.scrollTop = box.scrollHeight;
    }

    function drawChart(overV, resetV) {
      const c = document.getElementById("trendCanvas");
      const ctx = c.getContext("2d");
      const w = c.width, h = c.height, maxV = 160;
      ctx.clearRect(0, 0, w, h);

      const yOver = h - (overV / maxV) * h;
      const yReset = h - (resetV / maxV) * h;

      ctx.fillStyle = "rgba(16,185,129,0.12)";
      ctx.fillRect(0, yOver, w, h - yOver);

      ctx.strokeStyle = "rgba(239,68,68,0.75)";
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(0, yOver); ctx.lineTo(w, yOver);
      ctx.stroke();

      ctx.strokeStyle = "rgba(245,158,11,0.65)";
      ctx.beginPath();
      ctx.moveTo(0, yReset); ctx.lineTo(w, yReset);
      ctx.stroke();
      ctx.setLineDash([]);

      if (hist.length < 2) return;
      const dx = w / 79;

      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      hist.forEach((p, idx) => {
        const x = idx * dx;
        const y = h - Math.min(1, p.v / maxV) * h;
        idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.strokeStyle = "#a78bfa";
      ctx.lineWidth = 2;
      ctx.beginPath();
      hist.forEach((p, idx) => {
        const x = idx * dx;
        const y = h - Math.min(1, p.i / 3.0) * h;
        idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    function updateView(d) {
      document.getElementById("vVal").textContent = d.voltage.toFixed(1);
      document.getElementById("vTripRef").textContent = d.overV.toFixed(1) + " V";
      document.getElementById("vResetRef").textContent = d.resetV.toFixed(1) + " V";
      document.getElementById("iVal").textContent = d.current.toFixed(2);
      document.getElementById("pVal").textContent = d.power.toFixed(1);

      const tC = typeof d.tempC === "number" ? d.tempC : 25.0;
      document.getElementById("tVal").textContent = tC.toFixed(1);
      document.getElementById("tNote").textContent = (tC * 9 / 5 + 32).toFixed(1) + " \u00B0F \u2022 " + (d.hasValidTemp ? "Sensor OK" : "Room fallback");

      buzzerMuted = !!d.buzzerMuted;
      document.getElementById("btnMuteBuz").textContent = buzzerMuted ? "Unmute Buzzer" : "Mute Buzzer";
      document.getElementById("rVal").textContent = d.tripped ? "NC OPEN" : "NC CLOSED";
      document.getElementById("rPin").textContent = "Relay: " + d.relayLevel + " | Buzzer: " + (d.buzzerOn ? "ON" : (buzzerMuted ? "MUTED" : "OFF"));
      document.getElementById("iNote").textContent = d.tripped ? "Circuit opened by relay" : "100W Bulb Load";
      document.getElementById("pNote").textContent = d.tripped ? "Bulb OFF (Tripped)" : "Bulb glowing normally";
      document.getElementById("netInfo").textContent = "ESP32 IP: " + d.ip + " | Wi-Fi RSSI: " + d.rssi + " dBm | Mode: " + d.manualOverride;

      const holdTxt = d.tripped
        ? (d.holdRemainingMs > 0 ? "Trip hold active: " + d.holdRemainingMs + " ms remaining" : "Hold elapsed — resets <= " + d.resetV.toFixed(1) + " V")
        : "Normal condition (Relay reset)";
      document.getElementById("holdStatus").textContent = holdTxt;

      const pill = document.getElementById("statusPill");
      const stxt = document.getElementById("statusText");
      pill.className = "pill";
      if (!d.tripped) {
        pill.classList.add("pill-ok");
        stxt.textContent = "NORMAL \u2022 RELAY RESET";
      } else {
        pill.classList.add("pill-over");
        stxt.textContent = d.manualOverride === "FORCE_TRIP" ? "MANUAL TRIP \u2022 LIGHT OFF" : "OVER-VOLTAGE TRIP \u2022 LIGHT OFF";
      }

      document.getElementById("svgV").textContent = d.voltage.toFixed(1) + " V";
      document.getElementById("svgZmpt").textContent = "GPIO34: " + d.voltage.toFixed(1) + "V";
      document.getElementById("svgAcs").textContent = "GPIO35: " + d.current.toFixed(2) + "A";
      document.getElementById("svgTemp").textContent = "DS18B20 (GPIO 4): " + tC.toFixed(1) + " C";
      document.getElementById("svgWindow").textContent = "Trip > " + d.overV.toFixed(1) + "V | Reset <= " + d.resetV.toFixed(1) + "V | Hold " + (d.holdMs / 1000).toFixed(1) + "s";

      const buzBox = document.getElementById("svgBuzBox");
      const buzTxt = document.getElementById("svgBuz");
      if (d.buzzerOn) {
        buzBox.setAttribute("stroke", "#ef4444");
        buzBox.setAttribute("fill", "rgba(239,68,68,0.18)");
        buzTxt.textContent = "BUZZER (GPIO 25): ALARM ON";
        buzTxt.setAttribute("fill", "#fca5a5");
      } else {
        buzBox.setAttribute("stroke", "#475569");
        buzBox.setAttribute("fill", "#131c31");
        buzTxt.textContent = buzzerMuted ? "BUZZER (GPIO 25): MUTED" : "BUZZER (GPIO 25): SILENT";
        buzTxt.setAttribute("fill", "#94a3b8");
      }

      const arm = document.getElementById("svgArm");
      const w1 = document.getElementById("svgW1");
      const w2 = document.getElementById("svgW2");
      const bulb = document.getElementById("svgBulb");
      const rtxt = document.getElementById("svgRelay");
      const btxt = document.getElementById("svgBulbTxt");

      if (d.tripped) {
        arm.setAttribute("x2", "386"); arm.setAttribute("y2", "75"); arm.setAttribute("stroke", "#ef4444");
        w1.setAttribute("stroke", "#475569"); w2.setAttribute("stroke", "#475569");
        bulb.setAttribute("fill", "#1e293b"); bulb.setAttribute("stroke", "#475569");
        rtxt.textContent = "NC OPEN"; rtxt.setAttribute("fill", "#f87171");
        btxt.textContent = "OFF"; btxt.setAttribute("fill", "#f87171");
      } else {
        arm.setAttribute("x2", "384"); arm.setAttribute("y2", "90"); arm.setAttribute("stroke", "#10b981");
        w1.setAttribute("stroke", "#10b981"); w2.setAttribute("stroke", "#10b981");
        bulb.setAttribute("fill", "#fef08a"); bulb.setAttribute("stroke", "#f59e0b");
        rtxt.textContent = "NC CLOSED"; rtxt.setAttribute("fill", "#10b981");
        btxt.textContent = "GLOWING"; btxt.setAttribute("fill", "#fbbf24");
      }

      if (!syncedInputs) {
        document.getElementById("inOver").value = d.overV;
        document.getElementById("inHyst").value = d.hystV;
        document.getElementById("inHold").value = d.holdMs;
        document.getElementById("inMode").value = d.manualOverride;
        syncedInputs = true;
      }

      hist.push({ v: d.voltage, i: d.current });
      if (hist.length > 80) hist.shift();
      drawChart(d.overV, d.resetV);

      const statusMsg = d.tripped ? "Relay trip due to over voltage condition" : "Normal condition (Relay reset)";
      const line = "Voltage: " + d.voltage.toFixed(1) + " V | Current: " + d.current.toFixed(2) + " A | Temp: " + tC.toFixed(1) + " C | " + statusMsg;
      addLog(line, d.tripped ? "#f87171" : "#34d399");
    }

    async function pollTelemetry() {
      try {
        const res = await fetch("/api/telemetry");
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        updateView(data);
      } catch (e) {
        document.getElementById("netInfo").textContent = "Reconnecting to ESP32... (" + e.message + ")";
      }
    }

    async function sendSettings(overrideMode, muteVal) {
      const overV = parseFloat(document.getElementById("inOver").value);
      const hystV = parseFloat(document.getElementById("inHyst").value);
      const holdMs = parseInt(document.getElementById("inHold").value, 10);
      const mode = overrideMode || document.getElementById("inMode").value;
      const mute = typeof muteVal === "number" ? muteVal : (buzzerMuted ? 1 : 0);
      document.getElementById("inMode").value = mode;

      const qs = new URLSearchParams({ overV, hystV, holdMs, mode, mute }).toString();
      try {
        const res = await fetch("/api/settings?" + qs, { method: "POST" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        pollTelemetry();
      } catch (e) {
        document.getElementById("holdStatus").textContent = "Failed to save: " + e.message;
      }
    }

    document.getElementById("btnSave").addEventListener("click", () => sendSettings());
    document.getElementById("btnTripNow").addEventListener("click", () => sendSettings("FORCE_TRIP"));
    document.getElementById("btnAutoMode").addEventListener("click", () => sendSettings("AUTO"));
    document.getElementById("btnMuteBuz").addEventListener("click", () => sendSettings(undefined, buzzerMuted ? 0 : 1));

    pollTelemetry();
    setInterval(pollTelemetry, 600);
  </script>
</body>
</html>
)rawliteral";
