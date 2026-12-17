// 把学校模块（schools/某个学校/school.js）的颜色、图标和校徽用到页面上。
(function () {
  const X = window.SCHOOL;
  const root = document.documentElement;
  const vars = { brand: '--brand', brandDeep: '--brand-deep', brandSoft: '--brand-soft', accent: '--accent', bg: '--bg' };
  Object.keys(vars).forEach(k => { if (X.theme[k]) root.style.setProperty(vars[k], X.theme[k]); });

  function add(tag, attrs) {
    document.head.appendChild(Object.assign(document.createElement(tag), attrs));
  }
  add('meta', { name: 'theme-color', content: X.theme.brandDeep });
  add('link', { rel: 'icon', href: X.dir + 'icon-192.png' });
  add('link', { rel: 'apple-touch-icon', href: X.dir + 'icon-192.png' });
  if (location.protocol !== 'file:') add('link', { rel: 'manifest', href: X.dir + 'manifest.webmanifest' });

  // 校徽只是装饰，所以不给读屏软件朗读
  document.addEventListener('DOMContentLoaded', () => {
    if (X.emblem) {
      document.querySelectorAll('[data-emblem]').forEach(el => {
        el.appendChild(Object.assign(new Image(), { src: X.dir + X.emblem, alt: '' }));
      });
    }
    document.getElementById('foot').textContent = X.notice;
  });
})();
