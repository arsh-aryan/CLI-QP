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
    remotes: Object.assign({}, r.remotes), remoteRef: r.remoteRef,
    branches: Object.assign({}, r.branches), branch: r.branch, remoteRefs: Object.assign({}, r.remoteRefs),
    upstream: Object.assign({}, r.upstream), unmerged: new Set(r.unmerged || []),
    merge: r.merge ? Object.assign({}, r.merge) : null,
    rebase: r.rebase ? Object.assign({}, r.rebase, { todo: r.rebase.todo.slice() }) : null,
    stash: (r.stash || []).slice(), prevBranch: r.prevBranch, origHead: r.origHead };
}

class FS {
  constructor() {
    this.root = new Node('dir', 0o755);
    this.remotes = {};
    this.procs = []; this.nextPid = 4200; this.signals = [];
    this.mkdirs('/home/student'); this.mkdirs('/tmp').mode = 0o777;
    this.mkdirs('/usr/bin'); this.mkdirs('/dev');
  }
  clone() {
    const f = Object.create(FS.prototype); f.root = cloneNode(this.root); f.remotes = {};
    for (const [u, r] of Object.entries(this.remotes))
      f.remotes[u] = { commits: Object.assign({}, r.commits), head: r.head, branches: Object.assign({}, r.branches), onClone: r.onClone, cloned: r.cloned, pushLog: (r.pushLog || []).slice() };
    f.procs = (this.procs || []).map(p => Object.assign({}, p, { ignore: (p.ignore || []).slice() }));
    f.nextPid = this.nextPid || 4200; f.signals = (this.signals || []).slice();
    return f;
  }
  spawn(p) {
    const proc = Object.assign({ pid: this.nextPid++, ppid: 1, user: 'student', stat: 'S', cpu: 0, mem: 0.1, tty: '?', ignore: [], start: '09:12' }, p);
    if (!proc.args) proc.args = proc.comm;
    this.procs.push(proc); this.procs.sort((a, b) => a.pid - b.pid); return proc;
  }
  proc(pid) { return this.procs.find(p => p.pid === pid) || null; }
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
    if (op === ';' || op === '\n' || op === '&&' || op === '||' || op === '&') { endPipe(op === '\n' ? ';' : op); i++; continue; }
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
    this.umask = opts && opts.umask != null ? opts.umask : 0o022;
    this.pid = (opts && opts.pid) || fs.nextPid++;
    this.jobs = []; this.lastBg = null;
  }
  child(extra) {
    const sh = new Shell(this.fs, Object.assign({ cwd: this.cwd, depth: this.depth + 1, args: this.args, umask: this.umask }, extra || {}));
    sh.vars = Object.assign({}, this.vars); return sh;
  }
  // commands that keep running when started with & (everything else finishes immediately)
  runBackground(pipeline) {
    let argv = null;
    if (pipeline.length === 1 && !pipeline[0].redirs.length) { argv = []; for (const w of pipeline[0].words) argv.push(...this.expandWord(w)); }
    let nohup = false;
    if (argv && argv[0] === 'nohup') { nohup = true; argv.shift(); }
    const longRunning = argv && argv.length && (argv[0] === 'sleep' && /^\d+(\.\d+)?[smhd]?$/.test(argv[1] || '') || argv[0] === 'yes' || (argv[0] === 'tail' && argv.includes('-f')) || argv[0] === 'watch');
    const n = (this.jobs.length ? Math.max(...this.jobs.map(j => j.n)) : 0) + 1;
    const cmdText = argv ? argv.join(' ') : '(pipeline)';
    let pid;
    if (longRunning) {
      const p = this.fs.spawn({ ppid: this.pid, comm: argv[0], args: argv.join(' '), tty: 'pts/0', ignore: nohup ? ['HUP'] : [] });
      pid = p.pid;
      this.jobs.push({ n, pid, cmd: cmdText, state: 'Running' });
    } else {
      pid = this.fs.nextPid++;
      if (argv && nohup) this.runPipeline([{ words: pipeline[0].words.slice(1), redirs: [] }]); else this.runPipeline(pipeline);
      this.jobs.push({ n, pid, cmd: cmdText, state: 'Done' });
    }
    this.lastBg = pid;
    if (this.tty) this.emit('err', '[' + n + '] ' + pid + '\n');
    return 0;
  }
  refreshJobs() {
    for (const j of this.jobs) {
      if (j.state === 'Running' || j.state === 'Stopped') {
        const p = this.fs.proc(j.pid);
        if (!p) j.state = j.killedBy || 'Done';
        else j.state = p.stat === 'T' ? 'Stopped' : 'Running';
      }
    }
  }
  emit(stream, s) { if (!s) return; const l = this.out[this.out.length - 1]; if (l && l.t === stream) l.s += s; else this.out.push({ t: stream, s }); }
  run(src) {
    let list;
    try { list = parse(lex(src)); } catch (e) { this.emit('err', 'bash: ' + e.message + '\n'); this.status = 2; return this.status; }
    let skip = false;
    for (let k = 0; k < list.length && !this.exited; k++) {
      const item = list[k];
      if (!skip) this.status = item.op === '&' ? this.runBackground(item.pipeline) : this.runPipeline(item.pipeline);
      skip = item.op === '&&' ? this.status !== 0 : item.op === '||' ? this.status === 0 : false;
    }
    return this.status;
  }
  expandVars(s) {
    return s.replace(/\$(\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*)|([0-9#?@*$!]))/g, (m, _a, b, c, d) => {
      const k = b || c || d;
      if (k === '?') return String(this.status);
      if (k === '$') return String(this.pid);
      if (k === '!') return this.lastBg != null ? String(this.lastBg) : '';
      if (k === '#') return String(this.args.length);
      if (k === '@' || k === '*') return this.args.join(' ');
      if (/^[0-9]$/.test(k)) return k === '0' ? 'bash' : (this.args[+k - 1] || '');
      if (k === 'PWD') return this.cwd;
      return this.vars[k] != null ? this.vars[k] : '';
    });
  }
  cmdSub(src) {
    const sh = this.child({ pid: this.pid }); sh.jobs = this.jobs; sh.lastBg = this.lastBg;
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
    const f = new Node('file', 0o666 & ~this.umask); r.parent.children.set(r.name, f);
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
    const sh = this.child({ args });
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
    r.parent.children.set(r.name, new Node('file', 0o666 & ~this.umask));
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
          c = new Node('dir', 0o777 & ~this.umask); n.children.set(ps[i], c);
          if (o.vals.m && i === ps.length - 1) c.mode = parseMode(o.vals.m, 0o777 & ~this.umask, true);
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
    const d = new Node('dir', 0o777 & ~this.umask); if (o.vals.m) d.mode = parseMode(o.vals.m, 0o777 & ~this.umask, true);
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
function copyTree(src, cmd, io, label, preserve, um) {
  if (um == null) um = 0o022;
  if (src.type === 'file') {
    const f = new Node('file', preserve ? src.mode : src.mode & ~um); f.content = src.content; return f;
  }
  if (!can(src, 'r') || !can(src, 'x')) { io.err(cmd + ": cannot access '" + label + "': Permission denied\n"); return null; }
  const d = new Node('dir', preserve ? src.mode : src.mode & ~um);
  for (const [k, c] of src.children) {
    if (c.type === 'file' && !can(c, 'r')) { io.err(cmd + ": cannot open '" + label + '/' + k + "' for reading: Permission denied\n"); continue; }
    const cc = copyTree(c, cmd, io, label + '/' + k, preserve, um); if (cc) d.children.set(k, cc);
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
        const c = copyTree(sr.node, 'cp', io, s, o.flags.has('p') || o.flags.has('a'), sh.umask); if (!c) { st = 1; continue; }
        for (const [k, v] of c.children) tr.node.children.set(k, v); continue;
      }
      const c = copyTree(sr.node, 'cp', io, s, o.flags.has('p') || o.flags.has('a'), sh.umask);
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
CMDS.help = function (args, io) {
  io.out('Supported commands:\n' + Object.keys(CMDS).filter(k => !['egrep', ':', '.', 'vi', 'emacs', 'code'].includes(k)).sort().join('  ') + '\n\nAlso supported: pipes |, ; && ||, redirects > >> < 2> 2>&1 &>, heredocs <<EOF, globs * ? [..], braces {a,b}, quotes, $VAR, $(cmd), $$ $!, background jobs with &, ./script and PATH lookup.\n');
  return 0;
};

/* ---------------- processes, signals & job control ---------------- */
const SIGNAMES = [null, 'HUP', 'INT', 'QUIT', 'ILL', 'TRAP', 'ABRT', 'BUS', 'FPE', 'KILL', 'USR1', 'SEGV', 'USR2', 'PIPE', 'ALRM', 'TERM', 'STKFLT', 'CHLD', 'CONT', 'STOP', 'TSTP', 'TTIN', 'TTOU', 'URG', 'XCPU', 'XFSZ', 'VTALRM', 'PROF', 'WINCH', 'IO', 'PWR', 'SYS'];
function sigNum(spec) {
  if (spec == null) return null;
  let s = String(spec).toUpperCase();
  if (/^\d+$/.test(s)) { const n = +s; return n >= 0 && n < SIGNAMES.length ? n : null; }
  s = s.replace(/^SIG/, '');
  const i = SIGNAMES.indexOf(s); return i > 0 ? i : null;
}
// deliver a signal. returns 'ok' | 'noproc' | 'perm'
function deliver(fs, pid, sig, by) {
  const p = fs.proc(pid);
  if (!p) return 'noproc';
  if (p.user !== 'student') return 'perm';
  if (sig === 0) return 'ok';
  const name = SIGNAMES[sig];
  fs.signals.push({ pid, comm: p.comm, sig: name, by: by || 'kill' });
  const die = (how) => {
    fs.procs = fs.procs.filter(x => x !== p);
    p.diedBy = name;
    for (const c of fs.procs) if (c.ppid === p.pid) c.ppid = 1; // orphans are adopted by init
    for (const sup of fs.procs) if ((sup.respawns || []).includes(p.comm)) {
      const tmpl = Object.assign({}, p); delete tmpl.pid; delete tmpl.diedBy;
      fs.spawn(Object.assign(tmpl, { ppid: sup.pid, respawned: (p.respawned || 0) + 1, stat: 'R' }));
    }
  };
  if (name === 'KILL') { die(); return 'ok'; }
  if (name === 'CONT') { if (p.stat === 'T') { p.stat = 'S'; if (p.pendingTerm) { const t = p.pendingTerm; delete p.pendingTerm; return deliver(fs, pid, t, by); } } return 'ok'; }
  if (['STOP', 'TSTP', 'TTIN', 'TTOU'].includes(name)) { p.stat = 'T'; return 'ok'; }
  if (['CHLD', 'WINCH', 'URG'].includes(name)) return 'ok';
  if ((p.ignore || []).includes(name)) return 'ok';
  if (name === 'HUP' && p.onHUP === 'reload') { p.reloads = (p.reloads || 0) + 1; return 'ok'; }
  if (name === 'USR1' && p.onUSR1) { p.usr1 = (p.usr1 || 0) + 1; return 'ok'; }
  if (p.stat === 'T') { p.pendingTerm = sig; return 'ok'; }
  die(); return 'ok';
}
function allProcs(sh, extraPs) {
  const self = { pid: sh.pid, ppid: sh.fs.procs.find(p => p.comm === 'sshd') ? 2001 : 1, user: 'student', comm: 'bash', args: '-bash', stat: 'Ss', cpu: 0, mem: 0.1, tty: 'pts/0', start: '09:30', virtual: true };
  const list = sh.fs.procs.concat([self]);
  if (extraPs) list.push({ pid: sh.fs.nextPid++, ppid: sh.pid, user: 'student', comm: extraPs.split(' ')[0], args: extraPs, stat: 'R+', cpu: 0, mem: 0.1, tty: 'pts/0', start: '09:31', virtual: true });
  return list.sort((a, b) => a.pid - b.pid);
}
const PS_COLS = {
  pid: ['PID', p => p.pid, 1], ppid: ['PPID', p => p.ppid, 1], user: ['USER', p => p.user, 0], uid: ['UID', p => p.user, 0],
  comm: ['COMMAND', p => p.comm, 0], ucmd: ['CMD', p => p.comm, 0], args: ['COMMAND', p => p.args, 0], cmd: ['CMD', p => p.args, 0], command: ['COMMAND', p => p.args, 0],
  stat: ['STAT', p => p.stat, 0], s: ['S', p => p.stat[0], 0], state: ['S', p => p.stat[0], 0], '%cpu': ['%CPU', p => p.cpu.toFixed(1), 1], pcpu: ['%CPU', p => p.cpu.toFixed(1), 1],
  '%mem': ['%MEM', p => p.mem.toFixed(1), 1], pmem: ['%MEM', p => p.mem.toFixed(1), 1], tty: ['TT', p => p.tty, 0], tt: ['TT', p => p.tty, 0],
  start: ['STARTED', p => p.start, 0], time: ['TIME', p => '00:00:' + String(Math.min(59, Math.round(p.cpu / 2))).padStart(2, '0'), 1], etime: ['ELAPSED', () => '01:02:03', 1], ni: ['NI', () => 0, 1], rss: ['RSS', p => Math.round(p.mem * 160000 / 10) * 10, 1],
};
function psTable(rows, cols, headers) {
  const data = rows.map(p => cols.map(c => String(c.get(p))));
  const w = cols.map((c, i) => Math.max(c.h.length, ...data.map(r => r[i].length)));
  const fmt = r => r.map((v, i) => i === r.length - 1 && !cols[i].num ? v : cols[i].num ? v.padStart(w[i]) : v.padEnd(w[i])).join(' ');
  return (headers && cols.some(c => c.h) ? fmt(cols.map(c => c.h)).replace(/\s+$/, '') + '\n' : '') + data.map(r => fmt(r).replace(/\s+$/, '')).join('\n') + (data.length ? '\n' : '');
}
CMDS.ps = function (args, io) {
  let all = false, full = false, bsdU = false, bsdX = false, users = null, pids = null, names = null, cols = null, headers = true, sort = null, forest = false;
  for (let i = 0; i < args.length; i++) {
    let a = args[i];
    if (a.startsWith('--')) {
      const [k, v0] = a.slice(2).split('='); const v = v0 != null ? v0 : args[++i];
      if (k === 'sort') sort = v; else if (k === 'no-headers' || k === 'no-heading') { headers = false; if (v0 == null) i--; }
      else if (k === 'pid') pids = v.split(','); else if (k === 'user') users = v.split(','); else if (k === 'format') cols = v; else if (k === 'forest') { forest = true; if (v0 == null) i--; }
      else { io.err("error: unknown gnu long option\n"); return 1; }
      continue;
    }
    if (!a.startsWith('-')) { // BSD style: aux, ax, u
      for (const ch of a) { if (ch === 'a' || ch === 'x') { all = true; bsdX = true; } else if (ch === 'u') bsdU = true; else if (ch === 'f') forest = true; else if (ch === 'h') headers = false; else if (ch === 'e') {} else { io.err("error: unsupported option (BSD syntax)\n"); return 1; } }
      continue;
    }
    for (let j = 1; j < a.length; j++) {
      const ch = a[j]; const rest = a.slice(j + 1) || null;
      const val = () => { const v = rest || args[++i]; j = a.length; return v; };
      if (ch === 'e' || ch === 'A') all = true; else if (ch === 'f') full = true; else if (ch === 'a') all = true; else if (ch === 'x') bsdX = true;
      else if (ch === 'u' || ch === 'U') users = val().split(','); else if (ch === 'p') pids = val().split(','); else if (ch === 'C') names = val().split(',');
      else if (ch === 'o') cols = val(); else if (ch === 'H') forest = true; else if (ch === 'l') full = true;
      else { io.err("error: unsupported option -" + ch + "\nUsage: ps [options]  (this simulator supports: aux, -e, -f, -u, -p, -C, -o, --sort, --no-headers)\n"); return 1; }
    }
  }
  let rows = allProcs(this, 'ps ' + args.join(' '));
  if (users) rows = rows.filter(p => users.includes(p.user));
  if (pids) rows = rows.filter(p => pids.map(Number).includes(p.pid));
  if (names) rows = rows.filter(p => names.includes(p.comm));
  if (!all && !users && !pids && !names) rows = rows.filter(p => p.tty === 'pts/0');
  if (bsdX && !bsdU && !cols && !all) rows = rows.filter(p => p.user === 'student');
  if (sort) {
    const keys = sort.split(',');
    rows.sort((x, y) => { for (const k0 of keys) { const desc = k0.startsWith('-'); const k = k0.replace(/^[-+]/, ''); const c = PS_COLS[k]; if (!c) continue; let a = c[1](x), b = c[1](y); if (c[2]) { a = parseFloat(a); b = parseFloat(b); } const r = a < b ? -1 : a > b ? 1 : 0; if (r) return desc ? -r : r; } return 0; });
  }
  let spec;
  if (cols) {
    spec = []; for (const c of cols.split(/[,\s]+/).filter(Boolean)) { const [k, h] = c.split('='); const d = PS_COLS[k.toLowerCase()]; if (!d) { io.err('error: unknown user-defined format specifier "' + k + '"\n'); return 1; } spec.push({ h: h != null ? h : d[0], get: d[1], num: !!d[2] }); }
  } else if (bsdU) spec = ['user', 'pid', '%cpu', '%mem', 'tty', 'stat', 'start', 'time', 'args'].map(k => ({ h: k === 'start' ? 'START' : PS_COLS[k][0] === 'TT' ? 'TTY' : PS_COLS[k][0], get: PS_COLS[k][1], num: !!PS_COLS[k][2] }));
  else if (full) spec = [{ h: 'UID', get: p => p.user }, { h: 'PID', get: p => p.pid, num: 1 }, { h: 'PPID', get: p => p.ppid, num: 1 }, { h: 'C', get: p => Math.round(p.cpu), num: 1 }, { h: 'STIME', get: p => p.start }, { h: 'TTY', get: p => p.tty }, { h: 'TIME', get: PS_COLS.time[1] }, { h: 'CMD', get: p => p.args }];
  else if (bsdX) spec = [{ h: 'PID', get: p => p.pid, num: 1 }, { h: 'TTY', get: p => p.tty }, { h: 'STAT', get: p => p.stat }, { h: 'TIME', get: PS_COLS.time[1] }, { h: 'COMMAND', get: p => p.args }];
  else spec = [{ h: 'PID', get: p => p.pid, num: 1 }, { h: 'TTY', get: p => p.tty }, { h: 'TIME', get: PS_COLS.time[1] }, { h: 'CMD', get: p => p.comm }];
  io.out(psTable(rows, spec, headers));
  return rows.length ? 0 : 1;
};
function matchProcs(sh, args, io, cmd) {
  const o = { full: false, exact: false, list: false, listFull: false, newest: false, oldest: false, count: false, users: null, ppid: null, icase: false, sig: 15, delim: '\n', pattern: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (cmd === 'pkill' && /^-[A-Z0-9]+$/.test(a) && sigNum(a.slice(1)) != null && !/^-[fxlanocu]+$/.test(a)) { o.sig = sigNum(a.slice(1)); continue; }
    if (a === '--signal') { o.sig = sigNum(args[++i]); continue; }
    if (a.startsWith('--signal=')) { o.sig = sigNum(a.slice(9)); continue; }
    if (a === '-u' || a === '-U') { o.users = args[++i].split(','); continue; }
    if (a === '-P') { o.ppid = args[++i].split(',').map(Number); continue; }
    if (a === '-d') { o.delim = args[++i]; continue; }
    if (a.startsWith('-') && a.length > 1) {
      for (const ch of a.slice(1)) {
        if (ch === 'f') o.full = true; else if (ch === 'x') o.exact = true; else if (ch === 'l') o.list = true; else if (ch === 'a') o.listFull = true;
        else if (ch === 'n') o.newest = true; else if (ch === 'o') o.oldest = true; else if (ch === 'c') o.count = true; else if (ch === 'i') o.icase = true;
        else { io.err(cmd + ': invalid option -- \'' + ch + '\'\n'); return null; }
      }
      continue;
    }
    o.pattern = a;
  }
  if (o.pattern == null && !o.users && !o.ppid) { io.err(cmd + ': no matching criteria specified\nTry `' + cmd + ' --help\' for more information.\n'); return null; }
  let re; try { re = o.pattern == null ? /.*/ : new RegExp(o.exact ? '^(?:' + o.pattern + ')$' : o.pattern, o.icase ? 'i' : ''); } catch (e) { io.err(cmd + ': invalid regular expression\n'); return null; }
  let rows = allProcs(sh).filter(p => !p.virtual || p.comm === 'bash');
  rows = rows.filter(p => re.test(o.full ? p.args : p.comm.slice(0, 15)));
  if (o.users) rows = rows.filter(p => o.users.includes(p.user));
  if (o.ppid) rows = rows.filter(p => o.ppid.includes(p.ppid));
  if (o.newest && rows.length) rows = [rows[rows.length - 1]];
  if (o.oldest && rows.length) rows = [rows[0]];
  return { o, rows };
}
CMDS.pgrep = function (args, io) {
  const m = matchProcs(this, args, io, 'pgrep'); if (!m) return 2;
  const { o, rows } = m;
  if (o.count) io.out(rows.length + '\n');
  else if (rows.length) io.out(rows.map(p => o.listFull ? p.pid + ' ' + p.args : o.list ? p.pid + ' ' + p.comm : String(p.pid)).join(o.delim) + '\n');
  return rows.length ? 0 : 1;
};
CMDS.pkill = function (args, io) {
  const m = matchProcs(this, args, io, 'pkill'); if (!m) return 2;
  if (m.o.sig == null) { io.err('pkill: unknown signal\n'); return 2; }
  let any = false;
  for (const p of m.rows) {
    if (p.virtual) continue;
    const r = deliver(this.fs, p.pid, m.o.sig, 'pkill');
    if (r === 'perm') io.err('pkill: killing pid ' + p.pid + ' failed: Operation not permitted\n'); else if (r === 'ok') any = true;
  }
  return any ? 0 : 1;
};
CMDS.killall = function (args, io) {
  let sig = 15; const names = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-s' || a === '--signal') sig = sigNum(args[++i]);
    else if (/^-[A-Z0-9]+$/i.test(a) && sigNum(a.slice(1)) != null) sig = sigNum(a.slice(1));
    else if (a === '-l') { io.out(SIGNAMES.slice(1).join(' ') + '\n'); return 0; }
    else names.push(a);
  }
  if (!names.length) { io.err('Usage: killall [-s SIGNAL | -SIGNAL] NAME...\n'); return 1; }
  let st = 0;
  for (const n of names) {
    const rows = this.fs.procs.filter(p => p.comm === n);
    if (!rows.length) { io.err(n + ': no process found\n'); st = 1; continue; }
    for (const p of rows) if (deliver(this.fs, p.pid, sig, 'killall') === 'perm') { io.err(n + '(' + p.pid + '): Operation not permitted\n'); st = 1; }
  }
  return st;
};
CMDS.pidof = function (args, io) {
  const names = args.filter(a => !a.startsWith('-'));
  const pids = this.fs.procs.filter(p => names.includes(p.comm) || names.includes(p.args.split(' ')[0].split('/').pop())).map(p => p.pid).sort((a, b) => b - a);
  if (!pids.length) return 1;
  io.out(pids.join(' ') + '\n'); return 0;
};
CMDS.kill = function (args, io) {
  if (!args.length) { io.err('kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n'); return 2; }
  let sig = 15, i = 0;
  if (args[0] === '-l' || args[0] === '-L') {
    if (args[1] != null) { const n = sigNum(args[1]); if (n == null) { io.err('bash: kill: ' + args[1] + ': invalid signal specification\n'); return 1; } io.out((/^\d+$/.test(args[1]) ? SIGNAMES[n] : n) + '\n'); return 0; }
    let s = ''; for (let k = 1; k < SIGNAMES.length; k++) s += String(k).padStart(2) + ') SIG' + SIGNAMES[k] + (k % 5 === 0 || k === SIGNAMES.length - 1 ? '\n' : '\t');
    io.out(s); return 0;
  }
  if (args[0] === '-s' || args[0] === '-n') { sig = sigNum(args[1]); if (sig == null) { io.err('bash: kill: ' + args[1] + ': invalid signal specification\n'); return 1; } i = 2; }
  else if (/^-./.test(args[0]) && args[0] !== '--') {
    sig = sigNum(args[0].slice(1));
    if (sig == null) { io.err('bash: kill: ' + args[0].slice(1) + ': invalid signal specification\n'); return 1; }
    i = 1;
  }
  if (args[i] === '--') i++;
  const targets = args.slice(i);
  if (!targets.length) { io.err('kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n'); return 2; }
  let st = 0;
  this.refreshJobs();
  for (const t of targets) {
    let pid;
    if (t.startsWith('%')) {
      const spec = t.slice(1);
      const job = spec === '' || spec === '+' || spec === '%' ? this.jobs[this.jobs.length - 1] : spec === '-' ? this.jobs[this.jobs.length - 2] : this.jobs.find(j => /^\d+$/.test(spec) ? j.n === +spec : j.cmd.startsWith(spec));
      if (!job || job.state === 'Done' || job.state === 'Terminated' || job.state === 'Killed') { io.err('bash: kill: ' + t + ': no such job\n'); st = 1; continue; }
      pid = job.pid;
    } else if (/^\d+$/.test(t)) pid = +t;
    else { io.err('bash: kill: ' + t + ': arguments must be process or job IDs\n'); st = 1; continue; }
    if (pid === this.pid) { if (sig === 0) continue; io.err('bash: kill: refusing to kill the shell running your script in this simulator\n'); st = 1; continue; }
    const r = deliver(this.fs, pid, sig, 'kill');
    if (r === 'noproc') { if (sig !== 0) io.err('bash: kill: (' + pid + ') - No such process\n'); st = 1; }
    else if (r === 'perm') { io.err('bash: kill: (' + pid + ') - Operation not permitted\n'); st = 1; }
    else {
      const job = this.jobs.find(j => j.pid === pid);
      if (job && !this.fs.proc(pid)) job.killedBy = sig === 9 ? 'Killed' : 'Terminated';
    }
  }
  return st;
};
CMDS.jobs = function (args, io) {
  this.refreshJobs();
  const o = opts(args, 'lpr s', 'jobs', io); if (o.bad) return 2;
  const live = this.jobs;
  live.forEach((j, idx) => {
    if (o.flags.has('r') && j.state !== 'Running') return;
    if (o.flags.has('s') && j.state !== 'Stopped') return;
    const mark = idx === live.length - 1 ? '+' : idx === live.length - 2 ? '-' : ' ';
    if (o.flags.has('p')) { io.out(j.pid + '\n'); return; }
    const state = j.state === 'Stopped' ? 'Stopped' : j.state;
    io.out('[' + j.n + ']' + mark + '  ' + (o.flags.has('l') ? j.pid + ' ' : '') + state.padEnd(24) + j.cmd + (j.state === 'Running' ? ' &' : '') + '\n');
  });
  // finished jobs are reported once, then forgotten (like bash)
  this.jobs = this.jobs.filter(j => j.state === 'Running' || j.state === 'Stopped');
  return 0;
};
CMDS.fg = CMDS.bg = function (args, io, name) {
  this.refreshJobs();
  const spec = (args[0] || '%+').replace(/^%/, '');
  const job = /^\d+$/.test(spec) ? this.jobs.find(j => j.n === +spec) : this.jobs[this.jobs.length - 1];
  if (!job || !this.fs.proc(job.pid)) { io.err('bash: ' + name + ': ' + (args[0] || 'current') + ': no such job\n'); return 1; }
  deliver(this.fs, job.pid, 18, name);
  if (name === 'bg') { io.out('[' + job.n + ']+ ' + job.cmd + ' &\n'); return 0; }
  io.out(job.cmd + '\n');
  io.err('(simulator: a foreground `' + job.cmd + '` would block the terminal; it is left running in the background)\n');
  return 0;
};
CMDS.wait = function (args, io) {
  this.refreshJobs();
  const targets = args.length ? args.map(a => a.startsWith('%') ? (this.jobs.find(j => j.n === +a.slice(1)) || {}).pid : +a) : this.jobs.filter(j => j.state === 'Running').map(j => j.pid);
  for (const pid of targets) { const p = pid && this.fs.proc(pid); if (p && p.comm === 'sleep') { this.fs.procs = this.fs.procs.filter(x => x !== p); const j = this.jobs.find(x => x.pid === pid); if (j) j.state = 'Done'; } }
  return 0;
};
CMDS.sleep = function (args, io) {
  if (!args.length || !/^\d+(\.\d+)?[smhd]?$/.test(args[0])) { io.err("sleep: invalid time interval '" + (args[0] || '') + "'\n"); return 1; }
  tick(); return 0; // the simulator does not really wait
};
CMDS.nohup = function (args, io) { if (!args.length) { io.err('nohup: missing operand\n'); return 125; } return this.exec(args, io); };
CMDS.top = function (args, io) {
  if (!args.includes('-b')) { io.err('top: interactive mode is not available in the simulator. Use: top -b -n 1\n'); return 1; }
  const rows = allProcs(this, 'top -b -n 1').sort((a, b) => b.cpu - a.cpu || a.pid - b.pid);
  const running = rows.filter(p => p.stat[0] === 'R').length, stopped = rows.filter(p => p.stat[0] === 'T').length;
  io.out('top - 10:42:07 up 3 days,  2:11,  1 user,  load average: 1.02, 0.88, 0.61\nTasks: ' + rows.length + ' total,   ' + running + ' running, ' + (rows.length - running - stopped) + ' sleeping,   ' + stopped + ' stopped,   0 zombie\n%Cpu(s): ' + rows.reduce((s, p) => s + p.cpu, 0).toFixed(1) + ' us,  1.1 sy,  0.0 ni\n\n');
  io.out(psTable(rows, [{ h: 'PID', get: p => p.pid, num: 1 }, { h: 'USER', get: p => p.user }, { h: 'S', get: p => p.stat[0] }, { h: '%CPU', get: p => p.cpu.toFixed(1), num: 1 }, { h: '%MEM', get: p => p.mem.toFixed(1), num: 1 }, { h: 'COMMAND', get: p => p.comm }], true));
  return 0;
};
CMDS.uptime = (a, io) => { io.out(' 10:42:07 up 3 days,  2:11,  1 user,  load average: 1.02, 0.88, 0.61\n'); return 0; };
CMDS.umask = function (args, io) {
  const sym = args[0] === '-S'; const v = args.filter(a => a !== '-S')[0];
  if (v == null) {
    if (sym) { const allow = 0o777 & ~this.umask; io.out(['u', 'g', 'o'].map((w, i) => { const b = (allow >> (6 - 3 * i)) & 7; return w + '=' + (b & 4 ? 'r' : '') + (b & 2 ? 'w' : '') + (b & 1 ? 'x' : ''); }).join(',') + '\n'); }
    else io.out(this.umask.toString(8).padStart(4, '0') + '\n');
    return 0;
  }
  if (/^[0-7]{1,4}$/.test(v)) { this.umask = parseInt(v, 8) & 0o777; return 0; }
  const allow = parseMode(v, 0o777 & ~this.umask, true);
  if (allow == null) { io.err('bash: umask: ' + v + ': invalid symbolic mode operator\n'); return 1; }
  this.umask = 0o777 & ~allow; return 0;
};

/* ---------------- text tools: sort, uniq, xargs, awk ---------------- */
CMDS.sort = function (args, io) {
  let rev = false, num = false, uniq = false, fold = false, key = null, sep = null, human = false; const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-k' || a === '--key') key = args[++i];
    else if (a.startsWith('-k')) key = a.slice(2);
    else if (a.startsWith('--key=')) key = a.slice(6);
    else if (a === '-t') sep = args[++i];
    else if (a.startsWith('-t') && a.length > 2) sep = a.slice(2);
    else if (a.startsWith('-') && a.length > 1 && !a.startsWith('--')) {
      for (const ch of a.slice(1)) { if (ch === 'r') rev = true; else if (ch === 'n') num = true; else if (ch === 'u') uniq = true; else if (ch === 'f') fold = true; else if (ch === 'h') { num = true; human = true; } else if (ch === 'g') num = true; else { io.err("sort: invalid option -- '" + ch + "'\n"); return 2; } }
    } else files.push(a);
  }
  let l = []; const ins = inputs(this, files, io, 'sort'); for (const f of ins) l = l.concat(splitLines(f.text));
  const keyOf = line => {
    if (!key) return line;
    const m = /^(\d+)(?:\.\d+)?([nr]*)(?:,(\d+))?/.exec(key) || [];
    if (m[2] && m[2].includes('n')) num = true; if (m[2] && m[2].includes('r')) rev = true;
    const f1 = +m[1], f2 = m[3] ? +m[3] : null;
    const parts = sep != null ? line.split(sep) : line.trim().split(/\s+/);
    return parts.slice(f1 - 1, f2 == null ? undefined : f2).join(sep != null ? sep : ' ');
  };
  const hv = s => { const m = /^\s*(-?[\d.]+)([KMGT]?)/i.exec(s); if (!m) return 0; return parseFloat(m[1]) * Math.pow(1024, 'KMGT'.indexOf(m[2].toUpperCase()) + 1 || 1); };
  const cmp = (a, b) => {
    const ka = keyOf(a), kb = keyOf(b);
    let r;
    if (num) { const x = human ? hv(ka) : parseFloat(ka) || 0, y = human ? hv(kb) : parseFloat(kb) || 0; r = x - y; }
    else r = fold ? cmpC(ka.toLowerCase(), kb.toLowerCase()) : cmpC(ka, kb);
    return r || cmpC(a, b);
  };
  l.sort(cmp); if (rev) l.reverse();
  if (uniq) l = l.filter((x, i) => i === 0 || (key || num ? cmp(x, l[i - 1]) !== 0 && keyOf(x) !== keyOf(l[i - 1]) : x !== l[i - 1]));
  io.out(joinLines(l)); return ins.bad ? 2 : 0;
};
CMDS.uniq = function (args, io) {
  const o = opts(args, 'cdui', 'uniq', io); if (o.bad) return 1;
  const ins = inputs(this, o.pos.slice(0, 1), io, 'uniq'); if (ins.bad) return 1;
  const l = splitLines((ins[0] || {}).text || ''); const out = [];
  const eq = (a, b) => o.flags.has('i') ? a.toLowerCase() === b.toLowerCase() : a === b;
  for (const x of l) { if (out.length && eq(out[out.length - 1][0], x)) out[out.length - 1][1]++; else out.push([x, 1]); }
  const kept = out.filter(([, c]) => (!o.flags.has('d') || c > 1) && (!o.flags.has('u') || c === 1));
  io.out(joinLines(kept.map(([x, c]) => o.flags.has('c') ? String(c).padStart(7) + ' ' + x : x))); return 0;
};
CMDS.xargs = function (args, io) {
  let n = null, repl = null, i = 0, trace = false;
  while (i < args.length && args[i].startsWith('-')) {
    const a = args[i];
    if (a === '-n') { n = +args[++i]; } else if (a.startsWith('-n')) n = +a.slice(2);
    else if (a === '-I') repl = args[++i]; else if (a.startsWith('-I')) repl = a.slice(2);
    else if (a === '-t') trace = true; else if (a === '-0' || a === '-r' || a === '--no-run-if-empty') {}
    else { io.err("xargs: invalid option -- '" + a.slice(1) + "'\n"); return 1; }
    i++;
  }
  const cmd = args.slice(i).length ? args.slice(i) : ['echo'];
  let st = 0;
  const run = argv => { if (trace) io.err(argv.join(' ') + '\n'); const r = this.exec(argv, { stdin: '', hasStdin: false, out: io.out, err: io.err }); if (r) st = 123; };
  if (repl != null) { for (const line of splitLines(io.stdin)) if (line.trim()) run(cmd.map(c => c.split(repl).join(line.trim()))); return st; }
  const items = []; const re = /"([^"]*)"|'([^']*)'|(\S+)/g; let m;
  while ((m = re.exec(io.stdin))) items.push(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]);
  if (!items.length) return 0;
  if (n) for (let k = 0; k < items.length; k += n) run(cmd.concat(items.slice(k, k + n)));
  else run(cmd.concat(items));
  return st;
};

