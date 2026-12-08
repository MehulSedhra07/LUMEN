/* ============================= STATE ============================= */
const ICONS = {
  light:  `<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.4c.6.5 1 1.3 1 2.1v.5h6v-.5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>`,
  fan:    `<circle cx="12" cy="12" r="1.6"/><path d="M12 12c0-3 1.5-6 4-6s2 3.5 0 5-4 1-4 1zM12 12c-3 0-6-1.5-6-4s3.5-2 5 0 1 4 1 4zM12 12c0 3-1.5 6-4 6s-2-3.5 0-5 4-1 4-1zM12 12c3 0 6 1.5 6 4s-3.5 2-5 0-1-4-1-4z"/>`,
  tv:     `<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M9 21h6M12 17v4"/>`,
  thermostat: `<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>`,
  lock:   `<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>`
};

let rooms = [
  { id:'living-room', name:'Living Room', devices:[
    { id:'lr-light', name:'Main Light', room:'living-room', type:'light', on:true, brightness:70 },
    { id:'lr-fan', name:'Ceiling Fan', room:'living-room', type:'fan', on:false, speed:2 },
    { id:'lr-tv', name:'TV', room:'living-room', type:'tv', on:false },
  ]},
  { id:'bedroom', name:'Bedroom', devices:[
    { id:'br-light', name:'Bedside Light', room:'bedroom', type:'light', on:false, brightness:40 },
    { id:'br-ac', name:'AC', room:'bedroom', type:'thermostat', on:true, temp:23 },
  ]},
  { id:'kitchen', name:'Kitchen', devices:[
    { id:'kt-light', name:'Ceiling Light', room:'kitchen', type:'light', on:true, brightness:100 },
    { id:'kt-fan', name:'Exhaust Fan', room:'kitchen', type:'fan', on:false, speed:1 },
  ]},
  { id:'entrance', name:'Entrance', devices:[
    { id:'front-door', name:'Front Door', room:'entrance', type:'lock', locked:true },
  ]},
];

const ROOM_ALIASES = {
  'living room':'living-room', 'living':'living-room', 'lounge':'living-room', 'hall':'living-room',
  'bedroom':'bedroom', 'bed room':'bedroom', 'bed':'bedroom',
  'kitchen':'kitchen',
  'entrance':'entrance', 'front door':'entrance', 'door':'entrance', 'main door':'entrance',
};
const DEVICE_ALIASES = {
  'light':'light', 'lights':'light', 'lamp':'light', 'bulb':'light',
  'fan':'fan', 'fans':'fan', 'ceiling fan':'fan', 'exhaust fan':'fan',
  'tv':'tv', 'television':'tv',
  'ac':'thermostat', 'a.c.':'thermostat', 'air conditioner':'thermostat', 'thermostat':'thermostat', 'temperature':'thermostat', 'climate':'thermostat',
  'lock':'lock', 'door':'lock', 'front door':'lock',
};

let activeRoom = 'all';
let logs = [];
let activeMode = localStorage.getItem('lumen-mode') || 'balanced';
let ambientAudio = false;

/* ============================= HELPERS ============================= */
function allDevices(){ return rooms.flatMap(r=>r.devices); }
function findDevicesByRoomAndType(roomId, type){
  return allDevices().filter(d => (roomId==='all'||!roomId||d.room===roomId) && (!type||d.type===type));
}
function roomName(id){ return (rooms.find(r=>r.id===id)||{}).name || id; }

function log(type, text){
  logs.push({time:new Date(), type, text});
  renderLog();
}

/* ---------- TOASTS ---------- */
const toastContainer = document.getElementById('toast-container');
function toast(text, type='success'){
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = text;
  toastContainer.appendChild(el);
  setTimeout(()=>{
    el.classList.add('leaving');
    setTimeout(()=> el.remove(), 220);
  }, 3400);
}

/* ---------- SOUND FEEDBACK ---------- */
let sfxCtx = null;
function playTone(freq, duration=0.12, type='sine', gainVal=0.05, delay=0){
  try{
    if(!sfxCtx) sfxCtx = new (window.AudioContext||window.webkitAudioContext)();
    const t0 = sfxCtx.currentTime + delay;
    const osc = sfxCtx.createOscillator();
    const gain = sfxCtx.createGain();
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainVal, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain); gain.connect(sfxCtx.destination);
    osc.start(t0); osc.stop(t0 + duration + 0.02);
  } catch(e){ /* audio unavailable — fail silently */ }
}
function chime(kind){
  if(kind==='success'){ playTone(880,0.08); playTone(1180,0.11,'sine',0.045,0.07); }
  else if(kind==='error'){ playTone(220,0.16,'sine',0.06); }
  else if(kind==='routine'){ playTone(660,0.09); playTone(880,0.09,'sine',0.045,0.09); playTone(1100,0.13,'sine',0.04,0.18); }
}

