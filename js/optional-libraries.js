// Load export and PDF-reading libraries only when their features are used.
(() => {
  'use strict';
  window.Sahl = window.Sahl || {};
  const urls = {
    PDFLib: 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    docx: 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js',
    pdfjsLib: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'
  };
  const pending = new Map();
  function ensure(name) {
    if (window[name]) return Promise.resolve(window[name]);
    if (!urls[name]) return Promise.reject(new Error('مكتبة غير معروفة.'));
    if (pending.has(name)) return pending.get(name);
    if (navigator.onLine === false) return Promise.reject(new Error('هذه الميزة تحتاج اتصالاً بالإنترنت.'));
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      let timer;
      const finish = () => {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        if (window[name]) resolve(window[name]);
        else {
          script.remove();
          reject(new Error('تعذر تحميل المكتبة. تحقق من اتصال الإنترنت وحاول مجدداً.'));
        }
      };
      script.onload = script.onerror = finish;
      timer = setTimeout(finish, 15000);
      script.src = urls[name];
      document.head.appendChild(script);
    });
    pending.set(name, promise);
    promise.catch(() => pending.delete(name));
    return promise;
  }
  window.Sahl.libs = { ensure };
})();
