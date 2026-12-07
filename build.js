// Builds a single self-contained index.html from src/. Run: node build.js
const fs = require('fs'), path = require('path');
const src = p => fs.readFileSync(path.join(__dirname, 'src', p), 'utf8');
const html = src('ui.html')
  .replace('/*ENGINE*/', () => src('engine.js'))
  .replace('/*QUESTIONS*/', () => src('questions.js'));
if (/<\/script/i.test(src('engine.js') + src('questions.js'))) throw new Error('inline </script> found');
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('wrote index.html', html.length, 'bytes');
