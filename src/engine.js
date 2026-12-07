/* S&AI Practice Lab — simulated Bash 5 + Git engine (runs in browser and Node) */
(function (G) {
'use strict';

const HOME = '/home/student';
let clock = Date.UTC(2026, 11, 7, 4, 30, 0);
function tick() { clock += 61000; return clock; }

/* ---------------- file system ---------------- */
class Node {
  constructor(type, mode) {
    this.type = type; this.mode = mode; this.mtime = tick();
    if (type === 'dir') this.children = new Map(); else this.content = '';
  }
}
function can(n, p) { const b = p === 'r' ? 4 : p === 'w' ? 2 : 1; return ((n.mode >> 6) & b) !== 0; }
function cloneNode(n) {
  const c = new Node(n.type, n.mode); c.mtime = n.mtime;
  if (n.type === 'dir') { for (const [k, v] of n.children) c.children.set(k, cloneNode(v)); if (n.git) c.git = cloneRepo(n.git); }
  else c.content = n.content;
  return c;
}
function cloneRepo(r) {
  return { commits: Object.assign({}, r.commits), head: r.head, index: new Map(r.index),
    remotes: Object.assign({}, r.remotes), remoteRef: r.remoteRef };
}

class FS {
  constructor() {
    this.root = new Node('dir', 0o755);
    this.remotes = {};
    this.mkdirs('/home/student'); this.mkdirs('/tmp').mode = 0o777;
    this.mkdirs('/usr/bin'); this.mkdirs('/dev');
  }
  clone() {
    const f = Object.create(FS.prototype); f.root = cloneNode(this.root); f.remotes = {};
    for (const [u, r] of Object.entries(this.remotes))
      f.remotes[u] = { commits: Object.assign({}, r.commits), head: r.head, onClone: r.onClone, cloned: r.cloned };
    return f;
  }
  static parts(path, cwd) {
    if (path === '~' || path.startsWith('~/')) path = HOME + path.slice(1);
    const out = path.startsWith('/') ? [] : (cwd || '/').split('/').filter(Boolean);
    for (const p of path.split('/')) {
      if (!p || p === '.') continue;
      if (p === '..') out.pop(); else out.push(p);
    }
    return out;
  }
  static abs(path, cwd) { return '/' + FS.parts(path, cwd).join('/'); }
  // unchecked access (used by graders / setup)
  get(path, cwd) {
    let n = this.root;
    for (const p of FS.parts(path, cwd || HOME)) {
      if (!n || n.type !== 'dir') return null;
      n = n.children.get(p);
    }
    return n || null;
  }
  mkdirs(path, mode) {
    let n = this.root;
    for (const p of FS.parts(path, HOME)) {
      let c = n.children.get(p);
      if (!c) { c = new Node('dir', mode == null ? 0o755 : mode); n.children.set(p, c); }
      n = c;
    }
    return n;
  }
  put(path, content, mode) {
    const ps = FS.parts(path, HOME); const name = ps.pop();
    const d = this.mkdirs('/' + ps.join('/'));
    const f = new Node('file', mode == null ? 0o644 : mode); f.content = content; d.children.set(name, f); return f;
  }
  // permission-checked resolution. returns {node,parent,name,err,path}
  resolve(path, cwd, followLast) {
    const ps = FS.parts(path, cwd);
    let n = this.root, parent = null;
    for (let i = 0; i < ps.length; i++) {
      if (n.type !== 'dir') return { err: 'Not a directory' };
      if (!can(n, 'x')) return { err: 'Permission denied' };
      parent = n;
      const c = n.children.get(ps[i]);
      if (!c) {
        if (i === ps.length - 1) return { node: null, parent: n, name: ps[i], abs: '/' + ps.join('/') };
        return { err: 'No such file or directory' };
      }
      n = c;
    }
    return { node: n, parent, name: ps[ps.length - 1], abs: '/' + ps.join('/') };
  }
}

/* ---------------- lexer / parser ---------------- */
// word = array of segments {s, q}  q: 0 unquoted, 1 literal (single quote / escaped), 2 double-quoted
function lex(src) {
  const toks = []; let i = 0; const n = src.length;
  const pendingHere = [];
  function isOpStart(c) { return ';&|<>\n'.includes(c); }
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '\\' && src[i + 1] === '\n') { i += 2; continue; }
    if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '\n') {
      toks.push({ op: '\n' }); i++;
      // collect heredoc bodies
      while (pendingHere.length) {
        const h = pendingHere.shift(); const lines = [];
        while (i < n) {
          let e = src.indexOf('\n', i); if (e < 0) e = n;
          let line = src.slice(i, e); i = e + 1;
          const cmp = h.strip ? line.replace(/^\t+/, '') : line;
          if (cmp.replace(/\r$/, '') === h.delim) break;
          lines.push(h.strip ? line.replace(/^\t+/, '') : line);
        }
        h.tok.body = lines.length ? lines.join('\n') + '\n' : '';
      }
      continue;
    }
    // operators
    const two = src.slice(i, i + 2), three = src.slice(i, i + 3);
    let op = null;
    if (three === '<<-') op = '<<-';
    else if (two === '&&' || two === '||' || two === '>>' || two === '<<' || two === '&>' || two === '2>') {
      op = two;
      if (two === '2>' ) {
        if (src.slice(i, i + 4) === '2>&1') op = '2>&1'; else if (three === '2>>') op = '2>>';
      }
      if (two === '&>' && three === '&>>') op = '&>>';
    }
    else if (two === '>&' && src[i + 2] === '2') op = '>&2';
    else if (c === ';' || c === '|' || c === '>' || c === '<' || c === '&') op = c;
    if (op && op === '2>' && i > 0 && !/\s/.test(src[i - 1]) && toks.length && !toks[toks.length-1].op) op = null;
    if (op) {
      i += op.length;
      if (op === '<<' || op === '<<-') {
        while (src[i] === ' ' || src[i] === '\t') i++;
        let d = ''; let quoted = false;
        while (i < n && !/[\s;&|<>]/.test(src[i])) {
          if (src[i] === "'" || src[i] === '"') { quoted = true; const q = src[i++]; while (i < n && src[i] !== q) d += src[i++]; i++; }
          else if (src[i] === '\\') { quoted = true; d += src[i + 1]; i += 2; }
          else d += src[i++];
        }
        const t = { op: '<<', delim: d, quoted, body: '' };
        pendingHere.push({ delim: d, strip: op === '<<-', tok: t }); toks.push(t);
      } else toks.push({ op });
      continue;
    }
    // word
    const segs = [];
    while (i < n) {
      const ch = src[i];
      if (/[ \t\r\n]/.test(ch) || isOpStart(ch)) break;
      if (ch === "'") {
        const e = src.indexOf("'", i + 1); const end = e < 0 ? n : e;
        segs.push({ s: src.slice(i + 1, end), q: 1 }); i = end + 1;
      } else if (ch === '"') {
        i++; let s = '';
        while (i < n && src[i] !== '"') {
          if (src[i] === '\\' && '"\\$`\n'.includes(src[i + 1])) {
            if (src[i + 1] === '$') { if (s) segs.push({ s, q: 2 }); s = ''; segs.push({ s: '$', q: 1 }); }
            else if (src[i + 1] !== '\n') s += src[i + 1];
            i += 2;
          } else s += src[i++];
        }
        i++; segs.push({ s, q: 2 });
      } else if (ch === '\\') {
        if (i + 1 < n) segs.push({ s: src[i + 1], q: 1 }); i += 2;
      } else if (ch === '$' && src[i + 1] === '(') {
        // command substitution $( ... ) — capture raw
        let depth = 1, j = i + 2;
        while (j < n && depth) { if (src[j] === '(') depth++; else if (src[j] === ')') depth--; j++; }
        segs.push({ s: src.slice(i + 2, j - 1), q: 0, sub: true }); i = j;
      } else {
        let s = '';
        while (i < n && !/[ \t\r\n'"\\]/.test(src[i]) && !isOpStart(src[i]) && !(src[i] === '$' && src[i + 1] === '(')) s += src[i++];
        segs.push({ s, q: 0 });
      }
    }
    toks.push({ word: segs });
  }
  return toks;
}

function parse(toks) {
  // returns list of {pipeline:[cmd], op}
  const list = []; let pipeline = []; let cmd = { words: [], redirs: [] };
  let i = 0;
  function endCmd() { if (cmd.words.length || cmd.redirs.length) pipeline.push(cmd); cmd = { words: [], redirs: [] }; }
  function endPipe(op) { endCmd(); if (pipeline.length) list.push({ pipeline, op }); else if (list.length && op !== '\n' && op !== ';') list[list.length-1].op = op; pipeline = []; }
  while (i < toks.length) {
    const t = toks[i];
    if (t.word) { cmd.words.push(t.word); i++; continue; }
    const op = t.op;
    if (op === '|') { endCmd(); i++; continue; }
    if (op === ';' || op === '\n' || op === '&&' || op === '||' || op === '&') { endPipe(op === '\n' || op === '&' ? ';' : op); i++; continue; }
    if (op === '<<') { cmd.redirs.push({ op: '<<', body: t.body, quoted: t.quoted }); i++; continue; }
    if (op === '2>&1' || op === '>&2') { cmd.redirs.push({ op }); i++; continue; }
    // redirection with target
    const tgt = toks[i + 1];
    if (!tgt || !tgt.word) throw new Error("syntax error near unexpected token `" + (tgt ? (tgt.op === '\n' ? 'newline' : tgt.op) : 'newline') + "'");
    cmd.redirs.push({ op, target: tgt.word }); i += 2;
  }
  endPipe(';');
  return list;
}

/* ---------------- helpers ---------------- */
function globToRe(pat) {
  // pat contains glob chars; '\\x' means literal x
  let re = '';
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i];
    if (c === '\\') { re += (pat[i + 1] || '').replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'); i++; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '[') {
      const e = pat.indexOf(']', i + 2);
      if (e < 0) { re += '\\['; continue; }
      let body = pat.slice(i + 1, e); if (body[0] === '!') body = '^' + body.slice(1);
      re += '[' + body.replace(/\\/g, '\\\\') + ']'; i = e;
    } else re += c.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}
function hasGlob(pat) {
  for (let i = 0; i < pat.length; i++) { if (pat[i] === '\\') { i++; continue; } if ('*?['.includes(pat[i])) return true; }
  return false;
}
function unesc(p) { return p.replace(/\\(.)/g, '$1'); }
function modeStr(n) {
  const m = n.mode; let s = n.type === 'dir' ? 'd' : '-';
  for (const sh of [6, 3, 0]) { const b = (m >> sh) & 7; s += (b & 4 ? 'r' : '-') + (b & 2 ? 'w' : '-') + (b & 1 ? 'x' : '-'); }
  return s;
}
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmtTime(t) {
  const d = new Date(t + 5.5 * 3600e3);
  const p = x => String(x).padStart(2, '0');
  return MON[d.getUTCMonth()] + ' ' + String(d.getUTCDate()).padStart(2, ' ') + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
}
function cmpC(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
function hex(n) { let s = ''; let x = n >>> 0; for (let i = 0; i < 40; i++) { x = (x * 1103515245 + 12345 + i * 7919) >>> 0; s += (x >>> 24 & 15).toString(16); } return s; }
let hashSeed = 4242;

function parseMode(spec, old, isDir) {
  if (/^[0-7]{1,4}$/.test(spec)) return parseInt(spec, 8) & 0o777;
  let m = old;
  for (const clause of spec.split(',')) {
    const mm = /^([ugoa]*)([-+=])([rwxX]*)$/.exec(clause);
    if (!mm) return null;
    let who = mm[1] || 'a'; if (who.includes('a')) who = 'ugo';
    let bits = 0;
    for (const ch of mm[3]) bits |= ch === 'r' ? 4 : ch === 'w' ? 2 : ch === 'x' ? 1 : (isDir || (old & 0o111)) ? 1 : 0;
    for (const w of who) {
      const sh = w === 'u' ? 6 : w === 'g' ? 3 : 0;
      if (mm[2] === '+') m |= bits << sh;
      else if (mm[2] === '-') m &= ~(bits << sh);
      else m = (m & ~(7 << sh)) | (bits << sh);
    }
  }
  return m;
}

function expandBraces(str) {
  // str uses \\ escapes for literal chars; expand first unescaped {a,b}
  let depth = 0, start = -1;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === '\\') { i++; continue; }
    if (c === '{') { if (depth === 0) start = i; depth++; }
    else if (c === '}' && depth) {
      depth--;
      if (depth === 0) {
        const inner = str.slice(start + 1, i);
        const parts = []; let d = 0, last = 0;
        for (let j = 0; j < inner.length; j++) {
          if (inner[j] === '\\') { j++; continue; }
          if (inner[j] === '{') d++; else if (inner[j] === '}') d--;
          else if (inner[j] === ',' && d === 0) { parts.push(inner.slice(last, j)); last = j + 1; }
        }
        parts.push(inner.slice(last));
        if (parts.length < 2) { const r = /^(-?\d+)\.\.(-?\d+)$/.exec(inner); if (!r) continue;
          const a = +r[1], b = +r[2]; parts.length = 0; for (let k = a; a <= b ? k <= b : k >= b; k += a <= b ? 1 : -1) parts.push(String(k)); }
        const pre = str.slice(0, start), post = str.slice(i + 1);
        return parts.flatMap(p => expandBraces(pre + p + post));
      }
    }
  }
  return [str];
}

/* ---------------- shell ---------------- */
class Shell {
  constructor(fs, opts) {
    this.fs = fs; this.cwd = (opts && opts.cwd) || HOME; this.oldpwd = this.cwd;
    this.vars = { HOME, USER: 'student', PATH: '/home/student/bin:/usr/local/bin:/usr/bin:/bin', PWD: this.cwd, SHELL: '/bin/bash' };
    this.status = 0; this.tty = !!(opts && opts.tty); this.depth = (opts && opts.depth) || 0;
    this.out = []; this.exited = false; this.args = (opts && opts.args) || [];
    this.history = [];
  }
  emit(stream, s) { if (!s) return; const l = this.out[this.out.length - 1]; if (l && l.t === stream) l.s += s; else this.out.push({ t: stream, s }); }
  run(src) {
    let list;
    try { list = parse(lex(src)); } catch (e) { this.emit('err', 'bash: ' + e.message + '\n'); this.status = 2; return this.status; }
    let skip = false;
    for (let k = 0; k < list.length && !this.exited; k++) {
      const item = list[k];
      if (!skip) this.status = this.runPipeline(item.pipeline);
      skip = item.op === '&&' ? this.status !== 0 : item.op === '||' ? this.status === 0 : false;
    }
    return this.status;
  }
  expandVars(s) {
    return s.replace(/\$(\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*)|([0-9#?@*]))/g, (m, _a, b, c, d) => {
      const k = b || c || d;
      if (k === '?') return String(this.status);
      if (k === '#') return String(this.args.length);
      if (k === '@' || k === '*') return this.args.join(' ');
      if (/^[0-9]$/.test(k)) return k === '0' ? 'bash' : (this.args[+k - 1] || '');
      if (k === 'PWD') return this.cwd;
      return this.vars[k] != null ? this.vars[k] : '';
    });
  }
  cmdSub(src) {
    const sh = new Shell(this.fs, { cwd: this.cwd, depth: this.depth + 1, args: this.args }); sh.vars = Object.assign({}, this.vars);
    sh.run(src);
    let o = ''; for (const x of sh.out) { if (x.t === 'out') o += x.s; else this.emit('err', x.s); }
    return o.replace(/\n+$/, '');
  }
  // expand a word into list of strings
  expandWord(segs, noGlob) {
    // build pattern string with escapes; track whether any unquoted glob chars
    let pat = '', anyUnquoted = false, quotedAny = false;
    for (const sg of segs) {
      if (sg.sub) { const v = this.cmdSub(sg.s); pat += v.replace(/[\\*?[\]{}]/g, '\\$&'); continue; }
      if (sg.q === 1) { pat += sg.s.replace(/[\\*?[\]{},]/g, '\\$&'); quotedAny = true; }
      else if (sg.q === 2) { pat += this.expandVars(sg.s).replace(/[\\*?[\]{},]/g, '\\$&'); quotedAny = true; }
      else {
        let s = sg.s;
        if (s.startsWith('~') && pat === '') s = s.replace(/^~(?=\/|$)/, HOME);
        s = this.expandVars(s.replace(/\\/g, '\\\\'));
        pat += s; anyUnquoted = true;
      }
    }
    let words = anyUnquoted ? expandBraces(pat) : [pat];
    const res = [];
    for (const w of words) {
      if (!noGlob && anyUnquoted && hasGlob(w)) {
        const m = this.glob(w);
        if (m.length) { res.push(...m); continue; }
      }
      const u = unesc(w);
      if (u === '' && !quotedAny && anyUnquoted) continue; // empty unquoted expansion vanishes
      res.push(u);
    }
    return res;
  }
  glob(pat) {
    const absolute = pat.startsWith('/');
    const comps = pat.split('/').filter((c, i) => c !== '' || i === 0);
    let cur = [{ path: absolute ? '' : null, node: null }];
    const start = absolute ? '/' : this.cwd;
    cur = [{ rel: absolute ? '' : '', abs: start }];
    const parts = absolute ? comps.slice(1) : comps;
    for (let ci = 0; ci < parts.length; ci++) {
      const c = parts[ci]; const next = [];
      for (const it of cur) {
        const r = this.fs.resolve(it.abs, '/');
        if (!r.node || r.node.type !== 'dir') continue;
        if (!hasGlob(c)) {
          const name = unesc(c);
          if (name === '.' || name === '..') { next.push({ rel: it.rel + (it.rel || absolute ? '/' : '') + name, abs: FS.abs(name, it.abs) }); continue; }
          if (!can(r.node, 'x')) continue;
          if (r.node.children.has(name)) next.push({ rel: (it.rel === '' && !absolute) ? name : it.rel + '/' + name, abs: (it.abs === '/' ? '' : it.abs) + '/' + name });
          continue;
        }
        if (!can(r.node, 'r') || !can(r.node, 'x')) continue;
        const re = globToRe(c); const dotOk = c.startsWith('.') || c.startsWith('\\.');
        const names = [...r.node.children.keys()].sort(cmpC);
        for (const nm of names) {
          if (nm.startsWith('.') && !dotOk) continue;
          if (!re.test(nm)) continue;
          if (ci < parts.length - 1 && r.node.children.get(nm).type !== 'dir') continue;
          next.push({ rel: (it.rel === '' && !absolute) ? nm : it.rel + '/' + nm, abs: (it.abs === '/' ? '' : it.abs) + '/' + nm });
        }
      }
      cur = next;
      if (!cur.length) return [];
    }
    return cur.map(x => x.rel).sort(cmpC);
  }

  runPipeline(cmds) {
    let input = null, status = 0;
    for (let k = 0; k < cmds.length; k++) {
      const last = k === cmds.length - 1;
      const r = this.runCmd(cmds[k], input, !last);
      input = r.stdout; status = r.status;
      if (this.exited) break;
    }
    return status;
  }

  openWrite(path, append) {
    if (path === '/dev/null') return { ok: true, nul: true };
    const r = this.fs.resolve(path, this.cwd);
    if (r.err) return { err: r.err };
    if (r.node) {
      if (r.node.type === 'dir') return { err: 'Is a directory' };
      if (!can(r.node, 'w')) return { err: 'Permission denied' };
      if (!append) { r.node.content = ''; r.node.mtime = tick(); }
      return { ok: true, node: r.node };
    }
    if (!can(r.parent, 'w') || !can(r.parent, 'x')) return { err: 'Permission denied' };
    const f = new Node('file', 0o644); r.parent.children.set(r.name, f);
    return { ok: true, node: f };
  }

  runCmd(cmd, stdin, piped) {
    // expand words
    let argv = [];
    for (const w of cmd.words) argv.push(...this.expandWord(w));
    // assignments
    while (argv.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[0]) && cmd.words.length) {
      const a = argv.shift(); const eq = a.indexOf('='); this.vars[a.slice(0, eq)] = a.slice(eq + 1);
    }
    let errTo = null, outTo = null, errToOut = false;
    for (const rd of cmd.redirs) {
      if (rd.op === '<<') { stdin = rd.quoted ? rd.body : this.expandVars(rd.body); continue; }
      if (rd.op === '2>&1') { errToOut = true; continue; }
      if (rd.op === '>&2') { outTo = { toErr: true }; continue; }
      const tw = this.expandWord(rd.target, true); const t = tw[0] || '';
      if (rd.op === '<') {
        if (t === '/dev/null') { stdin = ''; continue; }
        const r = this.fs.resolve(t, this.cwd);
        if (r.err || !r.node) { this.emit('err', 'bash: ' + t + ': ' + (r.err || 'No such file or directory') + '\n'); return { stdout: '', status: 1 }; }
        if (!can(r.node, 'r')) { this.emit('err', 'bash: ' + t + ': Permission denied\n'); return { stdout: '', status: 1 }; }
        stdin = r.node.content; continue;
      }
      const append = rd.op === '>>' || rd.op === '2>>' || rd.op === '&>>';
      const o = this.openWrite(t, append);
      if (o.err) { this.emit('err', 'bash: ' + t + ': ' + o.err + '\n'); return { stdout: '', status: 1 }; }
      if (rd.op === '2>' || rd.op === '2>>') errTo = o;
      else if (rd.op === '&>' || rd.op === '&>>') { outTo = o; errTo = o; }
      else outTo = o;
    }
    if (!argv.length) return { stdout: '', status: 0 };
    let stdout = '';
    const io = {
      stdin: stdin == null ? '' : stdin, hasStdin: stdin != null,
      out: s => { stdout += s; },
      err: s => {
        if (errTo) { if (!errTo.nul) errTo.node.content += s; }
        else if (errToOut) stdout += s;
        else this.emit('err', s);
      }
    };
    let status;
    try { status = this.exec(argv, io); }
    catch (e) { io.err('bash: internal error: ' + e.message + '\n'); status = 1; }
    if (outTo) {
      if (outTo.toErr) io.err(stdout);
      else if (!outTo.nul) { outTo.node.content += stdout; outTo.node.mtime = tick(); }
      stdout = '';
    }
    if (!piped && stdout) { this.emit('out', stdout); stdout = ''; }
    return { stdout, status: status | 0 };
  }

  exec(argv, io) {
    const name = argv[0], args = argv.slice(1);
    const fn = CMDS[name];
    if (fn) return fn.call(this, args, io, name);
    // path execution
    let target = null;
    if (name.includes('/')) target = name;
    else {
      for (const d of this.vars.PATH.split(':')) {
        const n = this.fs.get(d + '/' + name, '/');
        if (n && n.type === 'file') { target = d + '/' + name; break; }
      }
    }
    if (!target) { io.err(name + ': command not found\n'); return 127; }
    const r = this.fs.resolve(target, this.cwd);
    if (r.err) { io.err('bash: ' + name + ': ' + r.err + '\n'); return 126; }
    if (!r.node) { io.err('bash: ' + name + ': No such file or directory\n'); return 127; }
    if (r.node.type === 'dir') { io.err('bash: ' + name + ': Is a directory\n'); return 126; }
    if (!can(r.node, 'x') || !can(r.node, 'r')) { io.err('bash: ' + name + ': Permission denied\n'); return 126; }
    return this.runScript(r.node.content, args, io);
  }
  runScript(src, args, io) {
    if (this.depth > 8) { io.err('bash: maximum nesting reached\n'); return 1; }
    const sh = new Shell(this.fs, { cwd: this.cwd, depth: this.depth + 1, args });
    sh.vars = Object.assign({}, this.vars);
    const st = sh.run(src.replace(/^#!.*\n/, ''));
    for (const x of sh.out) (x.t === 'out' ? io.out : io.err)(x.s);
    return sh.exitCode != null ? sh.exitCode : st;
  }
  readFile(path, io, cmd) {
    if (path === '-') return io.stdin;
    if (path === '/dev/null') return '';
    const r = this.fs.resolve(path, this.cwd);
    if (r.err) { io.err(cmd + ': ' + path + ': ' + r.err + '\n'); return null; }
    if (!r.node) { io.err(cmd + ': ' + path + ': No such file or directory\n'); return null; }
    if (r.node.type === 'dir') { io.err(cmd + ': ' + path + ': Is a directory\n'); return null; }
    if (!can(r.node, 'r')) { io.err(cmd + ': ' + path + ': Permission denied\n'); return null; }
    return r.node.content;
  }
}

/* option parser: returns {flags:Set, pos:[], bad} */
function opts(args, allowed, cmd, io, valueOpts) {
  const flags = new Set(), pos = [], vals = {}; let endOpts = false;
  valueOpts = valueOpts || '';
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (endOpts || a === '-' || !a.startsWith('-')) { pos.push(a); continue; }
    if (a === '--') { endOpts = true; continue; }
    if (a.startsWith('--')) {
      const long = a.slice(2).split('=')[0];
      const map = { recursive: 'r', force: 'f', all: 'a', parents: 'p', verbose: 'v', 'no-clobber': 'n', interactive: 'i', 'almost-all': 'A' };
      if (map[long] && allowed.includes(map[long])) { flags.add(map[long]); continue; }
      if (allowed.includes('*')) { flags.add(a); continue; }
      io.err(cmd + ": unrecognized option '" + a + "'\n"); return { bad: true };
    }
    for (let j = 1; j < a.length; j++) {
      const ch = a[j];
      if (valueOpts.includes(ch)) { vals[ch] = a.slice(j + 1) || args[++i]; break; }
      if (!allowed.includes(ch)) { io.err(cmd + ": invalid option -- '" + ch + "'\nTry '" + cmd + " --help' for more information.\n"); return { bad: true }; }
      flags.add(ch);
    }
  }
  return { flags, pos, vals };
}

function nodeSize(n) { return n.type === 'dir' ? 4096 : new TextEncoder().encode(n.content).length; }

/* ---------------- commands ---------------- */
const CMDS = {};
CMDS[':'] = CMDS['true'] = () => 0;
CMDS['false'] = () => 1;
CMDS.clear = function () { this.out.push({ t: 'clear', s: '' }); return 0; };
CMDS.exit = function (args) { this.exited = true; this.exitCode = args[0] ? +args[0] : this.status; return this.exitCode; };
CMDS.whoami = (a, io) => { io.out('student\n'); return 0; };
CMDS.hostname = (a, io) => { io.out('sai-lab\n'); return 0; };
CMDS.date = (a, io) => { io.out(new Date(clock).toUTCString() + '\n'); return 0; };
CMDS.pwd = function (a, io) { io.out(this.cwd + '\n'); return 0; };
CMDS.export = function (args) { for (const a of args) { const e = a.indexOf('='); if (e > 0) this.vars[a.slice(0, e)] = a.slice(e + 1); } return 0; };
CMDS.history = function (a, io) { this.history.forEach((h, i) => io.out(String(i + 1).padStart(5) + '  ' + h + '\n')); return 0; };
CMDS.cd = function (args, io) {
  let t = args.filter(a => a !== '--')[0];
  if (args.length > 1 && args[0] !== '--') { io.err('bash: cd: too many arguments\n'); return 1; }
  if (t == null) t = HOME;
  if (t === '-') { t = this.oldpwd; io.out(t + '\n'); }
  const r = this.fs.resolve(t, this.cwd);
  if (r.err) { io.err('bash: cd: ' + t + ': ' + r.err + '\n'); return 1; }
  if (!r.node) { io.err('bash: cd: ' + t + ': No such file or directory\n'); return 1; }
  if (r.node.type !== 'dir') { io.err('bash: cd: ' + t + ': Not a directory\n'); return 1; }
  if (!can(r.node, 'x')) { io.err('bash: cd: ' + t + ': Permission denied\n'); return 1; }
  this.oldpwd = this.cwd; this.cwd = r.abs || '/'; return 0;
};
CMDS.echo = function (args, io) {
  let nl = true, esc = false, i = 0;
  while (i < args.length && /^-[neE]+$/.test(args[i])) { if (args[i].includes('n')) nl = false; if (args[i].includes('e')) esc = true; if (args[i].includes('E')) esc = false; i++; }
  let s = args.slice(i).join(' ');
  if (esc) s = unescapeC(s);
  io.out(s + (nl ? '\n' : '')); return 0;
};
function unescapeC(s) {
  return s.replace(/\\(n|t|\\|r|a|0|e|"|')/g, (m, c) => ({ n: '\n', t: '\t', '\\': '\\', r: '\r', a: '\x07', '0': '', e: '\x1b', '"': '"', "'": "'" })[c]);
}
CMDS.printf = function (args, io) {
  if (!args.length) { io.err('printf: usage: printf format [arguments]\n'); return 2; }
  const fmt = args[0]; let rest = args.slice(1); let out = '';
  do {
    let used = 0;
    out += fmt.replace(/%(-?\d*)([sdf%])|\\(n|t|\\|")/g, (m, w, c, e) => {
      if (e) return { n: '\n', t: '\t', '\\': '\\', '"': '"' }[e];
      if (c === '%') return '%';
      const v = rest[used++] != null ? rest[used - 1] : '';
      let s = c === 'd' ? String(parseInt(v || '0', 10) || 0) : v;
      if (w) { const n = Math.abs(+w); s = w.startsWith('-') ? s.padEnd(n) : s.padStart(n); }
      return s;
    });
    rest = rest.slice(used || rest.length);
    if (!used) break;
  } while (rest.length);
  io.out(out); return 0;
};
CMDS.cat = function (args, io) {
  const o = opts(args, 'nA', 'cat', io); if (o.bad) return 1;
  const files = o.pos.length ? o.pos : ['-'];
  let st = 0, all = '';
  for (const f of files) { const c = this.readFile(f, io, 'cat'); if (c == null) { st = 1; continue; } all += c; }
  if (o.flags.has('n')) { const lines = all.split('\n'); if (lines[lines.length - 1] === '') lines.pop(); all = lines.map((l, i) => String(i + 1).padStart(6) + '\t' + l).join('\n') + (lines.length ? '\n' : ''); }
  if (o.flags.has('A')) all = all.replace(/\t/g, '^I').replace(/\n/g, '$\n');
  io.out(all); return st;
};
CMDS.touch = function (args, io) {
  const o = opts(args, 'c', 'touch', io); if (o.bad) return 1;
  if (!o.pos.length) { io.err('touch: missing file operand\n'); return 1; }
  let st = 0;
  for (const p of o.pos) {
    const r = this.fs.resolve(p, this.cwd);
    if (r.err) { io.err("touch: cannot touch '" + p + "': " + r.err + '\n'); st = 1; continue; }
    if (r.node) { r.node.mtime = tick(); continue; }
    if (o.flags.has('c')) continue;
    if (!can(r.parent, 'w')) { io.err("touch: cannot touch '" + p + "': Permission denied\n"); st = 1; continue; }
    r.parent.children.set(r.name, new Node('file', 0o644));
  }
  return st;
};
CMDS.mkdir = function (args, io) {
  const o = opts(args, 'pv', 'mkdir', io, 'm'); if (o.bad) return 1;
  if (!o.pos.length) { io.err('mkdir: missing operand\n'); return 1; }
  let st = 0;
  for (const p of o.pos) {
    const ps = FS.parts(p, this.cwd);
    if (o.flags.has('p')) {
      let n = this.fs.root, ok = true;
      for (let i = 0; i < ps.length; i++) {
        if (!can(n, 'x')) { io.err("mkdir: cannot create directory '" + p + "': Permission denied\n"); ok = false; break; }
        let c = n.children.get(ps[i]);
        if (c && c.type !== 'dir') { io.err("mkdir: cannot create directory '" + p + "': Not a directory\n"); ok = false; break; }
        if (!c) {
          if (!can(n, 'w')) { io.err("mkdir: cannot create directory '" + p + "': Permission denied\n"); ok = false; break; }
          c = new Node('dir', 0o755); n.children.set(ps[i], c);
          if (o.vals.m && i === ps.length - 1) c.mode = parseMode(o.vals.m, 0o755, true);
          if (o.flags.has('v')) io.out("mkdir: created directory '" + '/' + ps.slice(0, i + 1).join('/') + "'\n");
        }
        n = c;
      }
      if (!ok) st = 1;
      continue;
    }
    const r = this.fs.resolve(p, this.cwd);
    if (r.err) { io.err("mkdir: cannot create directory '" + p + "': " + r.err + '\n'); st = 1; continue; }
    if (r.node) { io.err("mkdir: cannot create directory '" + p + "': File exists\n"); st = 1; continue; }
    if (!can(r.parent, 'w')) { io.err("mkdir: cannot create directory '" + p + "': Permission denied\n"); st = 1; continue; }
    const d = new Node('dir', 0o755); if (o.vals.m) d.mode = parseMode(o.vals.m, 0o755, true);
    r.parent.children.set(r.name, d);
    if (o.flags.has('v')) io.out("mkdir: created directory '" + p + "'\n");
  }
  return st;
};
CMDS.rmdir = function (args, io) {
  const o = opts(args, 'pv', 'rmdir', io); if (o.bad) return 1;
  if (!o.pos.length) { io.err('rmdir: missing operand\n'); return 1; }
  let st = 0;
  const one = (p) => {
    const r = this.fs.resolve(p, this.cwd);
    if (r.err || !r.node) { io.err("rmdir: failed to remove '" + p + "': " + (r.err || 'No such file or directory') + '\n'); return false; }
    if (r.node.type !== 'dir') { io.err("rmdir: failed to remove '" + p + "': Not a directory\n"); return false; }
    if (r.node.children.size) { io.err("rmdir: failed to remove '" + p + "': Directory not empty\n"); return false; }
    if (!can(r.parent, 'w')) { io.err("rmdir: failed to remove '" + p + "': Permission denied\n"); return false; }
    r.parent.children.delete(r.name); return true;
  };
  for (const p of o.pos) {
    if (!one(p)) { st = 1; continue; }
    if (o.flags.has('p')) { let q = p.replace(/\/+$/, ''); while (q.includes('/')) { q = q.slice(0, q.lastIndexOf('/')); if (!q || !one(q)) break; } }
  }
  return st;
};
CMDS.rm = function (args, io) {
  const o = opts(args, 'rRfidv', 'rm', io); if (o.bad) return 1;
  const rec = o.flags.has('r') || o.flags.has('R'), force = o.flags.has('f');
  if (!o.pos.length) { if (!force) { io.err('rm: missing operand\n'); return 1; } return 0; }
  let st = 0;
  const delTree = (dir, label) => {
    if (!can(dir, 'r') || !can(dir, 'x')) { io.err("rm: cannot remove '" + label + "': Permission denied\n"); return false; }
    let ok = true;
    for (const [k, c] of [...dir.children]) {
      if (c.type === 'dir') { if (!delTree(c, label + '/' + k)) { ok = false; continue; } }
      if (!can(dir, 'w')) { io.err("rm: cannot remove '" + label + '/' + k + "': Permission denied\n"); ok = false; continue; }
      dir.children.delete(k);
    }
    return ok;
  };
  for (const p of o.pos) {
    if (/(^|\/)\.\.?\/*$/.test(p)) { io.err("rm: refusing to remove '.' or '..' directory: skipping '" + p + "'\n"); st = 1; continue; }
    const r = this.fs.resolve(p, this.cwd);
    if (r.err) { io.err("rm: cannot remove '" + p + "': " + r.err + '\n'); st = 1; continue; }
    if (!r.node) { if (!force) { io.err("rm: cannot remove '" + p + "': No such file or directory\n"); st = 1; } continue; }
    if (r.node.type === 'dir') {
      if (!rec) {
        if (o.flags.has('d') && !r.node.children.size) { if (!can(r.parent, 'w')) { io.err("rm: cannot remove '" + p + "': Permission denied\n"); st = 1; continue; } r.parent.children.delete(r.name); continue; }
        io.err("rm: cannot remove '" + p + "': Is a directory\n"); st = 1; continue;
      }
      if (!delTree(r.node, p.replace(/\/+$/, ''))) { st = 1; continue; }
    }
    if (!can(r.parent, 'w')) { io.err("rm: cannot remove '" + p + "': Permission denied\n"); st = 1; continue; }
    r.parent.children.delete(r.name);
    if (o.flags.has('v')) io.out("removed '" + p + "'\n");
  }
  return st;
};
function copyTree(src, cmd, io, label, preserve) {
  if (src.type === 'file') {
    const f = new Node('file', preserve ? src.mode : src.mode & ~0o022); f.content = src.content; return f;
  }
  if (!can(src, 'r') || !can(src, 'x')) { io.err(cmd + ": cannot access '" + label + "': Permission denied\n"); return null; }
  const d = new Node('dir', preserve ? src.mode : src.mode & ~0o022);
  for (const [k, c] of src.children) {
    if (c.type === 'file' && !can(c, 'r')) { io.err(cmd + ": cannot open '" + label + '/' + k + "' for reading: Permission denied\n"); continue; }
    const cc = copyTree(c, cmd, io, label + '/' + k, preserve); if (cc) d.children.set(k, cc);
  }
  if (src.git) d.git = cloneRepo(src.git);
  return d;
}
function isInside(fs, a, b) { // is abs path b inside a (or equal)?
  return b === a || b.startsWith(a === '/' ? '/' : a + '/');
}
function cpmv(sh, args, io, cmd) {
  const o = opts(args, cmd === 'cp' ? 'rRafinvpT' : 'finvT', cmd, io, 't'); if (o.bad) return 1;
  let pos = o.pos;
  if (o.vals.t) pos = pos.concat([o.vals.t]);
  if (!pos.length) { io.err(cmd + ': missing file operand\n'); return 1; }
  if (pos.length < 2) { io.err(cmd + ": missing destination file operand after '" + pos[0] + "'\n"); return 1; }
  const dest = pos[pos.length - 1], srcs = pos.slice(0, -1);
  const dr = sh.fs.resolve(dest, sh.cwd);
  const destIsDir = dr.node && dr.node.type === 'dir' && !o.flags.has('T');
  if (srcs.length > 1 && !destIsDir) { io.err(cmd + ": target '" + dest + "' is not a directory\n"); return 1; }
  const rec = o.flags.has('r') || o.flags.has('R') || o.flags.has('a');
  let st = 0;
  for (const s of srcs) {
    const sr = sh.fs.resolve(s, sh.cwd);
    if (sr.err || !sr.node) { io.err(cmd + ": cannot " + (cmd === 'cp' ? 'stat' : 'stat') + " '" + s + "': " + (sr.err || 'No such file or directory') + '\n'); st = 1; continue; }
    const base = sr.name;
    let tpath = destIsDir ? (dest.replace(/\/+$/, '') + '/' + base) : dest;
    const tr = sh.fs.resolve(tpath, sh.cwd);
    if (tr.err) { io.err(cmd + ": cannot " + (cmd === 'cp' ? "create regular file '" : "move '" + s + "' to '") + tpath + "': " + tr.err + '\n'); st = 1; continue; }
    if (sr.abs === tr.abs) { io.err(cmd + ": '" + s + "' and '" + tpath + "' are the same file\n"); st = 1; continue; }
    if (sr.node.type === 'dir' && isInside(sh.fs, sr.abs, tr.abs)) { io.err(cmd + ": cannot " + (cmd === 'cp' ? 'copy' : 'move') + " '" + s + "' to a subdirectory of itself, '" + tpath + "'\n"); st = 1; continue; }
    if (tr.node && tr.node.type === 'dir' && sr.node.type !== 'dir') { io.err(cmd + ": cannot overwrite directory '" + tpath + "' with non-directory\n"); st = 1; continue; }
    if (tr.node && o.flags.has('n')) continue;
    if (cmd === 'cp') {
      if (sr.node.type === 'dir' && !rec) { io.err("cp: -r not specified; omitting directory '" + s + "'\n"); st = 1; continue; }
      if (sr.node.type === 'file' && !can(sr.node, 'r')) { io.err("cp: cannot open '" + s + "' for reading: Permission denied\n"); st = 1; continue; }
      if (tr.node && tr.node.type === 'file') {
        if (!can(tr.node, 'w')) { io.err("cp: cannot create regular file '" + tpath + "': Permission denied\n"); st = 1; continue; }
        tr.node.content = sr.node.content; tr.node.mtime = tick(); if (o.flags.has('p') || o.flags.has('a')) tr.node.mode = sr.node.mode; continue;
      }
      if (!can(tr.parent, 'w')) { io.err("cp: cannot create " + (sr.node.type === 'dir' ? 'directory' : 'regular file') + " '" + tpath + "': Permission denied\n"); st = 1; continue; }
      if (tr.node && tr.node.type === 'dir') { // merge dir copy
        const c = copyTree(sr.node, 'cp', io, s, o.flags.has('p') || o.flags.has('a')); if (!c) { st = 1; continue; }
        for (const [k, v] of c.children) tr.node.children.set(k, v); continue;
      }
      const c = copyTree(sr.node, 'cp', io, s, o.flags.has('p') || o.flags.has('a'));
      if (!c) { st = 1; continue; }
      tr.parent.children.set(tr.name, c);
      if (o.flags.has('v')) io.out("'" + s + "' -> '" + tpath + "'\n");
    } else {
      if (!can(sr.parent, 'w') || !can(sr.parent, 'x')) { io.err("mv: cannot move '" + s + "' to '" + tpath + "': Permission denied\n"); st = 1; continue; }
      if (!can(tr.parent, 'w')) { io.err("mv: cannot move '" + s + "' to '" + tpath + "': Permission denied\n"); st = 1; continue; }
      if (sr.node.type === 'dir' && sr.parent !== tr.parent && !can(sr.node, 'w')) { io.err("mv: cannot move '" + s + "' to '" + tpath + "': Permission denied\n"); st = 1; continue; }
      if (tr.node && tr.node.type === 'dir') {
        if (sr.node.type !== 'dir') { io.err("mv: cannot overwrite directory\n"); st = 1; continue; }
        if (tr.node.children.size) { io.err("mv: cannot move '" + s + "' to '" + tpath + "': Directory not empty\n"); st = 1; continue; }
      }
      sr.parent.children.delete(sr.name);
      tr.parent.children.set(tr.name, sr.node);
      if (o.flags.has('v')) io.out("renamed '" + s + "' -> '" + tpath + "'\n");
    }
  }
  return st;
}
CMDS.cp = function (a, io) { return cpmv(this, a, io, 'cp'); };
CMDS.mv = function (a, io) { return cpmv(this, a, io, 'mv'); };
CMDS.chmod = function (args, io) {
  let rec = false; const rest = []; let endO = false;
  for (const a of args) {
    if (!endO && a === '--') { endO = true; continue; }
    if (!endO && (a === '-R' || a === '--recursive')) { rec = true; continue; }
    if (!endO && a === '-v') continue;
    rest.push(a);
  }
  if (rest.length < 2) { io.err(rest.length ? "chmod: missing operand after '" + rest[0] + "'\n" : 'chmod: missing operand\n'); return 1; }
  const spec = rest[0]; let st = 0;
  if (parseMode(spec, 0, false) == null) { io.err("chmod: invalid mode: '" + spec + "'\n"); return 1; }
  const apply = (n, label) => {
    n.mode = parseMode(spec, n.mode, n.type === 'dir');
    if (rec && n.type === 'dir') {
      if (!can(n, 'r') || !can(n, 'x')) { io.err("chmod: cannot read directory '" + label + "': Permission denied\n"); st = 1; return; }
      for (const [k, c] of n.children) apply(c, label + '/' + k);
    }
  };
  for (const p of rest.slice(1)) {
    const r = this.fs.resolve(p, this.cwd);
    if (r.err || !r.node) { io.err("chmod: cannot access '" + p + "': " + (r.err || 'No such file or directory') + '\n'); st = 1; continue; }
    apply(r.node, p);
  }
  return st;
};
CMDS.ls = function (args, io) {
  const o = opts(args, 'aAlRd1hFtrS', 'ls', io); if (o.bad) return 1;
  const F = o.flags; const paths = o.pos.length ? o.pos : ['.'];
  let st = 0; const files = [], dirs = [];
  for (const p of paths) {
    const r = this.fs.resolve(p, this.cwd);
    if (r.err || !r.node) { io.err("ls: cannot access '" + p + "': " + (r.err || 'No such file or directory') + '\n'); st = 2; continue; }
    if (r.node.type === 'dir' && !F.has('d')) dirs.push([p, r.node]); else files.push([p, r.node]);
  }
  const fmtList = (entries) => {
    if (F.has('l')) return entries.map(([nm, n]) => modeStr(n) + ' ' + (n.type === 'dir' ? 2 + [...n.children.values()].filter(c => c.type === 'dir').length : 1) + ' student student ' + String(nodeSize(n)).padStart(5) + ' ' + fmtTime(n.mtime) + ' ' + nm + (F.has('F') && n.type === 'dir' ? '/' : '')).join('\n') + (entries.length ? '\n' : '');
    const names = entries.map(([nm, n]) => (/\s/.test(nm) && this.tty ? "'" + nm + "'" : nm) + (F.has('F') && n.type === 'dir' ? '/' : (F.has('F') && n.mode & 0o100 ? '*' : '')));
    if (!names.length) return '';
    return this.tty && !F.has('1') ? names.join('  ') + '\n' : names.join('\n') + '\n';
  };
  const sortE = (e) => { e.sort((a, b) => cmpC(a[0], b[0])); if (F.has('t')) e.sort((a, b) => b[1].mtime - a[1].mtime); if (F.has('S')) e.sort((a, b) => nodeSize(b[1]) - nodeSize(a[1])); if (F.has('r')) e.reverse(); return e; };
  let out = fmtList(sortE(files));
  const multi = paths.length > 1 || F.has('R');
  const listDir = (label, node, first) => {
    if (!can(node, 'r')) { io.err("ls: cannot open directory '" + label + "': Permission denied\n"); st = 2; return; }
    let ents = [...node.children.entries()].filter(([k]) => F.has('a') || F.has('A') || !k.startsWith('.'));
    if (F.has('a')) ents = ents.concat([['.', node], ['..', node]]);
    sortE(ents);
    if (multi) out += (out && !first ? '\n' : (out ? '\n' : '')) + label + ':\n';
    if (F.has('l')) {
      if (!can(node, 'x')) { out += ents.map(([k]) => '?????????? ? ? ? ? ? ' + k).join('\n') + '\n'; return; }
      out += 'total ' + ents.length * 4 + '\n';
    }
    out += fmtList(ents);
    if (F.has('R') && can(node, 'x')) for (const [k, c] of ents) if (c.type === 'dir' && k !== '.' && k !== '..') listDir(label.replace(/\/$/, '') + '/' + k, c, false);
  };
  sortE(dirs).forEach(([p, n], i) => listDir(p, n, i === 0 && !files.length));
  io.out(out); return st;
};
CMDS.tree = function (args, io) {
  const o = opts(args, 'adpL', 'tree', io); if (o.bad) return 1;
  const p = o.pos[0] || '.';
  const r = this.fs.resolve(p, this.cwd);
  if (r.err || !r.node) { io.err(p + ' [error opening dir]\n'); return 2; }
  let nd = 0, nf = 0;
  const lines = [p];
  const walk = (n, pre) => {
    if (!can(n, 'r') || !can(n, 'x')) { lines[lines.length - 1] += '  [error opening dir]'; return; }
    const ents = [...n.children.entries()].filter(([k, c]) => (o.flags.has('a') || !k.startsWith('.')) && (!o.flags.has('d') || c.type === 'dir')).sort((a, b) => cmpC(a[0], b[0]));
    ents.forEach(([k, c], i) => {
      const last = i === ents.length - 1;
      lines.push(pre + (last ? '└── ' : '├── ') + (o.flags.has('p') ? '[' + modeStr(c) + ']  ' : '') + k);
      if (c.type === 'dir') { nd++; walk(c, pre + (last ? '    ' : '│   ')); } else nf++;
    });
  };
  walk(r.node, '');
  io.out(lines.join('\n') + '\n\n' + nd + ' director' + (nd === 1 ? 'y' : 'ies') + ', ' + nf + ' file' + (nf === 1 ? '' : 's') + '\n');
  return 0;
};
CMDS.stat = function (args, io) {
  let fmt = null; const pos = [];
  for (let i = 0; i < args.length; i++) { if (args[i] === '-c' || args[i] === '--format') fmt = args[++i]; else if (args[i].startsWith('--format=')) fmt = args[i].slice(9); else if (args[i].startsWith('-c')) fmt = args[i].slice(2); else pos.push(args[i]); }
  let st = 0;
  for (const p of pos) {
    const r = this.fs.resolve(p, this.cwd);
    if (r.err || !r.node) { io.err("stat: cannot statx '" + p + "': " + (r.err || 'No such file or directory') + '\n'); st = 1; continue; }
    const n = r.node;
    if (fmt) io.out(fmt.replace(/%([aAnsFU])/g, (m, c) => ({ a: n.mode.toString(8), A: modeStr(n), n: p, s: String(nodeSize(n)), F: n.type === 'dir' ? 'directory' : 'regular file', U: 'student' })[c]) + '\n');
    else io.out('  File: ' + p + '\n  Size: ' + nodeSize(n) + '\t' + (n.type === 'dir' ? 'directory' : 'regular file') + '\nAccess: (0' + n.mode.toString(8).padStart(3, '0') + '/' + modeStr(n) + ')  Uid: ( 1000/ student)   Gid: ( 1000/ student)\n');
  }
  return st;
};
function splitLines(s) { const l = s.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; }
function joinLines(l) { return l.length ? l.join('\n') + '\n' : ''; }
function inputs(sh, files, io, cmd) {
  if (!files.length) return [{ name: '(standard input)', text: io.stdin }];
  const r = []; for (const f of files) { const c = sh.readFile(f, io, cmd); if (c != null) r.push({ name: f, text: c }); else r.bad = true; }
  return r;
}
CMDS.head = CMDS.tail = function (args, io, name) {
  let n = 10, plus = false; const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-n') { const v = args[++i] || '10'; plus = v.startsWith('+'); n = parseInt(v.replace('+', ''), 10); }
    else if (/^-n[+-]?\d+$/.test(a)) { plus = a[2] === '+'; n = parseInt(a.slice(2).replace('+', ''), 10); }
    else if (/^-\d+$/.test(a)) n = +a.slice(1);
    else files.push(a);
  }
  const ins = inputs(this, files, io, name);
  ins.forEach((f, i) => {
    if (ins.length > 1) io.out((i ? '\n' : '') + '==> ' + f.name + ' <==\n');
    const l = splitLines(f.text);
    io.out(joinLines(name === 'head' ? (n < 0 ? l.slice(0, n) : l.slice(0, n)) : (plus ? l.slice(Math.max(0, n - 1)) : l.slice(Math.max(0, l.length - n)))));
  });
  return ins.bad ? 1 : 0;
};
CMDS.wc = function (args, io) {
  const o = opts(args, 'lwc', 'wc', io); if (o.bad) return 1;
  const F = o.flags.size ? o.flags : new Set(['l', 'w', 'c']);
  const ins = inputs(this, o.pos, io, 'wc'); const tot = [0, 0, 0];
  const row = (v, nm) => { const parts = []; if (F.has('l')) parts.push(v[0]); if (F.has('w')) parts.push(v[1]); if (F.has('c')) parts.push(v[2]); const w = parts.length > 1 || o.pos.length ? 7 : 0; return parts.map(x => String(x).padStart(o.pos.length && parts.length === 1 ? 0 : w)).join(' ') + (nm ? ' ' + nm : '') + '\n'; };
  for (const f of ins) { const v = [(f.text.match(/\n/g) || []).length, (f.text.match(/\S+/g) || []).length, new TextEncoder().encode(f.text).length]; v.forEach((x, i) => tot[i] += x); io.out(row(v, o.pos.length ? f.name : '')); }
  if (ins.length > 1) io.out(row(tot, 'total'));
  return ins.bad ? 1 : 0;
};
CMDS.sort = function (args, io) {
  const o = opts(args, 'rnuf', 'sort', io); if (o.bad) return 1;
  let l = []; for (const f of inputs(this, o.pos, io, 'sort')) l = l.concat(splitLines(f.text));
  if (o.flags.has('n')) l.sort((a, b) => parseFloat(a) - parseFloat(b) || cmpC(a, b)); else if (o.flags.has('f')) l.sort((a, b) => cmpC(a.toLowerCase(), b.toLowerCase())); else l.sort(cmpC);
  if (o.flags.has('r')) l.reverse();
  if (o.flags.has('u')) l = l.filter((x, i) => i === 0 || x !== l[i - 1]);
  io.out(joinLines(l)); return 0;
};
CMDS.uniq = function (args, io) {
  const o = opts(args, 'c', 'uniq', io); if (o.bad) return 1;
  const l = splitLines(inputs(this, o.pos.slice(0, 1), io, 'uniq')[0]?.text || ''); const out = [];
  for (const x of l) { if (out.length && out[out.length - 1][0] === x) out[out.length - 1][1]++; else out.push([x, 1]); }
  io.out(joinLines(out.map(([x, c]) => o.flags.has('c') ? String(c).padStart(7) + ' ' + x : x))); return 0;
};
CMDS.rev = function (args, io) { io.out(joinLines(splitLines(inputs(this, args, io, 'rev')[0]?.text || '').map(x => [...x].reverse().join('')))); return 0; };
CMDS.tr = function (args, io) {
  const del = args[0] === '-d'; const a = args.filter(x => x !== '-d');
  const exp = s => s.replace(/\[:upper:\]/g, 'A-Z').replace(/\[:lower:\]/g, 'a-z').replace(/\[:digit:\]/g, '0-9').replace(/\[:space:\]/g, ' \t\n').replace(/\\n/g, '\n').replace(/\\t/g, '\t')
    .replace(/(.)-(.)/g, (m, x, y) => { let s = ''; for (let c = x.charCodeAt(0); c <= y.charCodeAt(0); c++) s += String.fromCharCode(c); return s; });
  const s1 = exp(a[0] || ''), s2 = exp(a[1] || '');
  let out = '';
  for (const ch of io.stdin) { const i = s1.indexOf(ch); if (i < 0) out += ch; else if (!del) out += s2[Math.min(i, s2.length - 1)] || ''; }
  io.out(out); return 0;
};
CMDS.cut = function (args, io) {
  let d = '\t', f = null, c = null; const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-d') d = args[++i]; else if (a.startsWith('-d')) d = a.slice(2);
    else if (a === '-f') f = args[++i]; else if (a.startsWith('-f')) f = a.slice(2);
    else if (a === '-c') c = args[++i]; else if (a.startsWith('-c')) c = a.slice(2);
    else if (a.startsWith('--delimiter=')) d = a.slice(12); else if (a.startsWith('--fields=')) f = a.slice(9);
    else files.push(a);
  }
  if (f == null && c == null) { io.err('cut: you must specify a list of bytes, characters, or fields\n'); return 1; }
  if (d.length !== 1) { io.err('cut: the delimiter must be a single character\n'); return 1; }
  const sel = (list, n) => { const idx = new Set(); for (const p of list.split(',')) { const m = /^(\d*)(-?)(\d*)$/.exec(p); if (!m) continue; const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : n) : a; for (let k = a; k <= Math.min(b, n); k++) idx.add(k); } return [...idx].sort((x, y) => x - y); };
  const ins = inputs(this, files, io, 'cut'); let out = [];
  for (const fl of ins) for (const line of splitLines(fl.text)) {
    if (c != null) { out.push(sel(c, line.length).map(k => line[k - 1]).join('')); continue; }
    const parts = line.split(d); if (parts.length === 1) { out.push(line); continue; }
    out.push(sel(f, parts.length).map(k => parts[k - 1]).join(d));
  }
  io.out(joinLines(out)); return ins.bad ? 1 : 0;
};
function breToRe(p, ext, fixed, icase, word) {
  let src;
  if (fixed) src = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  else if (ext) src = p;
  else { // BRE -> JS
    src = ''; for (let i = 0; i < p.length; i++) { const c = p[i];
      if (c === '\\' && i + 1 < p.length) { const n = p[++i]; src += '+?|(){}'.includes(n) ? n : '\\' + n; }
      else if ('+?|(){}'.includes(c)) src += '\\' + c; else src += c; }
  }
  if (word) src = '\\b(?:' + src + ')\\b';
  try { return new RegExp(src, icase ? 'gi' : 'g'); } catch (e) { return new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), icase ? 'gi' : 'g'); }
}
CMDS.grep = CMDS.egrep = function (args, io, name) {
  const o = opts(args, 'rRilLvnchHoEFwsqx', 'grep', io, 'e'); if (o.bad) return 2;
  const F = o.flags; let pos = o.pos.slice();
  let pat = o.vals.e != null ? o.vals.e : pos.shift();
  if (pat == null) { io.err("Usage: grep [OPTION]... PATTERNS [FILE]...\n"); return 2; }
  const rec = F.has('r') || F.has('R');
  if (rec && !pos.length) pos = ['.'];
  const re = breToRe(pat, F.has('E') || name === 'egrep', F.has('F'), F.has('i'), F.has('w'));
  const targets = []; let st = 1, err = false;
  const walk = (label, n) => {
    if (n.type === 'file') { targets.push({ name: label, node: n }); return; }
    if (!can(n, 'r') || !can(n, 'x')) { if (!F.has('s')) io.err('grep: ' + label + ': Permission denied\n'); err = true; return; }
    for (const [k, c] of [...n.children.entries()].sort((a, b) => cmpC(a[0], b[0]))) walk(label.replace(/\/$/, '') + '/' + k, c);
  };
  if (!pos.length) targets.push({ name: '(standard input)', text: io.stdin });
  for (const p of pos) {
    const r = this.fs.resolve(p, this.cwd);
    if (r.err || !r.node) { if (!F.has('s')) io.err('grep: ' + p + ': ' + (r.err || 'No such file or directory') + '\n'); err = true; continue; }
    if (r.node.type === 'dir') { if (rec) walk(p, r.node); else { io.err('grep: ' + p + ': Is a directory\n'); } continue; }
    targets.push({ name: p, node: r.node });
  }
  const showName = F.has('H') || (!F.has('h') && (targets.length > 1 || rec));
  for (const t of targets) {
    let text = t.text;
    if (t.node) { if (!can(t.node, 'r')) { if (!F.has('s')) io.err('grep: ' + t.name + ': Permission denied\n'); err = true; continue; } text = t.node.content; }
    let cnt = 0; const lines = splitLines(text);
    lines.forEach((line, i) => {
      re.lastIndex = 0;
      let m = F.has('x') ? (() => { const all = line.match(re); return all && all.some(x => x === line); })() : re.test(line);
      if (F.has('v')) m = !m;
      if (!m) return;
      cnt++;
      if (F.has('q') || F.has('l') || F.has('L') || F.has('c')) return;
      const pre = (showName ? t.name + ':' : '') + (F.has('n') ? (i + 1) + ':' : '');
      if (F.has('o') && !F.has('v')) { re.lastIndex = 0; let mm; while ((mm = re.exec(line))) { if (!mm[0]) { re.lastIndex++; continue; } io.out(pre + mm[0] + '\n'); } }
      else io.out(pre + line + '\n');
    });
    if (cnt) st = 0;
    if (F.has('l') && cnt) io.out(t.name + '\n');
    if (F.has('L') && !cnt) io.out(t.name + '\n');
    if (F.has('c')) io.out((showName ? t.name + ':' : '') + cnt + '\n');
  }
  if (F.has('q')) return st;
  return err && st ? 2 : st;
};
CMDS.find = function (args, io) {
  const starts = []; let i = 0;
  while (i < args.length && !args[i].startsWith('-') && args[i] !== '!' && args[i] !== '(') starts.push(args[i++]);
  if (!starts.length) starts.push('.');
  const preds = []; let maxd = Infinity, mind = 0; let neg = false; let hasAction = false;
  while (i < args.length) {
    const a = args[i++];
    if (a === '!' || a === '-not') { neg = true; continue; }
    let p = null;
    if (a === '-name' || a === '-iname') { const re = globToRe(args[i++].replace(/\\/g, '\\\\')); const ic = a === '-iname'; const rx = ic ? new RegExp(re.source, 'i') : re; p = (n, nm) => rx.test(nm); }
    else if (a === '-path') { const re = new RegExp(globToRe(args[i++]).source.replace(/\[\^\/\]\*/g, '.*')); p = (n, nm, path) => re.test(path); }
    else if (a === '-type') { const t = args[i++]; p = n => (t === 'd') === (n.type === 'dir'); }
    else if (a === '-readable') p = n => can(n, 'r');
    else if (a === '-writable') p = n => can(n, 'w');
    else if (a === '-executable') p = n => can(n, 'x');
    else if (a === '-empty') p = n => n.type === 'dir' ? n.children.size === 0 : n.content === '';
    else if (a === '-perm') {
      const v = args[i++]; const m = /^([-/]?)([0-7]+)$/.exec(v);
      if (!m) { const pm = parseMode(v.replace(/^[-/]/, ''), 0, false); p = n => (n.mode & pm) === pm; }
      else { const want = parseInt(m[2], 8); p = n => m[1] === '-' ? (n.mode & want) === want : m[1] === '/' ? (want === 0 || (n.mode & want) !== 0) : (n.mode & 0o777) === want; }
    }
    else if (a === '-maxdepth') { maxd = +args[i++]; continue; }
    else if (a === '-mindepth') { mind = +args[i++]; continue; }
    else if (a === '-print') { continue; }
    else if (a === '-size') { const v = args[i++]; const m = /^([+-]?)(\d+)([ck]?)$/.exec(v) || []; const k = m[3] === 'k' ? 1024 : m[3] === 'c' ? 1 : 512; const num = +m[2];
      p = n => { const s = Math.ceil(nodeSize(n) / k); return m[1] === '+' ? s > num : m[1] === '-' ? s < num : s === num; }; }
    else if (a === '-exec') {
      const cmd = []; while (i < args.length && args[i] !== ';' && args[i] !== '+') cmd.push(args[i++]); i++;
      hasAction = true; const shell = this;
      p = (n, nm, path) => { const argv = cmd.map(x => x.split('{}').join(path)); const sub = { stdin: '', out: io.out, err: io.err }; return shell.exec(argv, sub) === 0; };
    }
    else if (a === '-delete') { hasAction = true; const shell = this; p = (n, nm, path) => shell.exec(['rm', n.type === 'dir' ? '-d' : '-f', path], io) === 0; }
    else if (a === '-o' || a === '-or' || a === '-a' || a === '-and' || a === '(' || a === ')') { continue; }
    else { io.err("find: unknown predicate `" + a + "'\n"); return 1; }
    const nn = neg; neg = false; preds.push(nn ? (...x) => !p(...x) : p);
  }
  let st = 0;
  const visit = (path, n, name, depth) => {
    if (depth >= mind && depth <= maxd) {
      let ok = true; for (const p of preds) if (!p(n, name, path)) { ok = false; break; }
      if (ok && !hasAction) io.out(path + '\n');
    }
    if (n.type === 'dir' && depth < maxd) {
      if (!can(n, 'r') || !can(n, 'x')) { io.err("find: '" + path + "': Permission denied\n"); st = 1; return; }
      for (const [k, c] of [...n.children.entries()].sort((a, b) => cmpC(a[0], b[0]))) visit((path === '/' ? '' : path.replace(/\/$/, '')) + '/' + k, c, k, depth + 1);
    }
  };
  for (const s of starts) {
    const r = this.fs.resolve(s, this.cwd);
    if (r.err || !r.node) { io.err("find: '" + s + "': " + (r.err || 'No such file or directory') + '\n'); st = 1; continue; }
    visit(s, r.node, s.split('/').filter(Boolean).pop() || s, 0);
  }
  return st;
};
CMDS.sed = function (args, io) {
  let inplace = false, quiet = false; const scripts = []; const files = [];
  for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-i' || a.startsWith('-i')) inplace = true; else if (a === '-n') quiet = true; else if (a === '-e') scripts.push(args[++i]); else if (!scripts.length && !a.startsWith('-')) scripts.push(a); else files.push(a); }
  const cmds = [];
  for (const s of scripts) for (const part of s.split(/;(?![^/]*\/[^/]*\/)/)) {
    const m = /^\s*(\d+|\$)?\s*s(.)(.*?)\2(.*?)\2([gip0-9]*)\s*$/.exec(part);
    const d = /^\s*(\d+|\$|\/.*\/)\s*d\s*$/.exec(part);
    const ap = /^\s*(\$|\d+)\s*a\\?\s?(.*)$/.exec(part);
    if (m) cmds.push({ t: 's', addr: m[1], re: breToRe(m[3], false, false, m[5].includes('i')), g: m[5].includes('g'), rep: m[4].replace(/\\(\d)/g, '$$$1').replace(/&/g, '$$&'), p: m[5].includes('p') });
    else if (d) cmds.push({ t: 'd', addr: d[1] });
    else if (ap) cmds.push({ t: 'a', addr: ap[1], text: ap[2] });
    else { io.err("sed: -e expression #1: unsupported command (this simulator supports s///, Nd, Na)\n"); return 1; }
  }
  const proc = (text) => {
    const l = splitLines(text); const out = [];
    l.forEach((line, i) => {
      const isAddr = a => !a || (a === '$' ? i === l.length - 1 : a.startsWith('/') ? new RegExp(a.slice(1, -1)).test(line) : +a === i + 1);
      let del = false, extra = [];
      for (const c of cmds) {
        if (!isAddr(c.addr)) continue;
        if (c.t === 's') { c.re.lastIndex = 0; const before = line; line = c.g ? line.replace(c.re, c.rep) : line.replace(new RegExp(c.re.source, c.re.flags.replace('g', '')), c.rep); if (c.p && before !== line) extra.push(line); }
        else if (c.t === 'd') del = true; else if (c.t === 'a') extra.push(c.text);
      }
      if (!del && !quiet) out.push(line);
      out.push(...extra);
    });
    return joinLines(out);
  };
  if (!files.length) { io.out(proc(io.stdin)); return 0; }
  let st = 0;
  for (const f of files) {
    const r = this.fs.resolve(f, this.cwd);
    if (r.err || !r.node) { io.err("sed: can't read " + f + ': ' + (r.err || 'No such file or directory') + '\n'); st = 2; continue; }
    if (!can(r.node, 'r')) { io.err("sed: couldn't open file " + f + ': Permission denied\n'); st = 4; continue; }
    const res = proc(r.node.content);
    if (inplace) { if (!can(r.parent, 'w')) { io.err('sed: couldn\'t open temporary file: Permission denied\n'); st = 4; continue; } r.node.content = res; }
    else io.out(res);
  }
  return st;
};
CMDS.basename = (a, io) => { let b = (a[0] || '').replace(/\/+$/, '').split('/').pop(); if (a[1] && b.endsWith(a[1])) b = b.slice(0, -a[1].length); io.out(b + '\n'); return 0; };
CMDS.dirname = (a, io) => { const p = (a[0] || '').replace(/\/+$/, ''); const i = p.lastIndexOf('/'); io.out((i < 0 ? '.' : i === 0 ? '/' : p.slice(0, i)) + '\n'); return 0; };
CMDS.which = function (args, io) { let st = 0; for (const a of args) { if (CMDS[a]) { io.out('/usr/bin/' + a + '\n'); continue; } let f = false; for (const d of this.vars.PATH.split(':')) { if (this.fs.get(d + '/' + a, '/')) { io.out(d + '/' + a + '\n'); f = true; break; } } if (!f) st = 1; } return st; };
CMDS.type = function (args, io) { for (const a of args) io.out(a + (CMDS[a] ? ' is /usr/bin/' + a : ' not found') + '\n'); return 0; };
CMDS.file = function (args, io) { for (const a of args) { const r = this.fs.resolve(a, this.cwd); io.out(a + ': ' + (!r.node ? 'cannot open' : r.node.type === 'dir' ? 'directory' : r.node.content === '' ? 'empty' : r.node.content.startsWith('#!') ? 'Bourne-Again shell script, ASCII text executable' : 'ASCII text') + '\n'); } return 0; };
CMDS.bash = CMDS.sh = function (args, io) {
  if (args[0] === '-c') return this.runScript(args[1] || '', args.slice(2), io);
  if (!args.length) { io.err('bash: interactive sub-shells are not supported here\n'); return 1; }
  const c = this.readFile(args[0], io, 'bash'); if (c == null) return 127;
  return this.runScript(c, args.slice(1), io);
};
CMDS.source = CMDS['.'] = function (args, io) { const c = this.readFile(args[0] || '', io, 'source'); if (c == null) return 1; return this.run(c.replace(/^#!.*\n/, '')); };
CMDS.nano = CMDS.vim = CMDS.vi = CMDS.code = CMDS.emacs = function (args, io, name) { io.err(name + ": interactive editors aren't available in the simulator. Write files with echo/printf or a heredoc, e.g.\n  cat > file.txt << 'EOF'\n  line 1\n  EOF\n"); return 1; };
CMDS.python3 = CMDS.python = function (args, io, name) { io.err(name + ': not available in this simulator (S&AI exam tasks here are Bash + Git)\n'); return 127; };
CMDS.sudo = function (args, io) { io.err('student is not in the sudoers file.  This incident will be reported.\n'); return 1; };
CMDS.chown = function (args, io) { io.err("chown: changing ownership: Operation not permitted (everything here is already owned by student)\n"); return 1; };
CMDS.ln = function (args, io) { io.err('ln: links are not supported in this simulator\n'); return 1; };
CMDS.man = function (args, io) { io.out('No manual pages in the simulator. Try `help` for the command list.\n'); return 0; };
CMDS.help = function (args, io) {
  io.out('Supported commands:\n' + Object.keys(CMDS).filter(k => !['egrep', ':', '.', 'vi', 'emacs', 'code'].includes(k)).sort().join('  ') + '\n\nAlso supported: pipes |, ; && ||, redirects > >> < 2> 2>&1 &>, heredocs <<EOF, globs * ? [..], braces {a,b}, quotes, $VAR, $(cmd), ./script and PATH lookup.\n');
  return 0;
};

/* ---------------- git ---------------- */
function walkFiles(n, base, out) {
  for (const [k, c] of n.children) {
    if (k === '.git' && base === '') continue;
    const p = base ? base + '/' + k : k;
    if (c.type === 'dir') walkFiles(c, p, out); else out.set(p, c.content);
  }
  return out;
}
function findRepo(sh) {
  const ps = sh.cwd.split('/').filter(Boolean);
  for (let k = ps.length; k >= 0; k--) {
    const dirPath = '/' + ps.slice(0, k).join('/');
    const d = sh.fs.get(dirPath, '/');
    const g = d && d.children && d.children.get('.git');
    if (g && g.git) return { dirPath, dir: d, repo: g.git, rel: ps.slice(k).join('/') };
  }
  return null;
}
function newHash() { hashSeed += 7; return hex(hashSeed * 2654435761); }
function headTree(repo) { return repo.head ? new Map(repo.commits[repo.head].tree) : new Map(); }
function isAncestor(commits, a, b) { // is a ancestor-or-equal of b
  if (!a) return true; const stack = [b]; const seen = new Set();
  while (stack.length) { const h = stack.pop(); if (!h || seen.has(h)) continue; if (h === a) return true; seen.add(h); const c = commits[h]; if (c) stack.push(...c.parents); }
  return false;
}
function setWorktree(sh, root, oldTree, newTree) {
  for (const [p] of oldTree) if (!newTree.has(p)) { const ps = p.split('/'); const nm = ps.pop(); const d = sh.fs.get(root + '/' + ps.join('/'), '/'); if (d && d.children) d.children.delete(nm); }
  for (const [p, c] of newTree) {
    const ps = p.split('/'); const nm = ps.pop(); let d = sh.fs.get(root, '/');
    for (const x of ps) { let n = d.children.get(x); if (!n) { n = new Node('dir', 0o755); d.children.set(x, n); } d = n; }
    const ex = d.children.get(nm); if (ex && ex.type === 'file') ex.content = c; else { const f = new Node('file', 0o644); f.content = c; d.children.set(nm, f); }
  }
}
function lineCount(s) { return s ? splitLines(s).length : 0; }
function diffStat(oldT, newT) {
  let files = 0, ins = 0, del = 0; const created = [], deleted = [];
  const keys = new Set([...oldT.keys(), ...newT.keys()]);
  for (const k of keys) {
    const a = oldT.get(k), b = newT.get(k);
    if (a === b) continue; files++;
    if (a == null) { created.push(k); ins += lineCount(b); }
    else if (b == null) { deleted.push(k); del += lineCount(a); }
    else { const al = splitLines(a), bl = splitLines(b); let pre = 0; while (pre < al.length && pre < bl.length && al[pre] === bl[pre]) pre++; ins += bl.length - pre; del += al.length - pre; }
  }
  let s = ' ' + files + ' file' + (files === 1 ? '' : 's') + ' changed';
  if (ins || !del) s += ', ' + ins + ' insertion' + (ins === 1 ? '' : 's') + '(+)';
  if (del) s += ', ' + del + ' deletion' + (del === 1 ? '' : 's') + '(-)';
  s += '\n' + created.sort().map(f => ' create mode 100644 ' + f + '\n').join('') + deleted.sort().map(f => ' delete mode 100644 ' + f + '\n').join('');
  return s;
}
function urlName(url) { return url.replace(/\/+$/, '').split(/[/:]/).pop().replace(/\.git$/, ''); }

CMDS.git = function (args, io) {
  const sub = args[0]; const a = args.slice(1);
  let ctx = findRepo(this);
  const need = () => { if (!ctx) { io.err('fatal: not a git repository (or any of the parent directories): .git\n'); return false; } return true; };
  const relOf = (p) => { const absP = FS.abs(p, this.cwd); if (absP === ctx.dirPath) return ''; if (!absP.startsWith(ctx.dirPath === '/' ? '/' : ctx.dirPath + '/')) return null; return absP.slice(ctx.dirPath.length + (ctx.dirPath === '/' ? 0 : 1)); };
  const shRel = (p) => { const cur = ctx.rel; if (!cur) return p; if (p.startsWith(cur + '/')) return p.slice(cur.length + 1); const up = cur.split('/').map(() => '..').join('/'); return up + '/' + p; };
  switch (sub) {
    case undefined: case 'help': case '--help':
      io.out('usage: git <command> [<args>]\n\nSupported here: init, clone, status, add, commit, log, diff, restore, reset, rm, pull, push, fetch, remote, branch, config, show\n'); return 0;
    case '--version': case 'version': io.out('git version 2.47.1\n'); return 0;
    case 'config': return 0;
    case 'init': {
      const target = a.filter(x => !x.startsWith('-'))[0] || '.';
      if (target !== '.') CMDS.mkdir.call(this, ['-p', target], io);
      const r = this.fs.resolve(target, this.cwd);
      if (!r.node || r.node.type !== 'dir') { io.err('fatal: cannot mkdir ' + target + '\n'); return 128; }
      if (!can(r.node, 'w')) { io.err("fatal: cannot mkdir '" + target + "/.git': Permission denied\n"); return 128; }
      const ex = r.node.children.get('.git');
      if (ex && ex.git) { io.out('Reinitialized existing Git repository in ' + r.abs + '/.git/\n'); return 0; }
      const g = new Node('dir', 0o755); g.git = { commits: {}, head: null, index: new Map(), remotes: {}, remoteRef: null };
      for (const f of ['HEAD', 'config', 'description']) { const n = new Node('file', 0o644); n.content = f === 'HEAD' ? 'ref: refs/heads/main\n' : ''; g.children.set(f, n); }
      for (const d of ['objects', 'refs', 'hooks', 'info']) g.children.set(d, new Node('dir', 0o755));
      r.node.children.set('.git', g);
      io.out('Initialized empty Git repository in ' + (r.abs === '/' ? '' : r.abs) + '/.git/\n'); return 0;
    }
    case 'clone': {
      const pos = a.filter(x => !x.startsWith('-'));
      const url = pos[0]; if (!url) { io.err('fatal: You must specify a repository to clone.\n'); return 129; }
      const remote = this.fs.remotes[url] || this.fs.remotes[url.replace(/\.git$/, '')] || this.fs.remotes[url + '.git'];
      const dirName = pos[1] || urlName(url);
      const ex = this.fs.resolve(dirName, this.cwd);
      if (ex.node && (ex.node.type !== 'dir' || ex.node.children.size)) { io.err("fatal: destination path '" + dirName + "' already exists and is not an empty directory.\n"); return 128; }
      io.err("Cloning into '" + dirName + "'...\n");
      if (!remote) { io.err("remote: Repository not found.\nfatal: repository '" + url + "' not found\n"); return 128; }
      if (ex.err || (!ex.node && !can(ex.parent, 'w'))) { io.err("fatal: could not create work tree dir '" + dirName + "': Permission denied\n"); return 128; }
      const d = ex.node || new Node('dir', 0o755); if (!ex.node) ex.parent.children.set(ex.name, d);
      const g = new Node('dir', 0o755);
      g.git = { commits: Object.assign({}, remote.commits), head: remote.head, index: new Map(remote.head ? remote.commits[remote.head].tree : []), remotes: { origin: url }, remoteRef: remote.head };
      g.children.set('HEAD', Object.assign(new Node('file', 0o644), { content: 'ref: refs/heads/main\n' }));
      d.children.set('.git', g);
      setWorktree(this, ex.abs, new Map(), headTree(g.git));
      if (!remote.head) io.err('warning: You appear to have cloned an empty repository.\n');
      else { const n = Object.keys(remote.commits).length; io.err('remote: Enumerating objects: ' + (n * 3) + ', done.\nReceiving objects: 100% (' + (n * 3) + '/' + (n * 3) + '), done.\n'); }
      if (remote.onClone && !remote.cloned) { remote.cloned = true; remote.onClone(remote); }
      return 0;
    }
  }
  if (!need()) return 128;
  const repo = ctx.repo; const root = ctx.dirPath;
  const work = () => walkFiles(ctx.dir, '', new Map());
  switch (sub) {
    case 'status': {
      const H = headTree(repo), I = repo.index, W = work();
      const short = a.includes('-s') || a.includes('--short');
      const staged = [], unstaged = [], untracked = [];
      for (const k of new Set([...H.keys(), ...I.keys()])) { const h = H.get(k), i = I.get(k); if (h === i) continue; staged.push([h == null ? 'new file' : i == null ? 'deleted' : 'modified', k]); }
      for (const k of I.keys()) { const w = W.get(k); if (w == null) unstaged.push(['deleted', k]); else if (w !== I.get(k)) unstaged.push(['modified', k]); }
      const trackedDirs = new Set(); for (const k of I.keys()) { const ps = k.split('/'); for (let j = 1; j < ps.length; j++) trackedDirs.add(ps.slice(0, j).join('/')); }
      const ut = new Set();
      for (const k of W.keys()) if (!I.has(k)) { const ps = k.split('/'); let show = k; for (let j = 1; j < ps.length; j++) { const d = ps.slice(0, j).join('/'); if (!trackedDirs.has(d)) { show = d + '/'; break; } } ut.add(show); }
      untracked.push(...[...ut].sort());
      staged.sort((x, y) => cmpC(x[1], y[1])); unstaged.sort((x, y) => cmpC(x[1], y[1]));
      if (short) {
        const m = new Map(); for (const [t, k] of staged) m.set(k, [t[0].toUpperCase().replace('N', 'A'), ' ']);
        for (const [t, k] of unstaged) { const e = m.get(k) || [' ', ' ']; e[1] = t[0].toUpperCase(); m.set(k, e); }
        for (const [k, v] of [...m].sort((x, y) => cmpC(x[0], y[0]))) io.out(v.join('') + ' ' + shRel(k) + '\n');
        for (const u of untracked) io.out('?? ' + shRel(u) + '\n'); return 0;
      }
      let o = 'On branch main\n';
      if (repo.remotes.origin && repo.remoteRef !== undefined) {
        if (repo.remoteRef === repo.head) o += "Your branch is up to date with 'origin/main'.\n";
        else if (isAncestor(repo.commits, repo.remoteRef, repo.head)) { let n = 0, h = repo.head; while (h && h !== repo.remoteRef) { n++; h = repo.commits[h].parents[0]; } o += "Your branch is ahead of 'origin/main' by " + n + ' commit' + (n > 1 ? 's' : '') + '.\n  (use "git push" to publish your local commits)\n'; }
      }
      if (!repo.head) o += '\nNo commits yet\n';
      o += '\n';
      if (staged.length) o += 'Changes to be committed:\n  (use "git restore --staged <file>..." to unstage)\n' + staged.map(([t, k]) => '\t' + (t + ':').padEnd(12) + shRel(k) + '\n').join('') + '\n';
      if (unstaged.length) o += 'Changes not staged for commit:\n  (use "git add <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)\n' + unstaged.map(([t, k]) => '\t' + (t + ':').padEnd(12) + shRel(k) + '\n').join('') + '\n';
      if (untracked.length) o += 'Untracked files:\n  (use "git add <file>..." to include in what will be committed)\n' + untracked.map(k => '\t' + shRel(k) + '\n').join('') + '\n';
      if (!staged.length) o += unstaged.length || untracked.length ? (unstaged.length ? 'no changes added to commit (use "git add" and/or "git commit -a")\n' : 'nothing added to commit but untracked files present (use "git add" to track)\n') : 'nothing to commit, working tree clean\n';
      else o = o.replace(/\n$/, '');
      io.out(o.replace(/\n\n$/, '\n')); return 0;
    }
    case 'add': {
      const all = a.includes('-A') || a.includes('--all');
      let paths = a.filter(x => !x.startsWith('-'));
      if (all && !paths.length) paths = [root];
      if (!paths.length) { io.err('Nothing specified, nothing added.\nhint: Maybe you wanted to say \'git add .\'?\n'); return 0; }
      const W = work();
      for (const p of paths) {
        let rel = relOf(p);
        if (rel === null) { io.err("fatal: " + p + ": '" + p + "' is outside repository at '" + root + "'\n"); return 128; }
        if (rel === '.git' || rel.startsWith('.git/')) continue;
        const isPat = /[*?[]/.test(p);
        const match = (k) => isPat ? globToRe(rel.replace(/\\/g, '\\\\')).test(k) || new RegExp(globToRe(rel).source.replace(/\[\^\/\]\*/g, '.*')).test(k) : (rel === '' || k === rel || k.startsWith(rel + '/'));
        let hit = false;
        for (const [k, c] of W) if (match(k)) { repo.index.set(k, c); hit = true; }
        for (const k of [...repo.index.keys()]) if (match(k) && !W.has(k)) { repo.index.delete(k); hit = true; }
        if (!hit) {
          const r = this.fs.resolve(p, this.cwd);
          if (!(r.node && r.node.type === 'dir')) { io.err("fatal: pathspec '" + p + "' did not match any files\n"); return 128; }
        }
      }
      return 0;
    }
    case 'rm': {
      const cached = a.includes('--cached'); const rec = a.includes('-r');
      for (const p of a.filter(x => !x.startsWith('-'))) {
        const rel = relOf(p); let hit = false;
        for (const k of [...repo.index.keys()]) if (k === rel || (rec && k.startsWith(rel + '/'))) { repo.index.delete(k); hit = true; io.out("rm '" + k + "'\n"); if (!cached) { const r = this.fs.resolve(root + '/' + k, '/'); if (r.node) r.parent.children.delete(r.name); } }
        if (!hit) { io.err("fatal: pathspec '" + p + "' did not match any files\n"); return 128; }
      }
      return 0;
    }
    case 'restore': case 'reset': case 'checkout': {
      if (sub === 'checkout' && a[0] !== '--') { const b = a.filter(x => !x.startsWith('-'))[0]; if (b === 'main' || b === undefined) { io.err("Already on 'main'\n"); return 0; } io.err('error: branches other than main are not part of the S&AI simulator\n'); return 1; }
      const staged = sub === 'reset' || a.includes('--staged') || a.includes('-S');
      if (sub === 'reset' && (a.includes('--hard') || a.includes('--soft'))) {
        const target = a.find(x => !x.startsWith('-')); let h = repo.head;
        const m = /^HEAD~(\d+)$/.exec(target || 'HEAD'); if (m) for (let k = 0; k < +m[1]; k++) h = repo.commits[h] && repo.commits[h].parents[0];
        if (!h && target) { io.err('fatal: ambiguous argument\n'); return 128; }
        const old = repo.index; repo.head = h; repo.index = headTree(repo);
        if (a.includes('--hard')) { setWorktree(this, root, work(), repo.index); io.out('HEAD is now at ' + (h || '').slice(0, 7) + ' ' + (h ? repo.commits[h].msg.split('\n')[0] : '') + '\n'); }
        else repo.index = old;
        return 0;
      }
      const paths = a.filter(x => !x.startsWith('-') && x !== 'HEAD');
      const H = headTree(repo);
      for (const p of paths) {
        const rel = relOf(p);
        const keys = new Set([...repo.index.keys(), ...H.keys()].filter(k => k === rel || k.startsWith(rel + '/') || rel === ''));
        if (!keys.size) { io.err("error: pathspec '" + p + "' did not match any file(s) known to git\n"); return 1; }
        for (const k of keys) {
          if (staged) { if (H.has(k)) repo.index.set(k, H.get(k)); else repo.index.delete(k); }
          else if (repo.index.has(k)) setWorktree(this, root, new Map(), new Map([[k, repo.index.get(k)]]));
        }
      }
      if (sub === 'reset' && paths.length) io.out('Unstaged changes after reset:\n');
      return 0;
    }
    case 'commit': {
      const msgs = []; let amendAll = false;
      for (let k = 0; k < a.length; k++) {
        if (a[k] === '-m' || a[k] === '--message') msgs.push(a[++k]);
        else if (a[k].startsWith('--message=')) msgs.push(a[k].slice(10));
        else if (/^-[a]*m$/.test(a[k])) { if (a[k].includes('a')) amendAll = true; msgs.push(a[++k]); }
        else if (/^-[a]+$/.test(a[k])) amendAll = true;
      }
      if (amendAll) { const W = work(); for (const k of [...repo.index.keys()]) { if (W.has(k)) repo.index.set(k, W.get(k)); else repo.index.delete(k); } }
      if (!msgs.length || msgs[0] == null) { io.err('error: no commit message given. Use -m "message" (editors are not available in the simulator)\n'); return 1; }
      const H = headTree(repo);
      const same = H.size === repo.index.size && [...H].every(([k, v]) => repo.index.get(k) === v);
      if (same) { CMDS.git.call(this, ['status'], { out: io.out, err: io.err }); return 1; }
      const h = newHash(); const msg = msgs.join('\n\n');
      repo.commits[h] = { hash: h, msg, tree: new Map(repo.index), parents: repo.head ? [repo.head] : [], time: tick(), author: 'Student <student@nst.edu>' };
      const root1 = !repo.head; repo.head = h;
      io.out('[main ' + (root1 ? '(root-commit) ' : '') + h.slice(0, 7) + '] ' + msg.split('\n')[0] + '\n' + diffStat(H, repo.index)); return 0;
    }
    case 'log': {
      if (!repo.head) { io.err("fatal: your current branch 'main' does not have any commits yet\n"); return 128; }
      const oneline = a.includes('--oneline'); let max = Infinity;
      for (let k = 0; k < a.length; k++) { const m = /^-(\d+)$/.exec(a[k]) || /^-n(\d+)$/.exec(a[k]); if (m) max = +m[1]; if (a[k] === '-n') max = +a[++k]; if (a[k].startsWith('--max-count=')) max = +a[k].slice(12); }
      let h = repo.head, n = 0, o = '';
      while (h && n < max) {
        const c = repo.commits[h];
        const deco = []; if (h === repo.head) deco.push('HEAD -> main'); if (repo.remoteRef === h) deco.push('origin/main');
        const d = deco.length ? ' (' + deco.join(', ') + ')' : '';
        if (oneline) o += h.slice(0, 7) + d + ' ' + c.msg.split('\n')[0] + '\n';
        else { const dt = new Date(c.time + 5.5 * 3600e3); o += (n ? '\n' : '') + 'commit ' + h + d + '\n' + (c.parents.length > 1 ? 'Merge: ' + c.parents.map(x => x.slice(0, 7)).join(' ') + '\n' : '') + 'Author: ' + c.author + '\nDate:   ' + dt.toUTCString().replace(' GMT', '') + ' +0530\n\n' + c.msg.split('\n').map(x => '    ' + x).join('\n') + '\n'; }
        h = c.parents[0]; n++;
      }
      io.out(o); return 0;
    }
    case 'show': { if (!repo.head) { io.err('fatal: no commits\n'); return 128; } const c = repo.commits[repo.head]; io.out('commit ' + c.hash + '\nAuthor: ' + c.author + '\n\n    ' + c.msg + '\n\n' + diffStat(c.parents[0] ? repo.commits[c.parents[0]].tree : new Map(), c.tree)); return 0; }
    case 'diff': {
      const cached = a.includes('--cached') || a.includes('--staged');
      const A = cached ? headTree(repo) : repo.index; const B = cached ? repo.index : work();
      let o = '';
      for (const k of [...new Set([...A.keys(), ...(cached ? B.keys() : [])])].sort()) {
        const x = A.get(k), y = B.get(k); if (x === y || (!cached && y === undefined && !A.has(k))) continue;
        o += 'diff --git a/' + k + ' b/' + k + '\n--- ' + (x == null ? '/dev/null' : 'a/' + k) + '\n+++ ' + (y == null ? '/dev/null' : 'b/' + k) + '\n';
        o += splitLines(x || '').map(l => '-' + l + '\n').join('') + splitLines(y || '').map(l => '+' + l + '\n').join('');
      }
      io.out(o); return 0;
    }
    case 'branch': io.out(repo.head ? '* main\n' : ''); return 0;
    case 'remote': {
      if (a[0] === 'add') {
        const [, nm, url] = a; if (!nm || !url) { io.err('usage: git remote add <name> <url>\n'); return 129; }
        if (repo.remotes[nm]) { io.err('error: remote ' + nm + ' already exists.\n'); return 3; }
        repo.remotes[nm] = url; if (!this.fs.remotes[url]) this.fs.remotes[url] = { commits: {}, head: null, created: true }; return 0;
      }
      if (a[0] === 'remove' || a[0] === 'rm') { delete repo.remotes[a[1]]; return 0; }
      if (a[0] === 'set-url') { repo.remotes[a[1]] = a[2]; if (!this.fs.remotes[a[2]]) this.fs.remotes[a[2]] = { commits: {}, head: null }; return 0; }
      for (const [k, v] of Object.entries(repo.remotes)) io.out(a.includes('-v') ? k + '\t' + v + ' (fetch)\n' + k + '\t' + v + ' (push)\n' : k + '\n');
      return 0;
    }
    case 'fetch': case 'pull': {
      const url = repo.remotes.origin;
      if (!url) { io.err(sub === 'pull' ? 'There is no tracking information for the current branch.\n' : "fatal: 'origin' does not appear to be a git repository\n"); return 1; }
      const remote = this.fs.remotes[url];
      if (!remote) { io.err("fatal: repository '" + url + "' not found\n"); return 128; }
      Object.assign(repo.commits, remote.commits);
      const oldRef = repo.remoteRef; repo.remoteRef = remote.head;
      if (sub === 'fetch') { if (oldRef !== remote.head) io.err('From ' + url + '\n   ' + (oldRef || '0000000').slice(0, 7) + '..' + (remote.head || '').slice(0, 7) + '  main       -> origin/main\n'); return 0; }
      if (!remote.head || isAncestor(repo.commits, remote.head, repo.head)) { io.out('Already up to date.\n'); return 0; }
      io.err('From ' + url + '\n * branch            main       -> FETCH_HEAD\n');
      const H = headTree(repo), R = new Map(repo.commits[remote.head].tree), W = work();
      // local uncommitted changes that would be overwritten
      const touched = [...new Set([...H.keys(), ...R.keys()])].filter(k => H.get(k) !== R.get(k));
      const dirty = touched.filter(k => (W.get(k) !== H.get(k)) || (repo.index.get(k) !== H.get(k)));
      if (dirty.length) { io.err('error: Your local changes to the following files would be overwritten by merge:\n' + dirty.map(k => '\t' + k + '\n').join('') + 'Please commit your changes or stash them before you merge.\nAborting\n'); return 1; }
      if (isAncestor(repo.commits, repo.head, remote.head)) {
        io.out('Updating ' + (repo.head || '').slice(0, 7) + '..' + remote.head.slice(0, 7) + '\nFast-forward\n' + diffStat(H, R));
        setWorktree(this, root, new Map([...H].filter(([k]) => !R.has(k))), new Map([...R].filter(([k, v]) => H.get(k) !== v)));
        for (const k of touched) { if (R.has(k)) repo.index.set(k, R.get(k)); else repo.index.delete(k); }
        repo.head = remote.head; return 0;
      }
      // diverged: three-way merge
      let base = null; { const anc = new Set(); const st = [repo.head]; while (st.length) { const h = st.pop(); if (!h || anc.has(h)) continue; anc.add(h); st.push(...repo.commits[h].parents); } const q = [remote.head]; const seen = new Set(); while (q.length) { const h = q.shift(); if (!h || seen.has(h)) continue; seen.add(h); if (anc.has(h)) { base = h; break; } q.push(...repo.commits[h].parents); } }
      const B = base ? repo.commits[base].tree : new Map(); const M = new Map(H); const conflicts = [];
      for (const k of new Set([...B.keys(), ...R.keys(), ...H.keys()])) {
        const b = B.get(k), r = R.get(k), h = H.get(k);
        if (r === b) continue; if (h === b) { if (r == null) M.delete(k); else M.set(k, r); continue; }
        if (h !== r) conflicts.push(k);
      }
      if (conflicts.length) { io.out(conflicts.map(k => 'CONFLICT (content): Merge conflict in ' + k + '\n').join('') + 'Automatic merge failed; fix conflicts and then commit the result.\n(Simulator note: avoid editing the same file a teammate changed — pull before you edit.)\n'); return 1; }
      const h = newHash();
      repo.commits[h] = { hash: h, msg: "Merge branch 'main' of " + url, tree: M, parents: [repo.head, remote.head], time: tick(), author: 'Student <student@nst.edu>' };
      setWorktree(this, root, new Map([...H].filter(([k]) => !M.has(k))), new Map([...M].filter(([k, v]) => H.get(k) !== v)));
      repo.index = new Map(M); repo.head = h;
      io.out("Merge made by the 'ort' strategy.\n" + diffStat(H, M)); return 0;
    }
    case 'push': {
      const pos = a.filter(x => !x.startsWith('-'));
      const rn = pos[0] || 'origin'; const url = repo.remotes[rn];
      if (!url) { io.err(Object.keys(repo.remotes).length ? "fatal: '" + rn + "' does not appear to be a git repository\n" : 'fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>\n'); return 128; }
      const remote = this.fs.remotes[url];
      if (!remote) { io.err("remote: Repository not found.\nfatal: repository '" + url + "' not found\n"); return 128; }
      if (!repo.head) { io.err('error: src refspec main does not match any\nerror: failed to push some refs to \'' + url + "'\n"); return 1; }
      if (remote.head === repo.head) { io.err('Everything up-to-date\n'); return 0; }
      if (remote.head && !isAncestor(repo.commits, remote.head, repo.head)) { io.err('To ' + url + "\n ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs to '" + url + "'\nhint: Updates were rejected because the remote contains work that you do not\nhint: have locally. This is usually caused by another repository pushing to\nhint: the same ref. Integrate the remote changes (e.g.\nhint: 'git pull') before pushing again.\n"); return 1; }
      const old = remote.head;
      Object.assign(remote.commits, repo.commits); remote.head = repo.head; repo.remoteRef = repo.head;
      io.err('Enumerating objects: 5, done.\nWriting objects: 100% (3/3), done.\nTo ' + url + '\n   ' + (old ? old.slice(0, 7) + '..' + repo.head.slice(0, 7) + '  main -> main' : ' * [new branch]      main -> main') + '\n' + (a.includes('-u') || a.includes('--set-upstream') ? "branch 'main' set up to track 'origin/main'.\n" : ''));
      return 0;
    }
    default: io.err("git: '" + sub + "' is not a git command (or not supported by the simulator). See 'git help'.\n"); return 1;
  }
};

/* ---------------- helpers for questions & grading ---------------- */
function makeCommit(store, files, msg, parent, author) {
  const h = newHash(); store.commits[h] = { hash: h, msg, tree: new Map(Object.entries(files)), parents: parent ? [parent] : [], time: tick(), author: author || 'Teammate <dev@team.io>' };
  store.head = h; return h;
}
function makeLocalRepo(fs, dir, commitsSpec, opts) {
  // commitsSpec: [{msg, files:{path:content}}] cumulative trees
  const d = fs.mkdirs(dir); const g = new Node('dir', 0o755);
  const repo = { commits: {}, head: null, index: new Map(), remotes: {}, remoteRef: null };
  let tree = {};
  for (const c of commitsSpec) { tree = Object.assign({}, tree, c.files); for (const k of c.del || []) delete tree[k]; makeCommit(repo, tree, c.msg, repo.head, c.author); }
  repo.index = new Map(Object.entries(tree));
  for (const [p, c] of Object.entries(tree)) fs.put(dir + '/' + p, c);
  g.git = repo; g.children.set('HEAD', Object.assign(new Node('file', 0o644), { content: 'ref: refs/heads/main\n' })); d.children.set('.git', g);
  return repo;
}
function makeRemote(fs, url, commitsSpec) {
  const r = { commits: {}, head: null }; let tree = {};
  for (const c of commitsSpec) { tree = Object.assign({}, tree, c.files); for (const k of c.del || []) delete tree[k]; makeCommit(r, tree, c.msg, r.head, c.author); }
  fs.remotes[url] = r; return r;
}
function addRemoteCommit(remote, files, msg, author) {
  const tree = Object.assign({}, Object.fromEntries(remote.head ? remote.commits[remote.head].tree : []), files);
  return makeCommit(remote, tree, msg, remote.head, author);
}

function inspector(fs, initial, script, output) {
  const H = {
    fs, script, output,
    node: p => fs.get(p, HOME),
    exists: p => !!fs.get(p, HOME),
    isDir: p => { const n = fs.get(p, HOME); return !!n && n.type === 'dir'; },
    isFile: p => { const n = fs.get(p, HOME); return !!n && n.type === 'file'; },
    mode: p => { const n = fs.get(p, HOME); return n ? n.mode : -1; },
    read: p => { const n = fs.get(p, HOME); return n && n.type === 'file' ? n.content : null; },
    ls: p => { const n = fs.get(p, HOME); return n && n.type === 'dir' ? [...n.children.keys()].sort(cmpC) : null; },
    orig: p => { const n = initial.get(p, HOME); return n && n.type === 'file' ? n.content : null; },
    origMode: p => { const n = initial.get(p, HOME); return n ? n.mode : -1; },
    same: p => { const a = fs.get(p, HOME), b = initial.get(p, HOME); return !!a && !!b && a.type === b.type && a.mode === b.mode && (a.type === 'dir' || a.content === b.content); },
    repo: p => { const n = fs.get(p + '/.git', HOME); return n && n.git; },
    remote: u => fs.remotes[u],
    lines: s => s == null ? null : splitLines(s),
    eqText: (a, b) => a != null && a.replace(/\n+$/, '') === b.replace(/\n+$/, ''),
    tree: (r, h) => r && (h || r.head) ? r.commits[h || r.head].tree : new Map(),
    chain: (r) => { const out = []; let h = r && r.head; while (h) { out.push(r.commits[h]); h = r.commits[h].parents[0]; } return out; },
    usedCmd: re => re.test(script.replace(/#.*$/gm, '')),
    walk: p => { const n = fs.get(p, HOME); const out = []; const w = (x, pre) => { for (const [k, c] of x.children) { out.push(pre + k); if (c.type === 'dir') w(c, pre + k + '/'); } }; if (n && n.type === 'dir') w(n, ''); return out.sort(cmpC); }
  };
  return H;
}

function runQuestion(q, script) {
  hashSeed = 4242; clock = Date.UTC(2026, 11, 7, 4, 30, 0);
  const fs = new FS(); q.setup(fs);
  const initial = fs.clone();
  const sh = new Shell(fs, { cwd: HOME + (q.cwd ? '/' + q.cwd : '') });
  sh.run(script);
  const out = sh.out;
  const outText = out.filter(x => x.t === 'out').map(x => x.s).join('');
  const H = inspector(fs, initial, script, outText);
  const results = q.checks.map(([desc, fn]) => { let pass = false, err = null; try { pass = !!fn(H); } catch (e) { err = e.message; } return { desc, pass, err }; });
  return { fs, out, results, cwd: sh.cwd };
}

G.SAI = { FS, Shell, Node, HOME, can, modeStr, cmpC, runQuestion, inspector, makeLocalRepo, makeRemote, addRemoteCommit, makeCommit, parseMode, lex, parse,
  reset() { hashSeed = 4242; clock = Date.UTC(2026, 11, 7, 4, 30, 0); } };
})(typeof window !== 'undefined' ? window : globalThis);
