/* S&AI Practice Lab — original practice questions modelled on the Medium/Hard exam patterns */
(function (G) {
'use strict';
const { makeLocalRepo, makeRemote, addRemoteCommit } = G.SAI;
const noRmR = H => !H.usedCmd(/\brm\s+(-\w*[rR]|--recursive)/);

const Q = [];

/* =============================== MEDIUM — CLI =============================== */
Q.push({
  id: 'kiosk-hidden', title: 'The Kiosk With Secret Settings', difficulty: 'medium', topics: ['ls -a', 'cat', 'Hidden files'],
  statement: `
<p>The canteen's self-order kiosk keeps its settings in a folder called <code>kiosk</code>. The vendor says the folder has <b>only two files</b>, but the kiosk still connects to a database, so some files must be hidden.</p>
<p><b>Given Directory Structure:</b></p>
<pre>kiosk/
├── menu.txt
├── prices.csv
├── .db_url
├── .cache_key
└── .last_run</pre>
<p><b>Tasks</b> (run everything from the current directory, <i>outside</i> <code>kiosk/</code>):</p>
<ol>
<li>List <b>every</b> entry of <code>kiosk/</code>, including hidden ones and the <code>.</code> / <code>..</code> entries, and save the output in <code>kiosk_listing.txt</code>.</li>
<li>Save the contents of <code>.db_url</code> followed by the contents of <code>.cache_key</code> (in that order) in <code>secrets_combined.txt</code>.</li>
<li>Create <code>inspection.txt</code> containing exactly <code>Kiosk Inspected</code>.</li>
</ol>
<p><b>Important:</b> no file inside <code>kiosk/</code> may be modified.</p>`,
  setup(fs) {
    fs.put('kiosk/menu.txt', 'Masala Dosa 60\nIdli 40\nFilter Coffee 25\n');
    fs.put('kiosk/prices.csv', 'item,price\ndosa,60\nidli,40\n');
    fs.put('kiosk/.db_url', 'DB_URL=postgres://canteen-db:5432/orders\n');
    fs.put('kiosk/.cache_key', 'CACHE_KEY=c4f9a1e7\n');
    fs.put('kiosk/.last_run', '2026-12-06T22:14:09\n');
  },
  checks: [
    ['kiosk_listing.txt lists all 7 entries (., .., hidden and visible), one per line', H => { const l = H.lines(H.read('kiosk_listing.txt')); return !!l && ['.', '..', '.cache_key', '.db_url', '.last_run', 'menu.txt', 'prices.csv'].every(x => l.includes(x)); }],
    ['secrets_combined.txt = .db_url then .cache_key', H => H.read('secrets_combined.txt') === H.orig('kiosk/.db_url') + H.orig('kiosk/.cache_key')],
    ['inspection.txt contains exactly "Kiosk Inspected"', H => H.eqText(H.read('inspection.txt'), 'Kiosk Inspected')],
    ['Every file in kiosk/ is unchanged', H => ['menu.txt', 'prices.csv', '.db_url', '.cache_key', '.last_run'].every(f => H.same('kiosk/' + f)) && H.ls('kiosk').length === 5],
  ],
  hints: ['<code>ls -a</code> shows hidden files and the <code>.</code> and <code>..</code> entries.', '<code>cat a b &gt; c</code> writes a and b into c in that order.'],
  solution: `ls -a kiosk > kiosk_listing.txt
cat kiosk/.db_url kiosk/.cache_key > secrets_combined.txt
echo "Kiosk Inspected" > inspection.txt`
});

Q.push({
  id: 'readable-badge', title: 'The Only Readable Badge File', difficulty: 'medium', topics: ['find', 'Permissions', 'cut'],
  statement: `
<p>Campus security archived years of visitor-badge logs under <code>badge_archive/</code>. The archive script locked almost every log with <code>chmod 000</code>, but one file was missed. That file holds the master badge ID the guards need tonight.</p>
<p>Security remembers just one thing: <b>the master badge ID is in the only readable file anywhere in the <code>badge_archive/</code> tree.</b> It is on a line like:</p>
<pre>MASTER_BADGE=NST-XXXX-XXXX</pre>
<p><b>Tasks:</b></p>
<ol>
<li>Explore <code>badge_archive/</code> and find the readable file.</li>
<li>Create <code>badge.txt</code> in the current directory containing <b>only the value</b> after <code>MASTER_BADGE=</code>.</li>
</ol>
<p><b>Requirements:</b> do not modify, move or chmod any existing file. <code>badge.txt</code> must contain only the value (a single trailing newline is accepted).</p>`,
  setup(fs) {
    const yrs = ['2023', '2024', '2025'], qs = ['q1', 'q2', 'q3', 'q4'];
    let k = 0;
    for (const y of yrs) for (const q of qs) for (const g of ['gate_a', 'gate_b']) {
      for (let i = 1; i <= 3; i++) { k++; fs.put(`badge_archive/${y}/${q}/${g}/log_${i}.txt`, `visitor_${k}\nMASTER_BADGE=NST-${(1000 + k * 37) % 9999}-OLD${k}\n`, 0o000); }
    }
    fs.put('badge_archive/2025/q3/gate_b/.retry/log_7.txt', 'guard on duty: Rao\nMASTER_BADGE=NST-7731-QXZ9\nshift: night\n', 0o444);
    fs.put('badge_archive/README', 'archived by badge-rotator v2\n', 0o000);
  },
  checks: [
    ['badge.txt contains only NST-7731-QXZ9', H => { const c = H.read('badge.txt'); return c === 'NST-7731-QXZ9' || c === 'NST-7731-QXZ9\n'; }],
    ['No existing file was modified or chmod-ed', H => H.walk('badge_archive').every(p => H.same('badge_archive/' + p))],
  ],
  hints: ['<code>find DIR -type f -readable</code> lists only files you can read.', 'Hidden directories are searched by <code>find</code> and <code>grep -r</code>, but <code>ls</code> skips them unless you use <code>-a</code>.', '<code>grep -rh KEY dir 2&gt;/dev/null | cut -d= -f2</code> prints just the value.'],
  solution: `find badge_archive -type f -readable
grep -rh "MASTER_BADGE=" badge_archive 2>/dev/null | cut -d= -f2 > badge.txt
cat badge.txt`
});

Q.push({
  id: 'incident-code', title: 'Trace the Incident Code', difficulty: 'medium', topics: ['grep -r', 'cut', 'Pipes'],
  statement: `
<p>Last night the hostel Wi-Fi controller crashed. Before rebooting, the monitoring agent wrote diagnostic logs across many folders in <code>netlogs/</code>. Exactly <b>one</b> line in the whole tree has the incident code the vendor wants:</p>
<pre>INCIDENT_CODE=&lt;value&gt;</pre>
<p>Other files mention incidents in other formats (lowercase keys, comments and so on). Only the line that <b>starts</b> with the exact uppercase key <code>INCIDENT_CODE=</code> counts.</p>
<p><b>Tasks:</b></p>
<ol>
<li>Search the <code>netlogs/</code> tree and find the incident code line.</li>
<li>Save only the value (without <code>INCIDENT_CODE=</code>) in <code>incident.txt</code> in the current directory.</li>
<li>Save the <b>path of the file</b> that contained it (as printed by <code>grep -rl</code> from the current directory, e.g. <code>netlogs/…</code>) in <code>source.txt</code>.</li>
</ol>`,
  setup(fs) {
    const nodes = ['ap-block-a', 'ap-block-b', 'ap-block-c', 'core-switch'];
    const days = ['2026-12-05', '2026-12-06'];
    for (const n of nodes) for (const d of days) {
      fs.put(`netlogs/${n}/${d}/syslog.log`, `${d} 01:00 ${n} link up\n${d} 01:05 ${n} dhcp lease renewed\n`);
      fs.put(`netlogs/${n}/${d}/auth.log`, `${d} 02:11 ${n} radius ok\n# incident_code=not-this-one\n`);
    }
    fs.put('netlogs/core-switch/2026-12-06/kernel.log', '2026-12-06 03:14 core-switch watchdog timeout\n2026-12-06 03:14 dumping state\nINCIDENT_CODE=WIFI-0611-KAPPA\n2026-12-06 03:15 reboot scheduled\n');
    fs.put('netlogs/README.md', 'Format reminder: lines look like "  INCIDENT_CODE= <code>" in old firmware (ignore)\n');
  },
  checks: [
    ['incident.txt contains only WIFI-0611-KAPPA', H => { const c = H.read('incident.txt'); return c === 'WIFI-0611-KAPPA' || c === 'WIFI-0611-KAPPA\n'; }],
    ['source.txt contains netlogs/core-switch/2026-12-06/kernel.log', H => H.eqText(H.read('source.txt'), 'netlogs/core-switch/2026-12-06/kernel.log')],
    ['netlogs/ was not modified', H => H.walk('netlogs').every(p => H.same('netlogs/' + p))],
  ],
  hints: ['Anchor the pattern with <code>^</code> so only lines that <b>start</b> with the key match: <code>grep -r "^INCIDENT_CODE=" netlogs</code>.', '<code>-h</code> hides file names and <code>-l</code> prints only the file names.'],
  solution: `grep -rh "^INCIDENT_CODE=" netlogs | cut -d= -f2 > incident.txt
grep -rl "^INCIDENT_CODE=" netlogs > source.txt
cat incident.txt source.txt`
});

Q.push({
  id: 'site-generator', title: 'Repair the Site Generator', difficulty: 'medium', topics: ['Scripts', 'chmod +x', 'PATH', 'Heredoc'],
  statement: `
<p>The web club uses a command called <code>new-site</code> to scaffold every event microsite. New members report that the generated sites have wrongly named folders, are missing files, and that the command sometimes won't even run.</p>
<p><b>Tasks:</b></p>
<ol>
<li>Locate the <code>new-site</code> command (it lives somewhere in your home directory, in a folder on your <code>$PATH</code>).</li>
<li>Inspect the script.</li>
<li>Fix every problem in the script (rewrite the file; editors are not available, so use <code>cat &gt; file &lt;&lt; 'EOF'</code> or <code>echo</code>/<code>printf</code>).</li>
<li>Make sure the command can be executed.</li>
<li>Run the command from the current (home) directory to generate the site.</li>
</ol>
<p><b>Expected structure</b> (created in the directory you run the command from):</p>
<pre>site/
├── assets/
├── pages/
├── styles/
├── index.html
└── robots.txt</pre>
<p><b>Expected <code>index.html</code> content:</b></p><pre>&lt;h1&gt;Fest 2026&lt;/h1&gt;</pre>
<p><b>Expected <code>robots.txt</code> content:</b></p><pre>User-agent: *</pre>
<p><b>Requirements:</b> directory names must match exactly, no extra wrongly named folders may remain inside <code>site/</code>, and running <code>new-site</code> again in an empty directory must produce the same structure.</p>`,
  setup(fs) {
    fs.put('bin/new-site', '#!/bin/bash\n# scaffold an event microsite\nmkdir site\nmkdir site/asset\nmkdir site/page\necho "<h1>Fest 2025</h1>" > site/index.htm\necho "User-agent: *" > site/robot.txt\n', 0o644);
    fs.put('bin/README.txt', 'Club tools. Ask the web lead before editing.\n');
  },
  checks: [
    ['bin/new-site is executable by its owner', H => (H.mode('bin/new-site') & 0o100) !== 0],
    ['site/ has exactly assets/, pages/, styles/, index.html, robots.txt', H => JSON.stringify(H.ls('site')) === JSON.stringify(['assets', 'index.html', 'pages', 'robots.txt', 'styles']) && ['assets', 'pages', 'styles'].every(d => H.isDir('site/' + d))],
    ['index.html contains exactly <h1>Fest 2026</h1>', H => H.eqText(H.read('site/index.html'), '<h1>Fest 2026</h1>')],
    ['robots.txt contains exactly User-agent: *', H => H.eqText(H.read('site/robots.txt'), 'User-agent: *')],
    ['Re-running `new-site` in an empty folder produces the correct site', H => {
      const fs2 = H.fs.clone(); fs2.mkdirs('/home/student/fresh_check');
      const sh = new G.SAI.Shell(fs2, { cwd: '/home/student/fresh_check' }); sh.run('new-site');
      const s = fs2.get('/home/student/fresh_check/site', '/');
      if (!s) return false;
      const names = [...s.children.keys()].sort();
      return JSON.stringify(names) === JSON.stringify(['assets', 'index.html', 'pages', 'robots.txt', 'styles']) && s.children.get('index.html').content.trim() === '<h1>Fest 2026</h1>';
    }],
  ],
  hints: ['<code>echo $PATH</code> lists the folders searched for commands. Is <code>~/bin</code> one of them?', 'A script runs as a command only if it has the execute bit: <code>chmod +x</code>.', 'Use <code>mkdir -p</code> in the script so a second run does not fail.', 'Quote <code>User-agent: *</code> so the <code>*</code> is not expanded as a wildcard.'],
  solution: `cat bin/new-site
cat > bin/new-site << 'EOF'
#!/bin/bash
mkdir -p site/assets site/pages site/styles
echo "<h1>Fest 2026</h1>" > site/index.html
echo "User-agent: *" > site/robots.txt
EOF
chmod +x bin/new-site
new-site
ls -R site`
});

Q.push({
  id: 'photo-shoot', title: 'Photo Club Shoot Organizer', difficulty: 'medium', topics: ['mkdir', 'cp', 'mv', 'rm'],
  statement: `
<p>The photo club wants every shoot folder organised the same way. Build it from scratch.</p>
<p><b>Steps to follow:</b></p>
<ol>
<li>Create a folder called <code>shoot_day1</code>.</li>
<li>Inside it, create three files: <code>img_01.raw</code>, <code>img_02.raw</code>, <code>img_03.raw</code>.</li>
<li>Make a copy of <code>img_01.raw</code> named <code>img_01_backup.raw</code>.</li>
<li>Create a folder <code>rejected</code> inside <code>shoot_day1</code> and move <code>img_03.raw</code> into it.</li>
<li>Rename <code>img_02.raw</code> to <code>cover.raw</code>.</li>
<li>Create a folder <code>edits</code> inside <code>shoot_day1</code> and copy <code>cover.raw</code> into it as <code>cover_edit.raw</code>.</li>
<li>Delete <code>img_01_backup.raw</code>.</li>
</ol>
<p><b>Final structure must be exactly:</b></p>
<pre>shoot_day1/
├── cover.raw
├── edits/
│   └── cover_edit.raw
├── img_01.raw
└── rejected/
    └── img_03.raw</pre>`,
  setup(fs) {},
  checks: [
    ['shoot_day1/ contains exactly cover.raw, edits/, img_01.raw, rejected/', H => JSON.stringify(H.ls('shoot_day1')) === JSON.stringify(['cover.raw', 'edits', 'img_01.raw', 'rejected'])],
    ['edits/ contains only cover_edit.raw', H => JSON.stringify(H.ls('shoot_day1/edits')) === '["cover_edit.raw"]'],
    ['rejected/ contains only img_03.raw', H => JSON.stringify(H.ls('shoot_day1/rejected')) === '["img_03.raw"]'],
    ['img_02.raw and img_01_backup.raw no longer exist', H => !H.exists('shoot_day1/img_02.raw') && !H.exists('shoot_day1/img_01_backup.raw')],
  ],
  hints: ['<code>mv old new</code> renames a file, and <code>mv file dir/</code> moves it.', 'Use <code>ls -R shoot_day1</code> to check your work.'],
  solution: `mkdir shoot_day1
cd shoot_day1
touch img_01.raw img_02.raw img_03.raw
cp img_01.raw img_01_backup.raw
mkdir rejected
mv img_03.raw rejected/
mv img_02.raw cover.raw
mkdir edits
cp cover.raw edits/cover_edit.raw
rm img_01_backup.raw
ls -R`
});

/* =========================== MEDIUM — PERMISSIONS =========================== */
Q.push({
  id: 'locked-templates', title: 'Replace the Locked Invoice Template', difficulty: 'medium', topics: ['chmod', 'rm', 'Directory permissions'],
  statement: `
<p>The accounts team's <code>templates/</code> folder is locked so nobody adds files by accident. A broken invoice template is stuck inside it. The template itself is read-only and the folder has no write permission.</p>
<p>Remember: <b>deleting or creating a file needs write permission on the directory</b>, not on the file.</p>
<p><b>Given Directory Structure:</b></p>
<pre>templates/          (chmod 555)
├── invoice_old.txt (chmod 444, broken)
└── terms.txt       (chmod 644)</pre>
<p><b>Tasks:</b></p>
<ol>
<li>Delete <code>templates/invoice_old.txt</code>.</li>
<li>Create <code>templates/invoice_v2.txt</code> containing exactly <code>Invoice Template v2</code>.</li>
<li>Using chmod, set <code>invoice_v2.txt</code> to: read and write for user, read for group, nothing for others.</li>
<li><code>terms.txt</code> must remain untouched.</li>
<li>Restore <code>templates/</code> to read and execute for user, group and others.</li>
</ol>`,
  setup(fs) {
    fs.put('templates/invoice_old.txt', 'INVOICE #### ERR\n', 0o444);
    fs.put('templates/terms.txt', 'Payment due in 30 days.\n', 0o644);
    fs.get('templates').mode = 0o555;
  },
  checks: [
    ['invoice_old.txt is deleted', H => !H.exists('templates/invoice_old.txt')],
    ['invoice_v2.txt contains exactly "Invoice Template v2"', H => H.eqText(H.read('templates/invoice_v2.txt'), 'Invoice Template v2')],
    ['invoice_v2.txt has permissions 640', H => H.mode('templates/invoice_v2.txt') === 0o640],
    ['terms.txt is unchanged (content and 644)', H => H.same('templates/terms.txt')],
    ['templates/ is restored to 555', H => H.mode('templates') === 0o555],
  ],
  hints: ['<code>chmod u+w templates</code> first, then do the work, then <code>chmod 555 templates</code>.'],
  solution: `chmod u+w templates
rm templates/invoice_old.txt
echo "Invoice Template v2" > templates/invoice_v2.txt
chmod 640 templates/invoice_v2.txt
chmod 555 templates
ls -l templates`
});

Q.push({
  id: 'lab-matrix', title: 'Research Lab Access Matrix', difficulty: 'medium', topics: ['chmod', 'Wildcards', 'Octal modes'],
  statement: `
<p>The AI research lab shares one project folder between researchers (owner), lab assistants (group) and visiting students (others). Set each part of the project to the right permissions.</p>
<p><b>Given Directory Structure:</b></p>
<pre>ailab/
├── train/
│   ├── train.sh
│   ├── eval.sh
│   └── sweep.sh
├── data/
│   ├── images.csv
│   └── labels.csv
├── notebooks/
│   ├── explore.ipynb
│   └── results.ipynb
└── README.md</pre>
<p>Everything starts with default permissions (<code>644</code> for files, <code>755</code> for directories). Apply these rules:</p>
<ul>
<li><b>Every <code>.sh</code> script in <code>train/</code>:</b> owner read, write, execute; group read, execute; others nothing.</li>
<li><b>The <code>data/</code> directory itself:</b> owner and group read, write, execute; others nothing.</li>
<li><b>Every <code>.csv</code> file inside <code>data/</code>:</b> owner and group read, write; others nothing.</li>
<li><b>Every notebook (<code>.ipynb</code>):</b> owner and group read, write; others read only.</li>
<li><b><code>README.md</code>:</b> read-only for everyone.</li>
<li><b>The <code>ailab/</code> directory itself:</b> owner full; group read, execute; others execute only.</li>
</ul>
<p>Run your commands from <b>outside</b> <code>ailab/</code> (paths start with <code>ailab/…</code>). Wildcards are allowed.</p>`,
  setup(fs) {
    for (const f of ['train.sh', 'eval.sh', 'sweep.sh']) fs.put('ailab/train/' + f, '#!/bin/bash\necho ' + f + '\n');
    fs.put('ailab/data/images.csv', 'id,path\n'); fs.put('ailab/data/labels.csv', 'id,label\n');
    fs.put('ailab/notebooks/explore.ipynb', '{}\n'); fs.put('ailab/notebooks/results.ipynb', '{}\n');
    fs.put('ailab/README.md', '# AI Lab\n');
  },
  checks: [
    ['All train/*.sh are 750', H => ['train.sh', 'eval.sh', 'sweep.sh'].every(f => H.mode('ailab/train/' + f) === 0o750)],
    ['data/ directory is 770', H => H.mode('ailab/data') === 0o770],
    ['All data/*.csv are 660', H => ['images.csv', 'labels.csv'].every(f => H.mode('ailab/data/' + f) === 0o660)],
    ['All notebooks are 664', H => ['explore.ipynb', 'results.ipynb'].every(f => H.mode('ailab/notebooks/' + f) === 0o664)],
    ['README.md is 444', H => H.mode('ailab/README.md') === 0o444],
    ['ailab/ is 751', H => H.mode('ailab') === 0o751],
    ['train/ and notebooks/ directories are still 755', H => H.mode('ailab/train') === 0o755 && H.mode('ailab/notebooks') === 0o755],
  ],
  hints: ['Each digit is r=4 + w=2 + x=1 for owner, group and others. For example rwx r-x --- = 750.', 'Be careful with <code>chmod -R 770 ailab/data</code>: it would also make the CSV files executable.'],
  solution: `chmod 750 ailab/train/*.sh
chmod 770 ailab/data
chmod 660 ailab/data/*.csv
chmod 664 ailab/notebooks/*.ipynb
chmod 444 ailab/README.md
chmod 751 ailab
ls -lR ailab`
});

Q.push({
  id: 'intern-handover', title: 'Intern Handover Kit', difficulty: 'medium', topics: ['chmod', 'mv', 'Append'],
  statement: `
<p>An intern is leaving, and you are packing their handover folder. All files and directories currently have default permissions (<code>644</code> files, <code>755</code> directories).</p>
<pre>handover/
├── keys/
│   ├── api_key.txt
│   └── vpn_config.txt
├── timesheets/
│   └── week_49.txt
└── closed/</pre>
<p>Perform the following operations <b>in order</b>:</p>
<ol>
<li>Set <code>keys/api_key.txt</code> so the owner can read and write, and group and others have no access.</li>
<li>Set <code>keys/vpn_config.txt</code> so the owner has read and execute only, the group has read only, and others have no access.</li>
<li>Move the entire <code>timesheets/</code> directory into <code>closed/</code> (result: <code>handover/closed/timesheets/week_49.txt</code>).</li>
<li>Append the exact line <code>Rotated by mentor</code> to <code>keys/api_key.txt</code> without removing its existing content.</li>
<li>Inside <code>closed/timesheets/</code>, create <code>summary.txt</code> containing exactly <code>Timesheets Closed</code>, readable and writable only by the owner.</li>
<li>Finally, lock the <code>keys/</code> directory so only the owner can read, write and enter it.</li>
</ol>`,
  setup(fs) {
    fs.put('handover/keys/api_key.txt', 'API_KEY=sk-test-91x\n');
    fs.put('handover/keys/vpn_config.txt', 'remote vpn.campus.edu 1194\n');
    fs.put('handover/timesheets/week_49.txt', 'Mon 8h\nTue 7h\n');
    fs.mkdirs('handover/closed');
  },
  checks: [
    ['api_key.txt is 600', H => H.mode('handover/keys/api_key.txt') === 0o600],
    ['vpn_config.txt is 540', H => H.mode('handover/keys/vpn_config.txt') === 0o540],
    ['timesheets/ moved to closed/timesheets/ with week_49.txt', H => !H.exists('handover/timesheets') && H.read('handover/closed/timesheets/week_49.txt') === H.orig('handover/timesheets/week_49.txt')],
    ['api_key.txt keeps its content and ends with "Rotated by mentor"', H => H.read('handover/keys/api_key.txt') === H.orig('handover/keys/api_key.txt') + 'Rotated by mentor\n'],
    ['closed/timesheets/summary.txt = "Timesheets Closed" with 600', H => H.eqText(H.read('handover/closed/timesheets/summary.txt'), 'Timesheets Closed') && H.mode('handover/closed/timesheets/summary.txt') === 0o600],
    ['keys/ directory is 700', H => H.mode('handover/keys') === 0o700],
  ],
  hints: ['Owner r-x = 5, group r-- = 4, others --- = 0, so 540.', 'Use <code>&gt;&gt;</code> to append. A single <code>&gt;</code> replaces the whole file.'],
  solution: `cd handover
chmod 600 keys/api_key.txt
chmod 540 keys/vpn_config.txt
mv timesheets closed/
echo "Rotated by mentor" >> keys/api_key.txt
echo "Timesheets Closed" > closed/timesheets/summary.txt
chmod 600 closed/timesheets/summary.txt
chmod 700 keys`
});

/* ================================ MEDIUM — GIT ================================ */
Q.push({
  id: 'git-two-commits', title: 'Split the Work Into Two Commits', difficulty: 'medium', topics: ['git add', 'git commit', 'git log'],
  statement: `
<p>A Git repository <code>notes-app</code> already exists in the current directory with one commit. It contains <code>index.html</code> and <code>app.js</code>. There is also an <b>untracked</b> file <code>scratch.txt</code> with your personal notes. It must never be committed.</p>
<p><b>Tasks:</b></p>
<ol>
<li>Go into <code>notes-app</code>.</li>
<li>Add some content to <code>index.html</code>, stage <b>only</b> <code>index.html</code>, and commit with the message <code>Update homepage</code>.</li>
<li>Then add some content to <code>app.js</code>, stage <b>only</b> <code>app.js</code>, and commit with the message <code>Add note saving logic</code>.</li>
<li>Finally run <code>git log --oneline</code> to view the history.</li>
</ol>`,
  setup(fs) {
    makeLocalRepo(fs, 'notes-app', [{ msg: 'Initial commit', files: { 'index.html': '<h1>Notes</h1>\n', 'app.js': '' } }]);
    fs.put('notes-app/scratch.txt', 'todo: ask about deadline\n');
  },
  checks: [
    ['Repository has exactly 3 commits', H => H.chain(H.repo('notes-app')).length === 3],
    ['2nd commit is "Update homepage" and changes only index.html', H => { const c = H.chain(H.repo('notes-app')); if (c.length < 3) return false; const k = c[1], p = c[2]; return k.msg === 'Update homepage' && [...new Set([...k.tree.keys(), ...p.tree.keys()])].filter(f => k.tree.get(f) !== p.tree.get(f)).join() === 'index.html'; }],
    ['Latest commit is "Add note saving logic" and changes only app.js', H => { const c = H.chain(H.repo('notes-app')); if (c.length < 2) return false; const k = c[0], p = c[1]; return k.msg === 'Add note saving logic' && [...new Set([...k.tree.keys(), ...p.tree.keys()])].filter(f => k.tree.get(f) !== p.tree.get(f)).join() === 'app.js'; }],
    ['app.js is not empty in the latest commit', H => !!(H.tree(H.repo('notes-app')).get('app.js') || '').trim()],
    ['scratch.txt was never committed', H => H.chain(H.repo('notes-app')).every(c => !c.tree.has('scratch.txt'))],
    ['git log --oneline was run', H => H.usedCmd(/git\s+log\s+--oneline/)],
  ],
  hints: ['<code>git add .</code> would also stage <code>scratch.txt</code>. Name the file instead: <code>git add index.html</code>.', 'Run <code>git status</code> before each commit to see what is staged.'],
  solution: `cd notes-app
echo "<p>All your notes in one place</p>" >> index.html
git add index.html
git commit -m "Update homepage"
echo "function saveNote(n) { localStorage.setItem('note', n); }" >> app.js
git add app.js
git commit -m "Add note saving logic"
git log --oneline`
});

Q.push({
  id: 'git-inventory-team', title: 'Join the Inventory Team', difficulty: 'medium', topics: ['git clone', 'git pull', 'git push', 'Selective staging'],
  statement: `
<p>You are taking over part of the canteen inventory service. Clone <code>https://github.com/canteen-ops/inventory-api.git</code> and <code>cd</code> into <code>inventory-api</code>. A teammate usually pushes a hotfix right after anyone clones, so run <code>git pull</code> to be safe.</p>
<p>The cloned <code>src/items.js</code> and <code>src/orders.js</code> are empty stubs. Write real content into <b>each</b> of them before staging (for example <code>echo "export const items = [];" &gt; src/items.js</code>). Do not commit until both files have content.</p>
<p>Your local build also changes <code>dist/bundle.js</code>. Simulate it with <code>echo "// rebuilt" &gt;&gt; dist/bundle.js</code>. You will also create a private file <code>.env.local</code> containing <code>DB_PASS=localdev</code>. <b>Never stage <code>dist/bundle.js</code> or <code>.env.local</code>.</b></p>
<p>Stage only <code>src/items.js</code> and <code>src/orders.js</code>, commit with the message <code>Add inventory core modules</code>, and push. The remote is already configured by the clone.</p>
<p>Finally run <code>git log</code> and <code>git remote -v</code> to confirm.</p>`,
  setup(fs) {
    const url = 'https://github.com/canteen-ops/inventory-api.git';
    const r = makeRemote(fs, url, [
      { msg: 'Initial project skeleton', files: { 'README.md': '# Inventory API\n', 'src/items.js': '', 'src/orders.js': '', 'dist/bundle.js': '/* bundle v1 */\n', 'package.json': '{ "name": "inventory-api" }\n' } },
      { msg: 'Add stock rules doc', files: { 'docs/stock.md': 'Reorder at 20 units\n' } },
    ]);
    r.onClone = (rem) => addRemoteCommit(rem, { 'src/rounding.js': 'export const round = x => Math.round(x * 100) / 100;\n' }, 'Hotfix: price rounding', 'Priya <priya@canteen.dev>');
  },
  checks: [
    ['Repository cloned into inventory-api/', H => !!H.repo('inventory-api')],
    ["Teammate's hotfix was pulled (src/rounding.js exists locally)", H => H.isFile('inventory-api/src/rounding.js')],
    ['Remote latest commit is "Add inventory core modules"', H => { const r = H.remote('https://github.com/canteen-ops/inventory-api.git'); return r.commits[r.head].msg === 'Add inventory core modules'; }],
    ['Pushed src/items.js and src/orders.js both have content', H => { const t = H.tree(H.remote('https://github.com/canteen-ops/inventory-api.git')); return !!(t.get('src/items.js') || '').trim() && !!(t.get('src/orders.js') || '').trim(); }],
    ['Pushed commit changes only src/items.js and src/orders.js', H => { const r = H.remote('https://github.com/canteen-ops/inventory-api.git'); const c = r.commits[r.head]; const p = r.commits[c.parents[0]]; if (!p) return false; return [...new Set([...c.tree.keys(), ...p.tree.keys()])].filter(f => c.tree.get(f) !== p.tree.get(f)).sort().join() === 'src/items.js,src/orders.js'; }],
    ['dist/bundle.js was modified locally but NOT pushed; .env.local never pushed', H => { const t = H.tree(H.remote('https://github.com/canteen-ops/inventory-api.git')); return t.get('dist/bundle.js') === '/* bundle v1 */\n' && !t.has('.env.local') && /rebuilt/.test(H.read('inventory-api/dist/bundle.js') || '') && H.isFile('inventory-api/.env.local'); }],
    ['git log and git remote -v were run', H => H.usedCmd(/git\s+log/) && H.usedCmd(/git\s+remote\s+-v/)],
  ],
  hints: ['Do not use <code>git add .</code> here. Name the two files.', 'If <code>git push</code> is rejected, someone pushed after you cloned. Pull first.'],
  solution: `git clone https://github.com/canteen-ops/inventory-api.git
cd inventory-api
git pull
echo "export const items = [];" > src/items.js
echo "export const orders = [];" > src/orders.js
echo "// rebuilt" >> dist/bundle.js
echo "DB_PASS=localdev" > .env.local
git add src/items.js src/orders.js
git status
git commit -m "Add inventory core modules"
git push
git log
git remote -v`
});

Q.push({
  id: 'git-weather-sync', title: 'Sync Before You Push', difficulty: 'medium', topics: ['git pull', 'git commit', 'git push'],
  statement: `
<p>You are working on a group project in the <code>weather-app</code> directory, which already exists in your current directory. A remote (<code>origin</code>) is already configured, and your teammates have pushed since you last synced.</p>
<p><b>Tasks:</b></p>
<ol>
<li>Go into <code>weather-app</code>.</li>
<li>Pull to bring in any changes from the remote.</li>
<li>Add the line <code>Fixed temperature unit bug</code> to <code>forecast.js</code>.</li>
<li>Stage and commit it with the message <code>fix: correct temperature units</code>.</li>
<li>Push your update to the remote repository.</li>
</ol>`,
  setup(fs) {
    const url = 'https://github.com/nst-batch/weather-app.git';
    const remote = makeRemote(fs, url, [{ msg: 'Initial commit', files: { 'forecast.js': 'const unit = "F";\n', 'index.html': '<h1>Weather</h1>\n' } }]);
    const base = remote.head;
    const repo = makeLocalRepo(fs, 'weather-app', []);
    Object.assign(repo.commits, remote.commits); repo.head = base; repo.remoteRef = base; repo.remotes.origin = url;
    repo.index = new Map(remote.commits[base].tree);
    for (const [p, c] of repo.index) fs.put('weather-app/' + p, c);
    addRemoteCommit(remote, { 'api.js': 'export const API = "https://api.weather.dev";\n' }, 'Add API client', 'Kabir <kabir@nst.dev>');
  },
  checks: [
    ["Teammate's commit was pulled (api.js exists locally)", H => H.isFile('weather-app/api.js')],
    ['forecast.js contains "Fixed temperature unit bug"', H => /Fixed temperature unit bug/.test(H.read('weather-app/forecast.js') || '')],
    ['Remote latest commit is "fix: correct temperature units"', H => { const r = H.remote('https://github.com/nst-batch/weather-app.git'); return r.commits[r.head].msg === 'fix: correct temperature units'; }],
    ['Pushed forecast.js contains the fix', H => /Fixed temperature unit bug/.test(H.tree(H.remote('https://github.com/nst-batch/weather-app.git')).get('forecast.js') || '')],
  ],
  hints: ['If you skip <code>git pull</code>, <code>git push</code> is rejected with "fetch first".'],
  solution: `cd weather-app
git remote -v
git pull
echo "// Fixed temperature unit bug" >> forecast.js
git add forecast.js
git commit -m "fix: correct temperature units"
git push
git log --oneline`
});

/* ==================================== HARD ==================================== */
Q.push({
  id: 'museum-transfer', title: 'Museum Archive Transfer', difficulty: 'hard', topics: ['cp', 'mv', 'chmod', 'Restore permissions'],
  statement: `
<p>The city museum is moving its digital catalogue into a secure vault. Some folders and files are locked, and you must work around those restrictions <b>without permanently weakening security</b>.</p>
<p><b>Given Directory Structure:</b></p>
<pre>museum/
├── catalogue/
│   └── artifacts.csv
├── vault/
├── ledger/
│   └── visits.log
└── curator_notes.txt</pre>
<p><b>Pre-existing Permissions:</b></p>
<ul>
<li><code>catalogue/</code>: write permission removed (<code>chmod 555</code>)</li>
<li><code>artifacts.csv</code>: read-only (<code>chmod 444</code>)</li>
<li><code>visits.log</code>: read-only (<code>chmod 444</code>)</li>
<li><code>curator_notes.txt</code>: no permissions (<code>chmod 000</code>)</li>
</ul>
<p><b>Actions to Perform:</b></p>
<ol>
<li><b>Publish a copy.</b> Copy <code>catalogue/artifacts.csv</code> to <code>museum/artifacts_public.csv</code>. The copy must end with permissions <code>644</code>.</li>
<li><b>Move the locked directory.</b> Move the entire <code>catalogue/</code> directory into <code>vault/</code> (result: <code>vault/catalogue/</code>). Moving a directory to a new parent updates its own <code>..</code> entry, so <code>catalogue/</code> needs write permission <i>temporarily</i>. Afterwards, restore <code>vault/catalogue/</code> to <code>555</code>.</li>
<li><b>Log the inspection.</b> Append the exact line <code>Gallery 3 inspected</code> to <code>ledger/visits.log</code>, then restore it to <code>444</code>.</li>
<li><b>Write the transfer note.</b> Create <code>vault/transfer_note.txt</code> containing exactly <code>Transfer Verified</code> with permissions <code>600</code>.</li>
<li><b>Log the night audit.</b> Append the exact line <code>Night audit done</code> to <code>ledger/visits.log</code>, again restoring <code>444</code> afterwards.</li>
</ol>
<p><b>Important:</b> do not touch <code>curator_notes.txt</code>. It must keep its content and permissions <code>000</code>. <code>vault/catalogue/artifacts.csv</code> must still be <code>444</code> with its original content.</p>`,
  setup(fs) {
    fs.put('museum/catalogue/artifacts.csv', 'id,name,era\n1,Bronze Nataraja,Chola\n2,Ashokan Edict,Maurya\n', 0o444);
    fs.get('museum/catalogue').mode = 0o555;
    fs.mkdirs('museum/vault');
    fs.put('museum/ledger/visits.log', 'Dec 06 Gallery 1 opened\n', 0o444);
    fs.put('museum/curator_notes.txt', 'Do not lend item 2.\n', 0o000);
  },
  checks: [
    ['museum/artifacts_public.csv is a copy of artifacts.csv with 644', H => H.read('museum/artifacts_public.csv') === H.orig('museum/catalogue/artifacts.csv') && H.mode('museum/artifacts_public.csv') === 0o644],
    ['catalogue/ no longer at museum/catalogue', H => !H.exists('museum/catalogue')],
    ['vault/catalogue/ exists with 555', H => H.isDir('museum/vault/catalogue') && H.mode('museum/vault/catalogue') === 0o555],
    ['vault/catalogue/artifacts.csv unchanged and 444', H => H.read('museum/vault/catalogue/artifacts.csv') === H.orig('museum/catalogue/artifacts.csv') && H.mode('museum/vault/catalogue/artifacts.csv') === 0o444],
    ['visits.log = original + "Gallery 3 inspected" + "Night audit done" (in order)', H => H.read('museum/ledger/visits.log') === H.orig('museum/ledger/visits.log') + 'Gallery 3 inspected\nNight audit done\n'],
    ['visits.log restored to 444', H => H.mode('museum/ledger/visits.log') === 0o444],
    ['vault/transfer_note.txt = "Transfer Verified" with 600', H => H.eqText(H.read('museum/vault/transfer_note.txt'), 'Transfer Verified') && H.mode('museum/vault/transfer_note.txt') === 0o600],
    ['curator_notes.txt untouched (content + 000)', H => H.same('museum/curator_notes.txt')],
  ],
  hints: ['<code>cp</code> gives a new file the source\'s mode (here <code>444</code>), so <code>chmod 644</code> it afterwards.', 'Without write permission on <code>catalogue/</code>, <code>mv catalogue vault/</code> fails with "Permission denied".'],
  solution: `cd museum
cp catalogue/artifacts.csv artifacts_public.csv
chmod 644 artifacts_public.csv
chmod u+w catalogue
mv catalogue vault/
chmod 555 vault/catalogue
chmod u+w ledger/visits.log
echo "Gallery 3 inspected" >> ledger/visits.log
chmod 444 ledger/visits.log
echo "Transfer Verified" > vault/transfer_note.txt
chmod 600 vault/transfer_note.txt
chmod u+w ledger/visits.log
echo "Night audit done" >> ledger/visits.log
chmod 444 ledger/visits.log
ls -lR`
});

Q.push({
  id: 'hospital-census', title: 'Hospital Census Lockdown', difficulty: 'hard', topics: ['chmod (words → octal)', 'cat', 'Wildcards', 'Hidden files'],
  statement: `
<p>You are the records officer at a city hospital. December's ward census must go into a sealed archive, closed wards must be cleaned up, the cache must be purged, and the month must be marked as closed. The file system is locked down. Work out exactly which permissions to grant <b>temporarily</b> for each task. Every temporary change must be reverted, and every final permission must match the requirements exactly.</p>
<p><b>Given Directory Structure:</b></p>
<pre>hospital/
├── wards/
│   ├── icu.txt
│   ├── ortho.txt
│   └── neuro.txt
├── archive/
├── billing/
├── cache/
│   ├── 1.swp
│   ├── 2.swp
│   ├── 3.swp
│   └── trace.log
└── root.key</pre>
<p><b>Pre-existing Permissions:</b></p>
<ul>
<li><code>wards/</code>: read and execute for owner, group and others; nobody can write.</li>
<li><code>icu.txt</code>, <code>ortho.txt</code>, <code>neuro.txt</code>: read-only for owner, group and others.</li>
<li><code>archive/</code>: no permissions for anyone.</li>
<li><code>billing/</code>: read, write and execute for owner; read and execute for group and others.</li>
<li><code>cache/</code>: read and execute for owner, group and others; nobody can write.</li>
<li><code>1.swp</code>, <code>2.swp</code>, <code>3.swp</code>, <code>trace.log</code>: read and write for owner; read-only for group and others.</li>
<li><code>root.key</code>: no permissions for anyone.</li>
</ul>
<p><b>Actions to Perform:</b></p>
<ol>
<li><b>Open the archive.</b> Give the owner full access to <code>archive/</code> so you can work inside it.</li>
<li><b>Create the month folder.</b> Inside <code>archive/</code>, create the nested path <code>2026/dec/</code>. <code>dec/</code> must have read, write and execute for owner; read and execute for group; nothing for others.</li>
<li><b>Compile the census.</b> Create <code>archive/2026/dec/census.txt</code> with the full contents of <code>neuro.txt</code>, <code>icu.txt</code> and <code>ortho.txt</code>, in <b>exactly that order</b>.</li>
<li><b>Seal the census.</b> Only the owner may read it. Nobody, not even the owner, may write to it, and group and others have no permissions.</li>
<li><b>Copy ICU for billing.</b> Copy <code>wards/icu.txt</code> into <code>billing/</code> as <code>icu_billing.txt</code>. Set it to read and write for owner, read-only for group, nothing for others.</li>
<li><b>Close orthopaedics.</b> Rename <code>wards/ortho.txt</code> to <code>ortho_closed.txt</code>.</li>
<li><b>Remove neurology.</b> Delete <code>wards/neuro.txt</code>. After tasks 6 and 7, <code>wards/</code> must be back to exactly its original permissions.</li>
<li><b>Purge the cache.</b> Delete all three <code>.swp</code> files in <code>cache/</code> with a <b>single wildcard command</b>. <code>trace.log</code> must survive. <code>cache/</code> must still exist with its original permissions.</li>
<li><b>Late addendum.</b> Append the exact line <code>Addendum: ICU bed 4 reassigned</code> to the census, then seal it again exactly as in task 4.</li>
<li><b>Mark the month closed.</b> Create a hidden file <code>billing/.dec_closed</code> containing exactly <code>December Census Closed</code>. Once written, remove all permissions from it for everyone.</li>
<li><b>Lock the archive.</b> <code>archive/</code> must end with no permissions for anyone, as it started.</li>
<li><b>Secure billing.</b> Set <code>billing/</code> to read, write and execute for owner; read and execute for group; nothing for others.</li>
</ol>
<p><b>Important:</b> <code>root.key</code> must not be touched. <code>icu.txt</code> and <code>ortho_closed.txt</code> must remain read-only for everyone with their original content. <code>trace.log</code> must keep its content and permissions. <b>Order matters. Read every task before you start.</b></p>`,
  setup(fs) {
    fs.put('hospital/wards/icu.txt', 'ICU: 12 beds, 11 occupied\n', 0o444);
    fs.put('hospital/wards/ortho.txt', 'ORTHO: 20 beds, 9 occupied\n', 0o444);
    fs.put('hospital/wards/neuro.txt', 'NEURO: 8 beds, 8 occupied\n', 0o444);
    fs.get('hospital/wards').mode = 0o555;
    fs.mkdirs('hospital/archive').mode = 0o000;
    fs.mkdirs('hospital/billing').mode = 0o755;
    for (const f of ['1.swp', '2.swp', '3.swp']) fs.put('hospital/cache/' + f, 'swap ' + f + '\n', 0o644);
    fs.put('hospital/cache/trace.log', 'trace: cache warm\n', 0o644);
    fs.get('hospital/cache').mode = 0o555;
    fs.put('hospital/root.key', 'ROOT-KEY-77F3\n', 0o000);
  },
  checks: [
    ['archive/2026/dec/ exists with 750', H => H.mode('hospital/archive/2026/dec') === 0o750],
    ['census.txt = neuro + icu + ortho + addendum line', H => H.read('hospital/archive/2026/dec/census.txt') === H.orig('hospital/wards/neuro.txt') + H.orig('hospital/wards/icu.txt') + H.orig('hospital/wards/ortho.txt') + 'Addendum: ICU bed 4 reassigned\n'],
    ['census.txt sealed at 400', H => H.mode('hospital/archive/2026/dec/census.txt') === 0o400],
    ['billing/icu_billing.txt is a copy of icu.txt with 640', H => H.read('hospital/billing/icu_billing.txt') === H.orig('hospital/wards/icu.txt') && H.mode('hospital/billing/icu_billing.txt') === 0o640],
    ['wards/ contains exactly icu.txt and ortho_closed.txt', H => JSON.stringify(H.ls('hospital/wards')) === '["icu.txt","ortho_closed.txt"]'],
    ['icu.txt and ortho_closed.txt are 444 with original content', H => H.mode('hospital/wards/icu.txt') === 0o444 && H.mode('hospital/wards/ortho_closed.txt') === 0o444 && H.read('hospital/wards/ortho_closed.txt') === H.orig('hospital/wards/ortho.txt') && H.same('hospital/wards/icu.txt')],
    ['wards/ restored to 555', H => H.mode('hospital/wards') === 0o555],
    ['cache/ holds only trace.log (unchanged), cache/ is 555', H => JSON.stringify(H.ls('hospital/cache')) === '["trace.log"]' && H.same('hospital/cache/trace.log') && H.mode('hospital/cache') === 0o555],
    ['.swp files were deleted with a single wildcard command', H => H.usedCmd(/rm\s+(-\w+\s+)*\S*\*\.swp/)],
    ['billing/.dec_closed = "December Census Closed" with 000', H => H.eqText(H.read('hospital/billing/.dec_closed'), 'December Census Closed') && H.mode('hospital/billing/.dec_closed') === 0o000],
    ['archive/ locked back to 000', H => H.mode('hospital/archive') === 0o000],
    ['billing/ is 750', H => H.mode('hospital/billing') === 0o750],
    ['root.key untouched (content + 000)', H => H.same('hospital/root.key')],
  ],
  hints: ['Turn each description into octal first: "read and execute for everyone, nobody writes" = 555.', 'Build the census <b>before</b> you delete <code>neuro.txt</code>.', 'Sealed at 400 means even you cannot append. Add <code>u+w</code>, append, then <code>chmod 400</code> again.', 'When <code>.dec_closed</code> is <code>000</code> you cannot read it back, so write it before you chmod.'],
  solution: `cd hospital
chmod 700 archive
mkdir -p archive/2026/dec
chmod 750 archive/2026/dec
cat wards/neuro.txt wards/icu.txt wards/ortho.txt > archive/2026/dec/census.txt
chmod 400 archive/2026/dec/census.txt
cp wards/icu.txt billing/icu_billing.txt
chmod 640 billing/icu_billing.txt
chmod u+w wards
mv wards/ortho.txt wards/ortho_closed.txt
rm wards/neuro.txt
chmod 555 wards
chmod u+w cache
rm cache/*.swp
chmod 555 cache
chmod u+w archive/2026/dec/census.txt
echo "Addendum: ICU bed 4 reassigned" >> archive/2026/dec/census.txt
chmod 400 archive/2026/dec/census.txt
echo "December Census Closed" > billing/.dec_closed
chmod 000 billing/.dec_closed
chmod 000 archive
chmod 750 billing`
});

Q.push({
  id: 'farewell-box', title: 'Farewell Fest Memory Box', difficulty: 'hard', topics: ['Spaces in names', 'Dash files', 'Hidden files', 'Wildcards', 'rmdir'],
  statement: `
<p>Five friends, <b>Ananya Rao</b>, <b>Kabir</b>, <b>Meher</b>, <b>Ishaan Dev</b> and <b>Tara</b>, are packing a memory box for their farewell fest. Each left a folder of belongings. Back up, sign, collect, compile, move and clean their files so the box can be closed.</p>
<p><b>This is not as simple as it looks:</b></p>
<ul>
<li>Some names contain spaces.</li>
<li>One file name starts with a dash (<code>-</code>).</li>
<li>Some files are hidden.</li>
<li>A careless wildcard can delete a file that must be kept.</li>
<li>Some actions change a file that a later action needs in its original form.</li>
</ul>
<p><b>Given Directory Structure:</b></p>
<pre>fest/
├── crew/
│   ├── Ananya Rao/
│   │   ├── speech.txt
│   │   └── -notes.txt
│   ├── Kabir/
│   │   ├── speech.txt
│   │   └── poster.png
│   ├── Meher/
│   │   ├── speech.txt
│   │   └── song.txt
│   ├── Ishaan Dev/
│   │   ├── speech.txt
│   │   └── .playlist
│   └── Tara/
│       ├── speech.txt
│       └── old/
│           └── scraps/
├── temp/
│   ├── a.old
│   ├── b.old
│   ├── c.old
│   ├── .cache.old
│   └── notes.old.md
├── stage/
├── mailbox/
│   └── readme.txt
└── fest.lock</pre>
<p><b>Actions to Perform</b> (paths are relative to the current directory):</p>
<ol>
<li><b>Back up Meher's song.</b> Copy <code>fest/crew/Meher/song.txt</code> into <code>fest/mailbox/</code> as <code>song original.txt</code> (the name contains a space).</li>
<li><b>Mark the song performed.</b> Append the exact line <code>Performed live</code> to <code>fest/crew/Meher/song.txt</code>.</li>
<li><b>Finalise Ananya's script.</b> Inside <code>fest/crew/Ananya Rao/</code>, rename <code>-notes.txt</code> to <code>script.txt</code>, then append the exact line <code>Reviewed by Ananya Rao</code> to it.</li>
<li><b>Build the speech folder.</b> Create the nested path <code>fest/stage/night 1/speeches/</code> with a single command. <code>night 1</code> contains a space.</li>
<li><b>Collect the speeches.</b> Copy each member's <code>speech.txt</code> into <code>fest/stage/night 1/speeches/</code>, named after its owner: <code>Ananya Rao.txt</code>, <code>Kabir.txt</code>, <code>Meher.txt</code>, <code>Ishaan Dev.txt</code>, <code>Tara.txt</code>. The original <code>speech.txt</code> files must stay where they are.</li>
<li><b>Compile the programme.</b> Create <code>fest/stage/programme.txt</code> containing, in exactly this order: Tara's speech, Meher's speech, Kabir's speech, Ishaan Dev's speech, Ananya Rao's speech, Meher's <code>song.txt</code> (the <b>performed</b> version), then Ananya's <code>script.txt</code> (the <b>reviewed</b> version).</li>
<li><b>Hide Ishaan's playlist.</b> Move <code>fest/crew/Ishaan Dev/.playlist</code> into <code>fest/stage/</code> and rename it to <code>.ishaan_playlist</code> in the same command.</li>
<li><b>Post Kabir's poster.</b> Move <code>fest/crew/Kabir/poster.png</code> into <code>fest/mailbox/</code> as <code>kabir poster.png</code> in the same command.</li>
<li><b>Purge the temp folder.</b> Delete every <b>visible</b> file in <code>fest/temp/</code> ending in <code>.old</code> with a <b>single wildcard command</b>. Also delete the hidden <code>.cache.old</code>. <code>notes.old.md</code> must NOT be deleted. Move it into <code>fest/mailbox/</code>. Then remove the empty <code>fest/temp/</code> directory without <code>rm -r</code>.</li>
<li><b>Rewrite the readme.</b> Replace the whole content of <code>fest/mailbox/readme.txt</code> with exactly these three lines: <code>FEST 2026</code>, <code>CREW 5</code>, <code>STATUS PACKED</code>.</li>
<li><b>Final sweep.</b> Remove Tara's empty folders <code>old/scraps/</code> and <code>old/</code> using <code>rmdir</code> (not <code>rm -r</code>). Tara's folder and <code>speech.txt</code> must remain. Create an empty hidden file <code>fest/stage/.packed</code>.</li>
</ol>
<p><b>Important:</b> <code>fest/fest.lock</code> must not be touched. <code>song original.txt</code> must NOT contain <code>Performed live</code>, but <code>programme.txt</code> MUST. All five original <code>speech.txt</code> files must still exist with their original content. <b>Order matters.</b></p>`,
  setup(fs) {
    const sp = { 'Ananya Rao': 'Ananya: four years went by in one blink.\n', 'Kabir': 'Kabir: thank you for every late-night debug.\n', 'Meher': 'Meher: we sang through every exam week.\n', 'Ishaan Dev': 'Ishaan: the hackathon trophy is ours forever.\n', 'Tara': 'Tara: keep the group chat alive.\n' };
    for (const [n, s] of Object.entries(sp)) fs.put(`fest/crew/${n}/speech.txt`, s);
    fs.put('fest/crew/Ananya Rao/-notes.txt', 'Opening joke about the canteen\n');
    fs.put('fest/crew/Kabir/poster.png', 'PNG-DATA-KABIR\n');
    fs.put('fest/crew/Meher/song.txt', 'Saathi re, chal saath\n');
    fs.put('fest/crew/Ishaan Dev/.playlist', 'track1\ntrack2\n');
    fs.mkdirs('fest/crew/Tara/old/scraps');
    for (const f of ['a.old', 'b.old', 'c.old', '.cache.old']) fs.put('fest/temp/' + f, 'stale ' + f + '\n');
    fs.put('fest/temp/notes.old.md', '# Things to remember\n');
    fs.mkdirs('fest/stage');
    fs.put('fest/mailbox/readme.txt', 'old readme line\n');
    fs.put('fest/fest.lock', 'LOCKED-BY-COMMITTEE\n');
  },
  checks: [
    ['mailbox/song original.txt = original song (no "Performed live")', H => H.read('fest/mailbox/song original.txt') === H.orig('fest/crew/Meher/song.txt')],
    ['Meher/song.txt ends with "Performed live"', H => H.read('fest/crew/Meher/song.txt') === H.orig('fest/crew/Meher/song.txt') + 'Performed live\n'],
    ['Ananya Rao/script.txt = notes + "Reviewed by Ananya Rao"; -notes.txt gone', H => H.read('fest/crew/Ananya Rao/script.txt') === H.orig('fest/crew/Ananya Rao/-notes.txt') + 'Reviewed by Ananya Rao\n' && !H.exists('fest/crew/Ananya Rao/-notes.txt')],
    ['stage/night 1/speeches/ holds the 5 named copies', H => JSON.stringify(H.ls('fest/stage/night 1/speeches')) === JSON.stringify(['Ananya Rao.txt', 'Ishaan Dev.txt', 'Kabir.txt', 'Meher.txt', 'Tara.txt']) && ['Ananya Rao', 'Ishaan Dev', 'Kabir', 'Meher', 'Tara'].every(n => H.read(`fest/stage/night 1/speeches/${n}.txt`) === H.orig(`fest/crew/${n}/speech.txt`))],
    ['All 5 original speech.txt files are intact', H => ['Ananya Rao', 'Ishaan Dev', 'Kabir', 'Meher', 'Tara'].every(n => H.same(`fest/crew/${n}/speech.txt`))],
    ['programme.txt has the exact required order and versions', H => H.read('fest/stage/programme.txt') === ['Tara', 'Meher', 'Kabir', 'Ishaan Dev', 'Ananya Rao'].map(n => H.orig(`fest/crew/${n}/speech.txt`)).join('') + H.orig('fest/crew/Meher/song.txt') + 'Performed live\n' + H.orig('fest/crew/Ananya Rao/-notes.txt') + 'Reviewed by Ananya Rao\n'],
    ['.playlist moved to stage/.ishaan_playlist', H => H.read('fest/stage/.ishaan_playlist') === H.orig('fest/crew/Ishaan Dev/.playlist') && !H.exists('fest/crew/Ishaan Dev/.playlist')],
    ['poster moved to mailbox/kabir poster.png', H => H.read('fest/mailbox/kabir poster.png') === H.orig('fest/crew/Kabir/poster.png') && !H.exists('fest/crew/Kabir/poster.png')],
    ['notes.old.md moved to mailbox/, temp/ removed', H => H.read('fest/mailbox/notes.old.md') === H.orig('fest/temp/notes.old.md') && !H.exists('fest/temp')],
    ['Visible .old files deleted with a single *.old wildcard; no rm -r used', H => H.usedCmd(/rm\s+(-\w+\s+)*\S*\*\.old(\s|$)/) && noRmR(H)],
    ['mailbox/readme.txt is exactly FEST 2026 / CREW 5 / STATUS PACKED', H => H.eqText(H.read('fest/mailbox/readme.txt'), 'FEST 2026\nCREW 5\nSTATUS PACKED')],
    ['Tara/old removed; Tara/ and speech.txt remain', H => !H.exists('fest/crew/Tara/old') && JSON.stringify(H.ls('fest/crew/Tara')) === '["speech.txt"]'],
    ['stage/.packed exists and is empty', H => H.read('fest/stage/.packed') === ''],
    ['fest.lock untouched', H => H.same('fest/fest.lock')],
  ],
  hints: ['Quote any path with a space: <code>"fest/crew/Ananya Rao"</code>.', 'A name that starts with <code>-</code> looks like an option. Use <code>mv -- -notes.txt script.txt</code> or <code>./-notes.txt</code>.', '<code>*.old</code> does not match <code>notes.old.md</code> or hidden <code>.cache.old</code>. Delete the hidden one separately.', 'Back up the song before you append to it, and build the programme after both appends.'],
  solution: `cp fest/crew/Meher/song.txt "fest/mailbox/song original.txt"
echo "Performed live" >> fest/crew/Meher/song.txt
cd "fest/crew/Ananya Rao"
mv -- -notes.txt script.txt
echo "Reviewed by Ananya Rao" >> script.txt
cd ../../..
mkdir -p "fest/stage/night 1/speeches"
cp "fest/crew/Ananya Rao/speech.txt" "fest/stage/night 1/speeches/Ananya Rao.txt"
cp fest/crew/Kabir/speech.txt "fest/stage/night 1/speeches/Kabir.txt"
cp fest/crew/Meher/speech.txt "fest/stage/night 1/speeches/Meher.txt"
cp "fest/crew/Ishaan Dev/speech.txt" "fest/stage/night 1/speeches/Ishaan Dev.txt"
cp fest/crew/Tara/speech.txt "fest/stage/night 1/speeches/Tara.txt"
cat fest/crew/Tara/speech.txt fest/crew/Meher/speech.txt fest/crew/Kabir/speech.txt "fest/crew/Ishaan Dev/speech.txt" "fest/crew/Ananya Rao/speech.txt" fest/crew/Meher/song.txt "fest/crew/Ananya Rao/script.txt" > fest/stage/programme.txt
mv "fest/crew/Ishaan Dev/.playlist" fest/stage/.ishaan_playlist
mv fest/crew/Kabir/poster.png "fest/mailbox/kabir poster.png"
rm fest/temp/*.old
rm fest/temp/.cache.old
mv fest/temp/notes.old.md fest/mailbox/
rmdir fest/temp
printf "FEST 2026\\nCREW 5\\nSTATUS PACKED\\n" > fest/mailbox/readme.txt
rmdir fest/crew/Tara/old/scraps
rmdir fest/crew/Tara/old
touch fest/stage/.packed`
});

G.SAI_QUESTIONS = Q;
})(typeof window !== 'undefined' ? window : globalThis);
