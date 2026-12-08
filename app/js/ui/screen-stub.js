/* screen-stub: pantalla provisional para secciones aún no implementadas (Fuentes → T-12, Directo/Películas/Series → T-13+).
 * Mantiene la navegación completa y sin trampas de foco hasta que existan las reales.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Iptv = root.Iptv || {}; root.Iptv.screenStub = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TITLES = { sources: 'Fuentes', live: 'TV en directo', vod: 'Películas', series: 'Series' };

  function create(ctx) {
    return function (params, router) {
      var ui = ctx.ui;
      var el = ui.el('div', 'screen screen-stub');
      var soon = params.kind === 'series';
      el.appendChild(ui.errorView({
        icon: 'tv-minimal-play',
        title: soon ? 'Series, muy pronto' : (TITLES[params.kind] || 'Sección') + ': próximamente',
        message: soon ? 'Estamos preparando temporadas y episodios. Mientras tanto, disfruta de TV en directo y Películas.'
          : 'Esta pantalla todavía no está implementada.',
        actions: [{ label: 'Volver', primary: true, onClick: function () { router.back(); } }]
      }));
      return { el: el };
    };
  }

  return { create: create, TITLES: TITLES };
}));
