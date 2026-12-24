// 방송 위젯 오버레이 - 메인 프로세스
// 오버레이마다 창 2개: view(페이지 표시, 투명, 클릭 통과) / frame(위치 조절할 때만 보이는 테두리)
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, nativeImage, nativeTheme, net, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_NAME = '방송 위젯 오버레이';
const REPO = 'Sedges21/stream-widget-overlay';          // 업데이트를 확인할 GitHub 저장소
const LOGIN = { name: 'StreamWidgetOverlay', args: ['--hidden'] }; // Windows 시작 시 실행 항목
const HOTKEYS = { // 기본 단축키
  click: 'Control+Shift+F8', edit: 'Control+Shift+F9', hide: 'Control+Shift+F10' };
const LIMIT = { width: [80, 3840], height: [40, 2160], opacity: [20, 100], background: [0, 90], zoom: [50, 200], outline: [0, 4], volume: [0, 100], idle: [0, 60] };
const PRESET_KEYS = ['bounds', 'crop', 'opacity', 'outline', 'background', 'zoom', 'visible']; // 배치 저장에 담는 것
const ITEM = {
  name: '', url: '',       // 주소가 비어 있으면 자리 표시용 예시 화면
  bounds: { x: 60, y: 120, width: 400, height: 300 },
  crop: { l: 0, t: 0, r: 0, b: 0 }, // 가장자리에서 잘라낼 길이(px). 페이지 크기는 그대로 두고 보이는 부분만 줄인다
  opacity: 100,            // 불투명도 %
  background: 0,           // 뒤에 까는 검은 배경 %
  outline: 0,              // 글자에 두르는 검은 테두리 px (0이면 페이지 원래 모양)
  zoom: 100,               // 확대 %
  css: '',                 // 사용자 지정 CSS (OBS 브라우저 소스의 같은 칸)
  idle: 0,                 // 새 내용이 없을 때 흐려지기까지 초 (0이면 끔)
  volume: 100,             // 음량 %
  mute: true,              // 소리 끄기
  hideFromCapture: false,  // 방송·녹화 화면에서 숨기기 (안티치트 오해를 피하려고 기본은 끔)
  visible: true
};

let cfg;                   // { items: [...], presets: [...], hotkeys, updateCheck, theme, nextId, window: 설정 창 크기·위치 }
let update = null;         // 새 버전이 있으면 { version }
let settingsWin, tray, selected = null, editing = false, clicking = false, hiddenAll = false, quitting = false;
// 다른 창에 가려졌다 나온 투명 창을 Windows에서 다시 그리지 않는 일이 없게 한다
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const live = new Map();    // id -> { view, frame, status, cssKey, retry, styleJob }
let failedKeys = [];        // 다른 프로그램이 먼저 쓰고 있어 등록하지 못한 단축키
const ACTIONS = { click: () => setClicking(!clicking), edit: () => setEditing(!editing), hide: () => setHiddenAll(!hiddenAll) };
// 전역 단축키로 잡으면 다른 프로그램에서 못 쓰게 되는 기본 조합
const RESERVED = [...'ACVXZYSFNPTW'].map(k => 'Control+' + k).concat('Alt+F4', 'Alt+Tab', 'Alt+Space', 'Control+Alt+Delete');

const file = f => path.join(__dirname, f);
const cfgPath = () => path.join(app.getPath('userData'), 'config.json');
const clamp = (v, [lo, hi], d) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d;
const find = id => cfg.items.find(i => i.id === id);
const alive = w => w && !w.isDestroyed();

