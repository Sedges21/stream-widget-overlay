// 실제 Windows 화면을 캡처해서 오버레이와 테두리가 보이는지, 숨기기가 되는지 확인한다 (Windows에서만)
const {app,BrowserWindow}=require('electron');const fs=require('fs'),path=require('path'),os=require('os'),{execFile}=require('child_process');
if(process.platform!=='win32'){console.log('CHK Windows가 아니라 건너뜀');app.exit(0);return}
const T=path.join(os.tmpdir(),'overlay-win');fs.rmSync(T,{recursive:true,force:true});fs.mkdirSync(T,{recursive:true});app.setPath('userData',T);app.setPath('appData',T);
require('http').createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('<!doctype html><body><div style="position:fixed;inset:40px;background:#ff00ff"></div>')}).listen(8125,'127.0.0.1');
const item=(id,x,hide)=>({id,name:'t'+id,url:'http://127.0.0.1:8125/'+id,bounds:{x,y:60,width:300,height:200},hideFromCapture:hide});
fs.writeFileSync(path.join(T,'config.json'),JSON.stringify({updateCheck:false,window:{x:60,y:400,width:820,height:600},items:[item(1,40,false),item(2,400,true)]}));
const ps=path.join(T,'p.ps1');fs.writeFileSync(ps,`param($h1,$h2)
Add-Type -AssemblyName System.Drawing
Add-Type 'using System;using System.Runtime.InteropServices;public class U{[DllImport("user32.dll")]public static extern bool GetWindowDisplayAffinity(IntPtr h,out uint a);[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();}'
[void][U]::SetProcessDPIAware()
$b=New-Object Drawing.Bitmap 760,300;$g=[Drawing.Graphics]::FromImage($b);$g.CopyFromScreen(0,0,0,0,$b.Size)
function P($x,$y){$c=$b.GetPixel($x,$y);"$($c.R),$($c.G),$($c.B)"}
$a1=0;$a2=0;[void][U]::GetWindowDisplayAffinity([IntPtr][int64]$h1,[ref]$a1);[void][U]::GetWindowDisplayAffinity([IntPtr][int64]$h2,[ref]$a2)
@{body=@((P 190 160),(P 550 160));edge=@((P 190 60),(P 550 60));aff=@($a1,$a2)}|ConvertTo-Json -Compress
if($env:SHOTS){[void](New-Item -Force -ItemType Directory $env:SHOTS);$b.Save((Join-Path $env:SHOTS "screen-$(Get-Date -Format HHmmssfff).png"))}`);
const wait=ms=>new Promise(r=>setTimeout(r,ms));let bad=0;const L=(n,v,ok)=>{if(!ok)bad++;console.log('CHK',ok?'ok':'NG',n,JSON.stringify(v))};
require('../app/main.js');
app.whenReady().then(async()=>{await wait(5000);const all=s=>BrowserWindow.getAllWindows().filter(w=>w.webContents.getURL().includes(s)),S=c=>all('settings.html')[0].webContents.executeJavaScript(c);
 const id=w=>String(w.getNativeWindowHandle().readBigUInt64LE()),h=[1,2].map(n=>id(all('8125/'+n)[0]));
 const look=()=>new Promise((ok,no)=>execFile('powershell',['-NoProfile','-ExecutionPolicy','Bypass','-File',ps,...h],(e,o,x)=>e?no(new Error(x||e)):ok(JSON.parse(o))));
 const pink=c=>{const[r,g,b]=c.split(',').map(Number);return r>235&&g<20&&b>235},W='255,255,255';let v; // 위치 조절 중에는 아주 옅은 막이 깔려 색이 조금 어두워진다
 const check=async(n,edges)=>{v=await look();L(n,v,pink(v.body[0])&&!pink(v.body[1])&&v.aff[1]===17&&v.edge.every(e=>(e===W)===edges))};
 await check('normal: 1 visible, 2 hidden from capture',false);
 for(let i=0;i<2;i++){await S("api.cmd('edit')");await wait(900);await check('edit: both borders on screen',true);await S("api.cmd('edit')");await wait(700)}
 await S("api.cmd('hide')");await wait(500);await S("api.cmd('hide')");await wait(900);await check('after hide and show',false);
 await S("api.cmd('click')");await wait(700);await S("api.cmd('click')");await wait(700);await S("api.cmd('edit')");await wait(900);await check('edit after click mode',true);
 // 자동 실행: 켜면 등록되고 스위치도 켜지고, 끄면 지워진다
 const reg=()=>new Promise(ok=>execFile('reg',['query','HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run','/v','StreamWidgetOverlay'],(e,o)=>ok(e?null:o.trim().split('\n').at(-1).trim())));
 await S("document.getElementById('autostart').click()");await wait(800);v=[await reg(),await S("document.getElementById('autostart').checked")];L('autostart on',v,!!v[0]&&v[0].includes('--hidden')&&v[1]);
 await S("document.getElementById('autostart').click()");await wait(800);v=[await reg(),await S("document.getElementById('autostart').checked")];L('autostart off',v,v[0]===null&&!v[1]);
 console.log('CHK BAD',bad);app.exit(bad?1:0)}).catch(e=>{console.log('ERR',e);app.exit(1)});