// awk: a small interpreter covering what exams use — fields, NR/NF/FS/OFS, patterns,
// BEGIN/END, print/printf, variables, arrays, += ++, if/else, for (k in arr), length/toupper/tolower/substr/split
function awkLex(src) {
  const t = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '\\' && src[i + 1] === '\n') { i += 2; continue; }
    if (c === '#') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '\n' || c === ';') { t.push({ t: ';' }); i++; continue; }
    if (c === '"') { let s = ''; i++; while (i < src.length && src[i] !== '"') { if (src[i] === '\\') { const n = src[++i]; s += n === 'n' ? '\n' : n === 't' ? '\t' : n; i++; } else s += src[i++]; } i++; t.push({ t: 'str', v: s }); continue; }
    if (c === '/' && (() => { const p = t[t.length - 1]; return !p || ['op', '(', ',', ';', '{', '}', '!', '&&', '||', '~', '!~'].includes(p.t) || (p.t === 'op' ); })()) {
      let s = ''; i++; while (i < src.length && src[i] !== '/') { if (src[i] === '\\') { s += src[i] + src[i + 1]; i += 2; } else s += src[i++]; } i++; t.push({ t: 're', v: s }); continue;
    }
    if (/[0-9.]/.test(c) && /[0-9]/.test(src[i] === '.' ? src[i + 1] || '' : c)) { let s = ''; while (i < src.length && /[0-9.eE]/.test(src[i])) s += src[i++]; t.push({ t: 'num', v: parseFloat(s) }); continue; }
    if (/[A-Za-z_]/.test(c)) { let s = ''; while (i < src.length && /[A-Za-z_0-9]/.test(src[i])) s += src[i++]; t.push({ t: ['BEGIN', 'END', 'print', 'printf', 'if', 'else', 'for', 'in', 'while', 'next', 'delete', 'exit'].includes(s) ? s : 'name', v: s }); continue; }
    const three = src.slice(i, i + 3), two = src.slice(i, i + 2);
    if (['**='].includes(three)) { t.push({ t: 'op', v: three }); i += 3; continue; }
    if (['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '!~', '>>'].includes(two)) { t.push({ t: ['&&', '||', '!~'].includes(two) ? two : 'op', v: two }); i += 2; continue; }
    if ('{}(),[]'.includes(c)) { t.push({ t: c }); i++; continue; }
    if (c === '!' ) { t.push({ t: '!' }); i++; continue; }
    if (c === '~') { t.push({ t: '~' }); i++; continue; }
    if (c === '$') { t.push({ t: '$' }); i++; continue; }
    if ('+-*/%<>=?:'.includes(c)) { t.push({ t: 'op', v: c }); i++; continue; }
    throw new Error("syntax error at '" + c + "'");
  }
  return t;
}
function awkParse(src) {
  const T = awkLex(src); let p = 0;
  const peek = (o = 0) => T[p + o] || { t: 'eof' };
  const eat = (t, v) => { const x = peek(); if (x.t !== t || (v != null && x.v !== v)) throw new Error('syntax error near ' + (x.v != null ? x.v : x.t)); p++; return x; };
  const skipSemi = () => { while (peek().t === ';') p++; };
  // expressions (precedence climbing)
  function primary() {
    const x = peek();
    if (x.t === 'num') { p++; return { k: 'num', v: x.v }; }
    if (x.t === 'str') { p++; return { k: 'str', v: x.v }; }
    if (x.t === 're') { p++; return { k: 're', v: x.v }; }
    if (x.t === '$') { p++; return { k: 'field', e: unaryHigh() }; }
    if (x.t === '(') { p++; const e = expr(); eat(')'); return e; }
    if (x.t === '!') { p++; return { k: 'not', e: unary() }; }
    if (x.t === 'op' && x.v === '-') { p++; return { k: 'neg', e: unary() }; }
    if (x.t === 'op' && (x.v === '++' || x.v === '--')) { p++; const l = primary(); return { k: 'preinc', l, d: x.v === '++' ? 1 : -1 }; }
    if (x.t === 'name') {
      p++;
      if (peek().t === '(' ) { p++; const a = []; if (peek().t !== ')') { a.push(expr()); while (peek().t === ',') { p++; a.push(expr()); } } eat(')'); return { k: 'call', n: x.v, a }; }
      if (peek().t === '[') { p++; const i = expr(); eat(']'); return { k: 'idx', n: x.v, i }; }
      if (x.v === 'length') return { k: 'call', n: 'length', a: [] };
      return { k: 'var', n: x.v };
    }
    throw new Error('syntax error near ' + (x.v != null ? x.v : x.t));
  }
  function unaryHigh() { const x = peek(); if (x.t === 'num' || x.t === 'name' || x.t === '(') return primary(); return primary(); }
  function postfix() { let e = primary(); const x = peek(); if (x.t === 'op' && (x.v === '++' || x.v === '--') && (e.k === 'var' || e.k === 'idx' || e.k === 'field')) { p++; e = { k: 'postinc', l: e, d: x.v === '++' ? 1 : -1 }; } return e; }
  function unary() { return postfix(); }
  const BIN = [['||'], ['&&'], ['in'], ['~', '!~'], ['<', '<=', '>', '>=', '!=', '=='], ['concat'], ['+', '-'], ['*', '/', '%']];
  function level(i) {
    if (i === BIN.length) return unary();
    if (BIN[i][0] === 'concat') {
      let l = level(i + 1);
      while (true) { const x = peek(); if (['num', 'str', '$', 'name', '('].includes(x.t) || (x.t === '!' && false) || (x.t === 'op' && (x.v === '-' ) && false)) l = { k: 'cat', l, r: level(i + 1) }; else break; }
      return l;
    }
    let l = level(i + 1);
    while (true) {
      const x = peek(); const v = x.t === 'op' ? x.v : x.t;
      if (!BIN[i].includes(v)) break;
      if (v === '>' && inPrint) break;
      p++;
      if (v === 'in') { const n = eat('name').v; l = { k: 'in', key: l, n }; continue; }
      l = { k: 'bin', o: v, l, r: level(i + 1) };
    }
    return l;
  }
  let inPrint = false;
  function ternary() { const c = level(0); if (peek().t === 'op' && peek().v === '?') { p++; const a = ternary(); eat('op', ':'); const b = ternary(); return { k: 'tern', c, a, b }; } return c; }
  function expr() {
    const save = p; const l = ternary();
    const x = peek();
    if (x.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(x.v) && (l.k === 'var' || l.k === 'idx' || l.k === 'field')) { p++; return { k: 'assign', o: x.v, l, r: expr() }; }
    return l;
  }
  function block() { eat('{'); const s = []; skipSemi(); while (peek().t !== '}') { s.push(stmt()); skipSemi(); } eat('}'); return s; }
  function simpleOrBlock() { skipSemi(); return peek().t === '{' ? block() : [stmt()]; }
  function stmt() {
    const x = peek();
    if (x.t === '{') return { k: 'block', s: block() };
    if (x.t === 'print' || x.t === 'printf') {
      p++; inPrint = true; const a = [];
      let paren = false;
      if (peek().t === '(' ) { const save = p; try { p++; const tmp = [expr()]; while (peek().t === ',') { p++; tmp.push(expr()); } eat(')'); if ([';', '}', 'eof'].includes(peek().t) || (peek().t === 'op' && peek().v === '>')) { a.push(...tmp); paren = true; } else { p = save; } } catch (e) { p = save; } }
      if (!paren && ![';', '}', 'eof'].includes(peek().t) && !(peek().t === 'op' && (peek().v === '>' || peek().v === '>>'))) { a.push(expr()); while (peek().t === ',') { p++; a.push(expr()); } }
      inPrint = false;
      let redir = null;
      if (peek().t === 'op' && (peek().v === '>' || peek().v === '>>')) { const op = eat('op').v; redir = { op, e: primary() }; }
      return { k: x.t, a, redir };
    }
    if (x.t === 'if') { p++; eat('('); const c = expr(); eat(')'); const a = simpleOrBlock(); let b = null; const save = p; skipSemi(); if (peek().t === 'else') { p++; b = simpleOrBlock(); } else p = save; return { k: 'if', c, a, b }; }
    if (x.t === 'while') { p++; eat('('); const c = expr(); eat(')'); return { k: 'while', c, a: simpleOrBlock() }; }
    if (x.t === 'for') {
      p++; eat('(');
      if (peek().t === 'name' && peek(1).t === 'in') { const v = eat('name').v; eat('in'); const n = eat('name').v; eat(')'); return { k: 'forin', v, n, a: simpleOrBlock() }; }
      const init = peek().t === ';' ? null : expr(); eat(';'); const c = peek().t === ';' ? null : expr(); eat(';'); const step = peek().t === ')' ? null : expr(); eat(')');
      return { k: 'for', init, c, step, a: simpleOrBlock() };
    }
    if (x.t === 'next') { p++; return { k: 'next' }; }
    if (x.t === 'exit') { p++; return { k: 'exit' }; }
    if (x.t === 'delete') { p++; const n = eat('name').v; let i = null; if (peek().t === '[') { p++; i = expr(); eat(']'); } return { k: 'delete', n, i }; }
    return { k: 'expr', e: expr() };
  }
  const rules = [];
  skipSemi();
  while (peek().t !== 'eof') {
    let pat = null, kind = 'main';
    if (peek().t === 'BEGIN') { p++; kind = 'begin'; }
    else if (peek().t === 'END') { p++; kind = 'end'; }
    else if (peek().t !== '{') { pat = expr(); if (peek().t === ',') { p++; pat = { k: 'range', a: pat, b: expr() }; } }
    const body = peek().t === '{' ? block() : null;
    rules.push({ kind, pat, body });
    skipSemi();
  }
  return rules;
}
CMDS.awk = function (args, io) {
  let fs = null; const assigns = []; let i = 0;
  while (i < args.length && args[i].startsWith('-') && args[i] !== '-') {
    const a = args[i];
    if (a === '-F') fs = args[++i]; else if (a.startsWith('-F')) fs = a.slice(2);
    else if (a === '-v') assigns.push(args[++i]); else if (a.startsWith('-v')) assigns.push(a.slice(2));
    else { io.err('awk: unknown option ' + a + '\n'); return 2; }
    i++;
  }
  const prog = args[i++]; if (prog == null) { io.err("usage: awk [-F fs][-v var=value] 'prog' [file ...]\n"); return 2; }
  let rules; try { rules = awkParse(prog); } catch (e) { io.err('awk: ' + e.message + '\n awk: ' + prog.split('\n')[0] + '\n'); return 2; }
  const files = args.slice(i);
  const V = { NR: 0, NF: 0, FS: fs == null ? ' ' : (fs === '\\t' || fs === 't' && false ? '\t' : fs), OFS: ' ', ORS: '\n', FILENAME: '' };
  const A = {};
  for (const a of assigns) { const e = a.indexOf('='); V[a.slice(0, e)] = a.slice(e + 1); }
  let fields = [], rec = '';
  const out = [];
  const files2 = {};
  const split = (s, sep) => sep === ' ' ? s.trim().split(/[ \t]+/).filter(x => x !== '') : sep.length === 1 && sep !== '\\' ? s.split(sep) : s.split(new RegExp(sep));
  const setRec = s => { rec = s; fields = s === '' ? [] : split(s, V.FS); V.NF = fields.length; };
  const num = v => { if (typeof v === 'number') return v; const m = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(String(v == null ? '' : v)); return m ? parseFloat(m[0]) : 0; };
  const str = v => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toPrecision(6))) : v == null ? '' : String(v);
  const isNumStr = v => typeof v === 'number' || (typeof v === 'string' && /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v));
  const getField = n => n === 0 ? rec : (fields[n - 1] != null ? fields[n - 1] : '');
  const setField = (n, v) => { if (n === 0) setRec(str(v)); else { while (fields.length < n) fields.push(''); fields[n - 1] = str(v); V.NF = fields.length; rec = fields.join(V.OFS); } };
  const lget = l => l.k === 'var' ? V[l.n] : l.k === 'idx' ? (A[l.n] || {})[str(ev(l.i))] : getField(num(ev(l.e)));
  const lset = (l, v) => { if (l.k === 'var') { V[l.n] = v; if (l.n === 'NF') { fields.length = num(v); rec = fields.join(V.OFS); } } else if (l.k === 'idx') { (A[l.n] = A[l.n] || {})[str(ev(l.i))] = v; } else setField(num(ev(l.e)), v); return v; };
  const reOf = e => e.k === 're' ? new RegExp(e.v) : new RegExp(str(ev(e)));
  function ev(e) {
    switch (e.k) {
      case 'num': return e.v; case 'str': return e.v;
      case 're': return new RegExp(e.v).test(rec) ? 1 : 0;
      case 'field': return getField(num(ev(e.e)));
      case 'var': return V[e.n] != null ? V[e.n] : '';
      case 'idx': { const a = A[e.n] = A[e.n] || {}; const k = str(ev(e.i)); return a[k] != null ? a[k] : ''; }
      case 'in': return A[e.n] && Object.prototype.hasOwnProperty.call(A[e.n], str(ev(e.key))) ? 1 : 0;
      case 'not': return truthy(ev(e.e)) ? 0 : 1;
      case 'neg': return -num(ev(e.e));
      case 'cat': return str(ev(e.l)) + str(ev(e.r));
      case 'tern': return truthy(ev(e.c)) ? ev(e.a) : ev(e.b);
      case 'assign': { let v = ev(e.r); if (e.o !== '=') { const cur = num(lget(e.l)); v = num(v); v = e.o === '+=' ? cur + v : e.o === '-=' ? cur - v : e.o === '*=' ? cur * v : e.o === '/=' ? cur / v : cur % v; } return lset(e.l, v); }
      case 'postinc': { const cur = num(lget(e.l)); lset(e.l, cur + e.d); return cur; }
      case 'preinc': { const cur = num(lget(e.l)) + e.d; lset(e.l, cur); return cur; }
      case 'bin': {
        const o = e.o;
        if (o === '&&') return truthy(ev(e.l)) && truthy(ev(e.r)) ? 1 : 0;
        if (o === '||') return truthy(ev(e.l)) || truthy(ev(e.r)) ? 1 : 0;
        if (o === '~' || o === '!~') { const m = reOf(e.r).test(str(ev(e.l))); return (o === '~') === m ? 1 : 0; }
        const a = ev(e.l), b = ev(e.r);
        if (['<', '<=', '>', '>=', '==', '!='].includes(o)) {
          const both = isNumStr(a) && isNumStr(b);
          const x = both ? num(a) : str(a), y = both ? num(b) : str(b);
          const r = x < y ? -1 : x > y ? 1 : 0;
          return ({ '<': r < 0, '<=': r <= 0, '>': r > 0, '>=': r >= 0, '==': r === 0, '!=': r !== 0 })[o] ? 1 : 0;
        }
        const x = num(a), y = num(b);
        return o === '+' ? x + y : o === '-' ? x - y : o === '*' ? x * y : o === '/' ? x / y : x % y;
      }
      case 'call': {
        const a = e.a.map(ev);
        switch (e.n) {
          case 'length': return e.a.length ? (e.a[0].k === 'var' && A[e.a[0].n] ? Object.keys(A[e.a[0].n]).length : str(a[0]).length) : rec.length;
          case 'toupper': return str(a[0]).toUpperCase(); case 'tolower': return str(a[0]).toLowerCase();
          case 'substr': { const s = str(a[0]); const st = Math.max(1, Math.round(num(a[1]))); return a.length > 2 ? s.substr(st - 1, Math.max(0, Math.round(num(a[2])) - (st - Math.round(num(a[1]))))) : s.slice(st - 1); }
          case 'index': return str(a[0]).indexOf(str(a[1])) + 1;
          case 'int': return Math.trunc(num(a[0]));
          case 'split': { const parts = split(str(a[0]), a.length > 2 ? str(a[2]) : V.FS); const n = e.a[1].n; A[n] = {}; parts.forEach((x, k) => A[n][k + 1] = x); return parts.length; }
          case 'sub': case 'gsub': { const re = e.a[0].k === 're' ? new RegExp(e.a[0].v, e.n === 'gsub' ? 'g' : '') : new RegExp(str(a[0]), e.n === 'gsub' ? 'g' : ''); const target = e.a[2] || { k: 'field', e: { k: 'num', v: 0 } }; const before = str(lget(target)); let cnt = 0; const after = before.replace(re, () => { cnt++; return str(a[1]); }); lset(target, after); return cnt; }
          case 'sprintf': return sprintf(a);
          default: throw new Error('function ' + e.n + ' never defined');
        }
      }
    }
    throw new Error('bad expression');
  }
  const truthy = v => typeof v === 'number' ? v !== 0 : v !== '' && v != null && !(isNumStr(v) && num(v) === 0 && /^\s*[-+]?0*\.?0*\s*$/.test(v));
  function sprintf(a) {
    const fmt = str(a[0]); let k = 1;
    return fmt.replace(/%([-+ 0#]*)(\d*)(?:\.(\d+))?([sdifcxo%])/g, (m, fl, w, pr, c) => {
      if (c === '%') return '%';
      const v = a[k++]; let s;
      if (c === 'd' || c === 'i') s = String(Math.trunc(num(v)));
      else if (c === 'f') s = num(v).toFixed(pr != null ? +pr : 6);
      else if (c === 'c') s = typeof v === 'number' ? String.fromCharCode(v) : str(v)[0] || '';
      else if (c === 'x') s = Math.trunc(num(v)).toString(16); else if (c === 'o') s = Math.trunc(num(v)).toString(8);
      else { s = str(v); if (pr != null) s = s.slice(0, +pr); }
      if (w) s = fl.includes('-') ? s.padEnd(+w) : s.padStart(+w, fl.includes('0') && c !== 's' ? '0' : ' ');
      return s;
    }).replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  }
  const NEXT = {}, EXIT = {};
  const write = (s, redir) => { if (!redir) { out.push(s); return; } const name = str(ev(redir.e)); if (!(name in files2)) { files2[name] = { append: redir.op === '>>', text: '' }; } files2[name].text += s; };
  function exec(list) {
    for (const s of list) {
      switch (s.k) {
        case 'block': exec(s.s); break;
        case 'print': write((s.a.length ? s.a.map(x => str(ev(x))).join(str(V.OFS)) : rec) + str(V.ORS), s.redir); break;
        case 'printf': write(sprintf(s.a.map(ev)), s.redir); break;
        case 'if': if (truthy(ev(s.c))) exec(s.a); else if (s.b) exec(s.b); break;
        case 'while': { let g = 0; while (truthy(ev(s.c)) && g++ < 100000) exec(s.a); break; }
        case 'for': { let g = 0; if (s.init) ev(s.init); while ((!s.c || truthy(ev(s.c))) && g++ < 100000) { exec(s.a); if (s.step) ev(s.step); } break; }
        case 'forin': { for (const key of Object.keys(A[s.n] || {})) { V[s.v] = key; exec(s.a); } break; }
        case 'next': throw NEXT;
        case 'exit': throw EXIT;
        case 'delete': if (s.i) { if (A[s.n]) delete A[s.n][str(ev(s.i))]; } else A[s.n] = {}; break;
        case 'expr': ev(s.e); break;
      }
    }
  }
  const ranges = new Map();
  let st = 0;
  try {
    for (const r of rules) if (r.kind === 'begin') exec(r.body || []);
    const ins = rules.some(r => r.kind === 'main' || r.kind === 'end') ? inputs(this, files, io, 'awk') : [];
    if (ins.bad) st = 2;
    outer: for (const f of ins) {
      V.FILENAME = f.name === '(standard input)' ? '' : f.name;
      for (const line of splitLines(f.text)) {
        V.NR++; setRec(line);
        try {
          for (const r of rules) {
            if (r.kind !== 'main') continue;
            let m;
            if (!r.pat) m = true;
            else if (r.pat.k === 'range') { const on = ranges.get(r); if (on) { m = true; if (truthy(ev(r.pat.b))) ranges.set(r, false); } else if (truthy(ev(r.pat.a))) { m = true; if (!truthy(ev(r.pat.b))) ranges.set(r, true); } else m = false; }
            else m = truthy(ev(r.pat));
            if (m) { if (r.body) exec(r.body); else out.push(rec + str(V.ORS)); }
          }
        } catch (e) { if (e === NEXT) continue; if (e === EXIT) break outer; throw e; }
      }
    }
    for (const r of rules) if (r.kind === 'end') { try { exec(r.body || []); } catch (e) { if (e !== EXIT) throw e; } }
  } catch (e) { if (e !== EXIT) { io.err('awk: ' + e.message + '\n'); st = 2; } }
  io.out(out.join(''));
  for (const [name, f] of Object.entries(files2)) { const o = this.openWrite(name, f.append); if (o.err) io.err('awk: can\'t redirect to ' + name + '\n'); else if (!o.nul) o.node.content += f.text; }
  return st;
};