/* ---------- 설정 저장 ---------- */
function onScreen(b) {
  return screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width - 30 && b.x + b.width > a.x + 30 && b.y < a.y + a.height - 30 && b.y + b.height > a.y + 30);
}
function loadCfg() {
  let c = {};
  // 이전 이름으로 쓰던 설정이 있으면 이어받는다
  for (const p of [cfgPath(), ...['OBS 브라우저 오버레이', 'CimeChatOverlay'].map(n => path.join(app.getPath('appData'), n, 'config.json'))]) {
    try { c = JSON.parse(fs.readFileSync(p, 'utf8')); break; } catch {}
  }
  const keys = c.hotkeys || {};
  const list = Array.isArray(c.items) ? c.items : [c.bounds ? c : {}];
  cfg = { window: c.window, hotkeys: { ...HOTKEYS }, updateCheck: c.updateCheck !== false, theme: ['light', 'dark', 'system'].includes(c.theme) ? c.theme : 'dark', presets: [], nextId: 1, items: [] };
  for (const k in HOTKEYS) if (typeof keys[k] === 'string') cfg.hotkeys[k] = keys[k];
  for (const i of list) {
    // id는 배치 저장과 로그인 정보가 가리키므로 그대로 유지한다
    const item = { id: Number.isInteger(i.id) && i.id > 0 && !find(i.id) ? i.id : cfg.nextId };
    cfg.nextId = Math.max(cfg.nextId, item.id + 1);
    for (const k of Object.keys(ITEM)) item[k] = i[k] ?? ITEM[k];
    item.bounds = { ...ITEM.bounds, ...i.bounds };
    item.crop = fitCrop({ ...ITEM.crop, ...i.crop }, item.bounds);
    if (!onScreen(item.bounds)) item.bounds = { ...item.bounds, x: ITEM.bounds.x, y: ITEM.bounds.y };
    item.name ||= `오버레이 ${item.id}`;
    cfg.items.push(item);
  }
  cfg.nextId = Math.max(cfg.nextId, +c.nextId || 1);
  if (Array.isArray(c.presets)) cfg.presets = c.presets.filter(p => p && typeof p.name === 'string' && p.items);
  selected = cfg.items[0]?.id ?? null;
}
// 잘라낸 뒤에도 최소 크기는 남긴다
function fitCrop(c, b) {
  const n = v => Math.max(0, Math.round(+v || 0)), w = b.width - LIMIT.width[0], h = b.height - LIMIT.height[0];
  const l = Math.min(n(c.l), Math.max(0, w)), t = Math.min(n(c.t), Math.max(0, h));
  return { l, t, r: Math.min(n(c.r), Math.max(0, w - l)), b: Math.min(n(c.b), Math.max(0, h - t)) };
}
// 잘라내고 실제로 보이는 영역
const shown = ({ bounds: b, crop: c }) => ({ x: b.x + c.l, y: b.y + c.t, width: b.width - c.l - c.r, height: b.height - c.t - c.b });
let saveTimer;
function writeCfg() { clearTimeout(saveTimer); fs.writeFileSync(cfgPath(), JSON.stringify(cfg, null, 2)); }
function saveCfg() { clearTimeout(saveTimer); saveTimer = setTimeout(writeCfg, 300); }

function checkUrl(s) {
  s = String(s || '').trim();
  if (!s) return '';
  let u;
  try { u = new URL(s); } catch { return null; }
  // 내 PC에서 돌아가는 오버레이는 http도 허용
  const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  return u.protocol === 'https:' || local ? u.href : null;
}
// 이름을 직접 정해 등록했기 때문에 openAtLogin이 아니라 등록 목록에서 찾아야 한다
function autostartOn() {
  const s = app.getLoginItemSettings({ args: LOGIN.args });
  return s.openAtLogin || (s.launchItems || []).some(i => i.name === LOGIN.name && i.enabled);
}
function pushState() {
  if (!alive(settingsWin)) return;
  settingsWin.webContents.send('state', {
    items: cfg.items.map(i => ({ ...i, status: live.get(i.id)?.status })),
    selected, editing, clicking, hiddenAll, hotkeys: cfg.hotkeys, failedKeys,
    presets: cfg.presets.map(p => p.name), update,
    app: { version: app.getVersion(), theme: cfg.theme, dark: isDark(), updateCheck: cfg.updateCheck, autostart: autostartOn() }
  });
}
function setStatus(id, kind, text) { const l = live.get(id); if (l) { l.status = { kind, text }; pushState(); } }

