# LUMEN — Voice-Controlled Smart Home Panel

A browser-based smart home control panel with virtual devices, controlled by
typed commands or live voice (Web Speech API). No hardware required.

## Project structure

```
lumen-project/
├── index.html      # Page structure / markup
├── css/
│   └── styles.css  # All styling, animations, theming (CSS variables)
├── js/
│   └── app.js      # Device state, command parser, voice recognition, rendering
└── README.md
```

## Running it

Just open `index.html` in a browser. No build step, no server, no dependencies
to install — it's plain HTML/CSS/JS.

For voice input to work you generally need to serve it over `http(s)://` or
`file://` in **Chrome or Edge (desktop or Android)** — Safari and Firefox
don't implement `SpeechRecognition`. If you want a local server instead of
opening the file directly:

```bash
# from inside lumen-project/
python3 -m http.server 8000
# then visit http://localhost:8000
```

## How it works

- **`js/app.js`** holds everything:
  - `rooms` — the device data model (rooms → devices → state)
  - `parseCommand()` — keyword/intent parser that turns a sentence into a
    room, device type, action, and optional numeric value
  - `runRoutine()` — multi-device macros ("good night", "I'm leaving", etc.)
  - Voice input via `SpeechRecognition`, with an `AnalyserNode`-driven
    waveform visualizer and Web Audio chime feedback
  - `render()` / `renderGrid()` / `renderEnergy()` / `renderLog()` — all DOM
    updates, no framework
- **`css/styles.css`** is token-driven — all colors, fonts, and spacing come
  from CSS variables in `:root`, so re-theming means editing one block.

## Try these commands

- "turn on living room light"
- "set bedroom AC to 22 degrees"
- "turn off all lights"
- "lock the front door"
- "increase kitchen fan speed"
- "good night" / "good morning" / "I'm leaving" / "I'm home"

## Extending toward real hardware

Swap the in-memory `rooms` array in `app.js` for calls to a Raspberry Pi or
ESP32 over MQTT/HTTP — the parser, UI, and voice layer don't need to change,
since they only depend on the shape of the `rooms`/`devices` objects.