/* ---------------- encodings, archives, file, man ---------------- */
// Archives are stored as text with a real-looking magic header followed by JSON, so cp/mv keep working.
const TAR_MAGIC = 'ustar\u0000', GZ_MAGIC = '\u001f\u008b\u0008', ZIP_MAGIC = 'PK\u0003\u0004';
function b64enc(s) { const bytes = new TextEncoder().encode(s); let bin = ''; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin); }
function b64dec(s) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder('utf-8', { fatal: false }).decode(u); }
// entries: [{ p: 'dir/' | 'dir/file', m: mode, c: content }]
function makeTar(entries) { return TAR_MAGIC + JSON.stringify(entries.map(e => Object.assign({ m: e.p.endsWith('/') ? 0o755 : 0o644 }, e))); }
function makeGz(name, content) { return GZ_MAGIC + JSON.stringify({ n: name, c: content }); }
function makeZip(entries) { return ZIP_MAGIC + JSON.stringify(entries.map(e => Object.assign({ m: e.p.endsWith('/') ? 0o755 : 0o644 }, e))); }
function readArchive(content, kind) {
  const magic = kind === 'tar' ? TAR_MAGIC : kind === 'gz' ? GZ_MAGIC : ZIP_MAGIC;
  if (typeof content !== 'string' || !content.startsWith(magic)) return null;
  try { return JSON.parse(content.slice(magic.length)); } catch (e) { return null; }
}
function fileType(n, name) {
  if (n.type === 'dir') return 'directory';
  const c = n.content;
  if (c === '') return 'empty';
  if (c.startsWith(TAR_MAGIC)) return 'POSIX tar archive (GNU)';
  if (c.startsWith(GZ_MAGIC)) { const g = readArchive(c, 'gz'); return 'gzip compressed data, was "' + (g ? g.n : name) + '", last modified: Sun Dec  6 22:14:09 2026, from Unix, original size modulo 2^32 ' + (g ? g.c.length : 0); }
  if (c.startsWith(ZIP_MAGIC)) return 'Zip archive data, at least v2.0 to extract, compression method=deflate';
  if (c.startsWith('\u0089PNG') || c.startsWith('PNG-DATA')) return 'PNG image data, 640 x 480, 8-bit/color RGBA, non-interlaced';
  if (c.startsWith('JPEG')) return 'JPEG image data, JFIF standard 1.01';
  if (/^#!\s*\/(usr\/)?bin\/(env )?bash/.test(c)) return 'Bourne-Again shell script, ASCII text executable';
  if (/^#!\s*\/(usr\/)?bin\/(env )?sh/.test(c)) return 'POSIX shell script, ASCII text executable';
  if (/^#!\s*\/usr\/bin\/(env )?python/.test(c)) return 'Python script, ASCII text executable';
  const ascii = /^[\x09\x0a\x0d\x20-\x7e]*$/.test(c);
  const lines = c.endsWith('\n') ? '' : ', with no line terminators';
  if (ascii) return (/^\s*[\[{]/.test(c) && /[\]}]\s*$/.test(c) ? 'JSON text data' : 'ASCII text') + lines;
  if (/^[\x00-\x08\x0e-\x1f]/.test(c)) return 'data';
  return 'Unicode text, UTF-8 text' + lines;
}
CMDS.file = function (args, io) {
  let brief = false, mime = false; const files = [];
  for (const a of args) { if (a === '-b' || a === '--brief') brief = true; else if (a === '-i' || a === '--mime') mime = true; else if (a.startsWith('-') && a !== '-') { io.err("file: invalid option -- '" + a.slice(1) + "'\n"); return 1; } else files.push(a); }
  if (!files.length) { io.err('Usage: file [-bi] file ...\n'); return 1; }
  const w = Math.max(...files.map(f => f.length)) + 1;
  for (const f of files) {
    const r = this.fs.resolve(f, this.cwd);
    let t;
    if (r.err) t = "cannot open `" + f + "' (" + r.err + ')';
    else if (!r.node) t = "cannot open `" + f + "' (No such file or directory)";
    else if (r.node.type === 'file' && !can(r.node, 'r')) t = 'regular file, no read permission';
    else t = fileType(r.node, r.name);
    if (mime) t = /tar/.test(t) ? 'application/x-tar; charset=binary' : /gzip/.test(t) ? 'application/gzip; charset=binary' : /Zip/.test(t) ? 'application/zip; charset=binary' : t === 'directory' ? 'inode/directory; charset=binary' : /PNG/.test(t) ? 'image/png; charset=binary' : 'text/plain; charset=us-ascii';
    io.out(brief ? t + '\n' : (f + ':').padEnd(w) + ' ' + t + '\n');
  }
  return 0;
};
CMDS.base64 = function (args, io) {
  let dec = false, wrap = 76, ignore = false; const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-d' || a === '--decode' || a === '-D') dec = true;
    else if (a === '-w') wrap = +args[++i]; else if (a.startsWith('--wrap=')) wrap = +a.slice(7); else if (/^-w\d+$/.test(a)) wrap = +a.slice(2);
    else if (a === '-i' || a === '--ignore-garbage') ignore = true;
    else if (a.startsWith('-') && a !== '-') { io.err("base64: invalid option -- '" + a.replace(/^-+/, '') + "'\nTry 'base64 --help' for more information.\n"); return 1; }
    else files.push(a);
  }
  if (files.length > 1) { io.err("base64: extra operand '" + files[1] + "'\n"); return 1; }
  const text = files.length ? this.readFile(files[0], io, 'base64') : io.stdin;
  if (text == null) return 1;
  if (dec) {
    let s = text.replace(/\s+/g, '');
    if (ignore) s = s.replace(/[^A-Za-z0-9+/=]/g, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4 === 1) { io.err('base64: invalid input\n'); return 1; }
    try { io.out(b64dec(s.length % 4 ? s + '='.repeat(4 - s.length % 4) : s)); } catch (e) { io.err('base64: invalid input\n'); return 1; }
    return 0;
  }
  const e = b64enc(text);
  io.out((wrap > 0 ? e.match(new RegExp('.{1,' + wrap + '}', 'g')) || [''] : [e]).join('\n') + '\n');
  return 0;
};
// write extracted entries below a directory, creating folders as needed (permission-checked)
function extractEntries(sh, destAbs, entries, io, cmd, verbose, label) {
  for (const e of entries) {
    const rel = e.p.replace(/\/+$/, ''); if (!rel) continue;
    const parts = rel.split('/'); let d = sh.fs.get(destAbs, '/'); let path = destAbs;
    for (let i = 0; i < parts.length; i++) {
      const last = i === parts.length - 1; const nm = parts[i]; path += '/' + nm;
      let c = d.children.get(nm);
      if (last && !e.p.endsWith('/')) {
        if (!can(d, 'w')) { io.err(cmd + ': ' + rel + ': Cannot open: Permission denied\n'); return false; }
        if (c && c.type === 'dir') { io.err(cmd + ': ' + rel + ': Cannot open: Is a directory\n'); return false; }
        if (c && !can(c, 'w')) { io.err(cmd + ': ' + rel + ': Cannot open: Permission denied\n'); return false; }
        const f = new Node('file', e.m); f.content = e.c || ''; f.mtime = tick(); d.children.set(nm, f);
      } else {
        if (!c) { if (!can(d, 'w')) { io.err(cmd + ': ' + rel + ': Cannot mkdir: Permission denied\n'); return false; } c = new Node('dir', last ? e.m : 0o755); d.children.set(nm, c); }
        else if (c.type !== 'dir') { io.err(cmd + ': ' + rel + ': Cannot mkdir: Not a directory\n'); return false; }
        d = c;
      }
    }
    if (verbose) io.out((label ? label(e) : e.p) + '\n');
  }
  return true;
}
// collect paths into entries (for tar -c / zip -r)
function collectEntries(sh, paths, io, cmd, recursive) {
  const out = [];
  const walk = (node, p) => {
    if (node.type === 'dir') { out.push({ p: p + '/', m: node.mode }); if (recursive) for (const [k, c] of [...node.children].sort((a, b) => cmpC(a[0], b[0]))) walk(c, p + '/' + k); }
    else { if (!can(node, 'r')) { io.err(cmd + ': ' + p + ': Cannot open: Permission denied\n'); return; } out.push({ p, m: node.mode, c: node.content }); }
  };
  for (const p of paths) {
    const r = sh.fs.resolve(p, sh.cwd);
    if (r.err || !r.node) { io.err(cmd + ': ' + p + ': Cannot stat: No such file or directory\n'); out.bad = true; continue; }
    walk(r.node, p.replace(/\/+$/, '').replace(/^\.\//, ''));
  }
  return out;
}
CMDS.tar = function (args, io) {
  let mode = null, gz = false, verbose = false, file = null, dir = null; const paths = [];
  const take = (flags, i) => {
    let consumed = 0;
    for (const ch of flags) {
      if ('cxt'.includes(ch)) { if (mode && mode !== ch) { io.err("tar: You may not specify more than one '-Acdtrux', '--delete' or  '--test-label' option\n"); return -1; } mode = ch; }
      else if (ch === 'z') gz = true; else if (ch === 'v') verbose = true;
      else if (ch === 'f') { file = args[i + 1 + consumed]; consumed++; }
      else if (ch === 'C') { dir = args[i + 1 + consumed]; consumed++; }
      else if (ch === 'p' || ch === 'o') {}
      else { io.err("tar: invalid option -- '" + ch + "'\nTry 'tar --help' or 'tar --usage' for more information.\n"); return -1; }
    }
    return consumed;
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (k === 'extract' || k === 'get') mode = 'x'; else if (k === 'create') mode = 'c'; else if (k === 'list') mode = 't';
      else if (k === 'gzip' || k === 'gunzip') gz = true; else if (k === 'verbose') verbose = true;
      else if (k === 'file') file = v != null ? v : args[++i]; else if (k === 'directory') dir = v != null ? v : args[++i];
      else { io.err("tar: unrecognized option '" + a + "'\n"); return 2; }
      continue;
    }
    if (a.startsWith('-') || (i === 0 && /^[cxtzvfC]+$/.test(a))) { const n = take(a.replace(/^-/, ''), i); if (n < 0) return 2; i += n; continue; }
    paths.push(a);
  }
  if (!mode) { io.err("tar: You must specify one of the '-Acdtrux', '--delete' or '--test-label' options\nTry 'tar --help' or 'tar --usage' for more information.\n"); return 2; }
  if (!file) { io.err('tar: Refusing to read archive contents from terminal (missing -f option?)\ntar: Error is not recoverable: exiting now\n'); return 2; }
  if (mode === 'c') {
    if (!paths.length) { io.err('tar: Cowardly refusing to create an empty archive\n'); return 2; }
    const entries = collectEntries(this, paths, io, 'tar', true);
    if (verbose) for (const e of entries) io.out(e.p + '\n');
    let data = makeTar(entries); if (gz) data = makeGz(file.replace(/\.(tgz|gz)$/, '.tar').split('/').pop(), data);
    const o = this.openWrite(file, false);
    if (o.err) { io.err('tar: ' + file + ': Cannot open: ' + o.err + '\n'); return 2; }
    o.node.content = data; o.node.mtime = tick();
    return entries.bad ? 2 : 0;
  }
  const raw = this.readFile(file, { err: s => io.err(s.replace(/^tar: /, 'tar: ').replace(': No such file', ': Cannot open: No such file')) }, 'tar');
  if (raw == null) { io.err('tar: Error is not recoverable: exiting now\n'); return 2; }
  let content = raw;
  if (content.startsWith(GZ_MAGIC)) { const g = readArchive(content, 'gz'); content = g ? g.c : ''; }
  else if (gz) { io.err('\ngzip: stdin: not in gzip format\ntar: Child returned status 1\ntar: Error is not recoverable: exiting now\n'); return 2; }
  const entries = readArchive(content, 'tar');
  if (!entries) { io.err('tar: This does not look like a tar archive\ntar: Exiting with failure status due to previous errors\n'); return 2; }
  const want = paths.length ? entries.filter(e => paths.some(p => e.p === p || e.p.replace(/\/$/, '') === p.replace(/\/$/, '') || e.p.startsWith(p.replace(/\/?$/, '/')))) : entries;
  if (mode === 't') {
    for (const e of want) io.out(verbose ? (e.p.endsWith('/') ? 'd' : '-') + modeStr({ type: 'file', mode: e.m }).slice(1) + ' student/student ' + String((e.c || '').length).padStart(6) + ' 2026-12-06 22:14 ' + e.p + '\n' : e.p + '\n');
    return 0;
  }
  const target = dir || '.';
  const r = this.fs.resolve(target, this.cwd);
  if (r.err || !r.node || r.node.type !== 'dir') { io.err('tar: ' + target + ': Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now\n'); return 2; }
  return extractEntries(this, r.abs || '/', want, io, 'tar', verbose) ? 0 : 2;
};
CMDS.gzip = CMDS.gunzip = CMDS.zcat = function (args, io, name) {
  let dec = name !== 'gzip', keep = false, toOut = name === 'zcat', list = false; const files = [];
  for (const a of args) {
    if (/^-[dckvlf]+$/.test(a)) { if (a.includes('d')) dec = true; if (a.includes('c')) toOut = true; if (a.includes('k')) keep = true; if (a.includes('l')) list = true; }
    else if (a === '--decompress') dec = true; else if (a === '--stdout') toOut = true; else if (a === '--keep') keep = true;
    else if (a.startsWith('-')) { io.err(name + ": invalid option -- '" + a.replace(/^-+/, '') + "'\n"); return 1; }
    else files.push(a);
  }
  if (!files.length) {
    if (dec) { const g = readArchive(io.stdin, 'gz'); if (!g) { io.err(name + ': stdin: not in gzip format\n'); return 1; } io.out(g.c); return 0; }
    io.out(makeGz('', io.stdin)); return 0;
  }
  let st = 0;
  for (const f of files) {
    const r = this.fs.resolve(f, this.cwd);
    if (r.err || !r.node) { io.err(name + ': ' + f + ': No such file or directory\n'); st = 1; continue; }
    if (r.node.type === 'dir') { io.err(name + ': ' + f + ' is a directory -- ignored\n'); st = 1; continue; }
    if (!can(r.node, 'r')) { io.err(name + ': ' + f + ': Permission denied\n'); st = 1; continue; }
    if (dec) {
      if (!toOut && !/\.(gz|tgz|z)$/i.test(f)) { io.err(name + ': ' + f + ': unknown suffix -- ignored\n'); st = 1; continue; }
      const g = readArchive(r.node.content, 'gz'); if (!g) { io.err(name + ': ' + f + ': not in gzip format\n'); st = 1; continue; }
      if (list) { io.out('         compressed        uncompressed  ratio uncompressed_name\n' + String(r.node.content.length).padStart(19) + String(g.c.length).padStart(20) + '  42.0% ' + f.replace(/\.gz$/, '') + '\n'); continue; }
      if (toOut) { io.out(g.c); continue; }
      const outName = f.replace(/\.tgz$/i, '.tar').replace(/\.(gz|z)$/i, '');
      const o = this.openWrite(outName, false); if (o.err) { io.err(name + ': ' + outName + ': ' + o.err + '\n'); st = 1; continue; }
      o.node.content = g.c; o.node.mode = r.node.mode;
    } else {
      if (/\.gz$/.test(f)) { io.err('gzip: ' + f + ' already has .gz suffix -- unchanged\n'); st = 1; continue; }
      const data = makeGz(f.split('/').pop(), r.node.content);
      if (toOut) { io.out(data); continue; }
      const o = this.openWrite(f + '.gz', false); if (o.err) { io.err('gzip: ' + f + '.gz: ' + o.err + '\n'); st = 1; continue; }
      o.node.content = data; o.node.mode = r.node.mode;
    }
    if (!keep && !toOut) { if (!can(r.parent, 'w')) { io.err(name + ': ' + f + ': Permission denied\n'); st = 1; continue; } r.parent.children.delete(r.name); }
  }
  return st;
};
CMDS.unzip = function (args, io) {
  let dir = null, list = false, quiet = false, over = false; const pos = [];
  for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-d') dir = args[++i]; else if (a === '-l') list = true; else if (a === '-q') quiet = true; else if (a === '-o') over = true; else if (a.startsWith('-')) { io.err('unzip:  invalid option ' + a + '\n'); return 10; } else pos.push(a); }
  const f = pos[0]; if (!f) { io.err('UnZip 6.00 of 20 April 2009. Usage: unzip [-l] file[.zip] [-d exdir]\n'); return 0; }
  const r = this.fs.resolve(f, this.cwd);
  if (r.err || !r.node || r.node.type !== 'file') { io.err('unzip:  cannot find or open ' + f + ', ' + f + '.zip or ' + f + '.ZIP.\n'); return 9; }
  const entries = readArchive(r.node.content, 'zip');
  if (!entries) { io.err('Archive:  ' + f + '\n  End-of-central-directory signature not found.  Either this file is not\n  a zipfile, or it constitutes one disk of a multi-part archive.\nunzip:  cannot find zipfile directory in one of ' + f + ' or\n        ' + f + '.zip, and cannot find ' + f + '.ZIP, period.\n'); return 9; }
  if (list) {
    io.out('Archive:  ' + f + '\n  Length      Date    Time    Name\n---------  ---------- -----   ----\n');
    let tot = 0; for (const e of entries) { const n = (e.c || '').length; tot += n; io.out(String(n).padStart(9) + '  2026-12-06 22:14   ' + e.p + '\n'); }
    io.out('---------                     -------\n' + String(tot).padStart(9) + '                     ' + entries.length + ' files\n'); return 0;
  }
  const target = dir || '.';
  if (dir) { const d = this.fs.resolve(dir, this.cwd); if (!d.node && !d.err && d.parent && can(d.parent, 'w')) { d.parent.children.set(d.name, new Node('dir', 0o777 & ~this.umask)); } }
  const t = this.fs.resolve(target, this.cwd);
  if (t.err || !t.node || t.node.type !== 'dir') { io.err('checkdir:  cannot create extraction directory: ' + target + '\n'); return 3; }
  if (!quiet) io.out('Archive:  ' + f + '\n');
  return extractEntries(this, t.abs || '/', entries, quiet ? { out() {}, err: io.err } : io, 'unzip', !quiet, e => (e.p.endsWith('/') ? '   creating: ' : '  inflating: ') + (dir ? dir.replace(/\/$/, '') + '/' : '') + e.p) ? 0 : 1;
};
CMDS.zip = function (args, io) {
  let rec = false; const pos = [];
  for (const a of args) { if (/^-[rq9]+$/.test(a)) { if (a.includes('r')) rec = true; } else if (a.startsWith('-')) { io.err('zip error: Invalid command arguments (unknown option ' + a + ')\n'); return 16; } else pos.push(a); }
  if (pos.length < 2) { io.err('zip error: Nothing to do!\n'); return 12; }
  let out = pos[0]; if (!/\.zip$/i.test(out)) out += '.zip';
  const entries = collectEntries(this, pos.slice(1), io, 'zip', rec);
  for (const e of entries) io.out('  adding: ' + e.p + (e.p.endsWith('/') ? ' (stored 0%)' : ' (deflated 38%)') + '\n');
  const o = this.openWrite(out, false); if (o.err) { io.err('zip I/O error: ' + o.err + '\n'); return 15; }
  o.node.content = makeZip(entries); return entries.bad ? 18 : 0;
};
const MAN = {
  tar: ['tar - an archiving utility', 'tar -c [-z] -f ARCHIVE FILE...\n       tar -x [-z] [-v] -f ARCHIVE [-C DIR]\n       tar -t [-v] -f ARCHIVE', '-c, --create      create a new archive\n-x, --extract     extract files from an archive\n-t, --list        list the contents of an archive\n-f, --file=ARCHIVE  use archive file ARCHIVE (must come right before the name)\n-z, --gzip        filter the archive through gzip (when extracting, compression is detected automatically)\n-v, --verbose     list files as they are processed\n-C, --directory=DIR  change to DIR before extracting\n\nExamples:\n  tar -xf box.tar            # extract here\n  tar -xzf box.tar.gz -C out # extract a gzip-compressed tar into out/\n  tar -tf box.tar            # list without extracting'],
  gzip: ['gzip, gunzip, zcat - compress or expand files', 'gzip [-dck] FILE...\n       gunzip [-ck] FILE.gz...\n       zcat FILE.gz', '-d  decompress (same as gunzip)\n-c  write to standard output, keep the original\n-k  keep the input file\n\ngunzip only accepts names ending in .gz/.tgz; rename other files first, or use zcat / gzip -dc.\nA .tar.gz file is a tar archive inside gzip: tar -xzf handles both steps.'],
  unzip: ['unzip - list and extract files in a ZIP archive', 'unzip [-l] [-q] [-o] FILE [-d EXDIR]', '-l        list the archive contents\n-d EXDIR  extract into EXDIR (created if needed)\n-q        quiet\n-o        overwrite without asking\nThe archive does not need a .zip extension.'],
  zip: ['zip - package files into a ZIP archive', 'zip [-r] ARCHIVE.zip FILE...', '-r  include directories recursively'],
  base64: ['base64 - base64 encode/decode data', 'base64 [-d] [-w COLS] [FILE]', 'With no FILE, read standard input.\n-d, --decode   decode data\n-w COLS        wrap encoded lines after COLS characters (0 = no wrapping)\n-i             when decoding, ignore non-alphabet characters\n\nExample: base64 -d secret.b64 > secret.txt'],
  file: ['file - determine file type', 'file [-b] [-i] FILE...', 'file looks at the content (magic numbers), not the name or extension.\n-b  brief: do not print the file name\n-i  print a MIME type instead'],
  chmod: ['chmod - change file mode bits', 'chmod [-R] MODE FILE...', 'MODE is octal (644, 750, 444…) or symbolic ([ugoa][+-=][rwxX], e.g. u+x,g-w,o=).\nr=4 w=2 x=1, digits are owner/group/others.\n-R  change files and directories recursively'],
  find: ['find - search for files in a directory hierarchy', 'find [PATH...] [EXPRESSION]', '-name PAT / -iname PAT    match the base name (quote the pattern)\n-type f|d                 regular file / directory\n-perm MODE | -MODE | /MODE  exact / all bits set / any bit set\n-empty -size N[ck] -mtime N -maxdepth N\n! or -not                 negate the next test\n-exec CMD {} \\;           run CMD for each match ({} is the path)\n-exec CMD {} +            run CMD once with many paths\n-delete                   delete matches'],
  mv: ['mv - move (rename) files', 'mv [-inv] SOURCE... DEST', 'Use -- to end options, e.g. mv -- -file.txt file.txt (or mv ./-file.txt file.txt).\nQuote names that contain spaces.'],
  cp: ['cp - copy files and directories', 'cp [-rpinv] SOURCE... DEST', '-r  copy directories recursively\n-p  preserve mode and timestamps\n-n  do not overwrite an existing file'],
  rm: ['rm - remove files or directories', 'rm [-rfiv] FILE...', '-r  remove directories and their contents\n-f  ignore nonexistent files, never prompt\nWildcards like * do not match hidden files (names starting with .).'],
  ls: ['ls - list directory contents', 'ls [-laAhRd1] [FILE]...', '-a  include hidden entries and . ..\n-A  include hidden entries but not . ..\n-l  long format with permissions\n-R  recursive\n-d  list directories themselves'],
  mkdir: ['mkdir - make directories', 'mkdir [-p] [-m MODE] DIR...', '-p  create parent directories as needed, no error if existing\n-m  set the mode of the new directory'],
  cat: ['cat - concatenate files and print on the standard output', 'cat [-nA] [FILE]...', 'Files are printed in the order given: cat a b > c joins a then b into c.'],
  kill: ['kill - send a signal to a process', 'kill [-s SIGNAL | -SIGNAL] PID | %JOB...\n       kill -l [SIGNAL]', '-l        list signal names\n-0        send no signal: only check that PID exists and may be signalled\nDefault signal is TERM (15). KILL (9) cannot be caught or ignored.\nNote: bash has no "kill -p". Use pgrep NAME or pidof NAME to find PIDs.'],
  ps: ['ps - report a snapshot of the current processes', 'ps [aux | -ef] [-o FORMAT] [-p PID] [-C NAME] [-u USER] [--sort=KEY]', '-e / -A  all processes        aux  BSD all-users format\n-f       full format          -o pid,ppid,stat,%cpu,comm,args  choose columns (col= hides header)\n--sort=-%cpu  sort descending by CPU'],
  awk: ['awk - pattern scanning and processing language', "awk [-F SEP] [-v VAR=VAL] 'PATTERN { ACTION }' [FILE]...", '$1..$NF fields, NR line number, NF field count\nBEGIN { } runs first, END { } runs last\nExample: awk -F, \'$3 > 50 { print $1 }\' marks.csv'],
  grep: ['grep - print lines that match patterns', 'grep [-rinvcloEFw] PATTERN [FILE]...', '-r recursive  -i ignore case  -n line numbers  -v invert  -c count  -l file names only  -o only the match  -E extended regex  -w whole words'],
  git: ['git - the stupid content tracker', 'git <command> [<args>]', 'Common: status add commit log diff branch switch merge rebase pull push fetch stash.\nRun git help for the list the simulator supports.'],
};
CMDS.man = function (args, io) {
  const name = args.filter(a => !a.startsWith('-'))[0];
  if (!name) { io.err('What manual page do you want?\nFor example, try \'man man\'.\n'); return 1; }
  const k = name === 'gunzip' || name === 'zcat' ? 'gzip' : name;
  const p = MAN[k];
  if (!p) { io.err('No manual entry for ' + name + (CMDS[name] ? '\n(the simulator supports ' + name + '; try `' + name + ' --help`)' : '') + '\n'); return 16; }
  io.out(k.toUpperCase() + '(1)                     User Commands                     ' + k.toUpperCase() + '(1)\n\nNAME\n       ' + p[0] + '\n\nSYNOPSIS\n       ' + p[1] + '\n\nDESCRIPTION\n' + p[2].split('\n').map(l => '       ' + l).join('\n') + '\n');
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

function newRepo() {
  return { commits: {}, head: null, index: new Map(), remotes: {}, remoteRef: null, branches: {}, branch: 'main', remoteRefs: {}, upstream: {}, unmerged: new Set(), merge: null, rebase: null, stash: [] };
}
function normRemote(r) {
  if (!r.branches) r.branches = {};
  if (r.head) r.branches.main = r.head; else if (r.branches.main) r.head = r.branches.main;
  return r;
}
function normRepo(repo) {
  if (!repo.branches) repo.branches = {};
  if (repo.branch === undefined) repo.branch = 'main';
  if (!repo.remoteRefs) repo.remoteRefs = {};
  if (!repo.upstream) repo.upstream = {};
  if (!repo.unmerged) repo.unmerged = new Set();
  if (!repo.stash) repo.stash = [];
  if (repo.merge === undefined) repo.merge = null;
  if (repo.rebase === undefined) repo.rebase = null;
  if (repo.branch && repo.head) repo.branches[repo.branch] = repo.head;
  if (repo.remoteRef) repo.remoteRefs['origin/main'] = repo.remoteRef;
  if (repo.remotes.origin && repo.remoteRefs['origin/main'] && repo.branches.main && !repo.upstream.main) repo.upstream.main = 'origin/main';
  return repo;
}
function setRemoteRef(repo, name, h) {
  if (h) repo.remoteRefs[name] = h; else delete repo.remoteRefs[name];
  if (name === 'origin/main') repo.remoteRef = h || null;
}
function moveHead(repo, h) { repo.head = h; if (repo.branch) repo.branches[repo.branch] = h; }
function ancestors(commits, h) { const s = new Set(); const st = [h]; while (st.length) { const x = st.pop(); if (!x || s.has(x)) continue; s.add(x); const c = commits[x]; if (c) st.push(...c.parents); } return s; }
function mergeBase(commits, a, b) {
  if (!a || !b) return null;
  const A = ancestors(commits, a); const q = [b]; const seen = new Set();
  // breadth-first from b, newest first
  while (q.length) { q.sort((x, y) => (commits[y] ? commits[y].time : 0) - (commits[x] ? commits[x].time : 0)); const h = q.shift(); if (!h || seen.has(h)) continue; seen.add(h); if (A.has(h)) return h; if (commits[h]) q.push(...commits[h].parents); }
  return null;
}
function countOnly(commits, from, notIn) { const N = ancestors(commits, notIn); let n = 0; for (const h of ancestors(commits, from)) if (!N.has(h)) n++; return n; }
function resolveRef(repo, spec) {
  if (spec == null) return null;
  const m = /^(.*?)((?:[~^]\d*)*)$/.exec(spec); let base = m[1], suf = m[2];
  let h = null;
  if (base === 'HEAD' || base === '@') h = repo.head;
  else if (repo.branches[base] !== undefined) h = repo.branches[base];
  else if (repo.remoteRefs[base] !== undefined) h = repo.remoteRefs[base];
  else if (repo.remoteRefs['origin/' + base.replace(/^remotes\//, '')] !== undefined && base.startsWith('remotes/')) h = repo.remoteRefs['origin/' + base.slice(8)];
  else if (base === 'origin' && repo.remoteRefs['origin/main']) h = repo.remoteRefs['origin/main'];
  else if (base === 'MERGE_HEAD' && repo.merge) h = repo.merge.theirs;
  else if (base === 'ORIG_HEAD') h = repo.origHead || null;
  else if (/^[0-9a-f]{4,40}$/.test(base)) { const hits = Object.keys(repo.commits).filter(k => k.startsWith(base)); if (hits.length === 1) h = hits[0]; }
  if (!h) return null;
  const re = /([~^])(\d*)/g; let x;
  while ((x = re.exec(suf))) {
    const n = x[2] === '' ? 1 : +x[2];
    if (x[1] === '~') { for (let k = 0; k < n; k++) { h = repo.commits[h] && repo.commits[h].parents[0]; if (!h) return null; } }
    else { if (n === 0) continue; h = repo.commits[h] && repo.commits[h].parents[n - 1]; if (!h) return null; }
  }
  return h;
}
function lcsMap(a, b) {
  const n = a.length, m = b.length; const dp = []; for (let i = 0; i <= n; i++) dp.push(new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const map = new Array(n).fill(null); let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { map[i] = j; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  return map;
}
function merge3(base, ours, theirs, lo, lt) {
  if (ours === theirs) return { text: ours, conflict: false };
  if (base === ours) return { text: theirs, conflict: false };
  if (base === theirs) return { text: ours, conflict: false };
  const B = splitLines(base || ''), O = splitLines(ours || ''), T = splitLines(theirs || '');
  const mo = lcsMap(B, O), mt = lcsMap(B, T);
  const out = []; let conflict = false, bi = 0, oi = 0, ti = 0;
  const eq = (x, y) => x.length === y.length && x.every((v, k) => v === y[k]);
  for (let a = 0; a <= B.length; a++) {
    if (a < B.length && (mo[a] == null || mt[a] == null)) continue;
    const oa = a < B.length ? mo[a] : O.length, ta = a < B.length ? mt[a] : T.length;
    const bR = B.slice(bi, a), oR = O.slice(oi, oa), tR = T.slice(ti, ta);
    if (eq(oR, bR)) out.push(...tR); else if (eq(tR, bR)) out.push(...oR); else if (eq(oR, tR)) out.push(...oR);
    else { conflict = true; out.push('<<<<<<< ' + lo, ...oR, '=======', ...tR, '>>>>>>> ' + lt); }
    if (a < B.length) out.push(B[a]);
    bi = a + 1; oi = oa + 1; ti = ta + 1;
  }
  return { text: joinLines(out), conflict };
}
// three-way merge of whole trees. returns { tree (index result), work (worktree result), conflicts:[{path, kind}] }
function mergeTrees(B, O, T, lo, lt) {
  const tree = new Map(), work = new Map(), conflicts = [];
  for (const k of new Set([...B.keys(), ...O.keys(), ...T.keys()])) {
    const b = B.get(k), o = O.get(k), t = T.get(k);
    let v;
    if (o === t) v = o; else if (o === b) v = t; else if (t === b) v = o;
    else if (o != null && t != null) {
      const r = merge3(b, o, t, lo, lt);
      if (r.conflict) { conflicts.push({ path: k, kind: b == null ? 'add/add' : 'content' }); tree.set(k, o); work.set(k, r.text); continue; }
      v = r.text;
    } else { conflicts.push({ path: k, kind: 'modify/delete', deletedIn: o == null ? lo : lt }); const keep = o != null ? o : t; tree.set(k, keep); work.set(k, keep); continue; }
    if (v != null) { tree.set(k, v); work.set(k, v); }
  }
  return { tree, work, conflicts };
}
function sameTree(a, b) { return a.size === b.size && [...a].every(([k, v]) => b.get(k) === v); }
function short(h) { return (h || '').slice(0, 7); }
function subj(c) { return c.msg.split('\n')[0]; }

CMDS.git = function (args, io) {
  let sub = args[0]; const a = args.slice(1);
  let ctx = findRepo(this);
  const need = () => { if (!ctx) { io.err('fatal: not a git repository (or any of the parent directories): .git\n'); return false; } return true; };
  const relOf = (p) => { const absP = FS.abs(p, this.cwd); if (absP === ctx.dirPath) return ''; if (!absP.startsWith(ctx.dirPath === '/' ? '/' : ctx.dirPath + '/')) return null; return absP.slice(ctx.dirPath.length + (ctx.dirPath === '/' ? 0 : 1)); };
  const shRel = (p) => { const cur = ctx.rel; if (!cur) return p; if (p.startsWith(cur + '/')) return p.slice(cur.length + 1); const up = cur.split('/').map(() => '..').join('/'); return up + '/' + p; };
  for (const u of Object.values(this.fs.remotes)) normRemote(u);
  switch (sub) {
    case undefined: case 'help': case '--help':
      io.out('usage: git <command> [<args>]\n\nSupported here: init, clone, status, add, rm, restore, reset, commit, log, show, diff,\n  branch, switch, checkout, merge, rebase, cherry-pick, stash, remote, fetch, pull, push, rev-parse, config\n'); return 0;
    case '--version': case 'version': io.out('git version 2.47.1\n'); return 0;
    case 'config': return 0;
    case 'init': {
      let initial = 'main'; const rest = [];
      for (let k = 0; k < a.length; k++) { if (a[k] === '-b' || a[k] === '--initial-branch') initial = a[++k]; else if (a[k].startsWith('--initial-branch=')) initial = a[k].slice(17); else if (!a[k].startsWith('-')) rest.push(a[k]); }
      const target = rest[0] || '.';
      if (target !== '.') CMDS.mkdir.call(this, ['-p', target], io);
      const r = this.fs.resolve(target, this.cwd);
      if (!r.node || r.node.type !== 'dir') { io.err('fatal: cannot mkdir ' + target + '\n'); return 128; }
      if (!can(r.node, 'w')) { io.err("fatal: cannot mkdir '" + target + "/.git': Permission denied\n"); return 128; }
      const ex = r.node.children.get('.git');
      if (ex && ex.git) { io.out('Reinitialized existing Git repository in ' + r.abs + '/.git/\n'); return 0; }
      const g = new Node('dir', 0o755); g.git = newRepo(); g.git.branch = initial;
      for (const f of ['HEAD', 'config', 'description']) { const n = new Node('file', 0o644); n.content = f === 'HEAD' ? 'ref: refs/heads/' + initial + '\n' : ''; g.children.set(f, n); }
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
      const repo = newRepo(); repo.commits = Object.assign({}, remote.commits); repo.remotes.origin = url;
      for (const [b, h] of Object.entries(remote.branches)) setRemoteRef(repo, 'origin/' + b, h);
      if (remote.head) { repo.branches.main = remote.head; repo.head = remote.head; repo.upstream.main = 'origin/main'; repo.index = new Map(remote.commits[remote.head].tree); }
      g.git = repo;
      g.children.set('HEAD', Object.assign(new Node('file', 0o644), { content: 'ref: refs/heads/main\n' }));
      d.children.set('.git', g);
      setWorktree(this, ex.abs, new Map(), headTree(repo));
      if (!remote.head) io.err('warning: You appear to have cloned an empty repository.\n');
      else { const n = Object.keys(remote.commits).length; io.err('remote: Enumerating objects: ' + (n * 3) + ', done.\nReceiving objects: 100% (' + (n * 3) + '/' + (n * 3) + '), done.\n'); }
      if (remote.onClone && !remote.cloned) { remote.cloned = true; remote.onClone(remote); normRemote(remote); }
      return 0;
    }
  }
  if (!need()) return 128;
  const repo = normRepo(ctx.repo); const root = ctx.dirPath;
  const work = () => walkFiles(ctx.dir, '', new Map());
  const me = 'Student <student@nst.edu>';
  const curName = () => repo.branch || 'HEAD';
  const treeOf = h => h ? new Map(repo.commits[h].tree) : new Map();
  // change index + worktree from tree `from` to tree `to`, only where they differ
  const applyTrees = (from, to, workOverride) => {
    const rm = new Map(), put = new Map();
    for (const k of new Set([...from.keys(), ...to.keys()])) {
      const w = workOverride && workOverride.has(k) ? workOverride.get(k) : to.get(k);
      if (from.get(k) === to.get(k) && !(workOverride && workOverride.has(k) && workOverride.get(k) !== to.get(k))) continue;
      if (w == null) { rm.set(k, ''); repo.index.delete(k); } else { put.set(k, w); repo.index.set(k, to.get(k)); }
    }
    setWorktree(this, root, rm, put);
  };
  const dirtyAmong = (paths) => { const H = headTree(repo), W = work(); return paths.filter(k => W.get(k) !== H.get(k) || repo.index.get(k) !== H.get(k)); };
  const hasTrackedChanges = () => { const H = headTree(repo), W = work(); for (const k of new Set([...H.keys(), ...repo.index.keys()])) if (W.get(k) !== H.get(k) || repo.index.get(k) !== H.get(k)) return true; return false; };
  const touchedBetween = (x, y) => [...new Set([...x.keys(), ...y.keys()])].filter(k => x.get(k) !== y.get(k));
  const newCommit = (tree, msg, parents, author) => { const h = newHash(); repo.commits[h] = { hash: h, msg, tree: new Map(tree), parents: parents.filter(Boolean), time: tick(), author: author || me }; return h; };
  const conflictReport = (conflicts) => conflicts.map(c => c.kind === 'modify/delete' ? 'CONFLICT (modify/delete): ' + c.path + ' deleted in ' + c.deletedIn + ' and modified in the other side. Version of ' + c.path + ' left in tree.\n' : 'Auto-merging ' + c.path + '\nCONFLICT (' + c.kind + '): Merge conflict in ' + c.path + '\n').join('');
  const resetHard = (h) => { const W = work(); const T = treeOf(h); const tracked = new Map([...W].filter(([k]) => repo.index.has(k) || headTree(repo).has(k))); setWorktree(this, root, new Map([...tracked].filter(([k]) => !T.has(k))), new Map([...T].filter(([k, v]) => W.get(k) !== v))); repo.index = new Map(T); moveHead(repo, h); repo.unmerged = new Set(); repo.merge = null; };
  const blockedByConflicts = (what) => { if (repo.unmerged.size) { io.err('error: ' + what + ' is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use \'git add/rm <file>\'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.\n'); return true; } return false; };
  const upstreamOf = b => b && repo.upstream[b];

  // shared merge used by merge & pull. returns status
  const doMerge = (target, label, msg, o) => {
    o = o || {};
    if (!target) { io.err('merge: ' + label + ' - not something we can merge\n'); return 1; }
    if (!repo.head) { applyTrees(new Map(), treeOf(target)); moveHead(repo, target); return 0; }
    if (isAncestor(repo.commits, target, repo.head)) { io.out('Already up to date.\n'); return 0; }
    const H = headTree(repo), T = treeOf(target);
    if (isAncestor(repo.commits, repo.head, target) && !o.noff) {
      const dirty = dirtyAmong(touchedBetween(H, T));
      if (dirty.length) { io.err('error: Your local changes to the following files would be overwritten by merge:\n' + dirty.map(k => '\t' + k + '\n').join('') + 'Please commit your changes or stash them before you merge.\nAborting\n'); return 1; }
      io.out('Updating ' + short(repo.head) + '..' + short(target) + '\nFast-forward\n' + diffStat(H, T));
      applyTrees(H, T); moveHead(repo, target); return 0;
    }
    if (o.ffOnly) { io.err('fatal: Not possible to fast-forward, aborting.\n'); return 128; }
    const base = mergeBase(repo.commits, repo.head, target);
    const r = mergeTrees(treeOf(base), H, T, 'HEAD', label);
    const dirty = dirtyAmong(touchedBetween(H, r.work));
    if (dirty.length) { io.err('error: Your local changes to the following files would be overwritten by merge:\n' + dirty.map(k => '\t' + k + '\n').join('') + 'Please commit your changes or stash them before you merge.\nAborting\n'); return 1; }
    applyTrees(H, r.tree, r.work);
    if (r.conflicts.length) {
      repo.unmerged = new Set(r.conflicts.map(c => c.path)); repo.merge = { theirs: target, msg };
      io.out(conflictReport(r.conflicts) + 'Automatic merge failed; fix conflicts and then commit the result.\n'); return 1;
    }
    const h = newCommit(r.tree, msg, [repo.head, target]);
    moveHead(repo, h);
    io.out("Merge made by the 'ort' strategy.\n" + diffStat(H, r.tree)); return 0;
  };

  // rebase engine
  const rebaseStep = () => {
    const rb = repo.rebase;
    while (rb.todo.length) {
      const c = repo.commits[rb.todo.shift()];
      const P = treeOf(c.parents[0]), H = headTree(repo);
      const r = mergeTrees(P, H, c.tree, 'HEAD', short(c.hash) + ' (' + subj(c) + ')');
      if (r.conflicts.length) {
        applyTrees(H, r.tree, r.work);
        repo.unmerged = new Set(r.conflicts.map(x => x.path)); rb.current = c.hash;
        io.err(conflictReport(r.conflicts));
        io.err('error: could not apply ' + short(c.hash) + '... ' + subj(c) + '\nhint: Resolve all conflicts manually, mark them as resolved with\nhint: "git add/rm <conflicted_files>", then run "git rebase --continue".\nhint: You can instead skip this commit: run "git rebase --skip".\nhint: To abort and get back to the state before "git rebase", run "git rebase --abort".\nCould not apply ' + short(c.hash) + '... ' + subj(c) + '\n');
        return 1;
      }
      if (sameTree(r.tree, H)) continue; // change already upstream: dropped
      applyTrees(H, r.tree);
      const h = newCommit(r.tree, c.msg, [repo.head], c.author); repo.head = h;
    }
    repo.branch = rb.branch; if (rb.branch) repo.branches[rb.branch] = repo.head;
    repo.rebase = null; repo.unmerged = new Set();
    io.err('Successfully rebased and updated refs/heads/' + rb.branch + '.\n');
    return 0;
  };
  const startRebase = (ontoSpec, ontoHash) => {
    if (!repo.head) { io.err('fatal: no commits to rebase\n'); return 128; }
    if (repo.rebase) { io.err('fatal: It seems that there is already a rebase-merge directory, and\nI wonder if you are in the middle of another rebase.\n'); return 128; }
    if (blockedByConflicts('Rebasing')) return 128;
    if (!ontoHash) { io.err("fatal: invalid upstream '" + ontoSpec + "'\n"); return 128; }
    if (hasTrackedChanges()) { io.err('error: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.\n'); return 1; }
    const b = repo.branch;
    if (isAncestor(repo.commits, ontoHash, repo.head)) { io.out('Current branch ' + curName() + ' is up to date.\n'); return 0; }
    if (isAncestor(repo.commits, repo.head, ontoHash)) { applyTrees(headTree(repo), treeOf(ontoHash)); repo.origHead = repo.head; moveHead(repo, ontoHash); io.err('Successfully rebased and updated refs/heads/' + b + '.\n'); return 0; }
    const N = ancestors(repo.commits, ontoHash);
    const todo = []; let h = repo.head;
    while (h && !N.has(h)) { const c = repo.commits[h]; if (c.parents.length < 2) todo.unshift(h); h = c.parents[0]; }
    repo.origHead = repo.head;
    repo.rebase = { branch: b, origHead: repo.head, onto: ontoHash, todo, current: null };
    applyTrees(headTree(repo), treeOf(ontoHash)); repo.branch = null; repo.head = ontoHash;
    return rebaseStep();
  };

  switch (sub) {
    case 'status': {
      const H = headTree(repo), I = repo.index, W = work();
      const shortFmt = a.includes('-s') || a.includes('--short');
      const staged = [], unstaged = [], untracked = [], unm = [...repo.unmerged].sort();
      for (const k of new Set([...H.keys(), ...I.keys()])) { if (repo.unmerged.has(k)) continue; const h = H.get(k), i = I.get(k); if (h === i) continue; staged.push([h == null ? 'new file' : i == null ? 'deleted' : 'modified', k]); }
      for (const k of I.keys()) { if (repo.unmerged.has(k)) continue; const w = W.get(k); if (w == null) unstaged.push(['deleted', k]); else if (w !== I.get(k)) unstaged.push(['modified', k]); }
      const trackedDirs = new Set(); for (const k of I.keys()) { const ps = k.split('/'); for (let j = 1; j < ps.length; j++) trackedDirs.add(ps.slice(0, j).join('/')); }
      const ut = new Set();
      for (const k of W.keys()) if (!I.has(k)) { const ps = k.split('/'); let show = k; for (let j = 1; j < ps.length; j++) { const d = ps.slice(0, j).join('/'); if (!trackedDirs.has(d)) { show = d + '/'; break; } } ut.add(show); }
      untracked.push(...[...ut].sort());
      staged.sort((x, y) => cmpC(x[1], y[1])); unstaged.sort((x, y) => cmpC(x[1], y[1]));
      if (shortFmt) {
        const m = new Map(); for (const [t, k] of staged) m.set(k, [t[0].toUpperCase().replace('N', 'A'), ' ']);
        for (const [t, k] of unstaged) { const e = m.get(k) || [' ', ' ']; e[1] = t[0].toUpperCase(); m.set(k, e); }
        for (const k of unm) m.set(k, ['U', 'U']);
        for (const [k, v] of [...m].sort((x, y) => cmpC(x[0], y[0]))) io.out(v.join('') + ' ' + shRel(k) + '\n');
        for (const u of untracked) io.out('?? ' + shRel(u) + '\n'); return 0;
      }
      let o;
      if (repo.rebase) {
        const rb = repo.rebase;
        o = 'interactive rebase in progress; onto ' + short(rb.onto) + '\n';
        if (rb.current) o += 'Last command done:\n   pick ' + short(rb.current) + ' ' + subj(repo.commits[rb.current]) + '\n';
        o += rb.todo.length ? 'Next commands to do (' + rb.todo.length + ' remaining commands):\n' + rb.todo.map(h => '   pick ' + short(h) + ' ' + subj(repo.commits[h]) + '\n').join('') : 'No commands remaining.\n';
        o += "You are currently rebasing branch '" + rb.branch + "' on '" + short(rb.onto) + "'.\n";
        o += unm.length ? '  (fix conflicts and then run "git rebase --continue")\n  (use "git rebase --skip" to skip this patch)\n  (use "git rebase --abort" to check out the original branch)\n' : '  (all conflicts fixed: run "git rebase --continue")\n';
      } else if (!repo.branch) o = 'HEAD detached at ' + short(repo.head) + '\n';
      else {
        o = 'On branch ' + repo.branch + '\n';
        const up = upstreamOf(repo.branch); const uh = up && repo.remoteRefs[up];
        if (up && uh !== undefined && repo.head) {
          const ahead = countOnly(repo.commits, repo.head, uh), behind = countOnly(repo.commits, uh, repo.head);
          const pl = n => n + ' commit' + (n > 1 ? 's' : '');
          if (!ahead && !behind) o += "Your branch is up to date with '" + up + "'.\n";
          else if (ahead && !behind) o += "Your branch is ahead of '" + up + "' by " + pl(ahead) + '.\n  (use "git push" to publish your local commits)\n';
          else if (!ahead && behind) o += "Your branch is behind '" + up + "' by " + pl(behind) + ', and can be fast-forwarded.\n  (use "git pull" to update your local branch)\n';
          else o += "Your branch and '" + up + "' have diverged,\nand have " + ahead + ' and ' + behind + ' different commits each, respectively.\n  (use "git pull" if you want to integrate the remote branch with yours)\n';
        }
        if (repo.merge) o += unm.length ? '\nYou have unmerged paths.\n  (fix conflicts and run "git commit")\n  (use "git merge --abort" to abort the merge)\n' : '\nAll conflicts fixed but you are still merging.\n  (use "git commit" to conclude merge)\n';
      }
      if (!repo.head) o += '\nNo commits yet\n';
      o += '\n';
      if (staged.length) o += 'Changes to be committed:\n  (use "git restore --staged <file>..." to unstage)\n' + staged.map(([t, k]) => '\t' + (t + ':').padEnd(12) + shRel(k) + '\n').join('') + '\n';
      if (unm.length) o += 'Unmerged paths:\n  (use "git add <file>..." to mark resolution)\n' + unm.map(k => '\t' + 'both modified:'.padEnd(17) + shRel(k) + '\n').join('') + '\n';
      if (unstaged.length) o += 'Changes not staged for commit:\n  (use "git add <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)\n' + unstaged.map(([t, k]) => '\t' + (t + ':').padEnd(12) + shRel(k) + '\n').join('') + '\n';
      if (untracked.length) o += 'Untracked files:\n  (use "git add <file>..." to include in what will be committed)\n' + untracked.map(k => '\t' + shRel(k) + '\n').join('') + '\n';
      if (!staged.length && !unm.length) o += unstaged.length || untracked.length ? (unstaged.length ? 'no changes added to commit (use "git add" and/or "git commit -a")\n' : 'nothing added to commit but untracked files present (use "git add" to track)\n') : 'nothing to commit, working tree clean\n';
      else o = o.replace(/\n$/, '');
      io.out(o.replace(/\n\n$/, '\n')); return 0;
    }
    case 'add': {
      const all = a.includes('-A') || a.includes('--all') || a.includes('-u');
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
        for (const [k, c] of W) if (match(k)) { repo.index.set(k, c); repo.unmerged.delete(k); hit = true; }
        for (const k of [...repo.index.keys()]) if (match(k) && !W.has(k)) { repo.index.delete(k); repo.unmerged.delete(k); hit = true; }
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
        for (const k of [...repo.index.keys()]) if (k === rel || (rec && k.startsWith(rel + '/'))) { repo.index.delete(k); repo.unmerged.delete(k); hit = true; io.out("rm '" + k + "'\n"); if (!cached) { const r = this.fs.resolve(root + '/' + k, '/'); if (r.node) r.parent.children.delete(r.name); } }
        if (!hit) { io.err("fatal: pathspec '" + p + "' did not match any files\n"); return 128; }
      }
      return 0;
    }
    case 'switch': case 'checkout': {
      const isSwitch = sub === 'switch';
      let create = null, force = false, detach = false; const pos = []; let dashdash = false; const after = [];
      for (let k = 0; k < a.length; k++) {
        const x = a[k];
        if (dashdash) { after.push(x); continue; }
        if (x === '--') { dashdash = true; continue; }
        if ((x === '-b' && !isSwitch) || (x === '-c' && isSwitch) || x === '--create') create = a[++k];
        else if (x === '-B' || x === '-C') { create = a[++k]; force = true; }
        else if (x === '--detach' || x === '-d') detach = true;
        else if (x === '-f' || x === '--force') force = true;
        else if (x === '-t' || x === '--track') {}
        else if (x.startsWith('-') && x !== '-') { io.err("error: unknown switch `" + x.replace(/^-+/, '') + "'\n"); return 129; }
        else pos.push(x);
      }
      // checkout of paths
      if (!isSwitch && (dashdash || (!create && pos.length && resolveRef(repo, pos[0]) == null && pos[0] !== '-' && !(repo.remoteRefs['origin/' + pos[0]])))) {
        const src = dashdash && pos.length ? resolveRef(repo, pos[0]) : null;
        const paths = dashdash ? after : pos;
        const T = src ? treeOf(src) : null;
        for (const p of paths) {
          const rel = relOf(p); if (rel == null) { io.err("error: pathspec '" + p + "' did not match any file(s) known to git\n"); return 1; }
          const pool = T || repo.index;
          const keys = [...pool.keys()].filter(k => k === rel || k.startsWith(rel + '/') || rel === '');
          if (!keys.length) { io.err("error: pathspec '" + p + "' did not match any file(s) known to git\n"); return 1; }
          for (const k of keys) { if (T) repo.index.set(k, T.get(k)); setWorktree(this, root, new Map(), new Map([[k, pool.get(k)]])); repo.unmerged.delete(k); }
        }
        if (paths.length) io.err('Updated ' + paths.length + ' path' + (paths.length > 1 ? 's' : '') + ' from ' + (src ? short(src) : 'the index') + '\n');
        return 0;
      }
      if (repo.unmerged.size || repo.rebase) { io.err('error: you need to resolve your current index first\n' + [...repo.unmerged].map(k => k + ': needs merge\n').join('')); return 1; }
      let name = pos[0];
      if (name === '-') { name = repo.prevBranch; if (!name) { io.err("error: switch `-' requires a value\n"); return 1; } }
      let target, newBranch = null, track = null;
      if (create) {
        if (!/^[A-Za-z0-9._\/-]+$/.test(create) || create.endsWith('/') || create.includes('..')) { io.err("fatal: '" + create + "' is not a valid branch name\n"); return 128; }
        if (repo.branches[create] !== undefined && !force) { io.err("fatal: a branch named '" + create + "' already exists\n"); return 128; }
        target = name ? resolveRef(repo, name) : repo.head;
        if (name && !target) { io.err("fatal: '" + name + "' is not a commit and a branch '" + create + "' cannot be created from it\n"); return 128; }
        newBranch = create; if (name && repo.remoteRefs[name] && !repo.branches[name]) track = name;
      } else {
        if (!name) { io.err(isSwitch ? 'fatal: missing branch or commit argument\n' : ''); return isSwitch ? 128 : 0; }
        if (repo.branches[name] !== undefined) target = repo.branches[name];
        else if (repo.remoteRefs['origin/' + name] && !detach) { target = repo.remoteRefs['origin/' + name]; newBranch = name; track = 'origin/' + name; }
        else {
          target = resolveRef(repo, name);
          if (!target) { io.err(isSwitch ? "fatal: invalid reference: " + name + "\n" : "error: pathspec '" + name + "' did not match any file(s) known to git\n"); return isSwitch ? 128 : 1; }
          if (isSwitch && !detach) { io.err('fatal: a branch is expected, got commit \'' + name + '\'\nhint: If you want to detach HEAD at the commit, try again with the --detach option.\n'); return 128; }
          detach = true;
        }
      }
      if (!newBranch && !detach && name === repo.branch) { io.err("Already on '" + name + "'\n"); return 0; }
      const H = headTree(repo), T = treeOf(target);
      if (!force) {
        const dirty = dirtyAmong(touchedBetween(H, T));
        if (dirty.length) { io.err('error: Your local changes to the following files would be overwritten by checkout:\n' + dirty.map(k => '\t' + k + '\n').join('') + 'Please commit your changes or stash them before you switch branches.\nAborting\n'); return 1; }
        applyTrees(H, T);
      } else { repo.head = repo.head; resetHard(repo.head); applyTrees(H, T); }
      if (repo.branch) repo.prevBranch = repo.branch;
      if (newBranch) { repo.branches[newBranch] = target; repo.branch = newBranch; repo.head = target; if (track) { repo.upstream[newBranch] = track; io.out("branch '" + newBranch + "' set up to track '" + track + "'.\n"); } io.err("Switched to a new branch '" + newBranch + "'\n"); }
      else if (detach) { repo.branch = null; repo.head = target; io.err("Note: switching to '" + name + "'.\n\nYou are in 'detached HEAD' state. You can look around, make experimental\nchanges and commit them, and you can discard any commits you make in this\nstate without impacting any branches by switching back to a branch.\n\nHEAD is now at " + short(target) + ' ' + subj(repo.commits[target]) + '\n'); }
      else { repo.branch = name; repo.head = target; io.err("Switched to branch '" + name + "'\n"); const up = upstreamOf(name); if (up && repo.remoteRefs[up] === target) io.out("Your branch is up to date with '" + up + "'.\n"); }
      return 0;
    }
    case 'restore': case 'reset': {
      const staged = sub === 'reset' || a.includes('--staged') || a.includes('-S');
      const mode = a.includes('--hard') ? 'hard' : a.includes('--soft') ? 'soft' : a.includes('--mixed') ? 'mixed' : null;
      const pos = a.filter(x => !x.startsWith('-'));
      if (sub === 'reset' && (mode || (pos.length === 1 && resolveRef(repo, pos[0]) && !headTree(repo).has(relOf(pos[0]) || '')))) {
        const target = pos[0] || 'HEAD'; const h = resolveRef(repo, target);
        if (!h) { io.err("fatal: ambiguous argument '" + target + "': unknown revision or path not in the working tree.\n"); return 128; }
        repo.origHead = repo.head;
        if (mode === 'hard') { resetHard(h); repo.rebase = null; io.out('HEAD is now at ' + short(h) + ' ' + subj(repo.commits[h]) + '\n'); }
        else if (mode === 'soft') moveHead(repo, h);
        else { moveHead(repo, h); repo.index = treeOf(h); repo.unmerged = new Set(); repo.merge = null; io.out('Unstaged changes after reset:\n'); }
        return 0;
      }
      let src = null;
      const srcArg = a.find(x => x.startsWith('--source=')); if (srcArg) src = resolveRef(repo, srcArg.slice(9));
      const paths = pos.filter(x => x !== 'HEAD');
      const H = src ? treeOf(src) : headTree(repo);
      for (const p of paths) {
        const rel = relOf(p);
        const keys = new Set([...repo.index.keys(), ...H.keys()].filter(k => k === rel || k.startsWith(rel + '/') || rel === ''));
        if (!keys.size) { io.err("error: pathspec '" + p + "' did not match any file(s) known to git\n"); return 1; }
        for (const k of keys) {
          if (staged) { if (H.has(k)) repo.index.set(k, H.get(k)); else repo.index.delete(k); }
          if (!staged || a.includes('--worktree') || a.includes('-W')) { const v = src ? H.get(k) : repo.index.get(k); if (v != null) setWorktree(this, root, new Map(), new Map([[k, v]])); }
          repo.unmerged.delete(k);
        }
      }
      if (sub === 'reset' && paths.length) io.out('Unstaged changes after reset:\n');
      return 0;
    }
    case 'commit': {
      const msgs = []; let all = false, amend = false, noEdit = false;
      for (let k = 0; k < a.length; k++) {
        if (a[k] === '-m' || a[k] === '--message') msgs.push(a[++k]);
        else if (a[k].startsWith('--message=')) msgs.push(a[k].slice(10));
        else if (/^-[a]*m$/.test(a[k])) { if (a[k].includes('a')) all = true; msgs.push(a[++k]); }
        else if (/^-[a]+$/.test(a[k]) || a[k] === '--all') all = true;
        else if (a[k] === '--amend') amend = true;
        else if (a[k] === '--no-edit') noEdit = true;
      }
      if (repo.unmerged.size) { io.err("error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.\n"); return 128; }
      if (all) { const W = work(); for (const k of [...repo.index.keys()]) { if (W.has(k)) repo.index.set(k, W.get(k)); else repo.index.delete(k); } }
      const H = headTree(repo);
      let msg = msgs.length && msgs[0] != null ? msgs.join('\n\n') : null;
      if (repo.merge) {
        if (msg == null) msg = repo.merge.msg;
        const parents = repo.merge.cherry ? [repo.head] : [repo.head, repo.merge.theirs];
        const h = newCommit(repo.index, msg, parents, repo.merge.author); repo.merge = null; moveHead(repo, h);
        io.out('[' + curName() + ' ' + short(h) + '] ' + subj(repo.commits[h]) + '\n'); return 0;
      }
      if (amend) {
        if (!repo.head) { io.err('fatal: You have nothing to amend.\n'); return 128; }
        const old = repo.commits[repo.head];
        const h = newCommit(repo.index, msg != null ? msg : old.msg, old.parents, old.author); moveHead(repo, h);
        io.out('[' + curName() + ' ' + short(h) + '] ' + subj(repo.commits[h]) + '\n Date: ' + new Date(old.time).toUTCString() + '\n' + diffStat(treeOf(old.parents[0]), repo.index)); return 0;
      }
      if (msg == null) { io.err('error: no commit message given. Use -m "message" (editors are not available in the simulator)\n'); return 1; }
      if (sameTree(H, repo.index)) { CMDS.git.call(this, ['status'], { out: io.out, err: io.err }); return 1; }
      const root1 = !repo.head;
      const h = newCommit(repo.index, msg, [repo.head]); moveHead(repo, h);
      io.out('[' + (repo.branch || 'detached HEAD') + ' ' + (root1 ? '(root-commit) ' : '') + short(h) + '] ' + subj(repo.commits[h]) + '\n' + diffStat(H, repo.index)); return 0;
    }
    case 'log': {
      let oneline = false, all = false, graph = false, max = Infinity, firstParent = false; const refs = [];
      for (let k = 0; k < a.length; k++) {
        const x = a[k]; let m;
        if (x === '--oneline') oneline = true; else if (x === '--all') all = true; else if (x === '--graph') graph = true; else if (x === '--decorate' || x === '--no-decorate') {}
        else if (x === '--first-parent') firstParent = true;
        else if ((m = /^-(\d+)$/.exec(x) || /^-n(\d+)$/.exec(x))) max = +m[1]; else if (x === '-n') max = +a[++k]; else if (x.startsWith('--max-count=')) max = +x.slice(12);
        else if (x.startsWith('--pretty') || x.startsWith('--format') || x === '--stat') {}
        else if (x === '--') break;
        else if (!x.startsWith('-')) refs.push(x);
      }
      if (!repo.head && !all && !refs.length) { io.err("fatal: your current branch '" + curName() + "' does not have any commits yet\n"); return 128; }
      const include = [], exclude = [];
      for (const r of refs) {
        const rng = /^(.*)\.\.(.*)$/.exec(r);
        if (rng) { const x = resolveRef(repo, rng[1] || 'HEAD'), y = resolveRef(repo, rng[2] || 'HEAD'); if (!x || !y) { io.err("fatal: ambiguous argument '" + r + "': unknown revision or path not in the working tree.\n"); return 128; } exclude.push(x); include.push(y); }
        else { const h = resolveRef(repo, r); if (!h) { io.err("fatal: ambiguous argument '" + r + "': unknown revision or path not in the working tree.\n"); return 128; } include.push(h); }
      }
      if (all) include.push(...Object.values(repo.branches), ...Object.values(repo.remoteRefs), repo.head);
      if (!include.length) include.push(repo.head);
      const ex = new Set(); for (const h of exclude) for (const x of ancestors(repo.commits, h)) ex.add(x);
      const seen = new Set(); const list = []; const stack = include.filter(Boolean);
      while (stack.length) { const h = stack.pop(); if (!h || seen.has(h) || ex.has(h)) continue; seen.add(h); const c = repo.commits[h]; if (!c) continue; list.push(c); stack.push(...(firstParent ? c.parents.slice(0, 1) : c.parents)); }
      list.sort((x, y) => y.time - x.time);
      const decoOf = h => {
        const d = [];
        if (h === repo.head) d.push(repo.branch ? 'HEAD -> ' + repo.branch : 'HEAD');
        for (const [r, v] of Object.entries(repo.remoteRefs).sort()) if (v === h) d.push(r);
        for (const [b, v] of Object.entries(repo.branches).sort()) if (v === h && !(b === repo.branch && h === repo.head)) d.push(b);
        return d.length ? ' (' + d.join(', ') + ')' : '';
      };
      let o = '';
      list.slice(0, max).forEach((c, n) => {
        const g = graph ? '* ' : '';
        if (oneline) o += g + short(c.hash) + decoOf(c.hash) + ' ' + subj(c) + '\n';
        else { const pad = graph ? '| ' : ''; const dt = new Date(c.time + 5.5 * 3600e3); o += (n ? pad + '\n' : '') + g + 'commit ' + c.hash + decoOf(c.hash) + '\n' + (c.parents.length > 1 ? pad + 'Merge: ' + c.parents.map(short).join(' ') + '\n' : '') + pad + 'Author: ' + c.author + '\n' + pad + 'Date:   ' + dt.toUTCString().replace(' GMT', '') + ' +0530\n' + pad + '\n' + c.msg.split('\n').map(x => pad + '    ' + x).join('\n') + '\n'; }
      });
      io.out(o); return 0;
    }
    case 'show': {
      const spec = a.find(x => !x.startsWith('-')) || 'HEAD';
      const cm = /^([^:]*):(.+)$/.exec(spec);
      if (cm) { const h = resolveRef(repo, cm[1] || 'HEAD'); const t = h && treeOf(h); if (!t || !t.has(cm[2])) { io.err("fatal: path '" + cm[2] + "' does not exist in '" + (cm[1] || 'HEAD') + "'\n"); return 128; } io.out(t.get(cm[2])); return 0; }
      const h = resolveRef(repo, spec); if (!h) { io.err("fatal: ambiguous argument '" + spec + "': unknown revision or path not in the working tree.\n"); return 128; }
      const c = repo.commits[h]; io.out('commit ' + c.hash + '\n' + (c.parents.length > 1 ? 'Merge: ' + c.parents.map(short).join(' ') + '\n' : '') + 'Author: ' + c.author + '\n\n' + c.msg.split('\n').map(x => '    ' + x).join('\n') + '\n\n' + diffStat(treeOf(c.parents[0]), c.tree)); return 0;
    }
    case 'diff': {
      const cached = a.includes('--cached') || a.includes('--staged'); const nameOnly = a.includes('--name-only');
      const refs = a.filter(x => !x.startsWith('-'));
      let A, B, workSide = false;
      if (refs.length === 1 && /\.\./.test(refs[0])) { const [x, y] = refs[0].split(/\.\.\.?/); A = treeOf(resolveRef(repo, x || 'HEAD')); B = treeOf(resolveRef(repo, y || 'HEAD')); }
      else if (refs.length >= 2 && resolveRef(repo, refs[0]) && resolveRef(repo, refs[1])) { A = treeOf(resolveRef(repo, refs[0])); B = treeOf(resolveRef(repo, refs[1])); }
      else if (refs.length === 1 && resolveRef(repo, refs[0])) { A = treeOf(resolveRef(repo, refs[0])); B = cached ? repo.index : work(); workSide = !cached; }
      else { A = cached ? headTree(repo) : repo.index; B = cached ? repo.index : work(); workSide = !cached; }
      let o = '';
      for (const k of [...new Set([...A.keys(), ...B.keys()])].sort()) {
        const x = A.get(k), y = B.get(k); if (x === y || (workSide && x === undefined && !repo.index.has(k))) continue;
        if (nameOnly) { o += k + '\n'; continue; }
        o += 'diff --git a/' + k + ' b/' + k + '\n--- ' + (x == null ? '/dev/null' : 'a/' + k) + '\n+++ ' + (y == null ? '/dev/null' : 'b/' + k) + '\n';
        o += splitLines(x || '').map(l => '-' + l + '\n').join('') + splitLines(y || '').map(l => '+' + l + '\n').join('');
      }
      io.out(o); return 0;
    }
    case 'branch': {
      const flags = new Set(); const pos = []; let upTo = null;
      for (let k = 0; k < a.length; k++) {
        const x = a[k];
        if (x.startsWith('--set-upstream-to=')) upTo = x.slice(18); else if (x === '-u' || x === '--set-upstream-to') upTo = a[++k];
        else if (x === '--show-current' || x === '--list' || x === '--merged' || x === '--no-merged' || x === '--unset-upstream') flags.add(x);
        else if (x === '--delete') flags.add('d'); else if (x === '--move') flags.add('m'); else if (x === '--all') flags.add('a'); else if (x === '--remotes') flags.add('r'); else if (x === '--verbose') flags.add('v');
        else if (/^-[dDmMavrfc]+$/.test(x)) for (const ch of x.slice(1)) flags.add(ch);
        else if (x.startsWith('-')) { io.err("error: unknown option `" + x.replace(/^-+/, '') + "'\n"); return 129; }
        else pos.push(x);
      }
      if (flags.has('--show-current')) { if (repo.branch) io.out(repo.branch + '\n'); return 0; }
      if (upTo) { const b = pos[0] || repo.branch; if (repo.remoteRefs[upTo] === undefined) { io.err("fatal: the requested upstream branch '" + upTo + "' does not exist\n"); return 128; } repo.upstream[b] = upTo; io.out("branch '" + b + "' set up to track '" + upTo + "'.\n"); return 0; }
      if (flags.has('--unset-upstream')) { delete repo.upstream[pos[0] || repo.branch]; return 0; }
      if (flags.has('d') || flags.has('D')) {
        if (!pos.length) { io.err('fatal: branch name required\n'); return 128; }
        let st = 0;
        for (const b of pos) {
          if (repo.branches[b] === undefined) { io.err("error: branch '" + b + "' not found\n"); st = 1; continue; }
          if (b === repo.branch || (repo.rebase && repo.rebase.branch === b)) { io.err("error: cannot delete branch '" + b + "' used by worktree at '" + root + "'\n"); st = 1; continue; }
          const h = repo.branches[b];
          const up = repo.upstream[b] && repo.remoteRefs[repo.upstream[b]];
          if (!flags.has('D') && !isAncestor(repo.commits, h, repo.head) && !(up && isAncestor(repo.commits, h, up))) { io.err("error: the branch '" + b + "' is not fully merged\nhint: If you are sure you want to delete it, run 'git branch -D " + b + "'\n"); st = 1; continue; }
          delete repo.branches[b]; delete repo.upstream[b];
          io.out('Deleted branch ' + b + ' (was ' + short(h) + ').\n');
        }
        return st;
      }
      if (flags.has('m') || flags.has('M')) {
        const [x, y] = pos.length === 1 ? [repo.branch, pos[0]] : pos;
        if (repo.branches[x] === undefined && !(x === repo.branch)) { io.err("error: refname refs/heads/" + x + " not found\nfatal: Branch rename failed\n"); return 128; }
        if (repo.branches[y] !== undefined && !flags.has('M')) { io.err("fatal: a branch named '" + y + "' already exists\n"); return 128; }
        repo.branches[y] = repo.branches[x]; delete repo.branches[x];
        if (repo.upstream[x]) { repo.upstream[y] = repo.upstream[x]; delete repo.upstream[x]; }
        if (repo.branch === x) repo.branch = y; return 0;
      }
      if (pos.length && !flags.has('--list') && !flags.has('a') && !flags.has('r') && !flags.has('--merged') && !flags.has('--no-merged')) {
        const nm = pos[0]; const start = pos[1] ? resolveRef(repo, pos[1]) : repo.head;
        if (!/^[A-Za-z0-9._\/-]+$/.test(nm) || nm.includes('..')) { io.err("fatal: '" + nm + "' is not a valid branch name\n"); return 128; }
        if (repo.branches[nm] !== undefined && !flags.has('f')) { io.err("fatal: a branch named '" + nm + "' already exists\n"); return 128; }
        if (!start) { io.err("fatal: not a valid object name: '" + (pos[1] || curName()) + "'\n"); return 128; }
        repo.branches[nm] = start; if (pos[1] && repo.remoteRefs[pos[1]]) { repo.upstream[nm] = pos[1]; io.out("branch '" + nm + "' set up to track '" + pos[1] + "'.\n"); }
        return 0;
      }
      let names = Object.keys(repo.branches).sort(cmpC);
      if (flags.has('--merged')) names = names.filter(b => isAncestor(repo.commits, repo.branches[b], resolveRef(repo, pos[0] || 'HEAD')));
      if (flags.has('--no-merged')) names = names.filter(b => !isAncestor(repo.commits, repo.branches[b], resolveRef(repo, pos[0] || 'HEAD')));
      const rows = [];
      if (!flags.has('r')) {
        if (!repo.branch && repo.head) rows.push(['* ', repo.rebase ? '(no branch, rebasing ' + repo.rebase.branch + ')' : '(HEAD detached at ' + short(repo.head) + ')', repo.head]);
        for (const b of names) rows.push([b === repo.branch ? '* ' : '  ', b, repo.branches[b]]);
      }
      if (flags.has('a') || flags.has('r')) for (const r of Object.keys(repo.remoteRefs).sort(cmpC)) rows.push(['  ', (flags.has('a') ? 'remotes/' : '') + r, repo.remoteRefs[r]]);
      const w = Math.max(0, ...rows.map(r => r[1].length));
      for (const [mk, nm, h] of rows) {
        if (flags.has('v')) { const up = repo.upstream[nm]; let tr = ''; if (up && flags.has('v') && repo.remoteRefs[up]) { const ah = countOnly(repo.commits, h, repo.remoteRefs[up]), bh = countOnly(repo.commits, repo.remoteRefs[up], h); const parts = []; if (ah) parts.push('ahead ' + ah); if (bh) parts.push('behind ' + bh); if (parts.length) tr = '[' + parts.join(', ') + '] '; } io.out(mk + nm.padEnd(w) + ' ' + short(h) + ' ' + tr + subj(repo.commits[h]) + '\n'); }
        else io.out(mk + nm + '\n');
      }
      return 0;
    }
    case 'merge': {
      if (a.includes('--abort')) {
        if (!repo.merge) { io.err('fatal: There is no merge to abort (MERGE_HEAD missing).\n'); return 128; }
        resetHard(repo.head); return 0;
      }
      if (a.includes('--continue')) return CMDS.git.call(this, ['commit', '--no-edit'], io);
      if (repo.merge || repo.unmerged.size) { if (blockedByConflicts('Merging')) return 128; io.err('fatal: You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.\n'); return 128; }
      let msg = null; const pos = []; let noff = false, ffOnly = false;
      for (let k = 0; k < a.length; k++) { const x = a[k]; if (x === '-m') msg = a[++k]; else if (x === '--no-ff') noff = true; else if (x === '--ff-only') ffOnly = true; else if (x === '--ff' || x === '--no-edit') {} else if (!x.startsWith('-')) pos.push(x); }
      if (!pos.length) { const up = upstreamOf(repo.branch); if (!up) { io.err('fatal: No remote for the current branch.\n'); return 128; } pos.push(up); }
      const label = pos[0]; const target = resolveRef(repo, label);
      const into = repo.branch && repo.branch !== 'main' && repo.branch !== 'master' ? ' into ' + repo.branch : '';
      const def = (repo.remoteRefs[label] !== undefined ? "Merge remote-tracking branch '" + label + "'" : repo.branches[label] !== undefined ? "Merge branch '" + label + "'" : "Merge commit '" + label + "'") + into;
      return doMerge(target, label, msg || def, { noff, ffOnly });
    }
    case 'rebase': {
      if (a.includes('-i') || a.includes('--interactive')) { io.err('error: interactive rebase needs an editor, which the simulator does not have.\nUse a plain `git rebase <branch>` here (for exams: know that -i lets you pick/squash/reword/drop commits).\n'); return 1; }
      if (a.includes('--abort')) {
        if (!repo.rebase) { io.err('fatal: No rebase in progress?\n'); return 128; }
        const rb = repo.rebase; repo.rebase = null; repo.unmerged = new Set();
        resetHard(rb.origHead); repo.branch = rb.branch; repo.branches[rb.branch] = rb.origHead; repo.head = rb.origHead; return 0;
      }
      if (a.includes('--continue') || a.includes('--skip')) {
        if (!repo.rebase) { io.err('fatal: No rebase in progress?\n'); return 128; }
        if (a.includes('--skip')) { repo.unmerged = new Set(); resetHard(repo.head); repo.rebase.current = null; return rebaseStep(); }
        if (repo.unmerged.size) { io.err('error: you must edit all merge conflicts and then\nmark them as resolved using git add\n' + [...repo.unmerged].map(k => k + ': needs merge\n').join('')); return 1; }
        if (hasTrackedChanges() && sameTree(headTree(repo), repo.index)) { io.err('You must edit all merge conflicts and then\nmark them as resolved using git add\n'); return 1; }
        const cur = repo.rebase.current && repo.commits[repo.rebase.current];
        if (cur) {
          if (sameTree(headTree(repo), repo.index)) { io.err("No changes - did you forget to use 'git add'?\nIf there is nothing left to stage, chances are that something else\nalready introduced the same changes; you might want to skip this patch.\n\nhint: Resolve all conflicts manually, mark them as resolved with\nhint: \"git add/rm <conflicted_files>\", then run \"git rebase --continue\".\n"); return 1; }
          const h = newCommit(repo.index, cur.msg, [repo.head], cur.author); repo.head = h;
          io.err('[detached HEAD ' + short(h) + '] ' + subj(cur) + '\n');
        }
        repo.rebase.current = null;
        return rebaseStep();
      }
      const pos = a.filter(x => !x.startsWith('-'));
      if (pos[1]) { const st = CMDS.git.call(this, ['switch', pos[1]], io); if (st) return st; }
      let up = pos[0];
      if (!up) { up = upstreamOf(repo.branch); if (!up) { io.err('There is no tracking information for the current branch.\nPlease specify which branch you want to rebase against.\n\n    git rebase <branch>\n'); return 1; } }
      return startRebase(up, resolveRef(repo, up));
    }
    case 'cherry-pick': {
      if (a.includes('--abort')) { if (!repo.merge || !repo.merge.cherry) { io.err('error: no cherry-pick or revert in progress\n'); return 128; } resetHard(repo.head); return 0; }
      if (a.includes('--continue')) return CMDS.git.call(this, ['commit', '--no-edit'], io);
      if (blockedByConflicts('Cherry-picking')) return 128;
      let st = 0;
      for (const spec of a.filter(x => !x.startsWith('-'))) {
        const h = resolveRef(repo, spec); if (!h) { io.err('fatal: bad revision \'' + spec + '\'\n'); return 128; }
        const c = repo.commits[h]; const H = headTree(repo);
        const r = mergeTrees(treeOf(c.parents[0]), H, c.tree, 'HEAD', short(h) + ' (' + subj(c) + ')');
        const dirty = dirtyAmong(touchedBetween(H, r.work)); if (dirty.length) { io.err('error: your local changes would be overwritten by cherry-pick.\nhint: commit your changes or stash them to proceed.\nfatal: cherry-pick failed\n'); return 128; }
        applyTrees(H, r.tree, r.work);
        if (r.conflicts.length) { repo.unmerged = new Set(r.conflicts.map(x => x.path)); repo.merge = { cherry: true, msg: c.msg, author: c.author }; io.out(conflictReport(r.conflicts)); io.err('error: could not apply ' + short(h) + '... ' + subj(c) + '\nhint: After resolving the conflicts, mark them with\nhint: "git add/rm <pathspec>", then run\nhint: "git cherry-pick --continue".\n'); return 1; }
        if (sameTree(r.tree, H)) { io.err('The previous cherry-pick is now empty, possibly due to conflict resolution.\n'); st = 1; continue; }
        const nh = newCommit(r.tree, c.msg, [repo.head], c.author); moveHead(repo, nh);
        io.out('[' + curName() + ' ' + short(nh) + '] ' + subj(c) + '\n' + diffStat(H, r.tree));
      }
      return st;
    }
    case 'stash': {
      const op = a[0] && !a[0].startsWith('-') ? a[0] : 'push';
      if (op === 'push' || op === 'save') {
        if (!repo.head) { io.err('You do not have the initial commit yet\n'); return 1; }
        if (!hasTrackedChanges()) { io.out('No local changes to save\n'); return 0; }
        const W = work(), H = headTree(repo);
        const wt = new Map(); for (const k of new Set([...H.keys(), ...repo.index.keys()])) { if (W.has(k)) wt.set(k, W.get(k)); }
        const mi = a.indexOf('-m'); const label = mi >= 0 ? 'On ' + curName() + ': ' + a[mi + 1] : 'WIP on ' + curName() + ': ' + short(repo.head) + ' ' + subj(repo.commits[repo.head]);
        repo.stash.unshift({ base: repo.head, work: wt, index: new Map(repo.index), label });
        applyTrees(new Map([...wt]), H); repo.index = new Map(H);
        // remove files that were only added to the index
        for (const k of wt.keys()) if (!H.has(k)) { const r = this.fs.resolve(root + '/' + k, '/'); if (r.node) r.parent.children.delete(r.name); }
        io.out('Saved working directory and index state ' + label + '\n'); return 0;
      }
      if (op === 'list') { repo.stash.forEach((s, i) => io.out('stash@{' + i + '}: ' + s.label + '\n')); return 0; }
      if (op === 'drop' || op === 'clear') { if (!repo.stash.length) { io.err('No stash entries found.\n'); return 1; } if (op === 'clear') repo.stash = []; else { repo.stash.shift(); io.out('Dropped refs/stash@{0}\n'); } return 0; }
      if (op === 'pop' || op === 'apply') {
        const s = repo.stash[0]; if (!s) { io.err('No stash entries found.\n'); return 1; }
        const H = headTree(repo), Bt = treeOf(s.base);
        const r = mergeTrees(Bt, H, s.work, 'Updated upstream', 'Stashed changes');
        const dirty = dirtyAmong(touchedBetween(H, r.work)); if (dirty.length) { io.err('error: Your local changes to the following files would be overwritten by merge:\n' + dirty.map(k => '\t' + k + '\n').join('') + 'Please commit your changes or stash them before you merge.\nAborting\n'); return 1; }
        const put = new Map(), rm = new Map();
        for (const k of new Set([...H.keys(), ...r.work.keys()])) { if (r.work.get(k) === H.get(k)) continue; if (r.work.has(k)) put.set(k, r.work.get(k)); else rm.set(k, ''); }
        setWorktree(this, root, rm, put);
        for (const k of put.keys()) if (!H.has(k)) repo.index.set(k, put.get(k));
        for (const k of rm.keys()) repo.index.delete(k);
        if (r.conflicts.length) { repo.unmerged = new Set(r.conflicts.map(c => c.path)); io.out(conflictReport(r.conflicts)); io.err('The stash entry is kept in case you need it again.\n'); return 1; }
        CMDS.git.call(this, ['status'], { out: io.out, err: io.err });
        if (op === 'pop') { repo.stash.shift(); io.out('Dropped refs/stash@{0} (' + hex(repo.stash.length + 99) + ')\n'); }
        return 0;
      }
      io.err("error: unknown subcommand: '" + op + "'\n"); return 129;
    }
    case 'rev-parse': {
      let abbrev = false, sh = false;
      for (const x of a) {
        if (x === '--abbrev-ref') { abbrev = true; continue; } if (x === '--short') { sh = true; continue; }
        if (x === '--show-toplevel') { io.out(root + '\n'); continue; } if (x === '--is-inside-work-tree') { io.out('true\n'); continue; }
        if (abbrev && x === 'HEAD') { io.out(curName() + '\n'); continue; }
        if (abbrev && /@\{u(pstream)?\}$/.test(x)) { const up = upstreamOf(repo.branch); if (!up) { io.err('fatal: no upstream configured for branch \'' + curName() + "'\n"); return 128; } io.out(up + '\n'); continue; }
        const h = resolveRef(repo, x); if (!h) { io.err("fatal: ambiguous argument '" + x + "': unknown revision or path not in the working tree.\n"); return 128; }
        io.out((sh ? short(h) : h) + '\n');
      }
      return 0;
    }
    case 'merge-base': { const pos = a.filter(x => !x.startsWith('-')); const h = mergeBase(repo.commits, resolveRef(repo, pos[0]), resolveRef(repo, pos[1])); if (a.includes('--is-ancestor')) return isAncestor(repo.commits, resolveRef(repo, pos[0]), resolveRef(repo, pos[1])) ? 0 : 1; if (!h) return 1; io.out(h + '\n'); return 0; }
    case 'remote': {
      if (a[0] === 'add') {
        const [, nm, url] = a; if (!nm || !url) { io.err('usage: git remote add <name> <url>\n'); return 129; }
        if (repo.remotes[nm]) { io.err('error: remote ' + nm + ' already exists.\n'); return 3; }
        repo.remotes[nm] = url; if (!this.fs.remotes[url]) this.fs.remotes[url] = { commits: {}, head: null, branches: {}, created: true }; return 0;
      }
      if (a[0] === 'remove' || a[0] === 'rm') { delete repo.remotes[a[1]]; for (const k of Object.keys(repo.remoteRefs)) if (k.startsWith(a[1] + '/')) setRemoteRef(repo, k, null); return 0; }
      if (a[0] === 'set-url') { repo.remotes[a[1]] = a[2]; if (!this.fs.remotes[a[2]]) this.fs.remotes[a[2]] = { commits: {}, head: null, branches: {} }; return 0; }
      if (a[0] === 'show') { const u = repo.remotes[a[1] || 'origin']; if (!u) { io.err("fatal: '" + a[1] + "' does not appear to be a git repository\n"); return 128; } io.out('* remote ' + (a[1] || 'origin') + '\n  Fetch URL: ' + u + '\n  Push  URL: ' + u + '\n  HEAD branch: main\n'); return 0; }
      for (const [k, v] of Object.entries(repo.remotes)) io.out(a.includes('-v') ? k + '\t' + v + ' (fetch)\n' + k + '\t' + v + ' (push)\n' : k + '\n');
      return 0;
    }
    case 'fetch': case 'pull': {
      let rebase = false, ffOnly = false; const pos = [];
      for (const x of a) { if (x === '--rebase' || x === '-r') rebase = true; else if (x === '--no-rebase') rebase = false; else if (x === '--ff-only') ffOnly = true; else if (x === '--all' || x === '--prune' || x === '-p') {} else if (!x.startsWith('-')) pos.push(x); }
      const rn = pos[0] || (repo.upstream[repo.branch] ? repo.upstream[repo.branch].split('/')[0] : 'origin');
      const url = repo.remotes[rn];
      if (!url) { io.err(sub === 'pull' && !pos[0] ? 'There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\n\n    git pull <remote> <branch>\n' : "fatal: '" + rn + "' does not appear to be a git repository\nfatal: Could not read from remote repository.\n"); return 1; }
      const remote = this.fs.remotes[url];
      if (!remote) { io.err("fatal: repository '" + url + "' not found\n"); return 128; }
      Object.assign(repo.commits, remote.commits);
      let fetchMsg = '';
      for (const [b, h] of Object.entries(remote.branches)) { const k = rn + '/' + b; const old = repo.remoteRefs[k]; if (old !== h) { fetchMsg += old ? '   ' + short(old) + '..' + short(h) + '  ' + b.padEnd(10) + ' -> ' + k + '\n' : ' * [new branch]      ' + b.padEnd(10) + ' -> ' + k + '\n'; setRemoteRef(repo, k, h); } }
      for (const k of Object.keys(repo.remoteRefs)) if (k.startsWith(rn + '/') && a.includes('--prune') && remote.branches[k.slice(rn.length + 1)] === undefined) { fetchMsg += ' - [deleted]         (none)     -> ' + k + '\n'; setRemoteRef(repo, k, null); }
      if (fetchMsg) io.err('From ' + url + '\n' + fetchMsg);
      if (sub === 'fetch') return 0;
      if (blockedByConflicts('Pulling')) return 128;
      const rb = pos[1] || (repo.upstream[repo.branch] ? repo.upstream[repo.branch].slice(rn.length + 1) : (remote.branches[repo.branch] !== undefined ? repo.branch : null));
      if (!rb) { io.err('There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\n\n    git pull ' + rn + ' <branch>\n\nIf you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=' + rn + '/<branch> ' + curName() + '\n'); return 1; }
      const target = remote.branches[rb];
      if (target === undefined) { io.err("fatal: couldn't find remote ref " + rb + '\n'); return 1; }
      if (!fetchMsg) io.err('From ' + url + '\n * branch            ' + rb.padEnd(10) + ' -> FETCH_HEAD\n');
      if (rebase) return startRebase(rn + '/' + rb, target);
      return doMerge(target, rn + '/' + rb, "Merge branch '" + rb + "' of " + url, { ffOnly });
    }
    case 'push': {
      let force = false, lease = false, setUp = false, del = false; const pos = [];
      for (const x of a) {
        if (x === '-f' || x === '--force') force = true; else if (x === '--force-with-lease' || x.startsWith('--force-with-lease=')) lease = true;
        else if (x === '-u' || x === '--set-upstream') setUp = true; else if (x === '-d' || x === '--delete') del = true; else if (x === '--all' || x === '--tags') {}
        else if (x.startsWith('-')) { io.err("error: unknown option `" + x.replace(/^-+/, '') + "'\n"); return 129; }
        else pos.push(x);
      }
      const up = upstreamOf(repo.branch);
      const rn = pos[0] || (up ? up.split('/')[0] : 'origin'); const url = repo.remotes[rn];
      if (!url) { io.err(Object.keys(repo.remotes).length ? "fatal: '" + rn + "' does not appear to be a git repository\nfatal: Could not read from remote repository.\n" : 'fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>\n'); return 128; }
      const remote = this.fs.remotes[url];
      if (!remote) { io.err("remote: Repository not found.\nfatal: repository '" + url + "' not found\n"); return 128; }
      let specs = pos.slice(1);
      if (!specs.length) {
        if (!repo.branch) { io.err('fatal: You are not currently on a branch.\nTo push the history leading to the current (detached HEAD)\nstate now, use\n\n    git push ' + rn + ' HEAD:<name-of-remote-branch>\n'); return 128; }
        if (!up && !setUp) { io.err('fatal: The current branch ' + repo.branch + ' has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream ' + rn + ' ' + repo.branch + '\n\nTo have this happen automatically for branches without a tracking\nupstream, see \'push.autoSetupRemote\' in \'git help config\'.\n'); return 128; }
        specs = [up ? repo.branch + ':' + up.slice(rn.length + 1) : repo.branch];
      }
      let st = 0, report = '';
      for (let spec of specs) {
        let plus = false; if (spec.startsWith('+')) { plus = true; spec = spec.slice(1); }
        let [src, dst] = spec.includes(':') ? spec.split(':') : [spec, spec];
        if (del) { dst = src; src = ''; }
        if (src === 'HEAD') src = repo.branch || 'HEAD';
        if (dst === 'HEAD') dst = repo.branch;
        if (src === '') {
          if (remote.branches[dst] === undefined) { io.err("error: unable to delete '" + dst + "': remote ref does not exist\nerror: failed to push some refs to '" + url + "'\n"); st = 1; continue; }
          delete remote.branches[dst]; if (dst === 'main') remote.head = null; setRemoteRef(repo, rn + '/' + dst, null);
          report += ' - [deleted]         ' + dst + '\n'; continue;
        }
        const h = resolveRef(repo, src);
        if (!h) { io.err('error: src refspec ' + src + ' does not match any\nerror: failed to push some refs to \'' + url + "'\n"); st = 1; continue; }
        const old = remote.branches[dst];
        const known = repo.remoteRefs[rn + '/' + dst];
        if (old === h) { if (setUp && repo.branches[src] !== undefined) repo.upstream[src] = rn + '/' + dst; continue; }
        let forced = false;
        if (old && !isAncestor(repo.commits, old, h)) {
          if (lease && !force && !plus) {
            if (known !== old) { io.err('To ' + url + '\n ! [rejected]        ' + src + ' -> ' + dst + ' (stale info)\nerror: failed to push some refs to \'' + url + "'\n"); st = 1; continue; }
            forced = true;
          } else if (force || plus) forced = true;
          else {
            const why = known === old ? 'non-fast-forward' : 'fetch first';
            io.err('To ' + url + '\n ! [rejected]        ' + src + ' -> ' + dst + ' (' + why + ")\nerror: failed to push some refs to '" + url + "'\n" + (why === 'fetch first' ? "hint: Updates were rejected because the remote contains work that you do not\nhint: have locally. This is usually caused by another repository pushing to\nhint: the same ref. Integrate the remote changes (e.g.\nhint: 'git pull ...') before pushing again.\n" : "hint: Updates were rejected because the tip of your current branch is behind\nhint: its remote counterpart. If you want to integrate the remote changes,\nhint: use 'git pull' before pushing again.\n"));
            st = 1; continue;
          }
        }
        Object.assign(remote.commits, repo.commits);
        remote.branches[dst] = h; if (dst === 'main') remote.head = h;
        (remote.pushLog = remote.pushLog || []).push({ branch: dst, from: old || null, to: h, forced, lease: lease && forced });
        setRemoteRef(repo, rn + '/' + dst, h);
        report += old ? (forced ? ' + ' + short(old) + '...' + short(h) + ' ' + src + ' -> ' + dst + ' (forced update)\n' : '   ' + short(old) + '..' + short(h) + '  ' + src + ' -> ' + dst + '\n') : ' * [new branch]      ' + src + ' -> ' + dst + '\n';
        if (setUp && repo.branches[src] !== undefined) { repo.upstream[src] = rn + '/' + dst; report += "branch '" + src + "' set up to track '" + rn + '/' + dst + "'.\n"; }
      }
      if (!report && !st) io.err('Everything up-to-date\n');
      else if (report) io.err('Enumerating objects: 5, done.\nWriting objects: 100% (3/3), done.\nTo ' + url + '\n' + report);
      return st;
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
  // commitsSpec: [{msg, files:{path:content}, del:[paths]}] cumulative trees on main
  const d = fs.mkdirs(dir); const g = new Node('dir', 0o755);
  const repo = newRepo();
  let tree = {};
  for (const c of commitsSpec) { tree = Object.assign({}, tree, c.files); for (const k of c.del || []) delete tree[k]; makeCommit(repo, tree, c.msg, repo.head, c.author); }
  if (repo.head) repo.branches.main = repo.head;
  repo.index = new Map(Object.entries(tree));
  for (const [p, c] of Object.entries(tree)) fs.put(dir + '/' + p, c);
  g.git = repo; g.children.set('HEAD', Object.assign(new Node('file', 0o644), { content: 'ref: refs/heads/main\n' })); d.children.set('.git', g);
  return repo;
}
function makeRemote(fs, url, commitsSpec) {
  const r = { commits: {}, head: null, branches: {} }; let tree = {};
  for (const c of commitsSpec) { tree = Object.assign({}, tree, c.files); for (const k of c.del || []) delete tree[k]; makeCommit(r, tree, c.msg, r.head, c.author); }
  if (r.head) r.branches.main = r.head;
  fs.remotes[url] = r; return r;
}
function addRemoteCommit(remote, files, msg, author) {
  const tree = Object.assign({}, Object.fromEntries(remote.head ? remote.commits[remote.head].tree : []), files);
  const h = makeCommit(remote, tree, msg, remote.head, author); if (remote.branches) remote.branches.main = h; return h;
}
// commit onto any branch of a local repo or remote store (does not touch the worktree)
function commitOn(store, branch, files, msg, author, del) {
  if (!store.branches) store.branches = {};
  if (store.branches.main === undefined && store.head && (store.branch === undefined || store.branch === 'main')) store.branches.main = store.head;
  const tip = store.branches[branch];
  const tree = Object.assign({}, Object.fromEntries(tip ? store.commits[tip].tree : []), files);
  for (const k of del || []) delete tree[k];
  const keepHead = store.head;
  const h = makeCommit(store, tree, msg, tip, author);
  store.branches[branch] = h;
  const isCur = store.branch !== undefined ? store.branch === branch : branch === 'main';
  store.head = isCur ? h : keepHead;
  return h;
}
function branchFrom(store, name, from) { store.branches[name] = store.branches[from] !== undefined ? store.branches[from] : from; return store.branches[name]; }
// make the worktree + index match the checked-out commit (use after building history in setup)
function syncWorktree(fs, dir, repo) {
  const d = fs.get(dir, HOME);
  for (const k of [...d.children.keys()]) if (k !== '.git') d.children.delete(k);
  const t = repo.head ? repo.commits[repo.head].tree : new Map();
  for (const [p, c] of t) fs.put(dir + '/' + p, c);
  repo.index = new Map(t);
}
function cloneInto(fs, dir, url) {
  // like `git clone url dir` done before the exercise starts
  const remote = normRemote(fs.remotes[url]);
  const repo = makeLocalRepo(fs, dir, []);
  Object.assign(repo.commits, remote.commits); repo.remotes.origin = url;
  for (const [b, h] of Object.entries(remote.branches)) setRemoteRef(repo, 'origin/' + b, h);
  repo.head = remote.head; repo.branches.main = remote.head; repo.upstream.main = 'origin/main';
  syncWorktree(fs, dir, repo);
  return repo;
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
    procs: () => fs.procs,
    proc: pid => fs.proc(pid),
    alive: comm => fs.procs.some(p => p.comm === comm),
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
  commitOn, branchFrom, syncWorktree, cloneInto, makeTar, makeGz, makeZip, b64enc, b64dec, normRepo, resolveRef, isAncestor, merge3, SIGNAMES,
  reset() { hashSeed = 4242; clock = Date.UTC(2026, 11, 7, 4, 30, 0); } };
})(typeof window !== 'undefined' ? window : globalThis);
