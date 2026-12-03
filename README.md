# ESP32 AC Protection & Telemetry Dashboard

Interactive web dashboard, simulator, and ESP32 firmware for monitoring a **230 V → 115 V** transformer output with a **100 W** bulb load, relay trip protection, buzzer alarm, and DS18B20 room temperature sensor.

## Hardware Pinout
| Component | ESP32 Pin | Wiring |
|---|---|---|
| ZMPT101B Voltage Sensor | `GPIO 34` | Parallel across 115 V transformer output |
| ACS712 / ACS171 Current Sensor | `GPIO 35` | Series between 100 W bulb and Relay `NC` |
| DS18B20 Temperature Sensor | `GPIO 4` | Data pin with 4.7 kΩ pull-up to 3.3 V |
| Relay Module (`COM`–`NC`) | `GPIO 23` | `COM` → 115 V (+), `NC` → ACS712 → Bulb → 115 V (−) |
| Buzzer | `GPIO 25` | Buzzer (+) → `GPIO 25`, Buzzer (−) → `GND` |

## Files
- `index.html`, `styles.css`, `app.js` — Static dashboard supporting **Simulator**, **USB Serial (Web Serial API in Chrome/Edge)**, and **Wi-Fi IP** modes.
- `esp32_wifi_protection/esp32_wifi_protection.ino` + `esp32_wifi_protection/web_ui.h` — ESP32 firmware that hosts its own live web page over Wi-Fi (`http://192.168.4.1` AP or router IP) using your over-voltage protection logic (`> 130 V` trip, `<= 127 V` reset, `2000 ms` hold).
- `esp32_protection.ino` — Standalone USB Serial sketch.

## Publish on GitHub Pages (No Git CLI Required)
1. Create a new public repository on [GitHub](https://github.com/new) (for example `esp32-ac-protection`).
2. Click **Add file → Upload files** and upload all files/folders from `c:\Users\ACER PC\Downloads\project` (`index.html`, `styles.css`, `app.js`, `.nojekyll`, `README.md`, `esp32_protection.ino`, and `esp32_wifi_protection/`).
3. Go to **Settings → Pages**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)` → click **Save**.
4. After ~1 minute, GitHub Pages gives you an HTTPS URL:
   `https://<your-github-username>.github.io/<repo-name>/`
5. Open that HTTPS URL in **Google Chrome** or **Microsoft Edge** to use **Simulator Mode** or click **Connect ESP32 (USB)** to connect directly to your ESP32 over USB Web Serial.
