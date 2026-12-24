// 앱을 실제로 띄워 전체 기능을 확인한다: npx electron test/app.test.js
const {app,BrowserWindow,screen,globalShortcut,net,shell}=require('electron');const fs=require('fs'),path=require('path'),os=require('os');
const TMP=path.join(os.tmpdir(),'overlay-test'),OUT=process.env.SHOTS||path.join(TMP,'shots');

fs.rmSync(TMP,{recursive:true,force:true});for(const d of['user','app/CimeChatOverlay','shots'])fs.mkdirSync(path.join(TMP,d),{recursive:true});fs.mkdirSync(OUT,{recursive:true});
fs.writeFileSync(path.join(TMP,'app/CimeChatOverlay/config.json'),JSON.stringify({url:'',bounds:{x:40,y:120,width:380,height:570},zoom:110,background:30,mute:false,opacity:100,hideFromCapture:true}));
app.setPath('appData',path.join(TMP,'app'));app.setPath('userData',path.join(TMP,'user'));
const login={openAtLogin:false};app.setLoginItemSettings=o=>Object.assign(login,o);app.getLoginItemSettings=()=>({openAtLogin:false,launchItems:login.openAtLogin?[{name:login.name,enabled:login.enabled}]:[]}); // Windows처럼 이름을 정하면 openAtLogin은 false
let latest='v0.0.1',opened=[];const realFetch=net.fetch;net.fetch=async u=>({ok:true,json:async()=>({tag_name:latest}),url:u});shell.openExternal=async u=>{opened.push(u)};
// 같은 주소의 로컬 페이지로 확대 비율 분리 확인
require('http').createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');if(q.url==='/chat')return r.end('<!doctype html><style>body{background:#0f0f0f}.m{color:rgb(255,0,0)!important;font-size:20px}</style><body><div id=c></div><p class=m id=m>채팅</p>');if(q.url==='/sound')return r.end('<!doctype html><body><video id=v></video><iframe id=f src="http://localhost:8123/inner"></iframe>');if(q.url==='/inner')return r.end('<!doctype html><body><audio id=v></audio>');if(q.url==='/scroll')return r.end('<!doctype html><style>*{scrollbar-color:#ccc #fff}</style><body><div id=d style="width:200px;height:80px;overflow:scroll"><div style="width:900px;height:900px">x</div></div>');if(q.url==='/txt')return r.end('<!doctype html><body><p style="font:700 60px sans-serif;color:#fff;margin:20px">글자 ABC</p>');if(q.url==='/yt')return r.end('<!doctype html><html dark><style>html[dark]{color-scheme:dark;background:#0f0f0f!important}</style><body><div style="position:absolute;inset:0;background:#0f0f0f"></div>');r.end('<body style="background:red"><button onclick="window.hit=1" style="position:fixed;left:0;top:0;width:200px;height:100px">페이지</button>')}).listen(8123);
const wait=ms=>new Promise(r=>setTimeout(r,ms));let bad=0;
const L=(k,v,ok)=>{if(ok===false)bad++;console.log('CHK',ok===undefined?'  ':ok?'ok':'NG',k,JSON.stringify(v))};
require('../app/main.js');
app.whenReady().then(async()=>{try{
 await wait(3500);
 const all=s=>BrowserWindow.getAllWindows().filter(w=>w.webContents.getURL().includes(s)).sort((a,b)=>a.id-b.id);
 const set=all('settings.html')[0];const S=c=>set.webContents.executeJavaScript(c);
 const shot=async(w,n)=>fs.writeFileSync(path.join(OUT,n+'.png'),(await w.webContents.capturePage()).toPNG());
 const st=()=>S("$('st').textContent"),names=()=>S("[...document.querySelectorAll('.pick')].map(b=>b.textContent)");
 const cfg=()=>JSON.parse(fs.readFileSync(path.join(TMP,'user/config.json')));
 let v=await S("[$('zoom').value,$('background').value,$('mute').checked,$('width').value]");L('migrated',v,''+v==='110,30,false,380');
 v=await S('[document.documentElement.scrollHeight,innerHeight,document.querySelector("main").scrollHeight,document.querySelector("main").clientHeight,document.querySelector("aside").scrollHeight,document.querySelector("aside").clientHeight]');L('no overflow',v,v[0]<=v[1]&&v[2]<=v[3]&&v[4]<=v[5]);
 await S("$('add').click()");await wait(900);await S("$('add').click()");await wait(900);L('add focuses name',await S('document.activeElement.id'),(await S('document.activeElement.id'))==='name');
 L('three',await names(),(await names()).length===3);
 await S("$('name').value='지금 재생';$('name').oninput({target:$('name')})");await wait(200);
 // 2번, 3번에 같은 사이트, 다른 확대
 await S("$('url').value='http://127.0.0.1:8123/b';$('save').click()");await wait(900);await S("$('zoom').value=150;$('zoom').oninput({target:$('zoom')})");await wait(300);
 await S("document.querySelectorAll('.pick')[1].click()");await wait(200);L('second',await S("$('name').value"),(await S("$('name').value"))==='오버레이 2');
 await S("$('url').value='http://127.0.0.1:8123/a';$('save').click()");await wait(900);
 const a=all('8123/a')[0],b=all('8123/b')[0];
 L('zoom separate',[a.webContents.getZoomFactor(),b.webContents.getZoomFactor()],a.webContents.getZoomFactor()===1&&b.webContents.getZoomFactor()===1.5);
 L('transparent body',await a.webContents.executeJavaScript("getComputedStyle(document.body).backgroundColor"));L('status',await st(),(await st())==='표시 중');
 // 옵션이 오버레이마다 따로인지
 await S("$('hideFromCapture').click();$('mute').click();$('opacity').value=60;$('opacity').oninput({target:$('opacity')})");await wait(500);
 {const c=cfg().items.map(i=>[i.hideFromCapture,i.mute,i.opacity,i.background,i.zoom]);L('per item',c,JSON.stringify(c)==='[[true,false,100,30,110],[true,false,60,0,100],[false,true,100,0,150]]');
 L('muted',[a.webContents.isAudioMuted(),b.webContents.isAudioMuted()],!a.webContents.isAudioMuted()&&b.webContents.isAudioMuted());}
 await shot(set,'settings');
 await S("$('edit').click()");await wait(500);const F=all('frame.html');L('frames',F.map(f=>f.isVisible()),F.length===3&&F.every(f=>f.isVisible()));
 let p={x:0,y:0};screen.getCursorScreenPoint=()=>p;const f=F[1];
 const same=()=>JSON.stringify(a.getBounds())===JSON.stringify(f.getBounds());
 const M=(type,x,y,n=1)=>f.webContents.sendInputEvent({type,x,y,button:'left',clickCount:n});
 const drag=async(name,x,y,dx,dy,exp)=>{const o=f.getBounds();p={x:500,y:500};M('mouseMove',x,y);M('mouseDown',x,y);await wait(100);p={x:500+dx,y:500+dy};await wait(120);if(name==='move')await shot(f,'frame');M('mouseUp',x,y);await wait(100);
  const c=f.getBounds(),d=[c.x-o.x,c.y-o.y,c.width-o.width,c.height-o.height];p={x:0,y:0};await wait(50);L(name,d,''+d===''+exp&&same()&&JSON.stringify(c)===JSON.stringify(f.getBounds()))};
 const W=()=>f.getBounds().width,H=()=>f.getBounds().height;
 await drag('move',150,100,60,30,[60,30,0,0]);await drag('n',150,2,9,-15,[0,-15,0,15]);await drag('s',150,H()-2,9,25,[0,0,0,25]);
 await drag('w',2,100,-12,9,[-12,0,12,0]);await drag('e',W()-2,100,18,9,[0,0,18,0]);await drag('nw',3,3,-20,-30,[-20,-30,20,30]);
 await drag('ne',W()-3,3,10,20,[0,20,10,-20]);await drag('sw',3,H()-3,30,-10,[30,0,-30,-10]);await drag('se',W()-3,H()-3,40,50,[0,0,40,50]);
 await drag('min',W()-3,H()-3,-3000,-3000,[0,0,80-W(),40-H()]);
 // 창 안의 위치 고정 버튼 (가장 작은 창과 보통 창)
 const press=async()=>{const r=await f.webContents.executeJavaScript("(()=>{const q=document.getElementById('k').getBoundingClientRect();return[Math.round(q.x+q.width/2),Math.round(q.y+q.height/2),q.x,q.right,q.bottom,innerWidth,innerHeight]})()");const o=JSON.stringify(f.getBounds());p={x:0,y:0};M('mouseMove',r[0],r[1]);M('mouseDown',r[0],r[1]);p={x:80,y:80};await wait(80);M('mouseUp',r[0],r[1]);await wait(300);return[r,F.map(w=>w.isVisible()),o===JSON.stringify(f.getBounds())]};
 await shot(f,'frame_small');v=await press();L('lock button small',v,!v[1].some(Boolean)&&v[2]&&v[0][2]>=0&&v[0][4]<=v[0][6]);
 await S("$('edit').click()");await wait(300);
 await S("$('width').value=600;$('width').oninput({target:$('width')});$('height').value=200;$('height').oninput({target:$('height')})");await wait(200);L('sliders',a.getBounds(),W()===600&&H()===200&&same());
 L('others untouched',[b.getBounds(),all('empty.html')[0].getBounds()],b.getBounds().width===400&&all('empty.html')[0].getBounds().x===40);
 await shot(set,'settings_edit');
 await shot(f,'frame_big');v=await press();L('lock button',v,!v[1].some(Boolean)&&v[2]);await S("$('edit').click()");await wait(300);
 // 오버레이가 화면 밖으로 나가도 이름과 버튼은 화면 안에 있어야 한다
 {const D=screen.getPrimaryDisplay().bounds,o=f.getBounds(),pull=async(dx,dy)=>{p={x:500,y:500};M('mouseDown',100,100);await wait(100);p={x:500+dx,y:500+dy};await wait(150);M('mouseUp',100,100);await wait(200)};
 const inside=async()=>{const b=f.getBounds(),r=await f.webContents.executeJavaScript("[...document.querySelectorAll('#k,#n')].map(e=>{const q=e.getBoundingClientRect();return[q.x,q.y,q.right,q.bottom,q.width,getComputedStyle(e).opacity]})");return[r.every(q=>q[4]>0&&b.x+q[0]>=D.x&&b.y+q[1]>=D.y&&b.x+q[2]<=D.x+D.width&&b.y+q[3]<=D.y+D.height),r.map(q=>q[5])]};
 M('mouseMove',300,120);await wait(150);v=await inside();L('name on hover',v,v[0]&&v[1][0]==='1');
 for(const[n,dx,dy]of[['top',0,-o.y-60],['left',-o.x-250,0],['right',D.width-o.x-330,0],['corner',D.width-o.x-330,-o.y-60]]){await pull(dx,dy);v=await inside();L('buttons inside: '+n,[f.getBounds().x,f.getBounds().y,v],v[0]);if(n==='corner')await shot(f,'frame_corner');await pull(-dx,-dy)}
 await pull(D.width-o.x-90,0);v=await f.webContents.executeJavaScript("(()=>{const q=document.getElementById('k').getBoundingClientRect();return[q.x,q.right]})()");L('narrow strip',v,f.getBounds().x+v[1]<=D.x+D.width&&v[0]>=0);await pull(-(D.width-o.x-90),0);
 L('back in place',f.getBounds(),JSON.stringify(f.getBounds())===JSON.stringify(o));
 // 끄는 도중 단축키로 고정하고 다시 켜도 버튼이 돌아온다
 p={x:500,y:500};M('mouseDown',100,100);await wait(100);await S("api.cmd('edit')");await wait(200);await S("api.cmd('edit')");await wait(300);v=await f.webContents.executeJavaScript("[document.documentElement.className,getComputedStyle(document.getElementById('bar')).display]");L('buttons after interrupted drag',v,v[1]==='flex'&&!v[0].includes('drag'));}
 M('mouseDown',100,100,1);M('mouseUp',100,100,1);M('mouseDown',100,100,2);M('mouseUp',100,100,2);await wait(300);L('dblclick locks',F.map(f=>f.isVisible()),!F.some(f=>f.isVisible()));
 // 배경을 강제로 칠하는 페이지(유튜브 형태)에서 불투명도
 {const alpha=async()=>{const i=await a.webContents.capturePage(),z=i.getSize(),m=i.toBitmap();return m[(Math.floor(z.height/2)*z.width+Math.floor(z.width/2))*4+3]};
 await S("$('url').value='http://127.0.0.1:8123/yt';$('save').click();$('opacity').value=50;$('opacity').oninput({target:$('opacity')})");await wait(1000);const v1=await alpha();
 await S("$('opacity').value=20;$('opacity').oninput({target:$('opacity')})");await wait(500);const v2=await alpha();await S("$('reload').click()");await wait(900);const v3=await alpha();
 L('forced bg alpha',[v1,v2,v3],Math.abs(v1-128)<4&&Math.abs(v2-51)<4&&Math.abs(v3-51)<4);
 await S("$('url').value='http://127.0.0.1:8123/a';$('save').click()");await wait(800);}
 // 글자 테두리
 {const cnt=async()=>{const i=await a.webContents.capturePage(),m=i.toBitmap();let d=0,w=0;for(let k=0;k<m.length;k+=4){if(m[k+3]>200){if(m[k]<40)d++;else if(m[k]>215)w++}}return[d,w]};
 await S("$('url').value='http://127.0.0.1:8123/txt';$('save').click();$('opacity').value=100;$('opacity').oninput({target:$('opacity')})");await wait(900);const o0=await cnt();
 await S("$('outline').value=2;$('outline').oninput({target:$('outline')})");await wait(500);const o2=await cnt();await shot(a,'outline');
 await S("$('outline').value=0;$('outline').oninput({target:$('outline')})");await wait(500);const o3=await cnt();
 L('outline',[o0,o2,o3,await S("$('outline').nextElementSibling.textContent")],o0[0]===0&&o2[0]>1000&&Math.abs(o2[1]-o0[1])<o0[1]*.1&&o3[0]===0);}
 // 스크롤바 숨기기, 방송 화면에서 숨기기 적용 순서
 {await S("$('url').value='http://127.0.0.1:8123/scroll';$('save').click()");await wait(900);v=await a.webContents.executeJavaScript("[d.offsetHeight-d.clientHeight,d.offsetWidth-d.clientWidth]");L('no scrollbars',v,''+v==='0,0');
 const calls=[],fr=all('frame.html')[1];for(const[w,n]of[[a,'view'],[fr,'frame']])for(const k of['setContentProtection','setIgnoreMouseEvents']){const o=w[k].bind(w);w[k]=x=>{calls.push([n,k==='setContentProtection'?'protect':'ignore',x].join(' '));o(x)}}
 const was=cfg().items[1].hideFromCapture;if(was){await S("$('hideFromCapture').click()");await wait(200)}calls.length=0;
 await S("$('hideFromCapture').click()");await wait(200);L('hide on: click-through lifted first',calls,calls.join()==='view ignore false,view protect true,view ignore true');calls.length=0;
 await S("$('hide').click()");await wait(200);await S("$('hide').click()");await wait(300);L('hide kept after reshow',calls,calls.join()==='view ignore false,view protect true,view ignore true');calls.length=0;
 await S("$('hideFromCapture').click()");await wait(200);L('hide off',calls,calls.includes('view protect false')&&calls.at(-1)==='view ignore true'&&!calls.some(c=>c.startsWith('frame protect')));if(was)await S("$('hideFromCapture').click()");await wait(200);}
 // 사용자 지정 CSS, 흐려지기, 음량
 {const J=c=>a.webContents.executeJavaScript(c),set1=(k,n)=>S(`$('${k}').value=${n};$('${k}').oninput({target:$('${k}')})`),go=async u=>{await S(`$('url').value='http://127.0.0.1:8123/${u}';$('save').click()`);await wait(900)};
 await set1('opacity',100);await go('chat');
 const css='.m{color:rgb(0,0,255)!important}\nbody{background-color:rgba(0,128,0,.5);margin:0 auto}';
 await S("$('cssOpen').click()");await wait(150);await S(`$('cssText').value=${JSON.stringify(css)}`);await shot(set,'css');await S("$('cssSave').click()");await wait(500);
 v=await J("[getComputedStyle(m).color,getComputedStyle(document.body).backgroundColor]");L('custom css',v,v[0]==='rgb(0, 0, 255)'&&v[1]==='rgba(0, 128, 0, 0.5)');
 await S("$('reload').click()");await wait(900);v=await J("getComputedStyle(m).color");L('css after reload',[v,cfg().items[1].css===css,await S("$('cssOpen').className")],v==='rgb(0, 0, 255)'&&cfg().items[1].css===css);
 await S("$('cssOpen').click();$('cssText').value='';$('cssSave').click()");await wait(500);v=await J("[getComputedStyle(m).color,getComputedStyle(document.body).backgroundColor]");L('css removed',v,v[0]==='rgb(255, 0, 0)'&&v[1]==='rgba(0, 0, 0, 0)');
 const op=()=>J('+getComputedStyle(document.body).opacity');
 await set1('idle',20);v=await S("[$('idle').nextElementSibling.textContent,$('idleHelp').textContent,$('idle').nextElementSibling.scrollWidth<=$('idle').nextElementSibling.clientWidth]");L('idle help',v,v[0]==='20초 뒤'&&v[1].includes('20초 동안')&&v[2]);await S("api.set(cur,'idle',1)");await wait(600);const d0=await op();await wait(1300);const d1=await op();await J("c.append(document.createElement('div'))");await wait(700);const d2=await op();await wait(1700);const d3=await op();
 await J("document.body.append(document.createTextNode('1'))");await wait(500);const d4=await op();L('idle fade',[d0,d1,d2,d3,d4],d0===1&&Math.abs(d1-.2)<.01&&d2===1&&Math.abs(d3-.2)<.01&&Math.abs(d4-.2)<.01);
 await S("$('edit').click()");await wait(700);const e1=await op();await S("$('edit').click()");await set1('idle',0);await wait(600);L('idle off in edit',[e1,await op(),await S("$('idle').nextElementSibling.textContent")],e1===1&&(await op())===1);
 await go('sound');const fr=()=>a.webContents.mainFrame.framesInSubtree.find(f=>f.url.endsWith('/inner'));
 const gain="(()=>{const x=window.x||(window.x=new AudioContext()),o=x.createOscillator(),got=[];const c=GainNode.prototype;o.connect(x.destination);return x.state})()";
 await J("v.volume=.8;1");await fr().executeJavaScript("v.volume=.5;1");
 const raw="(()=>{const i=document.createElement('iframe');document.body.append(i);const g=Object.getOwnPropertyDescriptor(i.contentWindow.HTMLMediaElement.prototype,'volume');i.remove();return g})()";
 await set1('volume',50);await wait(300);
 const both=async f=>f.executeJavaScript("v.volume"),n0=await both(a.webContents.mainFrame),n1=await both(fr());L('page sees own volume',[n0,n1],Math.abs(n0-.8)<.001&&Math.abs(n1-.5)<.001);
 // 실제 출력: OfflineAudioContext는 그대로, 실시간은 조절기를 거친다
 v=await J("(async()=>{const x=new AudioContext();const real=AudioDestinationNode;const o=x.createConstantSource();const ret=o.connect(x.destination);const an=x.createAnalyser();o.disconnect(x.destination);return [ret===x.destination,x.state]})()");L('webaudio wrap',v,v[0]===true);
 L('frames hooked',a.webContents.mainFrame.framesInSubtree.length,a.webContents.mainFrame.framesInSubtree.length===2);
 L('no leak to page',await J("[typeof ipcRenderer,typeof require,typeof process,typeof api]"),''+await J("[typeof ipcRenderer,typeof require,typeof process,typeof api]")==='undefined,undefined,undefined,undefined');
 L('volume saved',cfg().items[1].volume,true);await wait(400);L('volume cfg',cfg().items[1].volume,cfg().items[1].volume===50);await set1('volume',100);}
 // 자르기: 보이는 부분만 남는지 픽셀로 확인 (배경 30%, 확대 150%)
 {const px=async pts=>{const i=await a.webContents.capturePage(),z=i.getSize(),m=i.toBitmap();return pts.map(([x,y])=>m[(y*z.width+x)*4+3])};
 await S("$('url').value='http://127.0.0.1:8123/yt';$('save').click();$('opacity').value=100;$('opacity').oninput({target:$('opacity')});$('zoom').value=150;$('zoom').oninput({target:$('zoom')});$('background').value=30;$('background').oninput({target:$('background')})");await wait(900);
 const c=async(k,n)=>{await S(`$('${k}').value=${n};$('${k}').onchange({target:$('${k}')})`);await wait(250)};
 await c('t',30);await c('b',50);await c('l',100);await c('r',60);await wait(200);const B=a.getBounds(),V=f=>F2.getBounds();
 v=await px([[95,100],[105,100],[B.width-65,100],[B.width-55,100],[300,25],[300,35],[300,B.height-55],[300,B.height-45]]);L('crop pixels',v,''+v==='0,255,255,0,0,255,255,0');
 const F2=all('frame.html')[1];v=F2.getBounds();L('crop frame',[B,v],v.x===B.x+100&&v.y===B.y+30&&v.width===B.width-160&&v.height===B.height-80);
 L('crop saved',cfg().items[1].crop);await c('l',99999);v=F2.getBounds();L('crop limit',v.width,v.width===80);await S("$('uncut').click()");await wait(400);v=await px([[2,2],[B.width-2,B.height-2]]);L('uncrop',[v,await S("$('uncut').disabled")],''+v==='255,255'&&JSON.stringify(F2.getBounds())===JSON.stringify(B));
 // 창에서 끌어서 자르기
 await S("$('edit').click()");await wait(400);let q={x:0,y:0};const old=screen.getCursorScreenPoint;screen.getCursorScreenPoint=()=>q;
 const N=(type,x,y,mod=[])=>F2.webContents.sendInputEvent({type,x,y,button:'left',clickCount:1,modifiers:mod});
 const pull=async(x,y,dx,dy,mod)=>{q={x:500,y:500};N('mouseMove',x,y,mod);N('mouseDown',x,y,mod);await wait(100);q={x:500+dx,y:500+dy};await wait(120);N('mouseUp',x,y,mod);await wait(250);return JSON.parse(JSON.stringify([a.getBounds(),F2.getBounds(),await S("['l','t','r','b'].map(k=>+$(k).value)")]))};
 v=await pull(2,100,50,0,['alt']);L('alt crop w',v,JSON.stringify(v[0])===JSON.stringify(B)&&''+v[2]==='50,0,0,0'&&v[1].x===B.x+50);
 await F2.webContents.executeJavaScript('cut.click()');await wait(300);await shot(F2,'frame_crop');
 v=await pull(F2.getBounds().width-3,F2.getBounds().height-3,-40,-20);L('button crop se',v,JSON.stringify(v[0])===JSON.stringify(B)&&''+v[2]==='50,0,40,20');
 await shot(set,'settings_crop');
 v=await pull(2,100,-30,0);L('uncrop by drag',v[2],''+v[2]==='20,0,40,20');
 await F2.webContents.executeJavaScript('cut.click()');v=await pull(F2.getBounds().width-2,100,25,0);L('resize keeps crop',v,''+v[2]==='20,0,40,20'&&v[0].width===B.width+25&&v[1].width===B.width+25-60);
 v=await pull(150,100,10,10);L('move cropped',v,v[0].x===B.x+10&&v[1].x===B.x+30);
 v=await px([[10,150],[30,150]]);L('pixels after',v,v[0]===0&&v[1]===255);
 await S("$('uncut').click();$('zoom').value=100;$('zoom').oninput({target:$('zoom')});$('background').value=0;$('background').oninput({target:$('background')});$('edit').click()");await wait(300);screen.getCursorScreenPoint=old;
 L('all locked',all('frame.html').map(w=>w.isVisible()),!all('frame.html').some(w=>w.isVisible()));
 await S("$('url').value='http://127.0.0.1:8123/a';$('save').click()");await wait(800);}
 // 이름 변경
 {set.focus();const r=await S("(()=>{const q=document.querySelectorAll('.pick')[1].getBoundingClientRect();return[Math.round(q.x+30),Math.round(q.y+20)]})()");
 for(const n of[1,2]){for(const ty of['mouseDown','mouseUp'])set.webContents.sendInputEvent({type:ty,x:r[0],y:r[1],button:'left',clickCount:n});await wait(60)}await wait(200);
 const f=await S("[document.activeElement.id,getSelection().toString()||$('name').selectionEnd]");L('dblclick rename',f,f[0]==='name');
 await S("$('name').value='후원 영상';$('name').oninput({target:$('name')})");await wait(500);L('renamed',[await names(),cfg().items[1].name],(await names())[1]==='후원 영상'&&cfg().items[1].name==='후원 영상');
 await S("$('name').value='';$('name').oninput({target:$('name')});$('name').blur()");await wait(300);L('blank name',await S("$('name').value"),(await S("$('name').value"))==='오버레이 2');}
 // 클릭 허용
 {const V=[a,b,all('empty.html')[0]],calls=[];for(const w of[...V,...F]){const o=w.setIgnoreMouseEvents.bind(w);w.setIgnoreMouseEvents=v=>{calls.push([V.includes(w)?'view':'frame',v]);o(v)}}
 await S("$('click').click()");await wait(300);L('click on',[calls,V.map(w=>w.isFocusable()),F.map(f=>f.isVisible())],calls.filter(c=>c[0]==='view'&&c[1]===false).length>=3&&calls.filter(c=>c[0]==='view').at(-1)[1]===false&&calls.filter(c=>c[0]==='frame'&&c[1]===true).length===3&&V.every(w=>w.isFocusable())&&F.every(f=>f.isVisible()));
 a.webContents.sendInputEvent({type:'mouseDown',x:50,y:50,button:'left',clickCount:1});a.webContents.sendInputEvent({type:'mouseUp',x:50,y:50,button:'left',clickCount:1});await wait(150);
 L('page clicked',await a.webContents.executeJavaScript('window.hit'),(await a.webContents.executeJavaScript('window.hit'))===1);
 await shot(set,'settings_click');await shot(F[1],'frame_click');
 calls.length=0;await S("$('edit').click()");await wait(300);L('edit replaces click',calls,calls.filter(c=>c[0]==='view'&&c[1]===true).length>=3&&calls.filter(c=>c[0]==='view').at(-1)[1]===true&&calls.filter(c=>c[0]==='frame'&&c[1]===false).length===3&&V.every(w=>!w.isFocusable()));
 await S("$('edit').click()");await wait(200);await S("$('click').click()");await wait(150);await S("$('click').click()");await wait(200);L('click off',F.map(f=>f.isVisible()),!F.some(f=>f.isVisible())&&V.every(w=>!w.isFocusable()&&w.isAlwaysOnTop()));}
 await S("document.querySelectorAll('.item input')[1].click()");await wait(200);L('one hidden',[a.isVisible(),b.isVisible()],!a.isVisible()&&b.isVisible());
 await S("$('hide').click()");await wait(200);L('all hidden',b.isVisible(),!b.isVisible());await S("$('hide').click()");await wait(200);L('restore',[a.isVisible(),b.isVisible()],!a.isVisible()&&b.isVisible());
 await S("$('url').value='http://x.com';$('save').click()");await wait(200);L('bad url',await st(),(await st()).startsWith('https'));
 await S("$('url').value='https://nope.invalid/a';$('save').click()");await wait(2500);L('fail',await st(),(await st()).startsWith('페이지를'));await shot(set,'settings_err');
 await S("$('del').click()");await wait(200);L('needs confirm',(await names()).length,(await names()).length===3);await S("$('del').click()");await wait(400);
 L('deleted',[await names(),BrowserWindow.getAllWindows().length],(await names()).length===2&&BrowserWindow.getAllWindows().length===5);
 await S("$('del').click();$('del').click()");await wait(300);await S("$('del').click();$('del').click()");await wait(300);L('empty state',await S("document.querySelector('main').hidden"),await S("document.querySelector('main').hidden"));
 await S("$('add').click()");await wait(700);L('add again',await names());await wait(400);L('cfg',cfg().items.length,cfg().items.length===1);
 // 배치 저장, 복제, 환경 설정
 {const pl=()=>S("[...document.querySelectorAll('.p span')].map(e=>e.textContent)"),btn=(n,t)=>S(`[...document.querySelectorAll('.p')].find(p=>p.children[0].textContent==='${n}').querySelectorAll('button')[${t}].click()`);
 await S("$('copy').click()");await wait(700);v=await names();L('copy',v,v.length===2&&v[1].endsWith('복사')&&cfg().items[1].bounds.x===cfg().items[0].bounds.x+30);
 const pos=()=>all('empty.html').map(w=>w.getBounds().x+','+w.getBounds().width+','+w.isVisible()).join(' ');
 await S("$('presetsOpen').click()");await wait(150);await S("$('pname').value='롤용';$('psave').click()");await wait(200);const p1=pos();
 await S("$('width').value=700;$('width').oninput({target:$('width')});document.querySelectorAll('.item input')[0].click()");await wait(300);const p2=pos();await S("$('pname').value='저챗용';$('psave').click()");await wait(200);await shot(set,'presets');
 L('preset list',await pl(),''+await pl()==='롤용,저챗용');await btn('롤용',0);await wait(400);L('preset apply',[p1,p2,pos()],p1!==p2&&pos()===p1&&!(await S("$('presets').open")));
 await S("$('presetsOpen').click()");await btn('저챗용',0);await wait(400);L('preset apply 2',pos(),pos()===p2);await btn('롤용',1);await wait(200);await btn('저챗용',2);await wait(500);L('preset overwrite/remove',[await pl(),Object.keys(cfg().presets[0].items).length],''+await pl()==='롤용');
 await btn('롤용',0);await wait(300);L('overwritten',pos(),pos()===p2);await S("document.querySelectorAll('.item input')[0].click()");await wait(200);
 await S("$('del').click();$('del').click()");await wait(500);L('preset forgets deleted',Object.keys(cfg().presets[0].items).length,Object.keys(cfg().presets[0].items).length===1);
 await S("$('appOpen').click()");await wait(150);await shot(set,'app');await S("$('autostart').click()");await wait(200);L('autostart',login,login.openAtLogin&&login.args[0]==='--hidden'&&await S("$('autostart').checked"));await S("$('autostart').click()");
 latest='v'+app.getVersion();await S("$('check').click()");await wait(300);L('up to date',await S("$('ver').textContent"),(await S("$('ver').textContent")).includes('최신')&&await S("$('newver').hidden"));
 latest='v99.0.0';await S("$('check').click()");await wait(300);L('update found',await S("[$('ver').textContent,$('newver').textContent]"),!(await S("$('newver').hidden")));await S("$('newver').click()");await wait(150);L('opens release',opened,opened[0]==='https://github.com/Sedges21/stream-widget-overlay/releases/latest');
 await S("document.querySelector('[data-theme-set=light]').click()");await wait(500);L('light',[await S("getComputedStyle(document.body).backgroundColor"),cfg().theme],(await S("getComputedStyle(document.body).backgroundColor"))==='rgb(242, 242, 241)');await shot(set,'app_light');await S("$('app').close()");await wait(100);await shot(set,'light');
 // 글자와 배경의 대비 4.5 이상인지
 const contrast=`(()=>{const L=c=>{const v=c.match(/[\\d.]+/g).slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]},bg=e=>{for(;e;e=e.parentElement){const c=getComputedStyle(e).backgroundColor;if(!/, 0\\)$/.test(c))return c}return 'rgb(255,255,255)'};let w=99,who='';document.querySelectorAll('button,label,span,output,kbd,#st,header').forEach(e=>{if(!e.offsetParent||!e.textContent.trim()||e.disabled)return;const a=L(getComputedStyle(e).color),b=L(bg(e)),r=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(r<w){w=r;who=e.id||e.textContent}});return[+w.toFixed(2),who]})()`;
 v=await S(contrast);L('contrast light',v,v[0]>=4.5);await S("api.appSet('theme','dark')");await wait(400);v=await S(contrast);L('contrast dark',v,v[0]>=4.5);latest='v0.0.1';await S("api.checkUpdate()");}
 // 단축키 지정
 {const G=k=>globalShortcut.isRegistered(k),K=k=>S(`document.querySelector('[data-key=${k}]').click()`),T=n=>S(`document.querySelector('[data-key=${n}]').textContent`),msg=()=>S("$('kmsg').textContent");
 const hit=async(code,m={})=>{await S(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',${JSON.stringify({code,bubbles:true,cancelable:true,...m})}))`);await wait(250)};
 L('key defaults',[G('Control+Shift+F8'),G('Control+Shift+F9'),G('Control+Shift+F10')],G('Control+Shift+F8')&&G('Control+Shift+F9')&&G('Control+Shift+F10'));
 await S("$('keysOpen').click()");await wait(200);await shot(set,'keys');
 await K('edit');await wait(150);L('paused while waiting',[G('Control+Shift+F8'),await T('edit')],!G('Control+Shift+F8')&&(await T('edit'))==='키를 누르세요');await shot(set,'keys_wait');
 await hit('ControlLeft',{ctrlKey:true});L('modifier alone waits',await T('edit'),(await T('edit'))==='키를 누르세요');
 await hit('KeyQ',{ctrlKey:true,altKey:true});L('set',[await T('edit'),await msg(),G('Control+Alt+Q'),G('Control+Shift+F9'),G('Control+Shift+F8')],(await T('edit'))==='Ctrl+Alt+Q'&&G('Control+Alt+Q')&&!G('Control+Shift+F9')&&G('Control+Shift+F8'));
 L('main button',await S("$('edit').children[1].textContent"),(await S("$('edit').children[1].textContent"))==='Ctrl+Alt+Q');
 await K('click');await hit('KeyQ',{ctrlKey:true,altKey:true});L('duplicate',await msg(),(await msg()).startsWith('이미'));
 await hit('KeyC',{ctrlKey:true});L('reserved',await msg(),(await msg()).startsWith('다른 프로그램에서 자주'));
 await hit('KeyA',{shiftKey:true});L('needs modifier',await msg(),(await msg()).startsWith('Ctrl이나'));
 await hit('Lang1');L('unusable key',await msg(),(await msg()).startsWith('이 키는'));
 await hit('F7');L('F key alone',[await T('click'),G('F7')],(await T('click'))==='F7'&&G('F7'));
 await K('hide');await hit('Escape');L('esc cancels',[await T('hide'),G('Control+Shift+F10'),await S("$('keys').open")],(await T('hide'))==='Ctrl+Shift+F10'&&G('Control+Shift+F10')&&await S("$('keys').open"));
 await K('hide');await hit('Backspace');L('cleared',[await T('hide'),G('Control+Shift+F10')],(await T('hide'))==='없음'&&!G('Control+Shift+F10'));
 await K('hide');await hit('Numpad5',{ctrlKey:true});L('numpad',[await T('hide'),G('Control+num5')],(await T('hide'))==='Ctrl+숫자패드 5'&&G('Control+num5'));
 await wait(400);L('keys saved',cfg().hotkeys,cfg().hotkeys.edit==='Control+Alt+Q'&&cfg().hotkeys.click==='F7');
 await K('edit');set.webContents.sendInputEvent({type:'keyDown',keyCode:'PageDown',modifiers:['control','alt','shift']});await wait(300);L('real key input',await T('edit'),(await T('edit'))==='Ctrl+Alt+Shift+PageDown');await shot(set,'keys_long');v=await S("[document.querySelector('.all').scrollWidth-document.querySelector('.all').clientWidth,$('edit').getBoundingClientRect().right,(b=>b.scrollWidth-b.clientWidth)(document.querySelector('[data-key=edit]'))]");L('long key fits',v,v[0]<=0&&v[1]<=258&&v[2]<=0);
 await S("$('keysReset').click()");await wait(500);L('reset',[await T('edit'),await T('click'),await T('hide'),cfg().hotkeys],(await T('edit'))==='Ctrl+Shift+F9'&&(await T('click'))==='Ctrl+Shift+F8'&&(await T('hide'))==='Ctrl+Shift+F10'&&G('Control+Shift+F9')&&!G('F7'));
 await S("$('keysClose').click()");await wait(150);L('closed',await S("$('keys').open"),!(await S("$('keys').open")));}
 // 설정 창 크기 조절
 v=await S("(()=>{const b=$('edit');return[b.textContent,b.scrollWidth-b.clientWidth,Math.round(b.children[1].getBoundingClientRect().left-b.children[0].getBoundingClientRect().right)]})()");L('edit label',v,v[1]<=0&&v[2]>=6);
 for(const[w,h]of[[700,460],[1500,950]]){set.setSize(w,h);await wait(500);v=await S("(()=>{const m=document.querySelector('main'),a=document.querySelector('aside'),q=$('quit').getBoundingClientRect();m.scrollTop=9999;const d=$('del').getBoundingClientRect();return[innerWidth,innerHeight,document.documentElement.scrollWidth,m.scrollWidth-m.clientWidth,a.scrollHeight-a.clientHeight,Math.round(q.bottom),Math.round(d.bottom),Math.round(d.right)]})()");
 L('resize '+w,v,v[2]<=v[0]&&v[3]<=0&&v[4]<=0&&v[5]<=v[1]&&v[6]<=v[1]&&v[7]<=v[0]);await S("document.querySelector('main').scrollTop=0");await shot(set,'win'+w);}
 set.setSize(100,100);await wait(300);L('min size',set.getSize(),set.isResizable()&&set.getSize()[0]>=700&&set.getSize()[1]>=460);
 set.setBounds({x:120,y:90,width:1000,height:700});await wait(700);
 set.close();await wait(300);app.emit('second-instance');await wait(900);L('size remembered',[all('settings.html')[0].getBounds(),cfg().window],all('settings.html')[0].getBounds().width===1000&&all('settings.html')[0].getBounds().height===700&&cfg().items.length===1);
L('reopen',all('settings.html').length,all('settings.html').length===1);
 }catch(e){bad++;console.log('ERR',e)}console.log('CHK BAD',bad);process.exitCode=bad?1:0;app.exit(bad?1:0)});
setTimeout(()=>{console.log('CHK TIMEOUT');process.exit(9)},150000);