/* ---------- 오버레이 창 ---------- */
function openItem(item) {
  const id = item.id;
  const base = {
    ...item.bounds, title: APP_NAME, transparent: true, frame: false, hasShadow: false, resizable: false, maximizable: false,
    minimizable: false, fullscreenable: false, skipTaskbar: true, show: false, backgroundColor: '#00000000',
    minWidth: 1, minHeight: 1, thickFrame: false
  };
  // partition을 나눠야 같은 사이트의 오버레이라도 확대 비율이 서로 섞이지 않는다
  const view = new BrowserWindow({ ...base, focusable: false,
    webPreferences: { partition: `persist:overlay-${id}`, backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true,
      preload: file('overlay-preload.js'), nodeIntegrationInSubFrames: true } }); // 영상 후원처럼 안쪽 프레임에서 나는 소리도 조절
  const frame = new BrowserWindow({ ...base, ...shown(item), webPreferences: { preload: file('preload.js'), backgroundThrottling: false } });
  const l = { view, frame, status: { kind: 'busy', text: '' }, cssKey: null, retry: null, styling: false, restyle: false, dim: false, playing: false, idleTimer: null, clicking: false };
  live.set(id, l);

  view.setAlwaysOnTop(true, 'screen-saver');
  view.setIgnoreMouseEvents(true);
  const wc = view.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.session.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  wc.on('page-title-updated', e => e.preventDefault());
  wc.on('did-navigate', () => { l.cssKey = null; l.playing = false; });
  wc.on('dom-ready', () => { applyStyle(id); applyCss(id); wake(id); }); // 로딩이 끝나기 전에 미리 투명하게
  wc.on('did-finish-load', () => {
    if (l.status.kind !== 'error') setStatus(id, item.url ? 'ok' : 'empty', item.url ? '표시 중' : '주소를 넣으면 화면에 표시돼요.');
  });
  wc.on('did-fail-load', (_e, code, desc, _u, isMain) => {
    if (!isMain || code === -3) return;
    setStatus(id, 'error', `페이지를 열 수 없어요. 10초 뒤 다시 시도해요. (${desc})`);
    view.loadURL('about:blank').catch(() => {}); // 브라우저 오류 화면이 게임을 가리지 않게
    clearTimeout(l.retry); l.retry = setTimeout(load, 10000, id);
  });
  wc.on('did-navigate', (_e, _u, code) => { if (code >= 400) setStatus(id, 'error', `페이지를 열 수 없어요. 주소를 확인해 주세요. (HTTP ${code})`); });
  wc.on('media-started-playing', () => { l.playing = true; wake(id); });
  wc.on('media-paused', () => { l.playing = false; wake(id); });
  wc.on('render-process-gone', () => { clearTimeout(l.retry); l.retry = setTimeout(load, 2000, id); });

  frame.setAlwaysOnTop(true, 'screen-saver', 1);
  frame.loadFile(file('frame.html'));
  frame.webContents.on('did-finish-load', () => { frame.webContents.send('name', item.name); frame.webContents.send('mode', clicking ? 'click' : 'edit'); l.inset = ''; placeFrame(id); });
  for (const w of [view, frame]) {
    w.on('close', e => { if (!quitting && live.has(id)) e.preventDefault(); });
  }
  load(id);
  sync(id);
}
function load(id) {
  const l = live.get(id), item = find(id);
  if (!l || !item) return;
  clearTimeout(l.retry);
  setStatus(id, 'busy', '불러오는 중');
  (item.url ? l.view.loadURL(item.url) : l.view.loadFile(file('empty.html'))).catch(() => {}); // 실패는 did-fail-load에서 처리
}
// 글자 둘레에 그림자를 빙 둘러 테두리를 만든다. 밝은 화면에서도 흰 글자가 보인다
function outlineCss(px) {
  if (!px) return '';
  const ring = Array.from({ length: 16 }, (_, i) => {
    const a = i * Math.PI / 8;
    return `${(Math.cos(a) * px).toFixed(2)}px ${(Math.sin(a) * px).toFixed(2)}px 0 #000`;
  });
  return `body,body *{text-shadow:${ring.join(',')}!important}`;
}
function applyStyle(id) {
  const l = live.get(id), item = find(id);
  if (!l || !item) return;
  if (l.styling) { l.restyle = true; return; } // 끄는 동안 요청이 밀리지 않게 마지막 상태만 적용
  l.styling = true; l.restyle = false;
  (async () => {
    const wc = l.view.webContents, old = l.cssKey, c = item.crop, z = item.zoom / 100;
    const opacity = item.opacity / 100 * (l.dim ? 0.2 : 1);
    const ownBg = /(^|[},\s])body\b[^{}]*\{[^}]*background/i.test(item.css); // CSS로 배경을 직접 정했으면 존중한다
    wc.setAudioMuted(item.mute);
    wc.setZoomFactor(item.zoom / 100);
    l.cssKey = await wc.insertCSS(
      `html{background:rgba(0,0,0,${item.background / 100})!important;min-height:100%!important;
         clip-path:${c.l || c.t || c.r || c.b ? `inset(${c.t / z}px ${c.r / z}px ${c.b / z}px ${c.l / z}px)` : 'none'}!important}
       body{${ownBg ? '' : 'background:transparent!important;'}${item.css ? 'margin:0;overflow:hidden' : 'margin:0!important;overflow:hidden!important'};
         ${opacity < 1 ? `opacity:${opacity}!important;` : ''}${item.idle ? 'transition:opacity .4s!important' : ''}}
       ::-webkit-scrollbar{display:none!important}*{scrollbar-width:none!important}
       ${outlineCss(item.outline / z)}`,
      { cssOrigin: 'user' }); // 사용자 스타일의 !important는 페이지가 강제로 칠한 배경보다 우선한다
    if (old) await wc.removeInsertedCSS(old);
  })().catch(() => {}).finally(() => { l.styling = false; if (l.restyle) applyStyle(id); });
}
// OBS처럼 페이지 맨 뒤에 <style>로 넣어야 페이지 모양보다 우선한다
function applyCss(id) {
  const l = live.get(id), item = find(id);
  if (!l || !item) return;
  l.view.webContents.executeJavaScript(`(() => {
    let s = document.getElementById('overlay-custom-css');
    if (!s) { s = document.createElement('style'); s.id = 'overlay-custom-css'; (document.head || document.documentElement).append(s); }
    s.textContent = ${JSON.stringify(item.css)};
  })()`).catch(() => {});
}
function applyVolume(id) {
  for (const f of live.get(id).view.webContents.mainFrame.framesInSubtree) try { f.send('volume', find(id).volume / 100); } catch {}
}
// 새 내용이 올라오면 또렷하게, 한동안 없으면 흐리게
function wake(id) {
  const l = live.get(id), item = find(id);
  if (!l || !item) return;
  clearTimeout(l.idleTimer);
  if (l.dim) { l.dim = false; applyStyle(id); }
  if (item.idle) l.idleTimer = setTimeout(() => {
    if (l.playing || editing || clicking) return wake(id);
    l.dim = true; applyStyle(id);
  }, item.idle * 1000);
}
// 방송 화면에서 숨기기. Windows는 클릭이 통과하는 창에는 이 설정을 거절하므로 잠깐 풀고 적용한 뒤 되돌린다.
// 테두리 창에는 적용하지 않는다. 적용하면 위치를 조절할 때 테두리와 버튼이 안 보일 수 있다.
function applyCapture(id) {
  const l = live.get(id), on = find(id).hideFromCapture;
  if (!on && !l.hidden) return;
  l.hidden = on;
  l.view.setIgnoreMouseEvents(false);
  l.view.setContentProtection(on);
  l.view.setIgnoreMouseEvents(!clicking);
}
// 테두리 창을 보이는 영역에 맞추고, 화면 밖으로 나간 만큼 안쪽으로 들여서 이름과 버튼이 항상 화면 안에 있게 한다
function placeFrame(id) {
  const l = live.get(id), b = shown(find(id)), d = screen.getDisplayMatching(b).bounds;
  l.frame.setBounds(b);
  const inset = [Math.max(0, d.x - b.x), Math.max(0, d.y - b.y), Math.max(0, b.x + b.width - d.x - d.width)];
  if (`${inset}` !== l.inset) { l.inset = `${inset}`; l.frame.webContents.send('inset', inset); }
}
// 보임/숨김과 편집 테두리를 현재 상태에 맞춘다
function sync(id) {
  const l = live.get(id), item = find(id), show = item.visible && !hiddenAll;
  const appear = show && !l.view.isVisible();
  if (show !== l.view.isVisible()) show ? l.view.showInactive() : l.view.hide();
  // 클릭 허용: 페이지가 마우스를 받고, 테두리는 표시만 한다
  if (l.clicking !== clicking) {
    l.clicking = clicking;
    l.view.setFocusable(clicking);
    l.view.setSkipTaskbar(true);
    l.view.setAlwaysOnTop(true, 'screen-saver');
    l.view.setIgnoreMouseEvents(!clicking);
    l.frame.setIgnoreMouseEvents(clicking);
    applyCapture(id);
  } else if (appear) applyCapture(id); // 숨겼다 다시 띄우면 풀릴 수 있어 다시 적용
  if ((editing || clicking) && l.dim) wake(id);
  if (show && (editing || clicking)) {
    l.frame.webContents.send('mode', clicking ? 'click' : 'edit');
    placeFrame(id);
    if (!l.frame.isVisible()) l.frame.showInactive();
    l.frame.moveTop();
    l.frame.webContents.invalidate(); // 숨겼다 다시 띄울 때 꼭 새로 그리게
  } else l.frame.hide();
}
function syncAll() { cfg.items.forEach(i => sync(i.id)); refreshMenu(); pushState(); }

