import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { checkNode, readLaunchConfig, checkStorage, checkPort } from './preflight.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = (args, quiet = false) => {
  const r = spawnSync('npm', args, { cwd:root, shell:process.platform==='win32', stdio:quiet?'ignore':'inherit', env:process.env });
  if (r.error || r.status!==0) throw new Error('npm '+args.join(' ')+' không thành công. Kiểm tra Node/npm và kết nối mạng.');
};
const fingerprint = entries => {
  const hash=createHash('sha256');
  function walk(rel) {
    const file=path.join(root,rel), st=fs.statSync(file);
    if(st.isDirectory()) for(const name of fs.readdirSync(file).sort()) walk(path.join(rel,name));
    else { hash.update(rel.replaceAll('\\','/')); hash.update('\0'); hash.update(fs.readFileSync(file)); }
  }
  for(const rel of entries) walk(rel);
  return hash.digest('hex');
};
const same=(file,value)=>fs.existsSync(file)&&fs.readFileSync(file,'utf8')===value;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  checkNode(); await import('node:sqlite');
  const {port,dataDir}=readLaunchConfig(root);
  checkStorage(dataDir); await checkPort(port); npm(['--version'],true);
  const depHash=fingerprint(['package.json','package-lock.json']);
  const depStamp=path.join(root,'node_modules','.smartexam-deps');
  if(!same(depStamp,depHash)||!fs.existsSync(path.join(root,'node_modules','vite','package.json'))){
    console.log('Đang cài thư viện theo package-lock.json...'); npm(['ci','--include=dev','--no-audit','--no-fund']); fs.writeFileSync(depStamp,depHash);
  }
  const buildHash=fingerprint(['src','shared','public','index.html','package.json','package-lock.json','vite.config.ts','tsconfig.json']);
  const buildStamp=path.join(root,'dist','.smartexam-build');
  if(!fs.existsSync(path.join(root,'dist','index.html'))||!same(buildStamp,buildHash)){
    console.log('Đang chuẩn bị giao diện...'); npm(['run','build']); fs.writeFileSync(buildStamp,buildHash);
  }
  console.log('Dữ liệu: '+dataDir+' | Cổng: '+port);
  const child=spawn(process.execPath,['--env-file-if-exists=.env','server/index.mjs'],{cwd:root,stdio:'inherit'});
  let ended=false;
  const exit=new Promise(resolve=>{child.once('error',e=>{console.error(e.message);ended=true;resolve(1)});child.once('exit',code=>{ended=true;resolve(code??1)});});
  // Ctrl+C in a Windows console reaches both processes; do not force-kill the DB writer.
  process.on('SIGINT',()=>{if(process.platform!=='win32'&&!ended)child.kill('SIGINT');});
  process.on('SIGTERM',()=>{if(process.platform!=='win32'&&!ended)child.kill('SIGTERM');});
  const url='http://127.0.0.1:'+port;
  for(let i=0;i<60&&!ended;i++){
    try{
      const r=await fetch(url+'/api/ready',{signal:AbortSignal.timeout(1000)});
      if(r.ok&&(await r.json()).status==='ready'){
        console.log('SmartExam sẵn sàng: '+url);
        if(process.platform==='win32'){
          const browser=spawn('cmd.exe',['/d','/c','start','',url],{stdio:'ignore',windowsHide:true});
          browser.on('error',()=>console.log('Mở thủ công: '+url));
        }
        return await exit;
      }
    }catch{}
    await sleep(1000);
  }
  if(!ended)console.error('Chưa nhận được readiness; kiểm tra thông báo máy chủ. Không tự mở trình duyệt.');
  return await exit;
}
main().then(code=>{process.exitCode=code;}).catch(e=>{console.error('SmartExam: '+e.message);process.exitCode=1;});