/* ---------- CLOCK ---------- */
function updateClock(){
  const el = document.getElementById('clock');
  if(el) el.textContent = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit'});
}
setInterval(updateClock, 1000);

/* ---------- ENERGY WIDGET ---------- */
const WATTAGE = { light:9, fan:35, tv:60, thermostat:900 };
function computeEnergy(){
  let watts=0, active=0; const temps=[];
  allDevices().forEach(d=>{
    if(d.type==='light' && d.on){ watts += WATTAGE.light*(d.brightness/100); active++; }
    else if(d.type==='fan' && d.on){ watts += WATTAGE.fan*(d.speed/5); active++; }
    else if(d.type==='tv' && d.on){ watts += WATTAGE.tv; active++; }
    else if(d.type==='thermostat' && d.on){ watts += WATTAGE.thermostat*0.3; active++; temps.push(d.temp); }
    if(d.type==='lock' && !d.locked) active++;
  });
  const avgTemp = temps.length ? temps.reduce((a,b)=>a+b,0)/temps.length : null;
  return { watts: Math.round(watts), active, avgTemp };
}
function animateNumber(el, from, to, fmt){
  const start = performance.now(); const dur = 420;
  function step(now){
    const p = Math.min(1, (now-start)/dur);
    const eased = 1 - Math.pow(1-p, 3);
    el.textContent = fmt(from + (to-from)*eased);
    if(p<1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
let lastWatts = 0;
function renderEnergy(){
  const {watts, active, avgTemp} = computeEnergy();
  animateNumber(document.getElementById('stat-watts'), lastWatts, watts, v => Math.round(v)+' W');
  lastWatts = watts;
  document.getElementById('stat-active').textContent = active;
  document.getElementById('stat-temp').textContent = avgTemp!==null ? avgTemp.toFixed(1)+'°C' : '—';
}

function speak(text){
  if(!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.02; u.pitch = 1.0;
  orb.classList.add('speaking');
  u.onend = ()=> orb.classList.remove('speaking');
  window.speechSynthesis.speak(u);
}

/* ============================= PARSER ============================= */
function parseCommand(raw){
  const text = raw.toLowerCase().trim().replace(/[.?!]/g,'');
  if(!text) return {ok:false, msg:"I didn't catch a command."};

  // --- routines ---
  if(/good ?night/.test(text)) return runRoutine('night');
  if(/good ?morning/.test(text)) return runRoutine('morning');
  if(/(i'?m|i am) leaving|leaving home|leaving the house/.test(text)) return runRoutine('leaving');
  if(/(i'?m|i am) (home|back)|arriv(ed|ing)/.test(text)) return runRoutine('arriving');

  // --- everything off ---
  if(/turn off (everything|all devices)/.test(text)){
    allDevices().forEach(d=>{ if('on' in d) d.on=false; if('locked' in d) d.locked=true; });
    render();
    return {ok:true, msg:"Turned off every device and secured all locks."};
  }

  // --- detect room ---
  let roomId = null;
  for(const alias in ROOM_ALIASES){
    if(text.includes(alias)){ roomId = ROOM_ALIASES[alias]; break; }
  }
  const isAll = /\ball\b/.test(text);

  // --- detect device type ---
  let deviceType = null;
  for(const alias in DEVICE_ALIASES){
    if(text.includes(alias)){ deviceType = DEVICE_ALIASES[alias]; break; }
  }

  if(!deviceType) return {ok:false, msg:"I couldn't tell which device you mean."};

  // --- detect number ---
  const numMatch = text.match(/-?\d+/);
  const num = numMatch ? parseInt(numMatch[0],10) : null;

  // --- detect action ---
  let action = null;
  if(/\b(lock)\b/.test(text) && deviceType==='lock') action='lock';
  else if(/\b(unlock)\b/.test(text) && deviceType==='lock') action='unlock';
  else if(/turn on|switch on|activate|enable/.test(text)) action='on';
  else if(/turn off|switch off|deactivate|disable/.test(text)) action='off';
  else if(/set|dim to|brighten to/.test(text) && num!==null) action='set';
  else if(/increase|raise|turn up|brighten|speed up/.test(text)) action='increase';
  else if(/decrease|lower|turn down|dim|slow down/.test(text)) action='decrease';
  else if(/status|is .* on|what'?s the/.test(text)) action='status';

  if(!action) return {ok:false, msg:"I understood the device but not the action."};

  // --- resolve target devices ---
  const targetRoom = (roomId && !isAll) ? roomId : 'all';
  const targets = findDevicesByRoomAndType(targetRoom, deviceType);
  if(targets.length===0) return {ok:false, msg:`No ${deviceType} found ${roomId? 'in '+roomName(roomId): ''}.`};

  const changed = [];
  targets.forEach(d => {
    switch(action){
      case 'on': if('on' in d){ d.on=true; changed.push(d); } break;
      case 'off': if('on' in d){ d.on=false; changed.push(d); } break;
      case 'lock': d.locked=true; changed.push(d); break;
      case 'unlock': d.locked=false; changed.push(d); break;
      case 'set':
        if(d.type==='light'){ d.brightness=clamp(num,0,100); d.on=num>0; }
        else if(d.type==='thermostat'){ d.temp=clamp(num,16,30); d.on=true; }
        else if(d.type==='fan'){ d.speed=clamp(num,0,5); d.on=num>0; }
        changed.push(d);
        break;
      case 'increase':
        if(d.type==='light'){ d.brightness=clamp((d.brightness||0)+20,0,100); d.on=d.brightness>0; }
        else if(d.type==='thermostat'){ d.temp=clamp((d.temp||22)+1,16,30); }
        else if(d.type==='fan'){ d.speed=clamp((d.speed||0)+1,0,5); d.on=d.speed>0; }
        changed.push(d);
        break;
      case 'decrease':
        if(d.type==='light'){ d.brightness=clamp((d.brightness||0)-20,0,100); d.on=d.brightness>0; }
        else if(d.type==='thermostat'){ d.temp=clamp((d.temp||22)-1,16,30); }
        else if(d.type==='fan'){ d.speed=clamp((d.speed||0)-1,0,5); d.on=d.speed>0; }
        changed.push(d);
        break;
      case 'status': changed.push(d); break;
    }
  });

  render();

  if(action==='status'){
    const summaries = targets.map(describeState).join('; ');
    return {ok:true, msg: summaries};
  }

  const scope = roomId && !isAll ? roomName(roomId) : (targets.length>1 ? 'all rooms' : roomName(targets[0].room));
  return {ok:true, msg: `${actionVerb(action)} ${deviceLabel(deviceType)} in ${scope}.`};
}

function clamp(n,min,max){ return Math.max(min, Math.min(max, n)); }
function deviceLabel(type){ return {light:'the light(s)', fan:'the fan(s)', tv:'the TV', thermostat:'the thermostat', lock:'the lock'}[type]||type; }
function actionVerb(a){ return {on:'Turned on', off:'Turned off', lock:'Locked', unlock:'Unlocked', set:'Adjusted', increase:'Increased', decrease:'Decreased'}[a]||a; }
function describeState(d){
  if(d.type==='light') return `${d.name} is ${d.on?`on at ${d.brightness}%`:'off'}`;
  if(d.type==='fan') return `${d.name} is ${d.on?`on at speed ${d.speed}`:'off'}`;
  if(d.type==='thermostat') return `${d.name} is set to ${d.temp}°C`;
  if(d.type==='tv') return `${d.name} is ${d.on?'on':'off'}`;
  if(d.type==='lock') return `${d.name} is ${d.locked?'locked':'unlocked'}`;
}

function runRoutine(kind){
  if(kind==='night'){
    allDevices().forEach(d=>{
      if(d.type==='light'||d.type==='tv'||d.type==='fan') d.on=false;
      if(d.type==='lock') d.locked=true;
      if(d.type==='thermostat'){ d.on=true; d.temp=20; }
    });
    render();
    return {ok:true, routine:true, msg:"Goodnight. Lights off, doors locked, thermostat set to 20°C."};
  }
  if(kind==='morning'){
    allDevices().forEach(d=>{
      if(d.type==='light') { d.on=true; d.brightness=Math.max(d.brightness,60); }
      if(d.type==='thermostat'){ d.on=true; d.temp=23; }
    });
    render();
    return {ok:true, routine:true, msg:"Good morning. Lights on and thermostat set to a comfortable 23°C."};
  }
  if(kind==='leaving'){
    allDevices().forEach(d=>{
      if('on' in d) d.on=false;
      if('locked' in d) d.locked=true;
    });
    render();
    return {ok:true, routine:true, msg:"Goodbye. Everything is off and all doors are locked."};
  }
  if(kind==='arriving'){
    allDevices().forEach(d=>{
      if(d.room==='entrance' || d.room==='living-room'){
        if(d.type==='light'){ d.on=true; d.brightness=Math.max(d.brightness,70); }
      }
    });
    render();
    return {ok:true, routine:true, msg:"Welcome home. Entrance and living room lights are on."};
  }
}

/* ============================= HOME MODES ============================= */
function applyMode(mode){
  activeMode = mode;
  localStorage.setItem('lumen-mode', mode);
  const modeCopy = {
    balanced: ['balanced', 'Everyday comfort restored.'],
    focus: ['focused', 'Focus mode: distractions dimmed and climate held steady.'],
    eco: ['efficient', 'Eco mode: non-essential devices are conserving energy.'],
    secure: ['secured', 'Secure mode: entrances checked and devices powered down.'],
    entertain: ['ready to create', 'Studio mode: living room is ready for your next session.']
  };
  if(mode==='focus'){
    allDevices().forEach(d=>{ if(d.type==='fan') d.on=false; if(d.type==='light' && d.room!=='living-room') d.on=false; if(d.type==='thermostat'){d.on=true;d.temp=22;} });
  } else if(mode==='eco'){
    allDevices().forEach(d=>{ if(d.type==='tv'||d.type==='fan') d.on=false; if(d.type==='light'&&d.on) d.brightness=Math.min(d.brightness,45); if(d.type==='thermostat'){d.on=true;d.temp=25;} });
  } else if(mode==='secure'){
    allDevices().forEach(d=>{if('on' in d)d.on=false;if(d.type==='lock')d.locked=true;});
  } else if(mode==='entertain'){
    allDevices().forEach(d=>{if(d.room==='living-room'&&d.type==='light'){d.on=true;d.brightness=30;}if(d.room==='living-room'&&d.type==='tv')d.on=true;if(d.room==='living-room'&&d.type==='fan'){d.on=true;d.speed=2;}});
  }
  document.getElementById('home-state').textContent = modeCopy[mode][0];
  document.querySelectorAll('.mode-card').forEach(btn=>btn.classList.toggle('active', btn.dataset.mode===mode));
  document.getElementById('automation-status').textContent = mode==='secure' ? 'Perimeter monitoring active' : mode==='eco' ? 'Consumption optimiser running' : '2 automations ready';
  render();
  if(mode!=='balanced'){ log('routine', modeCopy[mode][1]); toast(modeCopy[mode][1], 'routine'); chime('routine'); }
}

function setTheme(theme){
  document.body.dataset.theme = theme;
  localStorage.setItem('lumen-theme', theme);
  document.querySelectorAll('[data-theme-choice]').forEach(button=>button.classList.toggle('selected', button.dataset.themeChoice===theme));
}

/* ============================= EXECUTION PIPELINE ============================= */
function runCommand(text, source){
  log('command', `${source==='voice'?'🎙':'⌨'} "${text}"`);
  const result = parseCommand(text);
  const type = !result.ok ? 'error' : (result.routine ? 'routine' : 'success');
  log(type, result.msg);
  toast(result.msg, type);
  chime(type);
  speak(result.msg);
  return result;
}

/* ============================= RENDERING ============================= */
const grid = document.getElementById('device-grid');
const navEl = document.getElementById('rooms-nav');
const logFeed = document.getElementById('log-feed');
const onlineCount = document.getElementById('online-count');
const routinesEl = document.getElementById('routines');

function render(){
  renderNav();
  renderGrid();
  renderCount();
  renderEnergy();
}

function renderNav(){
  navEl.innerHTML = '';
  const allTab = document.createElement('button');
  allTab.className = 'room-tab' + (activeRoom==='all'?' active':'');
  allTab.textContent = 'All Rooms';
  allTab.onclick = ()=>{ activeRoom='all'; render(); };
  navEl.appendChild(allTab);
  rooms.forEach(r=>{
    const tab = document.createElement('button');
    tab.className = 'room-tab' + (activeRoom===r.id?' active':'');
    tab.textContent = r.name;
    tab.onclick = ()=>{ activeRoom=r.id; render(); };
    navEl.appendChild(tab);
  });
}

function renderGrid(){
  grid.innerHTML = '';
  const devices = activeRoom==='all' ? allDevices() : rooms.find(r=>r.id===activeRoom).devices;
  devices.forEach((d, i) => {
    const card = deviceCard(d);
    card.style.animationDelay = (i*45) + 'ms';
    grid.appendChild(card);
  });
}

function renderCount(){
  const total = allDevices().length;
  const on = allDevices().filter(d => d.on || d.type==='lock' && !d.locked).length;
  onlineCount.textContent = `${on}/${total} devices active`;
}

function deviceCard(d){
  const card = document.createElement('div');
  card.className = 'card' + ((d.on || (d.type==='lock' && !d.locked)) ? ' on':'');

  const top = document.createElement('div');
  top.className = 'card-top';
  const icon = document.createElement('div');
  icon.className = 'card-icon';
  icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[d.type]}</svg>`;
  top.appendChild(icon);

  if(d.type!=='lock'){
    const sw = document.createElement('div');
    sw.className = 'switch' + (d.on?' on':'');
    sw.innerHTML = '<div class="knob"></div>';
    sw.onclick = ()=>{ d.on=!d.on; render(); log(d.on?'success':'success', `${d.name} turned ${d.on?'on':'off'} (manual).`); };
    top.appendChild(sw);
  }
  card.appendChild(top);

  const name = document.createElement('div');
  name.className='card-name'; name.textContent=d.name;
  card.appendChild(name);
  const rm = document.createElement('div');
  rm.className='card-room'; rm.textContent=roomName(d.room);
  card.appendChild(rm);

  const detail = document.createElement('div');
  detail.className='card-detail';

  if(d.type==='light'){
    detail.innerHTML = `<div class="detail-row"><span>Brightness</span><span>${d.brightness}%</span></div>`;
    const slider = document.createElement('input');
    slider.type='range'; slider.min=0; slider.max=100; slider.value=d.brightness;
    slider.disabled = !d.on;
    slider.oninput = (e)=>{ d.brightness=parseInt(e.target.value); render(); };
    detail.appendChild(slider);
  } else if(d.type==='fan'){
    detail.innerHTML = `<div class="detail-row"><span>Speed</span><span>${d.speed}/5</span></div>`;
    const slider = document.createElement('input');
    slider.type='range'; slider.min=0; slider.max=5; slider.value=d.speed;
    slider.disabled = !d.on;
    slider.oninput = (e)=>{ d.speed=parseInt(e.target.value); d.on=d.speed>0; render(); };
    detail.appendChild(slider);
  } else if(d.type==='thermostat'){
    detail.innerHTML = `<div class="detail-row"><span>Target Temp</span><span>${d.temp}°C</span></div>`;
    const slider = document.createElement('input');
    slider.type='range'; slider.min=16; slider.max=30; slider.value=d.temp;
    slider.disabled = !d.on;
    slider.oninput = (e)=>{ d.temp=parseInt(e.target.value); render(); };
    detail.appendChild(slider);
  } else if(d.type==='lock'){
    const state = document.createElement('div');
    state.className = 'lock-state ' + (d.locked?'locked':'unlocked');
    state.textContent = d.locked ? 'LOCKED' : 'UNLOCKED';
    state.style.cursor='pointer';
    state.onclick = ()=>{ d.locked=!d.locked; render(); log('success', `${d.name} ${d.locked?'locked':'unlocked'} (manual).`); };
    detail.appendChild(state);
  } else if(d.type==='tv'){
    detail.innerHTML = `<div class="detail-row"><span>Status</span><span>${d.on?'Playing':'Standby'}</span></div>`;
  }

  card.appendChild(detail);
  return card;
}

function renderLog(){
  if(logs.length===0){ logFeed.innerHTML='<div class="log-empty">No activity yet</div>'; return; }
  logFeed.innerHTML = '';
  logs.slice(-40).forEach(entry=>{
    const el = document.createElement('div');
    el.className = 'log-entry ' + entry.type;
    const time = entry.time.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit'});
    el.innerHTML = `<span class="t">${time}</span><span class="msg">${escapeHtml(entry.text)}</span>`;
    logFeed.appendChild(el);
  });
}
function escapeHtml(s){ const d=document.createElement('div'); d.textContent=s; return d.innerHTML; }

/* ============================= ROUTINES BAR ============================= */
const ROUTINES = [
  {label:'Good Night', cmd:'good night', icon:'<path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z"/>'},
  {label:'Good Morning', cmd:'good morning', icon:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'},
  {label:"I'm Leaving", cmd:"i'm leaving", icon:'<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>'},
  {label:"I'm Home", cmd:"i'm home", icon:'<path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5"/>'},
];
ROUTINES.forEach(r=>{
  const btn = document.createElement('button');
  btn.className='routine-btn';
  btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${r.icon}</svg>${r.label}`;
  btn.onclick = ()=> runCommand(r.cmd, 'text');
  routinesEl.appendChild(btn);
});

/* ============================= SUGGESTION CHIPS ============================= */
const SUGGESTIONS = [
  'turn on living room light',
  'set bedroom AC to 22 degrees',
  'turn off all lights',
  'lock the front door',
  'increase kitchen fan speed',
];
const chipsEl = document.getElementById('chips');
SUGGESTIONS.forEach(s=>{
  const c = document.createElement('button');
  c.type = 'button'; c.className='chip'; c.textContent=s;
  c.onclick = ()=>{ cmdInput.value=s; cmdInput.focus(); };
  chipsEl.appendChild(c);
});

/* ============================= TEXT INPUT ============================= */
const cmdInput = document.getElementById('cmd-input');
const cmdSubmit = document.getElementById('cmd-submit');
function submitText(){
  const val = cmdInput.value.trim();
  if(!val) return;
  runCommand(val, 'text');
  cmdInput.value='';
}
cmdSubmit.onclick = submitText;
cmdInput.addEventListener('keydown', e=>{ if(e.key==='Enter') submitText(); });

/* ============================= VOICE INPUT ============================= */
const orb = document.getElementById('orb');
const orbLabel = document.getElementById('orb-label');
const transcriptEl = document.getElementById('transcript');
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let listening = false;

if(SpeechRecognition){
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = 'en-US';

  recognition.onstart = ()=>{
    listening = true;
    orb.classList.add('listening');
    orbLabel.textContent = 'Listening…';
    transcriptEl.classList.remove('idle');
    transcriptEl.textContent = 'Listening…';
    startWaveform();
  };
  recognition.onresult = (e)=>{
    let interim='', final='';
    for(let i=e.resultIndex; i<e.results.length; i++){
      const t = e.results[i][0].transcript;
      if(e.results[i].isFinal) final += t; else interim += t;
    }
    transcriptEl.textContent = final || interim || '…';
    if(final.trim()){
      runCommand(final.trim(), 'voice');
    }
  };
  recognition.onerror = (e)=>{
    log('error', `Voice error: ${e.error}`);
    transcriptEl.textContent = 'Could not hear that — try again.';
  };
  recognition.onend = ()=>{
    listening = false;
    orb.classList.remove('listening');
    orbLabel.textContent = 'Tap to speak';
    stopWaveform();
    setTimeout(()=>{ if(!listening) { transcriptEl.classList.add('idle'); if(!orb.classList.contains('speaking')) transcriptEl.textContent='Say something, or type a command below…'; } }, 2500);
  };

  let micPermission = null; // null=unknown, true=granted, false=denied
  let micStream = null;
  let waveAudioCtx = null, waveAnalyser = null, waveRAF = null;

  function startWaveform(){
    if(!micStream) return;
    try{
      waveAudioCtx = new (window.AudioContext||window.webkitAudioContext)();
      const source = waveAudioCtx.createMediaStreamSource(micStream);
      waveAnalyser = waveAudioCtx.createAnalyser();
      waveAnalyser.fftSize = 32;
      source.connect(waveAnalyser);
      const data = new Uint8Array(waveAnalyser.frequencyBinCount);
      const bars = document.querySelectorAll('.wave-bar');
      const tick = ()=>{
        waveAnalyser.getByteFrequencyData(data);
        bars.forEach((bar,i)=>{
          const v = data[i % data.length] || 0;
          bar.style.height = (6 + (v/255)*34) + 'px';
        });
        waveRAF = requestAnimationFrame(tick);
      };
      tick();
    } catch(e){ /* analyser unavailable — orb ring pulse still shows */ }
  }
  function stopWaveform(){
    if(waveRAF) cancelAnimationFrame(waveRAF);
    waveRAF = null;
    if(waveAudioCtx){ waveAudioCtx.close().catch(()=>{}); waveAudioCtx = null; }
    document.querySelectorAll('.wave-bar').forEach(b => b.style.height = '6px');
  }

  async function requestMic(){
    try{
      micStream = await navigator.mediaDevices.getUserMedia({audio:true});
      micPermission = true;
      return true;
    } catch(err){
      micPermission = false;
      if(err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError'){
        log('error', 'Microphone access was blocked. Click the padlock/site-settings icon in your address bar, allow the Microphone, then tap the orb again.');
        transcriptEl.classList.remove('idle');
        transcriptEl.textContent = 'Microphone blocked — allow it in your browser\'s site settings, then tap again.';
      } else if(err.name === 'NotFoundError'){
        log('error', 'No microphone was found on this device.');
        transcriptEl.textContent = 'No microphone detected on this device.';
      } else {
        log('error', `Microphone error: ${err.message || err.name}`);
        transcriptEl.textContent = 'Could not access the microphone. Try opening this file directly in a browser tab instead of an embedded view.';
      }
      return false;
    }
  }

  orb.addEventListener('click', async ()=>{
    if(listening){ recognition.stop(); return; }
    orbLabel.textContent = 'Requesting mic…';
    if(micPermission !== true){
      const granted = await requestMic();
      if(!granted){ orbLabel.textContent = 'Tap to speak'; return; }
    }
    try{ recognition.start(); }
    catch(err){ /* already started */ }
  });
} else {
  orbLabel.textContent = 'Voice unsupported';
  transcriptEl.textContent = 'This browser has no speech recognition — Chrome/Edge desktop recommended. Use the text box below instead.';
  orb.style.cursor='not-allowed';
  orb.style.opacity='0.5';
}

/* ============================= COMMAND CENTER CONTROLS ============================= */
const themeToggle = document.getElementById('theme-toggle');
const themeMenu = document.getElementById('theme-menu');
themeToggle.addEventListener('click', (event)=>{ event.stopPropagation(); themeMenu.classList.toggle('open'); });
document.querySelectorAll('[data-theme-choice]').forEach(button=>{
  button.addEventListener('click', ()=>{ setTheme(button.dataset.themeChoice); themeMenu.classList.remove('open'); toast(`${button.textContent.trim().split(' ')[0]} theme applied.`, 'success'); });
});
document.addEventListener('click', event=>{ if(!event.target.closest('.theme-control')) themeMenu.classList.remove('open'); });

document.querySelectorAll('.mode-card').forEach(button=>button.addEventListener('click', ()=>applyMode(button.dataset.mode)));

const quietToggle = document.getElementById('quiet-toggle');
let ambientNode = null;
quietToggle.addEventListener('click', ()=>{
  ambientAudio = !ambientAudio;
  quietToggle.classList.toggle('on', ambientAudio);
  quietToggle.querySelector('span').textContent = ambientAudio ? 'ON' : 'OFF';
  try{
    if(ambientAudio){
      if(!sfxCtx) sfxCtx = new (window.AudioContext||window.webkitAudioContext)();
      const gain = sfxCtx.createGain(); const osc = sfxCtx.createOscillator();
      osc.type='sine'; osc.frequency.value=174; gain.gain.value=.012; osc.connect(gain); gain.connect(sfxCtx.destination); osc.start(); ambientNode={osc,gain};
      toast('Ambient audio enabled.','success');
    } else if(ambientNode){ ambientNode.osc.stop(); ambientNode=null; toast('Ambient audio muted.','success'); }
  }catch(e){ toast('Ambient audio is not available in this browser.','error'); }
});

function refreshTelemetry(){
  const hour = new Date().getHours();
  const temp = hour < 8 ? 23 : hour < 17 ? 28 : 25;
  document.getElementById('outdoor-temp').textContent = temp + '°';
  document.getElementById('energy-today').textContent = (4.2 + Math.min(computeEnergy().watts / 1300, 1.4)).toFixed(1) + ' kWh';
}

/* ============================= INIT ============================= */
setTheme(localStorage.getItem('lumen-theme') || 'midnight');
applyMode(activeMode);
refreshTelemetry();
setInterval(refreshTelemetry, 30000);
render();
log('success', 'LUMEN panel initialized. All rooms nominal.');
