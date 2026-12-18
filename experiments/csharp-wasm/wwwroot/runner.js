// C# kodunu worker'da çalıştıran küçük istemci. Çalıştırma süreyi aşarsa worker sonlandırılır ve yenisi açılır.
export class CSharpRunner {
  #worker;
  #ready;
  #nextId = 0;

  /**
   * @param {{ runTimeoutMs?: number, compileTimeoutMs?: number }} options
   * Süre sınırı ayrı ayrıdır: derleme kullanıcının elinde değildir ve ilk seferde yavaş olabilir.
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
        if (data.type !== 'ready') return;
        worker.removeEventListener('message', onMessage);
        resolve(data);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', (event) => reject(new Error(event.message)), { once: true });
    });
  }

  /** Çalışma zamanının hazır olmasını bekler; başlangıç süreleri döner. */
  ready() {
    return this.#ready;
  }

  /**
   * Kodu derleyip çalıştırır.
   * @returns {Promise<{ compiled: boolean, compileMs: number, errors: {line: number, message: string}[],
   *   timedOut?: boolean, runMs?: number, output?: string, exception?: string | null }>}
   */
  async run(code) {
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
        if (data.type === 'compiled') {
          compile = data;
          if (!data.compiled) return finish(data);
          clearTimeout(timer);
          timer = setTimeout(() => abort({ ...compile, timedOut: true, output: '', exception: null }), this.runTimeoutMs);
        } else if (data.type === 'result') {
          finish({ ...compile, ...data, type: undefined });
        }
      };

      worker.addEventListener('message', onMessage);
      timer = setTimeout(
        () => abort({ compiled: false, compileMs: this.compileTimeoutMs, errors: [{ line: 0, message: 'Derleme süre sınırını aştı.' }] }),
        this.compileTimeoutMs,
      );
      worker.postMessage({ id, code });
    });
  }
}