function setBounds(id, b) {
  const l = live.get(id), item = find(id);
  item.bounds = b;
  l.view.setBounds(b); placeFrame(id);
  saveCfg();
}
function setCrop(id, c) {
  const item = find(id);
  item.crop = fitCrop(c, item.bounds);
  placeFrame(id);
  applyStyle(id); saveCfg();
}
function setEditing(on) {
  editing = on;
  if (on) { hiddenAll = false; clicking = false; } else stopDrag();
  syncAll();
  if (on) takeFocus('frame');
}
function setClicking(on) {
  clicking = on;
  if (on) { hiddenAll = false; editing = false; stopDrag(); }
  syncAll();
  if (on) takeFocus('view');
}
// 게임이 잡고 있던 마우스를 풀어 준다
function takeFocus(which) {
  const i = [find(selected), ...cfg.items].find(i => i?.visible);
  if (i && !settingsWin?.isFocused()) live.get(i.id)[which].focus();
}
function setHiddenAll(on) { hiddenAll = on; if (on) { editing = clicking = false; stopDrag(); } syncAll(); }

function addItem() {
  const id = cfg.nextId++, n = cfg.items.length % 8;
  const item = { id, ...ITEM, crop: { ...ITEM.crop }, name: `오버레이 ${id}`, bounds: { ...ITEM.bounds, x: ITEM.bounds.x + n * 40, y: ITEM.bounds.y + n * 40 } };
  cfg.items.push(item); selected = id;
  openItem(item); saveCfg(); syncAll();
}
function copyItem(id) {
  const from = find(id);
  if (!from) return;
  const item = { ...structuredClone(from), id: cfg.nextId++, name: `${from.name.slice(0, 26)} 복사` };
  item.bounds.x += 30; item.bounds.y += 30;
  cfg.items.splice(cfg.items.indexOf(from) + 1, 0, item); selected = item.id;
  openItem(item); saveCfg(); syncAll();
}
function removeItem(id) {
  const l = live.get(id), at = cfg.items.findIndex(i => i.id === id);
  if (at < 0) return;
  stopDrag(); clearTimeout(l.retry); clearTimeout(l.idleTimer);
  live.delete(id); cfg.items.splice(at, 1);
  for (const p of cfg.presets) delete p.items[id];
  l.view.webContents.session.clearStorageData().catch(() => {});
  l.view.destroy(); l.frame.destroy();
  selected = (cfg.items[at] || cfg.items[at - 1])?.id ?? null;
  saveCfg(); syncAll();
}

