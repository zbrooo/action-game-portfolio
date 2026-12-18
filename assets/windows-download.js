'use strict';
(() => {
  const buttons = Array.from(document.querySelectorAll('[data-win-download]'));
  if (!buttons.length) return;
  const directory = new URL('../downloads/windows-0430b647/', document.currentScript.src);
  const bytes = 57043549;
  const partSize = 2952000;
  const count = Math.ceil(bytes / partSize);
  const expectedHash = '0430b647cdc6bd23c7a0921445995ae524aa2377fd54346374d5f868e36bd74f';
  let busy = false;
  let checkedZip = null;
  async function download(event) {
    event.preventDefault();
    if (busy) return;
    const card = event.currentTarget.closest('[data-win-card]');
    const text = card?.querySelector('[data-win-status]');
    const progress = card?.querySelector('[data-win-progress]');
    const say = message => { if (text) text.textContent = message; };
    const save = blob => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'FightDemo-Windows-x64.zip';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    };
    if (checkedZip) { save(checkedZip); say('下载已交给浏览器'); return; }
    const abort = new AbortController();
    busy = true;
    for (const button of buttons) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    if (progress) { progress.hidden = false; progress.max = bytes; progress.value = 0; }
    say('正在准备下载… 0%');
    let offset = 0, received = 0;
    const pieces = new Array(count);
    try {
      async function worker() {
        while (!abort.signal.aborted) {
          const i = offset++;
          if (i >= count) return;
          const name = 'part-' + String(i).padStart(2,'0') + '.bin';
          const response = await fetch(new URL(name, directory), {signal: abort.signal});
          if (!response.ok) throw new Error('HTTP ' + response.status);
          const content = await response.arrayBuffer();
          if (content.byteLength !== Math.min(partSize, bytes-i*partSize)) throw new Error('wrong download length');
          received += content.byteLength;
          pieces[i] = content;
          if (progress) progress.value = received;
          say('正在下载试玩包… ' + Math.floor(100*received/bytes) + '%');
        }
      }
      await Promise.all(Array.from({length: 4},worker));
      const blob = new Blob(pieces,{type:'application/zip'});
      if (blob.size !== bytes) throw new Error('incomplete package');
      if (globalThis.crypto?.subtle) {
        say('正在校验压缩包…');
        const digest = await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
        const hash = Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
        if (hash !== expectedHash) throw new Error('download verification failed');
      }
      checkedZip = blob;
      save(blob);
      say('下载已交给浏览器自动保存');
    } catch (error) {
      abort.abort();
      say('下载未完成，请再点一次下载。');
      console.warn('Windows demo download incomplete:',error.message);
    } finally {
      busy = false;
      if (progress) progress.hidden = true;
      for (const button of buttons) { button.disabled = false; button.removeAttribute('aria-busy'); }
    }
  }
  for (const button of buttons) button.addEventListener('click',download);
})();
