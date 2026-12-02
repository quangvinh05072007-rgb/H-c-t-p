import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { resolveDataDir } from '../server/modules/operations/dataSafety.mjs';

export function checkNode(version = process.versions.node) {
  const [major, minor] = version.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13) || !Number.isInteger(major) || !Number.isInteger(minor)) throw new Error('Cần Node.js >= 22.13 (LTS).');
}
export function readLaunchConfig(root, env = process.env) {
  const read = name => fs.existsSync(path.join(root,name)) ? JSON.parse(fs.readFileSync(path.join(root,name),'utf8')) : {};
  const config = { ...read('config.json'), ...read('config.local.json') };
  const port = Number(env.PORT ?? config.port ?? 4700);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Cổng máy chủ không hợp lệ.');
  return { port, dataDir: resolveDataDir(root,config.dataDir,env) };
}
export function checkStorage(dataDir) {
  fs.mkdirSync(dataDir,{recursive:true});
  fs.accessSync(dataDir,fs.constants.R_OK|fs.constants.W_OK);
  const stat = fs.statfsSync(dataDir);
  if (stat.bavail * stat.bsize < 128*1024*1024) throw new Error('Ổ dữ liệu còn dưới 128 MB; giải phóng dung lượng trước khi chạy.');
}
export async function checkPort(port) {
  await new Promise((resolve,reject) => {
    const probe = net.createServer();
    probe.once('error', e => reject(new Error('Cổng '+port+' đang bận hoặc không mở được: '+e.code)));
    probe.listen(port,'0.0.0.0',()=>probe.close(e=>e?reject(e):resolve()));
  });
}