/* ---------- 배치 저장 ---------- */
function savePreset(name) {
  name = String(name || '').trim().slice(0, 30);
  if (!name) return;
  const items = Object.fromEntries(cfg.items.map(i => [i.id, structuredClone(Object.fromEntries(PRESET_KEYS.map(k => [k, i[k]])))]));
  const old = cfg.presets.find(p => p.name === name);
  if (old) old.items = items; else cfg.presets.push({ name, items });
  saveCfg(); refreshMenu(); pushState();
}
function applyPreset(name) {
  const p = cfg.presets.find(p => p.name === name);
  if (!p) return;
  stopDrag(); hiddenAll = false;
  for (const item of cfg.items) { // 배치를 저장한 뒤에 추가한 오버레이는 건드리지 않는다
    if (!p.items[item.id]) continue;
    Object.assign(item, structuredClone(p.items[item.id]));
    if (!onScreen(item.bounds)) Object.assign(item.bounds, { x: ITEM.bounds.x, y: ITEM.bounds.y });
    setBounds(item.id, item.bounds); applyStyle(item.id);
  }
  syncAll();
}
function removePreset(name) { cfg.presets = cfg.presets.filter(p => p.name !== name); saveCfg(); refreshMenu(); pushState(); }

/* ---------- 업데이트 알림 ---------- */
const newer = (a, b) => { // a가 b보다 새 버전인가
  const [x, y] = [a, b].map(v => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
async function checkUpdate() {
  try {
    const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json' } });
    if (!r.ok) return '지금은 확인할 수 없어요. 잠시 뒤 다시 눌러 주세요.';
    const v = /^v?(\d+\.\d+\.\d+)$/.exec((await r.json()).tag_name)?.[1];
    update = v && newer(v, app.getVersion()) ? { version: v } : null;
    refreshMenu(); pushState();
    return update ? `새 버전 ${v}이 나왔어요.` : '최신 버전이에요.';
  } catch { return '인터넷에 연결되어 있는지 확인해 주세요.'; }
}
const openDownload = () => shell.openExternal(`https://github.com/${REPO}/releases/latest`);

/* ---------- 끌어서 이동·크기 조절 ---------- */
let drag = null;
function startDrag(id, mode) {
  stopDrag();
  const p0 = screen.getCursorScreenPoint(), b0 = { ...find(id).bounds }, c0 = { ...find(id).crop };
  const minW = LIMIT.width[0] + c0.l + c0.r, minH = LIMIT.height[0] + c0.t + c0.b;
  const crop = mode.startsWith('crop:'); if (crop) mode = mode.slice(5);
  drag = setInterval(() => {
    const p = screen.getCursorScreenPoint(), dx = p.x - p0.x, dy = p.y - p0.y;
    if (mode === 'move') return setBounds(id, { ...b0, x: b0.x + dx, y: b0.y + dy });
    if (crop) {
      const c = { ...c0 }, w = b0.width - LIMIT.width[0], h = b0.height - LIMIT.height[0], lim = (v, hi) => Math.min(Math.max(0, v), Math.max(0, hi));
      if (mode.includes('w')) c.l = lim(c0.l + dx, w - c0.r);
      if (mode.includes('e')) c.r = lim(c0.r - dx, w - c0.l);
      if (mode.includes('n')) c.t = lim(c0.t + dy, h - c0.b);
      if (mode.includes('s')) c.b = lim(c0.b - dy, h - c0.t);
      return setCrop(id, c);
    }
    // mode는 잡은 방향(n/s/e/w 조합). 반대쪽 변은 그대로 고정한다
    const b = { ...b0 };
    if (mode.includes('e')) b.width = Math.max(minW, b0.width + dx);
    if (mode.includes('s')) b.height = Math.max(minH, b0.height + dy);
    if (mode.includes('w')) { b.width = Math.max(minW, b0.width - dx); b.x = b0.x + b0.width - b.width; }
    if (mode.includes('n')) { b.height = Math.max(minH, b0.height - dy); b.y = b0.y + b0.height - b.height; }
    setBounds(id, b);
  }, 16);
}
function stopDrag() { if (!drag) return; clearInterval(drag); drag = null; pushState(); }

/* ---------- 단축키 ---------- */
function tryRegister(accel, fn) { try { return globalShortcut.register(accel, fn); } catch { return false; } }
function registerKeys() {
  globalShortcut.unregisterAll();
  failedKeys = [];
  for (const [name, accel] of Object.entries(cfg.hotkeys)) if (accel && !tryRegister(accel, ACTIONS[name])) failedKeys.push(accel);
  pushState();
}
function setHotkey(name, accel) {
  if (!(name in HOTKEYS)) return '';
  if (accel) {
    const mods = accel.split('+').slice(0, -1);
    if (RESERVED.includes(accel)) return '다른 프로그램에서 자주 쓰는 단축키라 지정할 수 없어요.';
    if (!mods.includes('Control') && !mods.includes('Alt') && !/(^|\+)F\d+$/.test(accel)) return 'Ctrl이나 Alt를 함께 눌러 주세요. F1~F24는 혼자 써도 돼요.';
    if (Object.entries(cfg.hotkeys).some(([k, v]) => k !== name && v === accel)) return '이미 다른 기능에 지정한 단축키예요.';
    if (!tryRegister(accel, () => {})) return '다른 프로그램이 쓰고 있는 단축키예요. 다른 키를 골라 주세요.';
  }
  cfg.hotkeys[name] = accel; saveCfg();
  return '';
}

/* ---------- 설정 창 / 트레이 ---------- */
// 설정 창 색만 바꾼다. 오버레이 페이지에는 영향을 주지 않는다
const isDark = () => cfg.theme === 'system' ? nativeTheme.shouldUseDarkColors : cfg.theme === 'dark';
const themeColors = () => isDark() ? { color: '#262626', symbolColor: '#dedede' } : { color: '#f2f2f1', symbolColor: '#333333' };
function applyTheme() {
  if (!alive(settingsWin)) return;
  try { settingsWin.setTitleBarOverlay({ ...themeColors(), height: 44 }); } catch {}
  settingsWin.setBackgroundColor(themeColors().color);
  pushState();
}
function openSettings() {
  if (alive(settingsWin)) { settingsWin.show(); settingsWin.focus(); return; }
  const saved = cfg.window && onScreen(cfg.window) ? cfg.window : null;
  settingsWin = new BrowserWindow({
    ...(saved || { width: 820, height: Math.min(840, screen.getPrimaryDisplay().workArea.height - 40) }), minWidth: 700, minHeight: 460, fullscreenable: false,
    title: APP_NAME, icon: file('icon.png'), backgroundColor: themeColors().color,
    titleBarStyle: 'hidden', titleBarOverlay: { ...themeColors(), height: 44 },
    webPreferences: { preload: file('preload.js') }
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(file('settings.html'), { hash: isDark() ? 'dark' : 'light' });
  if (saved?.maximized) settingsWin.maximize();
  const w = settingsWin, remember = () => {
    if (!alive(w) || w.isMinimized()) return;
    cfg.window = { ...w.getNormalBounds(), maximized: w.isMaximized() }; saveCfg();
  };
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize']) w.on(ev, remember);
  settingsWin.on('closed', () => { settingsWin = null; registerKeys(); }); // 키 입력을 기다리다 닫아도 단축키가 살아 있게
}
function refreshMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '설정 열기', click: openSettings },
    { label: editing ? '위치 고정' : '위치 및 크기 조절', click: () => setEditing(!editing) },
    { label: clicking ? '클릭 허용 끄기' : '클릭 허용', click: () => setClicking(!clicking) },
    { label: hiddenAll ? '모두 보이기' : '모두 숨기기', click: () => setHiddenAll(!hiddenAll) },
    ...(cfg.presets.length ? [{ label: '배치 불러오기', submenu: cfg.presets.map(p => ({ label: p.name.replaceAll('&', '&&'), click: () => applyPreset(p.name) })) }] : []),
    { type: 'separator' },
    ...(update ? [{ label: `새 버전 ${update.version} 받기`, click: openDownload }] : []),
    { label: '종료', click: () => app.quit() }
  ]));
}

