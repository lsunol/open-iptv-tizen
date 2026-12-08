// Fixture válido: los patrones solo aparecen en comentarios y strings.
// a?.b ?? c  .replaceAll()  .at(0)  structuredClone
/* import x from 'y'; export const z = 1; Object.hasOwn */
var s = "obj?.prop ?? x .replaceAll( import foo from 'x'";
var t = 'x ? .5 : 1';
var u = cond ? .5 : 1;
var r = /a?.b/.test(s) ? 1 : 2;
var tpl = `export default ${s}`;
var o = { at: 1 }; o.attr = 2;
