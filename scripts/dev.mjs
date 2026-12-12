// Bütün geliştirme yığınını tek komutla başlatır:  npm run dev
//
//   db      gömülü PostgreSQL (port 5433)          -> scripts/dev-db.mjs
//   runner  kod çalıştırma servisi (port 5081)     -> src/Zirve.Runner
//   api     ASP.NET Core API (port 5080)           -> src/Zirve.Api
//   web     Vite geliştirme sunucusu (port 5173)   -> web
//
// Ctrl+C bütün süreçleri ve veritabanını durdurur.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { startDevDatabase } from './dev-db.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const colors = { build: '\x1b[34m', runner: '\x1b[35m', api: '\x1b[36m', web: '\x1b[32m', dev: '\x1b[33m' };
const reset = '\x1b[0m';

const log = (name, line) => console.log(`${colors[name] ?? ''}[${name}]${reset} ${line}`);
const dotnetEnv = { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1', FORCE_COLOR: '1' };

function requireInstalled(path, hint) {
  if (!existsSync(join(root, path))) {
    console.error(`Eksik kurulum: ${path} bulunamadı. Önce şunu çalıştırın: ${hint}`);
    process.exit(1);
  }
}

requireInstalled('web/node_modules/vite', 'npm run setup');
requireInstalled('src/Zirve.Runner/Node/node_modules/amaro', 'npm run setup');

const children = [];
let shuttingDown = false;

function start(name, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: dotnetEnv,
    ...options,
  });

  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', (line) => log(name, line));
  }

  // Komut bulunamazsa (ör. dotnet PATH'te yok) 'error' gelir; işlenmezse betik çöker ve veritabanı açık kalır.
  child.on('error', (error) => {
    if (shuttingDown) return;
    log('dev', `"${name}" başlatılamadı: ${error.message}. Diğer süreçler durduruluyor.`);
    void shutdown(1);
  });

  child.on('exit', (code) => {
    if (shuttingDown) return;
    log('dev', `"${name}" beklenmedik biçimde sonlandı (çıkış kodu ${code}). Diğer süreçler durduruluyor.`);
    void shutdown(1);
  });

  children.push(child);
  return child;
}

function killTree(child) {
  if (child.exitCode !== null || child.pid === undefined) return;

  if (isWindows) {
    // "dotnet run" asıl uygulamayı alt süreç olarak başlatır; ağacın tamamı sonlandırılmalı.
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    child.kill('SIGTERM');
  }
}

let stopDatabase = async () => {};

async function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('dev', 'Kapatılıyor…');
  children.forEach(killTree);
  await stopDatabase();
  process.exit(exitCode);
}

process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));

/**
 * Runner ve API, ortak Zirve.Shared projesine başvurur. İkisi ayrı "dotnet run" ile aynı anda derlenirse
 * Zirve.Shared'ın ara dosyaları için yarışırlar ve derlemelerden biri dosya kilidine takılıp düşer. Bu yüzden
 * iki proje önce sırayla bir kez derlenir, sonra "--no-build" ile başlatılır.
 */
function build(project) {
  return new Promise((resolveBuild) => {
    const child = spawn('dotnet', ['build', project, '--nologo', '-v', 'q'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: dotnetEnv });
    children.push(child);
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', (line) => line.trim() && log('build', line));
    }
    child.on('error', (error) => resolveBuild(`dotnet başlatılamadı: ${error.message}`));
    child.on('exit', (code) => resolveBuild(code === 0 ? null : `${project} derlenemedi (çıkış kodu ${code})`));
  });
}

async function buildServices() {
  for (const project of ['src/Zirve.Runner', 'src/Zirve.Api']) {
    const error = await build(project);
    if (error) return error;
  }
  return null;
}

// Veritabanı açılırken .NET projeleri derlenir; ikisi birbirini beklemez.
log('build', 'Runner ve API derleniyor…');
const [database, buildError] = await Promise.allSettled([startDevDatabase(), buildServices()]);

if (database.status === 'fulfilled') stopDatabase = database.value;

if (database.status === 'rejected') {
  console.error(`[db] Veritabanı başlatılamadı: ${database.reason?.message ?? database.reason}`);
  await shutdown(1);
}
if (buildError.value) {
  log('dev', `${buildError.value}. Hataları düzeltip yeniden çalıştırın.`);
  await shutdown(1);
}

start('runner', 'dotnet', ['run', '--no-build', '--project', 'src/Zirve.Runner', '--launch-profile', 'http']);
start('api', 'dotnet', ['run', '--no-build', '--project', 'src/Zirve.Api', '--launch-profile', 'http']);
start('web', process.execPath, [join(root, 'web/node_modules/vite/bin/vite.js')], { cwd: join(root, 'web') });

log('dev', 'Site: http://localhost:5173   API belgeleri: http://localhost:5080/scalar   Durdurmak için Ctrl+C.');
