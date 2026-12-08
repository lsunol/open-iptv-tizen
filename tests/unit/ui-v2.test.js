'use strict';
// UX v2 (F1): icon(), toast tipado, button con icono, errorView/modal con icono, menuModel e Inicio (render con DOM falso).
const test = require('node:test');
const assert = require('node:assert');
const comps = require('../../app/js/ui/components.js');
const home = require('../../app/js/ui/screen-home.js');

function fakeDoc() {
  function node(tag, ns) {
    const n = { tag, ns, className: '', children: [], attrs: {}, textContent: '', type: '', listeners: {}, parentNode: null,
      setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); },
      setAttributeNS(nsu, k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; return c; },
      get firstChild() { return this.children[0] || null; },
      addEventListener(k, f) { this.listeners[k] = f; } };
    return n;
  }
  const byId = { toast: node('div'), 'modal-root': node('div') };
  byId.toast.className = 'toast';
  const doc = {
    createElement: (t) => node(t), createElementNS: (ns, t) => node(t, ns), createTextNode: (t) => ({ text: String(t) }),
    getElementById: (id) => byId[id] || null, byId
  };
  doc.ownerDocument = doc;
  return doc;
}
const textOf = (n) => (n.text !== undefined ? n.text : (n.children || []).map(textOf).join('') || n.textContent || '');
const find = (n, cls) => {
  if ((n.className || '').split(' ').indexOf(cls) >= 0) return n;
  for (const c of n.children || []) { const r = find(c, cls); if (r) return r; }
  return null;
};
const findAll = (n, cls, out = []) => {
  if ((n.className || '').split(' ').indexOf(cls) >= 0) out.push(n);
  for (const c of n.children || []) findAll(c, cls, out);
  return out;
};
const mk = () => { const doc = fakeDoc(); return { doc, ui: comps.createComponents({ doc, focus: { pushScope() {}, popScope() {} }, router: { openModal() {}, closeModal() {} } }) }; };

test('icon: svg.i con <use href="#i-nombre"> (sprite inline) y clase extra', () => {
  const { ui } = mk();
  const s = ui.icon('tv', 'i-l');
  assert.strictEqual(s.className, 'i i-l');
  assert.strictEqual(s.ns, 'http://www.w3.org/2000/svg');
  assert.strictEqual(s.children[0].tag, 'use');
  assert.strictEqual(s.children[0].getAttribute('href'), '#i-tv');
  assert.strictEqual(s.children[0].getAttribute('xlink:href'), '#i-tv');
  assert.strictEqual(ui.icon('play').className, 'i');
});

test('button: sin icono conserva className/texto; con icono antepone el svg', () => {
  const { ui } = mk();
  const a = ui.button('Volver', null, 'primary');
  assert.strictEqual(a.className, 'btn focusable primary');
  assert.strictEqual(a.textContent, 'Volver');
  assert.strictEqual(a.children.length, 0);
  const b = ui.button('Borrar', null, 'danger', 'trash-2');
  assert.strictEqual(b.className, 'btn focusable danger');
  assert.strictEqual(b.children[0].className, 'i');
  assert.strictEqual(textOf(b), 'Borrar');
});

test('toast: píldora tipada con icono y solo el mensaje como texto; tipo desconocido = ok; se recrea cada vez', () => {
  const { doc, ui } = mk();
  const t = doc.byId.toast;
  ui.toast('Hecho', 50);
  assert.strictEqual(t.className, 'toast visible');
  assert.strictEqual(t.children.length, 1);
  assert.strictEqual(t.children[0].className, 'toast-pill ok');
  assert.strictEqual(find(t, 'toast-msg').textContent, 'Hecho');
  assert.strictEqual(find(t, 'toast-ic').children[0].children[0].getAttribute('href'), '#i-check');
  ui.toast('Aviso', 50, 'info');
  assert.strictEqual(t.children.length, 1);
  assert.strictEqual(t.children[0].className, 'toast-pill info');
  assert.strictEqual(find(t, 'toast-ic').children[0].children[0].getAttribute('href'), '#i-info');
  ui.toast('Mal', 50, 'error');
  assert.strictEqual(find(t, 'toast-ic').children[0].children[0].getAttribute('href'), '#i-circle-alert');
  ui.toast('x', 50, 'raro');
  assert.strictEqual(t.children[0].className, 'toast-pill ok');
});

test('errorView: con icon -> estado .empty centrado con círculo de icono; sin icon -> panel v1', () => {
  const { ui } = mk();
  const v1 = ui.errorView({ title: 'T', message: 'M', actions: [{ label: 'OK' }] });
  assert.strictEqual(v1.className, 'error-view');
  assert.strictEqual(find(v1, 'empty-ic'), null);
  const v2 = ui.errorView({ title: 'T', message: 'M', icon: 'wifi-off', tone: 'error', actions: [{ label: 'OK', primary: true }] });
  assert.strictEqual(v2.className, 'error-view empty');
  const ic = find(v2, 'empty-ic');
  assert.strictEqual(ic.className, 'empty-ic err');
  assert.strictEqual(ic.children[0].children[0].getAttribute('href'), '#i-wifi-off');
  assert.strictEqual(find(v2, 'error-title').textContent, 'T');
  assert.strictEqual(find(v2, 'error-message').textContent, 'M');
});

