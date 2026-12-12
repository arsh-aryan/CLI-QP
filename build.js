// Builds a single self-contained index.html from src/. Run: node build.js
const fs = require('fs'), path = require('path');
const src = p => fs.readFileSync(path.join(__dirname, 'src', p), 'utf8');
const TRAILER = "})(typeof window !== 'undefined' ? window : globalThis);";

// In the page, engine and questions attach to a private object G inside one closure
// (in Node they still attach to globalThis, so tests can require them).
function scoped(code, name) {
  if (!code.includes(TRAILER)) throw new Error(name + ': expected trailer not found');
  return code.replace(TRAILER, '})(G);');
}

// Replace each `solution: `...`` with an obfuscated copy (XOR with a per-question key, base64).
// This is not encryption: it only keeps answers out of View Source and Ctrl+F.
function obfuscateSolutions(code) {
  let n = 0;
  const out = code.replace(/(\bid: '([^']+)'[\s\S]*?)\bsolution: `((?:\\[\s\S]|[^`\\])*)`/g, (m, before, id, body) => {
    if (/\$\{/.test(body)) throw new Error('solution of ' + id + ' uses ${}');
    const value = Function('return `' + body + '`')();
    const key = 'sai-lab/' + id; const bytes = Buffer.from(value, 'utf8');
    for (let i = 0; i < bytes.length; i++) bytes[i] ^= key.charCodeAt(i % key.length);
    n++;
    return before + 'solutionEnc: "' + bytes.toString('base64') + '"';
  });
  return { out, n };
}

const engine = scoped(src('engine.js'), 'engine.js');
const q = obfuscateSolutions(scoped(src('questions.js'), 'questions.js'));
if (/<\/script/i.test(engine + q.out)) throw new Error('inline </script> found');
const html = src('ui.html').replace('/*ENGINE*/', () => engine).replace('/*QUESTIONS*/', () => q.out);
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('wrote index.html', html.length, 'bytes,', q.n, 'solutions obfuscated');
