(() => {
  const play = document.querySelector('#play'), full = document.querySelector('#full');
  const canvas = document.querySelector('#canvas'), screen = document.querySelector('#screen');
  const entry = document.querySelector('#entry'), note = document.querySelector('#note'), bar = document.querySelector('#progress');
  const info = window.GAME_DOWNLOADS;
  const base = new URL('./game/', location.href);
  const realFetch = window.fetch.bind(window);
  let attempted = false;
  const total = Object.values(info).flatMap(v => v.files).reduce((s,v) => s + v.bytes, 0);
  let received = 0;
  function update(value) {
    received += value;
    const n = Math.min(99, Math.floor(100 * received / total));
    bar.value = n;
    note.textContent = n < 99 ? `正在加载游戏 · ${n}%` : '正在启动游戏…';
  }
  function unpack(kind) {
    const files = info[kind].files;
    const prefetch = new Map(), abort = new AbortController();
    let index = 0, next = 0, reader;
    // Start adjacent pieces in parallel but decompress strictly in byte order.
    const windowSize = kind === 'pck' ? 3 : 1;
    const fill = () => {
      while (prefetch.size < windowSize && next < files.length) {
        const i = next++;
        prefetch.set(i, realFetch(new URL(files[i].name, base), {signal:abort.signal})
          .then(res => ({res}), error => ({error})));
      }
    };
    fill();
    const compressed = new ReadableStream({
      async pull(controller) {
        try {
          while (true) {
            if (!reader) {
              if (index === files.length) return controller.close();
              const pending = prefetch.get(index);
              const {res, error} = await pending;
              if (error) throw error;
              if (!res.ok || !res.body) throw new Error('游戏资源加载失败');
              reader = res.body.getReader();
            }
            const chunk = await reader.read();
            if (chunk.done) {
              prefetch.delete(index++);
              reader = null;
              fill();
              continue;
            }
            update(chunk.value.byteLength);
            controller.enqueue(chunk.value);
            return;
          }
        } catch (e) { abort.abort(); controller.error(e); }
      },
      cancel(reason) { abort.abort(); return reader?.cancel(reason); },
    });
    return compressed.pipeThrough(new DecompressionStream('gzip'));
  }
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  full.addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await screen.requestFullscreen(); }
    catch (_) { canvas.focus(); }
  });
  document.addEventListener('fullscreenchange', () => { full.textContent = document.fullscreenElement ? '退出全屏' : '全屏'; });
  play.addEventListener('click', async () => {
    if (attempted) { location.reload(); return; }
    const missing = typeof Engine === 'undefined' ? ['engine'] : Engine.getMissingFeatures({threads:false});
    if (missing.length || typeof DecompressionStream !== 'function') {
      note.textContent = '此浏览器无法启动游戏。请用支持 WebGL 2 的电脑浏览器，或返回作品页观看实机演示。';
      return;
    }
    attempted = true;
    play.disabled = true;
    play.textContent = '加载中';
    bar.hidden = false;
    update(0);
    // The official Godot loader expects these two large resources as streams.
    // Serve them from versioned static chunks while leaving all other fetches intact.
    window.fetch = (request, settings) => {
      const url = new URL(typeof request === 'string' || request instanceof URL ? request : request.url, location.href);
      if (url.href === new URL('game.wasm', base).href) return Promise.resolve(new Response(unpack('wasm'), {headers:{'content-type':'application/wasm','content-length':String(info.wasm.raw)}}));
      if (url.href === new URL('game.pck', base).href) return Promise.resolve(new Response(unpack('pck'), {headers:{'content-type':'application/octet-stream','content-length':String(info.pck.raw)}}));
      return realFetch(request, settings);
    };
    try {
      const config = { canvas, canvasResizePolicy:0, focusCanvas:true, executable:'./game/game', mainPack:'./game/game.pck', fileSizes:{'./game/game.wasm':info.wasm.raw,'./game/game.pck':info.pck.raw}, args:['--','--portfolio-web-launch'] };
      const engine = new Engine(config);
      await engine.startGame();
      window.fetch = realFetch;
      screen.classList.add('launched');
      entry.hidden = true;
      full.disabled = !screen.requestFullscreen;
      full.hidden = full.disabled;
      canvas.focus();
    } catch (error) {
      window.fetch = realFetch;
      console.error(error);
      note.textContent = '加载没有完成，请重新加载后再试。';
      play.disabled = false;
      play.textContent = '重新加载';
      bar.hidden = true;
    }
  });
})();
