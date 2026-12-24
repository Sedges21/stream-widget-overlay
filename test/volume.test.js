// overlay-preload.js의 음량 조절이 실제 출력에 반영되는지 확인한다: npx electron test/volume.test.js
const {app,BrowserWindow}=require('electron');const fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'../app/overlay-preload.js'),'utf8').replace(/\r\n/g,'\n'); // Windows 줄바꿈 정리
const func=src.slice(src.indexOf('func: (key')+6,src.indexOf('\n  }\n});')+4);
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.whenReady().then(async()=>{let bad=0;const L=(n,v,ok)=>{if(!ok)bad++;console.log('CHK',ok?'ok':'NG',n,JSON.stringify(v))};
 const w=new BrowserWindow({show:false});await w.loadURL('data:text/html,<video id=v></video><audio id=a></audio>');
 const J=c=>w.webContents.executeJavaScript(c),near=(x,y)=>Math.abs(x-y)<.002;
 await J(`raw=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'volume').get;R=e=>raw.call(e);rc=AudioNode.prototype.connect;
  (${func})('__k',.5);V=document.getElementById('v');A=document.getElementById('a');1`);
 let r=await J("V.volume=.8;[R(V),V.volume]");L('page volume x ratio',r,near(r[0],.4)&&near(r[1],.8));
 r=await J("A.play().catch(()=>{});[R(A),A.volume]");L('untouched element on play',r,near(r[0],.5)&&near(r[1],1));
 r=await J("__k(.1);[R(V),V.volume,R(A)]");L('slider change',r,near(r[0],.08)&&near(r[1],.8)&&near(r[2],.1));
 r=await J("try{V.volume=2;'no error'}catch(e){[e.name,V.volume].join()}");L('invalid value still throws',r,r.startsWith('IndexSizeError'));
 // Web Audio: 조절기를 지난 소리 크기를 잰다 (소리 장치가 없는 컴퓨터에서는 건너뛴다)
 const w2=new BrowserWindow({show:false});await w2.loadURL('data:text/html,<audio id=a></audio>');
 r=await w2.webContents.executeJavaScript(`(async()=>{const log=[];const n=AudioNode.prototype.connect;AudioNode.prototype.connect=function(t,...r){log.push([this,t]);return n.call(this,t,...r)};
  (${func})('__k',.25);const raw=e=>rawGet.call(e);
  const x=new AudioContext(),s=x.createConstantSource();s.start();s.connect(x.destination);
  const master=log.find(l=>l[0]===s)[1],an=x.createAnalyser();n.call(master,an);await Promise.race([x.resume(),new Promise(r=>setTimeout(r,2000))]);if(x.state!=='running')return[x.state];await new Promise(r=>setTimeout(r,400));
  const b=new Float32Array(256);an.getFloatTimeDomainData(b);const one=b[200];window.__k(.75);await new Promise(r=>setTimeout(r,400));an.getFloatTimeDomainData(b);
  s.disconnect(x.destination);await new Promise(r=>setTimeout(r,300));const c=new Float32Array(256);an.getFloatTimeDomainData(c);
  const off=new OfflineAudioContext(1,128,44100),o=off.createConstantSource();o.start();o.connect(off.destination);const buf=await off.startRendering();
  return[x.state,one,b[200],c[200],buf.getChannelData(0)[100]]})().catch(e=>String(e))`.replace("const raw=e=>rawGet.call(e);",""));
 L('web audio level .25 -> .75 -> off, offline untouched',r,r[0]!=='running'||(near(r[1],.25)&&near(r[2],.75)&&near(r[3],0)&&r[4]===1));
 console.log('CHK BAD',bad);app.exit(bad?1:0)}).catch(e=>{console.log('ERR',e);app.exit(1)});
