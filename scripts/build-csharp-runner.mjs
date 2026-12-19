// Tarayıcıdaki C# çalıştırıcısını (src/Zirve.BrowserRunner) yayımlar ve web uygulamasına kopyalar:
//   node scripts/build-csharp-runner.mjs [hedef klasör]
// Varsayılan hedef web/public/csharp; Vite bu klasörü olduğu gibi /csharp/ altında sunar ve derlemeye ekler.
// Hedef git'e girmez (.gitignore). Çalıştırıcı yoksa web uygulaması C# alıştırmalarında bunu söyler.
//
// Önceden sıkıştırılmış .gz dosyaları da kopyalanır: nginx (tam sürüm) bunları gzip_static ile sunar. .br dosyaları
// kopyalanmaz: ne nginx ne Firebase Hosting önceden sıkıştırılmış brotli dosyalarını kullanır.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(process.argv[2] ?? join(root, 'web/public/csharp'));
const output = mkdtempSync(join(tmpdir(), 'zirve-csharp-'));

try {
  const publish = spawnSync(
    'dotnet',
    ['publish', join(root, 'src/Zirve.BrowserRunner/Zirve.BrowserRunner.csproj'), '-c', 'Release', '-o', output, '--nologo'],
    { stdio: 'inherit' },
  );
  if (publish.status !== 0) process.exit(publish.status ?? 1);

  const framework = join(output, 'wwwroot/_framework');
  if (!existsSync(framework)) throw new Error(`Yayın çıktısında _framework yok: ${framework}`);

  rmSync(target, { recursive: true, force: true });
  cpSync(framework, join(target, '_framework'), { recursive: true, filter: (source) => !source.endsWith('.br') });

  const files = readdirSync(join(target, '_framework'));
  const size = files.filter((name) => !name.endsWith('.gz')).reduce((total, name) => total + statSync(join(target, '_framework', name)).size, 0);
  console.log(`C# çalıştırıcısı: ${files.length} dosya, ${(size / 1048576).toFixed(1)} MB (sıkıştırılmamış) → ${target}`);
} finally {
  rmSync(output, { recursive: true, force: true });
}