/* ---------- 화면과 주고받기 ---------- */
ipcMain.on('ready', pushState);
ipcMain.handle('set-url', (_e, id, s) => {
  const u = checkUrl(s), item = find(id);
  if (u === null) return { ok: false, msg: 'https://로 시작하는 주소를 넣어 주세요.' };
  if (item) { item.url = u; saveCfg(); load(id); }
  return { ok: true };
});
ipcMain.on('set', (_e, id, key, val) => {
  const item = find(id);
  if (!item) return;
  const c = item.crop;
  if (key === 'width' || key === 'height') {
    const cut = key === 'width' ? c.l + c.r : c.t + c.b, [lo, hi] = LIMIT[key];
    setBounds(id, { ...item.bounds, [key]: Math.round(clamp(val, [lo + cut, hi], item.bounds[key])) });
  }
  else if (key === 'crop') { setCrop(id, { ...c, ...val }); pushState(); }
  else if (key === 'volume') { item.volume = clamp(val, LIMIT.volume, 100); applyVolume(id); }
  else if (key === 'idle') { item.idle = clamp(val, LIMIT.idle, 0); applyStyle(id); wake(id); }
  else if (key === 'css') { item.css = String(val).slice(0, 100000); applyCss(id); applyStyle(id); pushState(); }
  else if (LIMIT[key]) { item[key] = clamp(val, LIMIT[key], ITEM[key]); applyStyle(id); }
  else if (key === 'mute') { item.mute = !!val; applyStyle(id); }
  else if (key === 'hideFromCapture') { item.hideFromCapture = !!val; applyCapture(id); }
  else if (key === 'visible') { item.visible = !!val; syncAll(); }
  else if (key === 'name') { item.name = String(val).trim().slice(0, 30) || `오버레이 ${id}`; live.get(id).frame.webContents.send('name', item.name); pushState(); }
  saveCfg();
});
const itemOf = wc => [...live].find(([, l]) => l.view.webContents === wc)?.[0];
ipcMain.on('overlay-volume', e => { e.returnValue = (find(itemOf(e.sender))?.volume ?? 100) / 100; });
ipcMain.on('overlay-activity', e => wake(itemOf(e.sender)));
ipcMain.on('preset', (_e, act, name) => ({ save: savePreset, apply: applyPreset, remove: removePreset }[act]?.(name)));
ipcMain.on('app-set', (_e, key, on) => {
  if (key === 'autostart') app.setLoginItemSettings({ ...LOGIN, openAtLogin: !!on, enabled: !!on });
  else if (key === 'theme' && ['light', 'dark', 'system'].includes(on)) { cfg.theme = on; saveCfg(); applyTheme(); }
  else if (key === 'updateCheck') { cfg.updateCheck = !!on; saveCfg(); if (on) checkUpdate(); }
  pushState();
});
ipcMain.handle('check-update', checkUpdate);
// 새 단축키를 누르는 동안에는 기존 단축키를 잠시 쉬게 한다
ipcMain.on('hotkey-listen', (_e, on) => on ? globalShortcut.unregisterAll() : registerKeys());
ipcMain.handle('hotkey-set', (_e, name, accel) => { const msg = setHotkey(name, String(accel || '')); registerKeys(); return msg; });
ipcMain.on('hotkey-reset', () => { cfg.hotkeys = { ...HOTKEYS }; saveCfg(); registerKeys(); });
// 주소를 펼쳐 보는 동안에는 설정 창도 방송 화면에서 숨긴다
ipcMain.on('peek', (_e, on) => { if (alive(settingsWin)) settingsWin.setContentProtection(!!on); });
ipcMain.on('drag', (e, mode) => {
  const id = [...live].find(([, l]) => l.frame.webContents === e.sender)?.[0];
  if (!editing || !id || !/^(move|(crop:)?(n|s|e|w|nw|ne|sw|se))$/.test(mode)) return;
  if (selected !== id) { selected = id; pushState(); }
  startDrag(id, mode);
});
ipcMain.on('cmd', (_e, c, id) => ({
  edit: () => setEditing(!editing), lock: () => setEditing(false), click: () => setClicking(!clicking), hide: () => setHiddenAll(!hiddenAll), drop: stopDrag,
  select: () => { if (find(id)) { selected = id; pushState(); } }, add: addItem, copy: () => copyItem(id), download: openDownload, remove: () => removeItem(id),
  reload: () => load(id), quit: () => app.quit()
}[c] || (() => {}))());

