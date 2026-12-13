const fs = require('node:fs');
const read = name => fs.readFileSync(require.resolve('leaflet/dist/' + name), 'utf8');
fs.writeFileSync('leaflet.generated.json', JSON.stringify({
  css: read('leaflet.css'), js: read('leaflet.js').split('//# sourceMappingURL=')[0],
  license: fs.readFileSync(require.resolve('leaflet/LICENSE'), 'utf8')
}));
