/* S&AI Practice Lab — original practice questions modelled on the Medium/Hard exam patterns */
(function (G) {
'use strict';
const { makeLocalRepo, makeRemote, addRemoteCommit, makeTar, makeGz, makeZip, b64enc } = G.SAI;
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

const ROBO = {
  lfMotors: 'Motors: 2x N20 micro gear, 300 RPM\n', calib: 'Sensor threshold: 512\nLine width: 18 mm\n', pid: 'Kp=1.2 Ki=0.0 Kd=0.8\n',
  sbMotors: 'Motors: 2x 12V DC, 1000 RPM, high torque\n', armour: 'Armour: 2 mm aluminium wedge\n', log: 'Week 1: chassis built\nWeek 2: sensors wired\nWeek 3: first test run\n',
  line: 'Demo Ready: Sumo Champion - Meera',
  junk: ['burnt1.log', 'burnt2.log', 'fried_driver.log', 'smoke test 7.log', 'esc-failure.log', 'overheat_03.log'],
  spares: ['servo1.spare', 'gearbox.spare', 'wheel 2.spare', 'battery.log.spare', '-tyre.spare'],
};
const RB = 'robolab/meera/';
Q.push({
  id: 'robotics-demo', title: 'The Robotics Club Demo Day', difficulty: 'medium', topics: ['Spaces in names', 'Dash files', 'Hidden files', 'Wildcards', 'cat order', 'chmod'],
  statement: `
<p><b>Meera</b> is 14 and her two robots are the stars of the school's robotics club: the <b>line follower</b> (small, light, tuned for accuracy) and the <b>sumo bot</b> (heavy, armoured, built to push). The club's <i>Circuit Breakers</i> demo day is on Saturday, and her folder is a mess. Help her set up the stage, sort out both robots, record her progress and clean the workbench before the judges arrive.</p>
<h4>Given Directory Structure</h4>
<pre>robolab/
├── meera/
│   ├── line follower/
│   │   ├── motors.txt
│   │   ├── -calibration.txt
│   │   └── .pid_tuning
│   ├── sumo bot/
│   │   ├── motors.txt
│   │   └── armour.txt
│   └── build log.txt
├── workbench/
│   ├── burnt1.log
│   ├── burnt2.log
│   ├── ... (more .log files, names unknown)
│   ├── .panic.log
│   ├── wiring.log.txt
│   ├── servo1.spare
│   └── ... (more .spare files, names unknown)
├── stage/
└── judges.rules</pre>
<h4>Tasks to Perform</h4>
<p><b>1. Build the trophy shelf.</b><br>Inside <code>robolab/stage/</code>, create the nested path <code>trophy shelf/2026/</code>. The folder <code>trophy shelf</code> has a space in its name.</p>
<p><b>2. Show off both sets of motors.</b><br>Copy both <code>motors.txt</code> files into <code>robolab/stage/trophy shelf/2026/</code>:</p>
<table><tr><th>Source</th><th>Copy name</th></tr>
<tr><td><code>meera/line follower/motors.txt</code></td><td><code>line follower motors.txt</code></td></tr>
<tr><td><code>meera/sumo bot/motors.txt</code></td><td><code>sumo bot motors.txt</code></td></tr></table>
<p>Both original <code>motors.txt</code> files must stay where they are.</p>
<p><b>3. Tune the line follower.</b></p>
<ul>
<li>Inside <code>meera/line follower/</code>, rename <code>-calibration.txt</code> to <code>calibration.txt</code>.</li>
<li>Move <code>meera/line follower/.pid_tuning</code> into <code>meera/sumo bot/</code> and rename it to <code>.sumo_tuning</code>. It must stay a hidden file.</li>
<li>Both files must be moved or renamed. Don't copy them and then delete the originals.</li>
</ul>
<p><b>4. Record the progress.</b></p>
<ul>
<li>Copy <code>meera/build log.txt</code> into <code>robolab/stage/</code> as <code>log backup.txt</code>. The backup must hold the log as it is now.</li>
<li>Append this exact line to <code>meera/build log.txt</code>:<br><code>${ROBO.line}</code></li>
<li>Create <code>robolab/stage/robot.txt</code> by joining the contents of these files, in exactly this order:
<ol><li><code>line follower/calibration.txt</code></li><li><code>line follower/motors.txt</code></li><li><code>sumo bot/motors.txt</code></li><li><code>sumo bot/armour.txt</code></li><li><code>build log.txt</code> (with the new line)</li></ol></li>
</ul>
<p><b>5. Clean the workbench and lock the stage.</b></p>
<ul>
<li>Delete <b>every</b> visible file in <code>robolab/workbench/</code> whose name ends in <code>.log</code>. There are more of them than the tree shows, and you don't know their names.</li>
<li>Also delete the hidden file <code>.panic.log</code>.</li>
<li><code>wiring.log.txt</code> must <b>not</b> be deleted. Move it into <code>meera/sumo bot/</code> instead. Move it, don't copy it.</li>
<li>The workbench also stores spare parts (<code>.spare</code> files), and there are more than the tree shows. Every <code>.spare</code> file must stay in <code>robolab/workbench/</code> untouched, and the <code>workbench/</code> folder must not be deleted.</li>
<li>Create an empty hidden file <code>robolab/stage/.ready</code>.</li>
<li>Make <code>robolab/stage/robot.txt</code> read-only for everyone (permission <code>444</code>).</li>
</ul>`,
  setup(fs) {
    fs.put(RB + 'line follower/motors.txt', ROBO.lfMotors); fs.put(RB + 'line follower/-calibration.txt', ROBO.calib); fs.put(RB + 'line follower/.pid_tuning', ROBO.pid);
    fs.put(RB + 'sumo bot/motors.txt', ROBO.sbMotors); fs.put(RB + 'sumo bot/armour.txt', ROBO.armour); fs.put(RB + 'build log.txt', ROBO.log);
    ROBO.junk.forEach((f, i) => fs.put('robolab/workbench/' + f, 'ERR ' + (100 + i) + ': motor driver overheated\n'));
    fs.put('robolab/workbench/.panic.log', 'kernel panic during demo rehearsal\n');
    fs.put('robolab/workbench/wiring.log.txt', 'Red = 12V, Black = GND, Yellow = signal\n');
    ROBO.spares.forEach((f, i) => fs.put('robolab/workbench/' + f, 'spare part #' + (i + 1) + '\n'));
    fs.mkdirs('robolab/stage');
    fs.put('robolab/judges.rules', '1. Max weight 3 kg\n2. No flamethrowers\n');
  },
  checks: [
    ['stage/trophy shelf/2026/ exists', H => H.isDir('robolab/stage/trophy shelf/2026')],
    ['Both motor files copied with the right names; originals still in place', H => H.read('robolab/stage/trophy shelf/2026/line follower motors.txt') === ROBO.lfMotors && H.read('robolab/stage/trophy shelf/2026/sumo bot motors.txt') === ROBO.sbMotors && H.read(RB + 'line follower/motors.txt') === ROBO.lfMotors && H.read(RB + 'sumo bot/motors.txt') === ROBO.sbMotors],
    ['-calibration.txt renamed to calibration.txt', H => H.read(RB + 'line follower/calibration.txt') === ROBO.calib && !H.exists(RB + 'line follower/-calibration.txt')],
    ['.pid_tuning moved to sumo bot/.sumo_tuning (still hidden)', H => H.read(RB + 'sumo bot/.sumo_tuning') === ROBO.pid && !H.exists(RB + 'line follower/.pid_tuning')],
    ['Files in step 3 were moved, not copied and deleted', H => !H.usedCmd(/\bcp\b[^\n]*(calibration|pid_tuning)/)],
    ['log backup.txt holds the old log; build log.txt has the new line appended', H => H.read('robolab/stage/log backup.txt') === ROBO.log && H.read(RB + 'build log.txt') === ROBO.log + ROBO.line + '\n'],
    ['robot.txt is the 5 files joined in the given order', H => H.read('robolab/stage/robot.txt') === ROBO.calib + ROBO.lfMotors + ROBO.sbMotors + ROBO.armour + ROBO.log + ROBO.line + '\n'],
    ['Every .log file (including .panic.log) is gone from workbench/', H => (H.ls('robolab/workbench') || []).every(f => !/\.log$/.test(f))],
    ['wiring.log.txt moved into sumo bot/', H => H.read(RB + 'sumo bot/wiring.log.txt') === 'Red = 12V, Black = GND, Yellow = signal\n' && !H.exists('robolab/workbench/wiring.log.txt')],
    ['All .spare files are still in workbench/, untouched', H => ROBO.spares.every(f => H.same('robolab/workbench/' + f)) && (H.ls('robolab/workbench') || []).length === ROBO.spares.length],
    ['stage/.ready exists and is empty', H => H.read('robolab/stage/.ready') === ''],
    ['robot.txt is 444; judges.rules unchanged', H => H.mode('robolab/stage/robot.txt') === 0o444 && H.same('robolab/judges.rules')],
  ],
  hints: [
    'Quote every path with a space: <code>"meera/line follower/motors.txt"</code>. <code>mkdir -p "stage/trophy shelf/2026"</code> creates both levels.',
    'A name starting with <code>-</code> looks like an option. Use <code>mv -- -calibration.txt calibration.txt</code> or <code>mv ./-calibration.txt calibration.txt</code>.',
    'Make the backup <b>before</b> you append, and build <code>robot.txt</code> <b>after</b>.',
    '<code>workbench/*.log</code> matches names that <i>end</i> in <code>.log</code>. <code>*.log*</code> would also hit <code>battery.log.spare</code>, and <code>*</code> never matches the hidden <code>.panic.log</code>.',
  ],
  solution: `cd robolab
mkdir -p "stage/trophy shelf/2026"
cp "meera/line follower/motors.txt" "stage/trophy shelf/2026/line follower motors.txt"
cp "meera/sumo bot/motors.txt" "stage/trophy shelf/2026/sumo bot motors.txt"
cd "meera/line follower"
mv -- -calibration.txt calibration.txt
mv .pid_tuning "../sumo bot/.sumo_tuning"
cd ../..
cp "meera/build log.txt" "stage/log backup.txt"
echo "Demo Ready: Sumo Champion - Meera" >> "meera/build log.txt"
cat "meera/line follower/calibration.txt" "meera/line follower/motors.txt" "meera/sumo bot/motors.txt" "meera/sumo bot/armour.txt" "meera/build log.txt" > stage/robot.txt
mv workbench/wiring.log.txt "meera/sumo bot/"
rm workbench/*.log workbench/.panic.log
touch stage/.ready
chmod 444 stage/robot.txt
ls -laR`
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

const RESIDENTS = ['Arjun', 'Bhavna', 'Dev', 'Ira', 'Kabir', 'Lata', 'Nikhil'];
const LETTER = n => 'Dear Kavya didi,\nThanks for running the mailroom this year.\n- ' + n + '\n';
const NIKHIL = 'Didi, my exam hall ticket is inside the blue envelope. Please keep it safe till Monday! - Nikhil\n';
const REPLY = n => 'Hi ' + n + ',\nYour letter made my day. See you next semester!\n- Kavya\n';
Q.push({
  id: 'hostel-mailroom', title: 'The Hostel Mailroom', difficulty: 'medium', topics: ['mv', 'cp', 'chmod', 'base64', 'file', 'tar'],
  statement: `
<p>It's the last day before the winter break. <b>Kavya</b>, the hostel warden, collected letters from the residents <b>Arjun</b>, <b>Bhavna</b>, <b>Dev</b>, <b>Ira</b>, <b>Kabir</b>, <b>Lata</b> and <b>Nikhil</b> and kept them in the mailroom. She also wrote a reply to every one of them and packed all her replies into a single file.</p>
<p>Now the letters have to go out, and two things make it tricky: Nikhil wrote his letter in an encoded form, and Kavya packed her replies in a format nobody in the hostel recognises.</p>
<p>Inside the <code>Mailroom</code> directory you'll find:</p>
<pre>Mailroom/
├── letters/
│   ├── Arjun.txt
│   ├── Bhavna.txt
│   ├── Dev.txt
│   ├── Ira.txt
│   ├── Kabir.txt
│   ├── Lata.txt
│   └── Nikhil.b64
└── kavya_parcel</pre>
<p><code>kavya_parcel</code> is a single file with no extension. Nobody knows what kind of file it is yet.</p>
<h4>Tasks</h4>
<ol>
<li><b>Two residents pick up their letters.</b><br>Dev and Lata are leaving early. Create the folder <code>Mailroom/picked_up/</code> and move <code>letters/Dev.txt</code> and <code>letters/Lata.txt</code> into it. They must no longer be inside <code>letters/</code>.</li>
<li><b>Ira's letter stays private.</b><br>Change the permission of <code>letters/Ira.txt</code> so that only the owner can read and write it (<code>600</code>).</li>
<li><b>Kavya makes a backup.</b><br>Arjun's letter is her favourite. Make a copy of <code>letters/Arjun.txt</code> named <code>letters/Arjun_backup.txt</code>. The original must stay where it is.</li>
<li><b>Kavya reads Nikhil's letter.</b><br>Nikhil's message in <code>letters/Nikhil.b64</code> is <b>Base64-encoded</b>. Decode it and save the message as <code>Mailroom/letters/Nikhil.txt</code>. Keep <code>Nikhil.b64</code>.</li>
<li><b>Kavya opens her parcel.</b><br>Find out what type of file <code>kavya_parcel</code> is and unpack it <b>inside</b> <code>Mailroom/</code>. A folder named <code>replies/</code> should appear, holding Kavya's reply to each resident. <code>kavya_parcel</code> itself must stay in <code>Mailroom/</code>.</li>
</ol>
<p class="hint"><b>Hint:</b> Run the <code>file</code> command on <code>kavya_parcel</code> to see what kind of content it holds. Then read the manual (<code>man</code>) of the right command to unpack it.</p>`,
  setup(fs) {
    for (const n of RESIDENTS) if (n !== 'Nikhil') fs.put('Mailroom/letters/' + n + '.txt', LETTER(n));
    fs.put('Mailroom/letters/Nikhil.b64', b64enc(NIKHIL).replace(/(.{60})/g, '$1\n').replace(/\n?$/, '\n'));
    fs.put('Mailroom/kavya_parcel', makeGz('replies.tar', makeTar([{ p: 'replies/' }, ...RESIDENTS.map(n => ({ p: 'replies/reply_' + n + '.txt', c: REPLY(n) }))])));
  },
  checks: [
    ['picked_up/ holds Dev.txt and Lata.txt; they are gone from letters/', H => H.read('Mailroom/picked_up/Dev.txt') === LETTER('Dev') && H.read('Mailroom/picked_up/Lata.txt') === LETTER('Lata') && !H.exists('Mailroom/letters/Dev.txt') && !H.exists('Mailroom/letters/Lata.txt')],
    ['letters/Ira.txt has permission 600', H => H.mode('Mailroom/letters/Ira.txt') === 0o600],
    ['Arjun_backup.txt is a copy; Arjun.txt still there', H => H.read('Mailroom/letters/Arjun_backup.txt') === LETTER('Arjun') && H.read('Mailroom/letters/Arjun.txt') === LETTER('Arjun')],
    ["letters/Nikhil.txt holds Nikhil's decoded message; Nikhil.b64 kept", H => H.read('Mailroom/letters/Nikhil.txt') === NIKHIL && H.same('Mailroom/letters/Nikhil.b64')],
    ['Mailroom/replies/ holds the 7 replies', H => JSON.stringify(H.ls('Mailroom/replies')) === JSON.stringify(RESIDENTS.map(n => 'reply_' + n + '.txt')) && RESIDENTS.every(n => H.read('Mailroom/replies/reply_' + n + '.txt') === REPLY(n))],
    ['Unpacked in the right place (no stray replies/ elsewhere) and kavya_parcel kept', H => !H.exists('replies') && !H.exists('Mailroom/letters/replies') && H.same('Mailroom/kavya_parcel')],
    ['Other letters untouched', H => ['Bhavna', 'Kabir'].every(n => H.same('Mailroom/letters/' + n + '.txt'))],
  ],
  hints: [
    '<code>file kavya_parcel</code> says <i>gzip compressed data, was "replies.tar"</i>, so it is a tar archive inside gzip.',
    '<code>gunzip</code> refuses names without <code>.gz</code>, but <code>tar -xzf kavya_parcel</code> handles both layers at once.',
    'tar extracts into the current directory: <code>cd Mailroom</code> first, or use <code>-C Mailroom</code>.',
    '<code>base64 -d letters/Nikhil.b64 &gt; letters/Nikhil.txt</code>',
  ],
  solution: `cd Mailroom
mkdir picked_up
mv letters/Dev.txt letters/Lata.txt picked_up/
chmod 600 letters/Ira.txt
cp letters/Arjun.txt letters/Arjun_backup.txt
base64 -d letters/Nikhil.b64 > letters/Nikhil.txt
file kavya_parcel
man tar
tar -xzf kavya_parcel
ls -lR`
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

const CAP_REAL = 'Dear Class of 2030: commit early, push often, and always read the man page. - Batch of 2026\n';
const CAP_NOTES = [1, 2, 3, 4, 5, 6].map(i => i === 4 ? CAP_REAL : 'Not this one. Keep digging (' + i + ')\n');
Q.push({
  id: 'time-capsule', title: 'The Batch Time Capsule', difficulty: 'hard', topics: ['file', 'unzip', 'tar', 'base64', 'chmod', 'Unknown formats'],
  statement: `
<p>At their farewell, the <b>NST batch of 2026</b> sealed a digital time capsule for the juniors. <b>Rohan</b>, the class representative, wrapped it in more than one layer so it couldn't be opened by accident. The note on top only says <i>"Open it layer by layer. Trust the content, not the name."</i></p>
<p>Inside the <code>capsule</code> directory you'll find:</p>
<pre>capsule/
├── README.txt
└── capsule.bin</pre>
<p>Neither <code>capsule.bin</code> nor anything inside it has an honest file extension.</p>
<h4>Tasks</h4>
<ol>
<li><b>Open the outer layer.</b><br>Create <code>capsule/opened/</code>, find out what kind of file <code>capsule.bin</code> is, and unpack it into <code>capsule/opened/</code>. <code>capsule.bin</code> must stay where it is.</li>
<li><b>Open the inner layer.</b><br>One of the unpacked files is another archive. Unpack it so that a folder <code>capsule/opened/vault/</code> appears.</li>
<li><b>Write down the layers.</b><br>Save the <b>brief</b> file type (no file name in front) of <code>capsule.bin</code> and then of the inner archive, one per line in that order, into <code>capsule/layers.txt</code>.</li>
<li><b>Find the real message.</b><br>The vault holds several Base64 notes, and only one of them is real. <code>vault/key.txt</code> tells you which one. Decode <b>that</b> note into <code>capsule/message.txt</code>.</li>
<li><b>Count the notes.</b><br>Write the number of <code>.b64</code> files in the vault (just the number) into <code>capsule/note_count.txt</code>.</li>
<li><b>Seal it again.</b>
<ul><li>Delete the inner archive from <code>opened/</code> (it was only a wrapper). Keep everything else that was unpacked.</li>
<li>Make <code>capsule/message.txt</code> readable <b>only</b> by its owner, with no write permission for anyone (<code>400</code>).</li></ul></li>
</ol>
<p class="hint"><b>Hint:</b> <code>file</code> looks at what is inside a file, not at its name. <code>man unzip</code>, <code>man tar</code> and <code>man file</code> list the options you need.</p>`,
  setup(fs) {
    fs.put('capsule/README.txt', 'Open it layer by layer. Trust the content, not the name.\n');
    const vault = [{ p: 'vault/' }, { p: 'vault/key.txt', c: 'The real message is in note_4.b64\n' }, ...CAP_NOTES.map((t, i) => ({ p: 'vault/note_' + (i + 1) + '.b64', c: b64enc(t) + '\n' }))];
    fs.put('capsule/capsule.bin', makeZip([{ p: 'manifest.txt', c: 'Packed by the NST batch of 2026. Layers: 2.\n' }, { p: 'inner.dat', c: makeGz('vault.tar', makeTar(vault)) }]));
  },
  checks: [
    ['capsule.bin unpacked into opened/ (manifest.txt there) and capsule.bin kept', H => H.read('capsule/opened/manifest.txt') === 'Packed by the NST batch of 2026. Layers: 2.\n' && H.same('capsule/capsule.bin')],
    ['opened/vault/ holds key.txt and the six notes', H => JSON.stringify(H.ls('capsule/opened/vault')) === JSON.stringify(['key.txt', 'note_1.b64', 'note_2.b64', 'note_3.b64', 'note_4.b64', 'note_5.b64', 'note_6.b64'])],
    ['layers.txt: line 1 is the Zip type, line 2 the gzip type, no file names', H => { const l = H.lines(H.read('capsule/layers.txt')) || []; return l.length === 2 && /^Zip archive data/.test(l[0]) && /^gzip compressed data/.test(l[1]); }],
    ['message.txt holds the real decoded message (note_4)', H => H.read('capsule/message.txt') === CAP_REAL],
    ['note_count.txt contains 6', H => (H.read('capsule/note_count.txt') || '').trim() === '6'],
    ['The inner archive was deleted; manifest.txt and vault/ kept', H => !H.exists('capsule/opened/inner.dat') && H.isFile('capsule/opened/manifest.txt') && H.isDir('capsule/opened/vault')],
    ['message.txt has permission 400', H => H.mode('capsule/message.txt') === 0o400],
    ['Nothing was unpacked outside capsule/opened/', H => !H.exists('vault') && !H.exists('capsule/vault') && !H.exists('manifest.txt') && !H.exists('capsule/manifest.txt') && !H.exists('capsule/inner.dat')],
  ],
  hints: [
    '<code>file capsule.bin</code> reports a Zip archive. <code>unzip capsule.bin -d opened</code> extracts it into <code>opened/</code>.',
    '<code>file opened/inner.dat</code> reports gzip data that "was vault.tar". <code>tar -xzf opened/inner.dat -C opened</code> unpacks it.',
    '<code>file -b a b &gt; layers.txt</code> prints just the types, one per line.',
    '<code>ls opened/vault/*.b64 | wc -l</code> counts the notes. Read <code>key.txt</code> before decoding.',
  ],
  solution: `cd capsule
mkdir opened
file capsule.bin
unzip capsule.bin -d opened
file opened/inner.dat
tar -xzf opened/inner.dat -C opened
file -b capsule.bin opened/inner.dat > layers.txt
cat opened/vault/key.txt
base64 -d opened/vault/note_4.b64 > message.txt
ls opened/vault/*.b64 | wc -l > note_count.txt
rm opened/inner.dat
chmod 400 message.txt
ls -lR`
});

/* =================================== EXPERT =================================== */
const { commitOn, branchFrom, syncWorktree, cloneInto } = G.SAI;
const trimEq = (s, v) => s != null && s.trim() === v;
const sigs = (H, pid) => H.fs.signals.filter(s => s.pid === pid).map(s => s.sig);

Q.push({
  id: 'runaway-server', title: 'Runaway Lab Server', difficulty: 'expert', topics: ['ps', 'pgrep', 'kill', 'kill -0', 'Signals'],
  statement: `
<p>The shared lab server is crawling. Someone left a <b>crypto-miner</b> running, and a shell script called <code>watchdog.sh</code> restarts it every time it dies. You are logged in as <code>student</code>. You can only signal your own processes; <code>root</code> processes are off limits.</p>
<p>Use <code>ps</code>, <code>pgrep</code>, <code>pidof</code> and <code>kill</code> to investigate before you act. You don't know the PIDs in advance, so find them.</p>
<p><b>Tasks</b> (work inside <code>~/lab</code>):</p>
<ol>
<li>Write the PID of the process using the <b>most CPU</b> into <code>top_pid.txt</code>. The file must contain only the number.</li>
<li>Write the PIDs of <b>all</b> <code>nginx</code> processes into <code>nginx_pids.txt</code>, one per line, in ascending order.</li>
<li>The nginx config was edited. Make nginx reload it by sending <code>SIGHUP</code> to the <b>master process only</b>, which is the oldest nginx process. The worker processes must keep running. (Workers exit when they receive HUP.)</li>
<li>Stop the miner permanently:
  <ul><li>First stop <code>watchdog.sh</code> gracefully with the default signal (<code>SIGTERM</code>). Do not use <code>-9</code> on it.</li>
  <li>Then kill the miner. It ignores <code>SIGTERM</code> and <code>SIGINT</code>.</li></ul>
  If you kill the miner while the watchdog is still alive, it comes back with a <b>new PID</b>.</li>
<li>A backup (<code>rsync</code>, PID <code>2502</code>) must not be disturbed. Use <code>kill -0</code> to check whether it is alive, then write <code>alive</code> or <code>dead</code> into <code>backup_status.txt</code>.</li>
<li>Leave <code>systemd</code>, <code>sshd</code>, <code>cron</code> and the <code>jupyter</code> notebook untouched.</li>
</ol>
<p class="note">Note: there is no <code>kill -p</code> in Bash. Bash reports <code>kill: p: invalid signal specification</code>. To find a PID, use <code>pgrep</code>, <code>pidof</code> or <code>ps</code>.</p>`,
  setup(fs) {
    fs.mkdirs('lab');
    fs.put('lab/README', 'Lab server incident #42 - see tasks.\n');
    fs.spawn({ pid: 1, user: 'root', comm: 'systemd', args: '/sbin/init splash', cpu: 0.1, mem: 0.3 });
    fs.spawn({ pid: 640, user: 'root', comm: 'cron', args: '/usr/sbin/cron -f', cpu: 0.0 });
    fs.spawn({ pid: 812, user: 'root', comm: 'sshd', args: 'sshd: /usr/sbin/sshd -D', cpu: 0.0 });
    fs.spawn({ pid: 2210, comm: 'jupyter-lab', args: 'python3 -m jupyter lab --port 8888', cpu: 4.2, mem: 6.5, tty: 'pts/1' });
    fs.spawn({ pid: 2502, comm: 'rsync', args: 'rsync -a /data/projects /backup/nightly', cpu: 3.1, mem: 0.8 });
    fs.spawn({ pid: 2731, comm: 'watchdog.sh', args: 'bash watchdog.sh --restart cryptominer', cpu: 0.3, respawns: ['cryptominer'] });
    fs.spawn({ pid: 2733, ppid: 2731, comm: 'cryptominer', args: './cryptominer --threads 8 --pool stratum.example', cpu: 97.4, mem: 12.1, stat: 'R', ignore: ['TERM', 'INT', 'HUP'] });
    fs.spawn({ pid: 3001, comm: 'nginx', args: 'nginx: master process /usr/sbin/nginx', cpu: 0.2, onHUP: 'reload' });
    fs.spawn({ pid: 3002, ppid: 3001, comm: 'nginx', args: 'nginx: worker process', cpu: 1.1 });
    fs.spawn({ pid: 3003, ppid: 3001, comm: 'nginx', args: 'nginx: worker process', cpu: 0.9 });
    fs.nextPid = 4200;
  },
  cwd: 'lab',
  checks: [
    ['top_pid.txt contains only the top-CPU PID (2733)', H => trimEq(H.read('lab/top_pid.txt'), '2733')],
    ['nginx_pids.txt lists 3001, 3002, 3003 (ascending)', H => H.eqText(H.read('lab/nginx_pids.txt'), '3001\n3002\n3003')],
    ['nginx master (3001) got SIGHUP and reloaded', H => (H.proc(3001) || {}).reloads === 1],
    ['nginx workers 3002 and 3003 are still running (no HUP sent to them)', H => H.proc(3002) && H.proc(3003) && !sigs(H, 3002).length && !sigs(H, 3003).length],
    ['watchdog.sh stopped with SIGTERM (not SIGKILL)', H => !H.alive('watchdog.sh') && sigs(H, 2731).includes('TERM') && !sigs(H, 2731).includes('KILL')],
    ['No cryptominer process is left running', H => !H.alive('cryptominer')],
    ['backup_status.txt says "alive"', H => trimEq(H.read('lab/backup_status.txt'), 'alive')],
    ['rsync 2502 still running; it was only probed with kill -0 (no real signal)', H => !!H.proc(2502) && !sigs(H, 2502).length && H.usedCmd(/kill\s+-0\b/)],
    ['systemd, cron, sshd and jupyter untouched', H => [1, 640, 812, 2210].every(p => H.proc(p) && !sigs(H, p).length)],
  ],
  hints: [
    '<code>ps -eo pid= --sort=-%cpu | head -1</code> prints the PID with the highest CPU (the trailing <code>=</code> hides the header).',
    '<code>pgrep nginx</code> prints PIDs in ascending order. <code>pgrep -o nginx</code> gives the oldest one, which is the master.',
    '<code>killall -HUP nginx</code> also hits the workers, so they would exit.',
    'Order matters: TERM the supervisor first (<code>pkill -f watchdog.sh</code>), then <code>pkill -9 cryptominer</code>.',
    '<code>kill -0 PID</code> sends no signal. Its exit status tells you whether the process exists and you may signal it.',
  ],
  solution: `ps aux --sort=-%cpu | head -5
ps -eo pid= --sort=-%cpu | head -1 | tr -d ' ' > top_pid.txt
pgrep nginx > nginx_pids.txt
kill -HUP $(pgrep -o nginx)
pkill -f watchdog.sh
pkill -9 cryptominer
kill -0 2502 && echo alive > backup_status.txt || echo dead > backup_status.txt
ps -ef`
});

Q.push({
  id: 'night-shift-jobs', title: 'Night Shift Job Control', difficulty: 'expert', topics: ['&', '$!', 'jobs', 'kill %n', 'SIGSTOP', 'ps -o'],
  statement: `
<p>You're on night shift. Three long tasks must run in the <b>background</b> of your shell while you keep working. In this simulator, <code>sleep N</code> stands in for each task.</p>
<p><b>Tasks</b> (work inside <code>~/night</code>, where <code>nightly/</code> already exists):</p>
<ol>
<li>Start these three background jobs <b>in this order</b>:
  <ul><li>job 1, backup: <code>sleep 600</code></li><li>job 2, report: <code>sleep 900</code></li><li>job 3, cleanup: <code>sleep 1200</code></li></ul>
  Right after starting each one, save its PID into <code>nightly/backup.pid</code>, <code>nightly/report.pid</code> and <code>nightly/cleanup.pid</code>. (Bash keeps the PID of the last background job in a special variable.)</li>
<li>Save the output of <code>jobs -l</code> into <code>nightly/jobs.txt</code> while all three are still running.</li>
<li>The report is not needed tonight. Terminate it <b>by its job number</b> (not its PID).</li>
<li>Pause the cleanup job with <code>SIGSTOP</code>. Don't kill it, because it resumes after midnight.</li>
<li>Use <code>ps</code> to print <b>only the state code</b> of the cleanup process (no header) into <code>nightly/cleanup_state.txt</code>.</li>
<li>The backup job must still be running at the end.</li>
</ol>`,
  setup(fs) { fs.mkdirs('night/nightly'); fs.spawn({ pid: 1, user: 'root', comm: 'systemd', args: '/sbin/init' }); fs.nextPid = 5100; },
  cwd: 'night',
  checks: [
    ['backup.pid holds the PID of the running "sleep 600"', H => { const p = H.proc(+(H.read('night/nightly/backup.pid') || '').trim()); return !!p && p.args === 'sleep 600' && p.stat[0] === 'S'; }],
    ['report.pid holds the PID of "sleep 900", which was terminated', H => { const pid = +(H.read('night/nightly/report.pid') || '').trim(); return pid > 0 && !H.proc(pid) && sigs(H, pid).includes('TERM') && !H.fs.procs.some(p => p.args === 'sleep 900'); }],
    ['cleanup.pid holds the PID of "sleep 1200", which is stopped (T)', H => { const p = H.proc(+(H.read('night/nightly/cleanup.pid') || '').trim()); return !!p && p.args === 'sleep 1200' && p.stat === 'T'; }],
    ['jobs.txt shows all three jobs Running with their PIDs', H => { const t = H.read('night/nightly/jobs.txt') || ''; const l = H.lines(t); return l.length === 3 && ['600', '900', '1200'].every((s, i) => new RegExp('^\\[' + (i + 1) + '\\][+-]?\\s+\\d+\\s+Running\\s+sleep ' + s).test(l[i] || '')) && ['backup', 'report', 'cleanup'].every(n => t.includes((H.read('night/nightly/' + n + '.pid') || 'x').trim())); }],
    ['Report was killed by job number (kill %2)', H => H.usedCmd(/kill\s+(-\w+\s+)?%2\b/)],
    ['cleanup_state.txt contains just "T"', H => trimEq(H.read('night/nightly/cleanup_state.txt'), 'T')],
  ],
  hints: [
    '<code>$!</code> expands to the PID of the most recent background job: <code>sleep 600 &amp;</code> then <code>echo $! &gt; nightly/backup.pid</code>.',
    '<code>jobs -l</code> adds the PID column. Job specs look like <code>%1</code>, <code>%2</code>, <code>%+</code>.',
    '<code>kill -STOP</code> (signal 19) pauses a process and <code>kill -CONT</code> resumes it. A stopped process shows state <code>T</code>.',
    '<code>ps -o stat= -p PID</code> prints only the STAT column with no header.',
  ],
  solution: `sleep 600 &
echo $! > nightly/backup.pid
sleep 900 &
echo $! > nightly/report.pid
sleep 1200 &
echo $! > nightly/cleanup.pid
jobs -l > nightly/jobs.txt
kill %2
kill -STOP $(cat nightly/cleanup.pid)
ps -o stat= -p $(cat nightly/cleanup.pid) > nightly/cleanup_state.txt
jobs`
});

const PORTAL = 'https://github.com/nst-devs/campus-portal.git';
const CFG_BASE = 'module.exports = {\n  port: 8080,\n  theme: "light",\n  maxUsers: 200,\n};\n';
const CFG_FEAT = 'module.exports = {\n  port: 8080,\n  theme: "dark",\n  maxUsers: 200,\n  sessionTimeout: 30,\n};\n';
const CFG_MAIN = 'module.exports = {\n  port: 3000,\n  theme: "light",\n  maxUsers: 500,\n};\n';
const CFG_DONE = 'module.exports = {\n  port: 3000,\n  theme: "dark",\n  maxUsers: 500,\n  sessionTimeout: 30,\n};\n';
Q.push({
  id: 'rebase-login', title: 'Rebase the Login Feature', difficulty: 'expert', topics: ['git rebase', 'Conflicts', '--force-with-lease', 'Fast-forward merge'],
  statement: `
<p>You've been building the login page on <code>feature/login</code> in <code>~/campus-portal</code>. The branch is already pushed to <code>origin</code>. Meanwhile a teammate pushed a commit to <code>main</code> that changes the same lines of <code>config.js</code>.</p>
<p>The team wants a <b>linear history</b>, so rebase your work instead of merging.</p>
<ol>
<li>Bring your local <code>main</code> up to date with the remote.</li>
<li>Rebase <code>feature/login</code> onto the updated <code>main</code>.</li>
<li>The rebase stops with a conflict in <code>config.js</code>. Resolve it so the file is exactly:
<pre>${CFG_DONE.replace(/</g, '&lt;')}</pre>
Then continue the rebase.</li>
<li>Push the rebased branch. A plain push is rejected because the history was rewritten. Overwrite the remote branch <b>safely</b>: use <code>--force-with-lease</code>, not <code>--force</code>.</li>
<li>Merge <code>feature/login</code> into <code>main</code>. It must be a <b>fast-forward</b> with no merge commit. Push <code>main</code>.</li>
<li>Delete <code>feature/login</code> both locally and on the remote.</li>
<li>Save <code>git log --oneline --graph --all</code> to <code>~/graph.txt</code>.</li>
</ol>`,
  setup(fs) {
    const R = makeRemote(fs, PORTAL, [{ msg: 'Initial commit', files: { 'config.js': CFG_BASE, 'README.md': '# Campus Portal\n', 'app.js': 'require("./config");\n' } }]);
    branchFrom(R, 'feature/login', 'main');
    commitOn(R, 'feature/login', { 'login.js': 'function login(user, pass) {\n  return auth(user, pass);\n}\n' }, 'Add login page', 'Student <student@nst.edu>');
    commitOn(R, 'feature/login', { 'config.js': CFG_FEAT }, 'Login: dark theme and session timeout', 'Student <student@nst.edu>');
    const repo = cloneInto(fs, 'campus-portal', PORTAL);
    repo.branches['feature/login'] = R.branches['feature/login']; repo.upstream['feature/login'] = 'origin/feature/login';
    repo.branch = 'feature/login'; repo.head = R.branches['feature/login']; syncWorktree(fs, 'campus-portal', repo);
    addRemoteCommit(R, { 'config.js': CFG_MAIN }, 'Move server to port 3000 and raise maxUsers', 'Riya <riya@nst.dev>');
  },
  checks: [
    ['Remote main has config.js resolved exactly as required', H => H.tree(H.remote(PORTAL)).get('config.js') === CFG_DONE],
    ["Remote main contains login.js and the teammate's commit", H => { const c = H.chain(H.remote(PORTAL)); return H.tree(H.remote(PORTAL)).has('login.js') && c.some(x => x.msg === 'Move server to port 3000 and raise maxUsers'); }],
    ['History on main is linear: Initial, teammate, then your 2 commits on top', H => { const c = H.chain(H.remote(PORTAL)); return c.length === 4 && c.every(x => x.parents.length <= 1) && c.map(x => x.msg).join('|') === 'Login: dark theme and session timeout|Add login page|Move server to port 3000 and raise maxUsers|Initial commit'; }],
    ['No commit on main contains conflict markers', H => H.chain(H.remote(PORTAL)).every(c => [...c.tree.values()].every(v => !/^(<{7}|={7}|>{7})/m.test(v)))],
    ['Rebased branch was pushed with --force-with-lease (never plain --force)', H => (H.remote(PORTAL).pushLog || []).some(p => p.branch === 'feature/login' && p.lease) && !H.usedCmd(/git\s+push\b[^\n]*(\s-f\b|--force(?!-with-lease))/)],
    ['feature/login deleted locally and on the remote', H => H.repo('campus-portal').branches['feature/login'] === undefined && H.remote(PORTAL).branches['feature/login'] === undefined],
    ['Local main equals origin/main and the working tree is clean', H => { const r = H.repo('campus-portal'); return r.branch === 'main' && r.head === H.remote(PORTAL).head && H.read('campus-portal/config.js') === CFG_DONE && !r.rebase; }],
    ['graph.txt shows the 4 commits', H => (H.lines(H.read('graph.txt')) || []).filter(l => /^\* [0-9a-f]{7}/.test(l)).length === 4],
  ],
  hints: [
    '<code>git switch main</code> then <code>git pull</code>, then <code>git switch feature/login</code> and <code>git rebase main</code>.',
    'During a rebase, <code>HEAD</code> in the conflict markers is the branch you are rebasing <i>onto</i> (main). The other side is your commit.',
    'Write the final file content, <code>git add config.js</code>, then <code>git rebase --continue</code>. Don\'t run <code>git commit</code> during a rebase.',
    '<code>--force-with-lease</code> refuses to overwrite the remote if someone pushed there since your last fetch. That makes it the safe way to force-push.',
    'After the rebase, <code>git merge feature/login</code> on main is a fast-forward. Delete the remote branch with <code>git push origin --delete feature/login</code>.',
  ],
  solution: `cd campus-portal
git status
git switch main
git pull
git switch feature/login
git rebase main
git status
cat > config.js << 'EOF'
module.exports = {
  port: 3000,
  theme: "dark",
  maxUsers: 500,
  sessionTimeout: 30,
};
EOF
git add config.js
git rebase --continue
git push --force-with-lease
git switch main
git merge feature/login
git push
git branch -d feature/login
git push origin --delete feature/login
git log --oneline --graph --all > ~/graph.txt`
});

const MENU0 = 'Masala Dosa 60\nSamosa (2 pcs) 15\nFilter Coffee 25\n';
const MENU_UPD = 'Masala Dosa 60\nSamosa (2 pcs) 20\nFilter Coffee 25\nPaneer Roll 70\n';
const MENU_FIX = 'Masala Dosa 60\nSamosa (2 pcs) 18\nFilter Coffee 25\n';
const MENU_DONE = 'Masala Dosa 60\nSamosa (2 pcs) 18\nFilter Coffee 25\nPaneer Roll 70\n';
Q.push({
  id: 'canteen-merge', title: 'Hotfix Merge Conflict', difficulty: 'expert', topics: ['git merge', 'Fast-forward', 'Merge conflicts', 'git branch -d/-D'],
  statement: `
<p>The canteen app in <code>~/canteen-app</code> is on <code>main</code> and has three other branches:</p>
<ul>
<li><code>menu-update</code>: adds <i>Paneer Roll</i> and raises the Samosa price to 20.</li>
<li><code>hotfix/price</code>: the manager's correction. Samosa must cost <b>18</b>.</li>
<li><code>experiment/combo</code>: an abandoned idea that was never merged.</li>
</ul>
<ol>
<li>Merge <code>menu-update</code> into <code>main</code> as a <b>fast-forward</b>, with no merge commit.</li>
<li>Merge <code>hotfix/price</code> into <code>main</code>. It conflicts in <code>menu.txt</code>. Resolve it so the file is exactly:
<pre>${MENU_DONE}</pre>
Commit the merge with the message <code>Merge hotfix/price</code>.</li>
<li>Delete <code>menu-update</code> and <code>hotfix/price</code> with the <b>safe</b> delete (<code>-d</code>).</li>
<li>Delete <code>experiment/combo</code>. Notice what <code>-d</code> says first, then force it.</li>
<li>Save the output of <code>git branch</code> to <code>~/branches.txt</code>.</li>
</ol>`,
  setup(fs) {
    const repo = makeLocalRepo(fs, 'canteen-app', [{ msg: 'Initial menu', files: { 'menu.txt': MENU0, 'README.md': '# Canteen\n' }, author: 'Manager <mgr@canteen.dev>' }]);
    branchFrom(repo, 'menu-update', 'main'); branchFrom(repo, 'hotfix/price', 'main'); branchFrom(repo, 'experiment/combo', 'main');
    commitOn(repo, 'menu-update', { 'menu.txt': MENU_UPD }, 'Add Paneer Roll, update Samosa price', 'Arjun <arjun@canteen.dev>');
    commitOn(repo, 'hotfix/price', { 'menu.txt': MENU_FIX }, 'Hotfix: Samosa price is 18', 'Manager <mgr@canteen.dev>');
    commitOn(repo, 'experiment/combo', { 'combo.txt': 'Dosa + Coffee combo 75\n' }, 'Try combo offers', 'Arjun <arjun@canteen.dev>');
    syncWorktree(fs, 'canteen-app', repo);
  },
  checks: [
    ['menu.txt on main is exactly the resolved menu', H => H.tree(H.repo('canteen-app')).get('menu.txt') === MENU_DONE && H.read('canteen-app/menu.txt') === MENU_DONE],
    ['Tip of main is a merge commit "Merge hotfix/price" with 2 parents', H => { const r = H.repo('canteen-app'); const c = r.commits[r.branches.main]; return c && c.msg === 'Merge hotfix/price' && c.parents.length === 2 && r.commits[c.parents[1]].msg === 'Hotfix: Samosa price is 18'; }],
    ['menu-update was fast-forwarded (its commit is the first parent, no extra merge commit)', H => { const r = H.repo('canteen-app'); const c = r.commits[r.branches.main]; const p = c && r.commits[c.parents[0]]; return !!p && p.msg === 'Add Paneer Roll, update Samosa price' && Object.values(r.commits).filter(x => x.parents.length > 1).length === 1; }],
    ['No conflict markers committed', H => !/^(<{7}|={7}|>{7})/m.test(H.tree(H.repo('canteen-app')).get('menu.txt') || '')],
    ['Only main is left; combo.txt never reached main', H => { const r = H.repo('canteen-app'); return Object.keys(r.branches).join() === 'main' && !H.tree(r).has('combo.txt'); }],
    ['Merged branches were deleted with -d; experiment/combo needed -D', H => H.usedCmd(/branch\s+-d\b[^\n]*menu-update/) && H.usedCmd(/branch\s+-d\b[^\n]*hotfix\/price/) && H.usedCmd(/branch\s+-D\s+experiment\/combo/)],
    ['branches.txt shows "* main"', H => H.eqText(H.read('branches.txt'), '* main')],
  ],
  hints: [
    'Since main hasn\'t moved since <code>menu-update</code> branched, <code>git merge menu-update</code> is a fast-forward. Don\'t add <code>--no-ff</code>.',
    'Look at the markers: <code>&lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD</code> is main, and after <code>=======</code> comes hotfix/price.',
    'After fixing the file: <code>git add menu.txt</code> and <code>git commit -m "Merge hotfix/price"</code>.',
    '<code>git branch -d experiment/combo</code> fails with "not fully merged". <code>-D</code> forces it.',
  ],
  solution: `cd canteen-app
git branch -v
git merge menu-update
git merge hotfix/price
cat menu.txt
printf 'Masala Dosa 60\\nSamosa (2 pcs) 18\\nFilter Coffee 25\\nPaneer Roll 70\\n' > menu.txt
git add menu.txt
git commit -m "Merge hotfix/price"
git branch -d menu-update hotfix/price
git branch -d experiment/combo
git branch -D experiment/combo
git branch > ~/branches.txt
git log --oneline --graph --all`
});

const WW = ['webroot/assets', 'webroot/assets/logo.png', 'webroot/index.html', 'webroot/scripts/backup.sh', 'webroot/uploads', 'webroot/uploads/empty1.tmp'];
Q.push({
  id: 'security-sweep', title: 'Security Sweep with find', difficulty: 'expert', topics: ['find -perm', 'find -exec', 'find -empty', 'umask'],
  statement: `
<p>An audit found that <code>~/webroot</code> has dangerous permissions. Fix everything with <code>find</code> and <b>don't</b> fix files one by one. Run all commands from your home directory.</p>
<pre>webroot/
├── index.html
├── about.html
├── assets/     (logo.png, style.css, .keep)
├── scripts/    (deploy.sh, backup.sh, notes.txt)
├── uploads/    (empty1.tmp, photo.jpg, draft.txt)
└── logs/       (access.log, error.log)</pre>
<ol>
<li>Save the list of everything (files <b>and</b> directories) under <code>webroot</code> that is <b>world-writable</b> into <code>~/ww_files.txt</code>. Use paths as <code>find webroot …</code> prints them, sorted.</li>
<li>Remove world-write permission from every <b>regular file</b>, using <code>find … -exec</code>.</li>
<li>Set every directory, including <code>webroot</code> itself, to <code>750</code>.</li>
<li>Delete every <b>empty regular file</b> except files named <code>.keep</code>, which mark folders that must stay in git.</li>
<li>Make every <code>*.sh</code> script executable by its owner (<code>u+x</code>). Keep the other bits as they are.</li>
<li>Set your <code>umask</code> so that new directories come out <code>750</code> and new files <code>640</code>. Then create <code>webroot/reports/</code> and <code>webroot/reports/audit.txt</code> containing <code>sweep complete</code>. Don't run <code>chmod</code> on them.</li>
</ol>`,
  setup(fs) {
    fs.mkdirs('webroot', 0o755);
    fs.put('webroot/index.html', '<h1>NST Webroot</h1>\n', 0o666);
    fs.put('webroot/about.html', '<p>About us</p>\n', 0o644);
    fs.mkdirs('webroot/assets', 0o777);
    fs.put('webroot/assets/logo.png', 'PNG-DATA\n', 0o646); fs.put('webroot/assets/style.css', 'body{margin:0}\n', 0o644); fs.put('webroot/assets/.keep', '', 0o644);
    fs.mkdirs('webroot/scripts', 0o755);
    fs.put('webroot/scripts/deploy.sh', '#!/bin/bash\necho deploying\n', 0o644); fs.put('webroot/scripts/backup.sh', '#!/bin/bash\necho backup\n', 0o666); fs.put('webroot/scripts/notes.txt', 'rotate keys monthly\n', 0o644);
    fs.mkdirs('webroot/uploads', 0o777);
    fs.put('webroot/uploads/empty1.tmp', '', 0o666); fs.put('webroot/uploads/photo.jpg', 'JPEG\n', 0o644); fs.put('webroot/uploads/draft.txt', '', 0o644);
    fs.mkdirs('webroot/logs', 0o755);
    fs.put('webroot/logs/access.log', 'GET / 200\n', 0o644); fs.put('webroot/logs/error.log', '', 0o600);
  },
  checks: [
    ['ww_files.txt lists the 6 world-writable paths, sorted', H => H.eqText(H.read('ww_files.txt'), WW.join('\n'))],
    ['No file or directory under webroot is world-writable', H => ['webroot', ...H.walk('webroot').map(p => 'webroot/' + p)].every(p => (H.mode(p) & 0o002) === 0)],
    ['Every directory is 750 (including webroot and reports)', H => ['webroot', ...H.walk('webroot').map(p => 'webroot/' + p)].filter(p => H.isDir(p)).every(p => H.mode(p) === 0o750)],
    ['Empty files deleted (empty1.tmp, draft.txt, error.log); assets/.keep kept', H => !H.exists('webroot/uploads/empty1.tmp') && !H.exists('webroot/uploads/draft.txt') && !H.exists('webroot/logs/error.log') && H.isFile('webroot/assets/.keep')],
    ['Scripts: deploy.sh is 744, backup.sh is 764', H => H.mode('webroot/scripts/deploy.sh') === 0o744 && H.mode('webroot/scripts/backup.sh') === 0o764],
    ['Other files keep their bits minus o+w (index 664, logo 644, notes 644)', H => H.mode('webroot/index.html') === 0o664 && H.mode('webroot/assets/logo.png') === 0o644 && H.mode('webroot/scripts/notes.txt') === 0o644 && H.read('webroot/index.html') === H.orig('webroot/index.html')],
    ['reports/audit.txt is 640 and says "sweep complete", created via umask 027 (no chmod)', H => H.mode('webroot/reports/audit.txt') === 0o640 && trimEq(H.read('webroot/reports/audit.txt'), 'sweep complete') && H.usedCmd(/umask\s+0?027\b/) && !H.usedCmd(/chmod[^\n]*reports/)],
    ['Used find -exec for the permission fixes', H => H.usedCmd(/find[^\n]*-exec\s+chmod/)],
  ],
  hints: [
    '<code>find webroot -perm -o=w</code> (or <code>-perm -002</code>) matches anything with the "others write" bit. Pipe it to <code>sort</code>.',
    '<code>find webroot -type f -exec chmod o-w {} \\;</code>, and <code>-type d</code> for directories.',
    'Combine tests with <code>!</code>: <code>find webroot -type f -empty ! -name .keep -delete</code>.',
    'umask removes bits: files start at 666 and dirs at 777. <code>umask 027</code> gives 640 and 750.',
  ],
  solution: `find webroot -perm -o=w | sort > ww_files.txt
find webroot -type f -perm -o=w -exec chmod o-w {} \\;
find webroot -type d -exec chmod 750 {} \\;
find webroot -type f -empty ! -name .keep -delete
find webroot -type f -name '*.sh' -exec chmod u+x {} \\;
umask 027
mkdir webroot/reports
echo "sweep complete" > webroot/reports/audit.txt
ls -lR webroot`
});

const LOGROWS = [
  ['10.0.0.5', '-', 'GET', '/index.html', 200, 5120], ['10.0.0.9', 'asha', 'GET', '/login', 200, 2048], ['10.0.0.5', '-', 'GET', '/missing.png', 404, 512],
  ['192.168.1.20', 'rohan', 'POST', '/api/upload', 201, 128], ['10.0.0.5', '-', 'GET', '/about.html', 200, 3072], ['172.16.0.3', '-', 'GET', '/admin', 403, 256],
  ['10.0.0.9', 'asha', 'GET', '/dashboard', 200, 8192], ['10.0.0.5', '-', 'GET', '/old-page', 404, 512], ['192.168.1.20', 'rohan', 'GET', '/api/files', 200, 1024],
  ['10.0.0.12', 'meera', 'GET', '/index.html', 200, 5120], ['10.0.0.5', '-', 'GET', '/missing.png', 404, 512], ['10.0.0.9', 'asha', 'GET', '/api/stats', 500, 64],
  ['192.168.1.20', 'rohan', 'GET', '/favicon.ico', 404, 128], ['10.0.0.5', '-', 'GET', '/index.html', 304, 0], ['172.16.0.3', '-', 'GET', '/.env', 404, 256],
  ['10.0.0.9', 'kabir', 'GET', '/reports', 200, 4096], ['10.0.0.12', 'meera', 'POST', '/logout', 302, 0], ['192.168.1.20', 'rohan', 'GET', '/api/files', 200, 1024],
  ['10.0.0.5', '-', 'GET', '/contact.html', 200, 2560], ['10.0.0.9', 'asha', 'GET', '/dashboard', 200, 8192],
];
const LOGTEXT = LOGROWS.map((r, i) => `${r[0]} - ${r[1]} [07/Dec/2026:10:${String(i * 2).padStart(2, '0')}:0${i % 10} +0530] "${r[2]} ${r[3]} HTTP/1.1" ${r[4]} ${r[5]}`).join('\n') + '\n';
const uniqSorted = a => [...new Set(a)].sort((x, y) => x < y ? -1 : x > y ? 1 : 0);
const norm = s => (s || '').trim().split('\n').map(l => l.trim().split(/\s+/).join(' ')).join('\n');
Q.push({
  id: 'log-forensics', title: 'Log Forensics with awk', difficulty: 'expert', topics: ['awk', 'sort -k', 'uniq -c', 'Pipelines'],
  statement: `
<p>The campus web server was probed last night. Use <code>~/logs/access.log</code> to build a short incident report. Each line looks like this:</p>
<pre>10.0.0.9 - asha [07/Dec/2026:10:02:01 +0530] "GET /login HTTP/1.1" 200 2048
 $1      $2 $3   $4                    $5     $6   $7     $8       $9  $10</pre>
<p>Field 3 is the logged-in user (<code>-</code> means anonymous), <code>$9</code> is the HTTP status and <code>$10</code> the response size in bytes. Write every answer into <code>~/report/</code>, which you need to create:</p>
<ol>
<li><code>total_requests.txt</code>: the number of requests, as a bare number only.</li>
<li><code>errors_404.txt</code>: every <b>distinct</b> path that returned <code>404</code>, sorted.</li>
<li><code>top_ips.txt</code>: the 3 busiest IPs as <code>COUNT IP</code> lines, busiest first. (Extra spaces are fine.)</li>
<li><code>users.txt</code>: the distinct logged-in users, sorted, without <code>-</code>.</li>
<li><code>bytes_200.txt</code>: the total bytes sent by <code>200</code> responses.</li>
<li><code>status_counts.txt</code>: one <code>STATUS COUNT</code> line per status code, sorted by status ascending.</li>
</ol>`,
  setup(fs) { fs.put('logs/access.log', LOGTEXT); },
  checks: [
    ['total_requests.txt = 20', H => trimEq(H.read('report/total_requests.txt'), String(LOGROWS.length))],
    ['errors_404.txt has the distinct 404 paths, sorted', H => H.eqText(H.read('report/errors_404.txt'), uniqSorted(LOGROWS.filter(r => r[4] === 404).map(r => r[3])).join('\n'))],
    ['top_ips.txt has the top 3 "COUNT IP" lines', H => { const c = {}; LOGROWS.forEach(r => c[r[0]] = (c[r[0]] || 0) + 1); const exp = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([ip, n]) => n + ' ' + ip).join('\n'); return norm(H.read('report/top_ips.txt')) === exp; }],
    ['users.txt lists asha, kabir, meera, rohan', H => H.eqText(H.read('report/users.txt'), uniqSorted(LOGROWS.map(r => r[1]).filter(u => u !== '-')).join('\n'))],
    ['bytes_200.txt has the correct sum', H => trimEq(H.read('report/bytes_200.txt'), String(LOGROWS.filter(r => r[4] === 200).reduce((s, r) => s + r[5], 0)))],
    ['status_counts.txt has every status with its count, ascending', H => { const c = {}; LOGROWS.forEach(r => c[r[4]] = (c[r[4]] || 0) + 1); return norm(H.read('report/status_counts.txt')) === Object.keys(c).map(Number).sort((a, b) => a - b).map(s => s + ' ' + c[s]).join('\n'); }],
    ['access.log is unchanged', H => H.same('logs/access.log')],
  ],
  hints: [
    '<code>wc -l &lt; file</code> prints only the number, while <code>wc -l file</code> also prints the name.',
    '<code>awk \'$9 == 404 {print $7}\' logs/access.log | sort -u</code>',
    '<code>awk \'{print $1}\' … | sort | uniq -c | sort -rn | head -3</code>',
    'Sum with awk: <code>awk \'$9 == 200 {s += $10} END {print s}\'</code>',
    'Count per key with an array: <code>awk \'{c[$9]++} END {for (s in c) print s, c[s]}\' | sort -n</code>',
  ],
  solution: `mkdir report
wc -l < logs/access.log > report/total_requests.txt
awk '$9 == 404 {print $7}' logs/access.log | sort -u > report/errors_404.txt
awk '{print $1}' logs/access.log | sort | uniq -c | sort -rn | head -3 > report/top_ips.txt
awk '$3 != "-" {print $3}' logs/access.log | sort -u > report/users.txt
awk '$9 == 200 {s += $10} END {print s}' logs/access.log > report/bytes_200.txt
awk '{c[$9]++} END {for (s in c) print s, c[s]}' logs/access.log | sort -n > report/status_counts.txt
head -n 50 report/*`
});

G.SAI_QUESTIONS = Q;
})(typeof window !== 'undefined' ? window : globalThis);
