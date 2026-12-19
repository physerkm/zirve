// C# kodunu worker'da çalıştıran küçük istemci. Çalıştırma süreyi aşarsa worker sonlandırılır ve yenisi açılır.
export class CSharpRunner {
  #worker;
  #ready;
  #nextId = 0;

  /**
   * @param {{ runTimeoutMs?: number, compileTimeoutMs?: number }} options
   * Süre sınırları ayrıdır: derleme kullanıcının elinde değildir ve ilk seferde yavaş olabilir.
   */
  constructor({ runTimeoutMs = 5000, compileTimeoutMs = 30000 } = {}) {
    this.runTimeoutMs = runTimeoutMs;
    this.compileTimeoutMs = compileTimeoutMs;
    this.#start();
  }

  #start() {
    this.#worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const worker = this.#worker;
    this.#ready = new Promise((resolve, reject) => {
      const onMessage = ({ data }) => {
        if (data.type !== 'ready' && data.type !== 'failed') return;
        worker.removeEventListener('message', onMessage);
        if (data.type === 'ready') resolve(data);
        else reject(Object.assign(new Error(data.message), { stack: data.stack }));
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', (event) => reject(new Error(event.message)), { once: true });
    });
  }

  /** Çalışma zamanının hazır olmasını bekler; başlangıç süreleri döner. */
  ready() {
    return this.#ready;
  }

  /** Serbest kodu (deneme alanı) derleyip çalıştırır. */
  run(code, { locale = 'tr' } = {}) {
    return this.#execute({ kind: 'script', code, locale });
  }

  /**
   * Ders alıştırmasını çalıştırır: "test" denetimleri (C# ifadeleri) kodla aynı programda değerlendirilir.
   * Sonucun `tests` dizisindeki `id`, `checks` içindeki sıradır.
   */
  runExercise(code, checks, setup, { locale = 'tr' } = {}) {
    return this.#execute({ kind: 'exercise', code, checks, setup, locale });
  }

  /**
   * @returns {Promise<{ compiled: boolean, compileMs: number, errors: {line: number, message: string}[],
   *   timedOut?: boolean, runMs?: number, output?: string, error?: {message: string, line?: number},
   *   checksStarted?: boolean, tests?: {id: number, actual?: boolean, error?: string, line?: number, stdout?: string}[] }>}
   */
  async #execute(request) {
    await this.#ready;
    const id = ++this.#nextId;
    const worker = this.#worker;

    return new Promise((resolve) => {
      let compile;
      let timer;

      const finish = (result) => {
        clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        resolve(result);
      };

      const abort = (result) => {
        worker.terminate();
        this.#start();
        finish(result);
      };

      const onMessage = ({ data }) => {
        if (data.id !== id) return;
        const { type, id: _, ...payload } = data;
        if (type === 'compiled') {
          compile = payload;
          if (!payload.compiled) return finish(payload);
          clearTimeout(timer);
          timer = setTimeout(() => abort({ ...compile, timedOut: true, output: '', tests: [] }), this.runTimeoutMs);
        } else if (type === 'result') {
          finish({ ...compile, ...payload });
        }
      };

      worker.addEventListener('message', onMessage);
      timer = setTimeout(
        () => abort({ compiled: false, compileMs: this.compileTimeoutMs, errors: [{ line: 0, message: 'Derleme süre sınırını aştı.' }] }),
        this.compileTimeoutMs,
      );
      worker.postMessage({ id, ...request });
    });
  }
}