test('modal: con icon añade cabecera con icono; sin icon el título sigue colgando del diálogo', () => {
  const { doc, ui } = mk();
  ui.modal({ title: 'Sin', buttons: [{ label: 'A' }] });
  let dlg = doc.byId['modal-root'].children[0].children[0];
  assert.strictEqual(dlg.children[0].className, 'modal-title');
  ui.modal({ title: 'Con', icon: 'trash-2', buttons: [{ label: 'A' }] });
  dlg = doc.byId['modal-root'].children[1].children[0];
  assert.strictEqual(dlg.children[0].className, 'modal-head');
  assert.strictEqual(find(dlg, 'modal-ic').children[0].children[0].getAttribute('href'), '#i-trash-2');
  assert.strictEqual(find(dlg, 'modal-title').textContent, 'Con');
  assert.strictEqual(dlg.children[dlg.children.length - 1].className, 'button-row');
});

test('menuModel: icono, tinte y subtítulo por tesela; contadores si hay catálogo; Series con etiqueta', () => {
  const m = home.menuModel({ lastChannel: null, sourceCount: 1 });
  assert.deepStrictEqual(m.map((i) => [i.id, i.icon, i.tint]), [['live', 'tv', 'live'], ['vod', 'clapperboard', 'vod'], ['series', 'tv-minimal-play', 'series'], ['sources', 'list-video', 'sources']]);
  assert.strictEqual(m[0].sub, 'Canales y grupos');
  assert.strictEqual(m[2].tag, 'Próximamente');
  assert.strictEqual(m[3].sub, '1 fuente');
  const c = home.menuModel({ lastChannel: { name: 'La 1' }, sourceCount: 2, counts: { live: { channels: 1111, groups: 1 }, vod: { channels: 213 } } });
  assert.strictEqual(c[0].id, 'continue'); assert.strictEqual(c[0].icon, 'play');
  assert.strictEqual(c[1].sub, '1\u202f111 canales · 1 grupo');
  assert.strictEqual(c[2].sub, '213 películas');
  assert.strictEqual(c[4].sub, '2 fuentes');
});

test('countsFrom: solo usa la caché de la fuente activa (misma clave)', () => {
  const cache = { live: { key: 'k1', model: { channels: [1, 2, 3], groups: [1] } }, vod: { key: 'otra', model: { channels: [1], groups: [] } } };
  assert.deepStrictEqual(home.countsFrom(cache, 'k1'), { live: { channels: 3, groups: 1 } });
  assert.strictEqual(home.countsFrom(cache, 'nada'), null);
  assert.strictEqual(home.countsFrom(undefined, 'k1'), null);
  assert.strictEqual(home.clockText(new Date(2024, 0, 1, 7, 5)), '07:05');
});

function homeInstance(last) {
  const { doc, ui } = mk();
  const src = { id: 's1', type: 'm3u', name: 'Mi lista', url: 'http://x/l.m3u' };
  const ctx = { ui, getState: () => ({ sources: { sources: [src], activeId: 's1' } }), validatedLastChannel: () => last,
    sourcesLib: { getActive: (s) => s.sources[0] }, playLast() {}, sectionCache: { live: { key: 'K', model: { channels: [1, 2], groups: [1] } } },
    sectionModel: { sourceKey: () => 'K' } };
  const inst = home.create(ctx)({}, { push() {} });
  inst.render();
  return inst;
}

test('Inicio con último canal: zona "continue" (héroe enfocable) + 3 teselas (sin duplicar el héroe) en zona horizontal', () => {
  const inst = homeInstance({ id: '1', kind: 'live', name: 'La 1', sourceId: 's1' });
  try {
    const hero = find(inst.el, 'hero');
    assert.strictEqual(hero.getAttribute('aria-label'), 'Continuar: La 1');
    assert.strictEqual(hero.getAttribute('data-id'), 'continue');
    assert.strictEqual(hero.parentNode.getAttribute('data-zone'), 'continue');
    assert.strictEqual(inst.el.getAttribute('data-tint'), null, 'v3: sin resplandor ambiental');
    assert.strictEqual(find(inst.el, 'amb'), null);
    const tiles = find(inst.el, 'tiles');
    assert.strictEqual(tiles.getAttribute('data-zone'), 'menu');
    assert.strictEqual(tiles.getAttribute('data-axis'), 'h');
    assert.deepStrictEqual(tiles.children.map((t) => t.getAttribute('data-id')), ['live', 'vod', 'series', 'sources']);
    assert.strictEqual(find(inst.el, 'tile-sub').textContent, '2 canales · 1 grupo');
    assert.strictEqual(find(inst.el, 'src-name').textContent, 'Mi lista');
    assert.ok(/^\d\d:\d\d$/.test(find(inst.el, 'clock').textContent));
  } finally { inst.destroy(); }
});

test('Inicio sin último canal: tarjeta informativa no enfocable de la misma caja; foco inicial en teselas', () => {
  const inst = homeInstance(null);
  try {
    const info = find(inst.el, 'hero-info');
    assert.ok(info);
    assert.strictEqual(info.className.indexOf('focusable'), -1);
    assert.strictEqual(find(inst.el, 'menu-item hero'), null);
    assert.strictEqual(textOf(find(info, 'hero-t')), 'Fuente «Mi lista» activa');
    // render repetido no acumula nodos
    const n = inst.el.children.length; inst.render(); assert.strictEqual(inst.el.children.length, n);
  } finally { inst.destroy(); }
});
