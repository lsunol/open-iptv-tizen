// Punto de entrada para `node --test tests/unit` (Node >=21 trata el directorio como un
// fichero y no lo recorre): carga todos los *.test.js de este directorio.
'use strict';
const fs = require('fs');
const path = require('path');
fs.readdirSync(__dirname).filter((f) => /\.test\.js$/.test(f)).sort().forEach((f) => require(path.join(__dirname, f)));