/* ---------- 시작 ---------- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', openSettings);
  app.on('window-all-closed', () => {});
  app.on('before-quit', () => { quitting = true; if (cfg) writeCfg(); });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // Alt 키나 Ctrl+W 같은 기본 메뉴 단축키가 끼어들지 않게
    loadCfg();
    cfg.items.forEach(openItem);
    tray = new Tray(nativeImage.createFromPath(file('icon.png')));
    tray.setToolTip(APP_NAME);
    tray.on('double-click', openSettings);
    refreshMenu();
    nativeTheme.on('updated', applyTheme);
    registerKeys();
    if (!process.argv.includes('--hidden')) openSettings(); // Windows와 함께 켜졌을 때는 오버레이만 띄운다
    setTimeout(() => cfg.updateCheck && checkUpdate(), 3000);
    setInterval(() => cfg.updateCheck && checkUpdate(), 6 * 3600e3);
    // 게임이 창 순서를 바꿔도 다시 맨 위로 (포커스는 뺏지 않음)
    setInterval(() => {
      if (hiddenAll || drag) return;
      const on = cfg.items.filter(i => i.visible).map(i => live.get(i.id));
      for (const l of on) { l.view.setAlwaysOnTop(true, 'screen-saver'); l.view.moveTop(); }
      if (editing || clicking) for (const l of on) l.frame.moveTop();
    }, 3000);
  });
}
