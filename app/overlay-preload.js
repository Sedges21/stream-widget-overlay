// 오버레이 페이지(안쪽 프레임 포함)마다 먼저 실행된다. 페이지에는 아무 기능도 열어 주지 않는다.
const { contextBridge, ipcRenderer } = require('electron');
const key = '__v' + Math.random().toString(36).slice(2);

// 페이지가 내는 모든 소리에 음량 비율을 곱한다
contextBridge.executeInMainWorld({
  args: [key, ipcRenderer.sendSync('overlay-volume')],
  func: (key, ratio) => {
    // <video>, <audio>: 페이지가 정한 음량(want)은 그대로 기억하고 실제로는 비율을 곱해 넣는다
    const proto = HTMLMediaElement.prototype, vol = Object.getOwnPropertyDescriptor(proto, 'volume'), play = proto.play;
    const want = new WeakMap(), routed = new WeakSet(), seen = new Set();
    const apply = el => vol.set.call(el, Math.min(1, want.get(el) * (routed.has(el) ? 1 : ratio)));
    const track = el => { if (!want.has(el)) { want.set(el, vol.get.call(el)); seen.add(new WeakRef(el)); } apply(el); };
    Object.defineProperty(proto, 'volume', { ...vol,
      get() { return want.has(this) ? want.get(this) : vol.get.call(this); },
      set(v) { const old = vol.get.call(this); vol.set.call(this, v); const now = vol.get.call(this); vol.set.call(this, old); track(this); want.set(this, now); apply(this); } });
    proto.play = function () { track(this); return play.apply(this, arguments); };
    addEventListener('play', e => { if (e.target instanceof HTMLMediaElement) track(e.target); }, true);
    // Web Audio: 스피커 바로 앞에 음량 조절기를 끼운다
    const connect = AudioNode.prototype.connect, disconnect = AudioNode.prototype.disconnect, gains = new Map();
    const master = dest => {
      const ctx = dest.context;
      if (ctx instanceof OfflineAudioContext) return dest;
      let g = gains.get(ctx);
      if (!g) { g = ctx.createGain(); g.gain.value = ratio; connect.call(g, dest); gains.set(ctx, g); }
      return g;
    };
    AudioNode.prototype.connect = function (to, ...rest) {
      if (!(to instanceof AudioDestinationNode)) return connect.call(this, to, ...rest);
      connect.call(this, master(to), ...rest); return to;
    };
    AudioNode.prototype.disconnect = function (to, ...rest) {
      return disconnect.call(this, ...(to instanceof AudioDestinationNode ? [master(to), ...rest] : arguments));
    };
    const source = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function (el) { const n = source.call(this, el); routed.add(el); track(el); return n; }; // 두 번 줄지 않게
    // 글자 읽어주기(TTS)
    if (window.speechSynthesis) {
      const speak = SpeechSynthesis.prototype.speak;
      SpeechSynthesis.prototype.speak = function (u) { u.volume *= ratio; return speak.call(this, u); };
    }
    Object.defineProperty(window, key, { value: v => {
      ratio = v;
      for (const r of seen) { const el = r.deref(); el ? apply(el) : seen.delete(r); }
      for (const [ctx, g] of gains) ctx.state === 'closed' ? gains.delete(ctx) : (g.gain.value = v);
    } });
  }
});
ipcRenderer.on('volume', (_e, v) => contextBridge.executeInMainWorld({ func: (k, v) => window[k](v), args: [key, v] }));

// 새 채팅처럼 요소가 추가되면 알려 준다 (흐려지기용)
let quiet = false;
new MutationObserver(list => {
  if (quiet || !list.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && !/^(SCRIPT|STYLE|LINK|META)$/.test(n.nodeName)))) return;
  quiet = true; setTimeout(() => { quiet = false; }, 300);
  ipcRenderer.send('overlay-activity');
}).observe(document, { childList: true, subtree: true });
