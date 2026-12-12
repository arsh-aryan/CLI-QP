# S&AI Practice Lab: CLI, Permissions & Git

Practice for the **S&AI (System and AI Essentials)** coding questions at Medium and Hard level, plus an Expert tier that goes beyond the exam.
Write Bash scripts in your browser and get them graded on the final state of the files,
the same way the exam grades them.

All 21 questions are original. The Medium and Hard ones follow the patterns of the course's
questions: file management, hidden files, `find` and `grep` hunts, `chmod` puzzles,
and Git workflows. The Expert ones add processes and signals, job control, Git branches with
merge and rebase conflicts, `find -exec`, `umask`, and `awk`.

## How to use it

**Option 1: open it online.** If GitHub Pages is enabled for this repo, open
<https://arsh-aryan.github.io/CLI-QP/>.

**Option 2: run it locally.** Download or clone the repo, then double-click `index.html`.
It runs in any modern browser, fully offline, with nothing to install.

```bash
git clone https://github.com/arsh-aryan/CLI-QP.git
```

Then open `CLI-QP/index.html` in your browser.

> VS Code users: VS Code shows `index.html` as code. Open it in a browser instead
> (right-click → *Reveal in Finder/File Explorer* → double-click, or use the Live Server extension).

## The page

| Button / tab | What it does |
|---|---|
| **Run** (`⌘/Ctrl + Enter`) | Runs your script on a fresh copy of the starting files and shows the output |
| **Submit** (`⌘/Ctrl + Shift + Enter`) | Runs the hidden checks and shows which ones pass |
| **Final files** | The file tree after your script ran, with permissions. Click a file to see its contents |
| **Terminal** | A live shell on the starting files, for exploring one command at a time (`reset` to start over) |
| **‹ / ›** (`Ctrl/⌘ + \`) | Hides or shows the question list to give the problem more room; the choice is remembered |
| **Hints / Solution** | Hints for each question. The reference solution unlocks after 3 submissions (or once you solve the question), and then you still choose whether to reveal it |

Your code and solved questions are saved in your own browser, so each person's progress is separate.

## Questions

**Medium: CLI**
- The Kiosk With Secret Settings: hidden files, `ls -a`, joining files in a set order
- The Only Readable Badge File: one readable file among many locked at `000`
- Trace the Incident Code: `grep -r` with decoy lines, then `cut` out the value
- Repair the Site Generator: fix a broken script on `$PATH`, `chmod +x`, run it
- The Robotics Club Demo Day: a story-style task list with spaces in names, a `-dash` file,
  hidden files, a copy table, appending, joining files in order, and deleting `.log` files whose
  names you don't know while keeping look-alikes such as `battery.log.spare`

**Medium: Permissions**
- Replace the Locked Invoice Template: deleting inside a `555` directory
- Research Lab Access Matrix: role-based `chmod` with wildcards
- The Hostel Mailroom: move, `chmod 600`, back up, decode Base64, then use `file` to work out
  what an extension-less parcel is and unpack it (`tar -xzf`) in the right folder

**Medium: Git**
- Split the Work Into Two Commits: stage one file per commit
- Join the Inventory Team: clone → pull → stage only some files → commit → push
- Sync Before You Push: a push without pulling first is rejected

**Hard**
- Museum Archive Transfer: moving a `555` directory, temporary permissions
- Hospital Census Lockdown: permissions described in words, 12 steps in order, wildcard purge
- Farewell Fest Memory Box: spaces in names, a `-dash` file, hidden files, wildcard traps
- The Batch Time Capsule: a Zip with a gzip'd tar inside, files with misleading names, `file -b`,
  finding the one real Base64 note among decoys, `chmod 400`

**Expert**
- Runaway Lab Server: find PIDs with `ps`/`pgrep`, `SIGHUP` only the nginx master, stop a
  supervisor before its child, `kill -9` a process that ignores `SIGTERM`, check a PID with `kill -0`
- Night Shift Job Control: `&`, `$!`, `jobs -l`, `kill %2`, `kill -STOP`, `ps -o stat=`
- Rebase the Login Feature: `git rebase` with a conflict, `--continue`, `push --force-with-lease`,
  fast-forward merge, deleting local and remote branches
- Hotfix Merge Conflict: fast-forward vs. merge commit, resolving a conflict, `branch -d` vs. `-D`
- Security Sweep with find: `find -perm`, `-exec chmod`, `-empty ! -name … -delete`, `umask 027`
- Log Forensics with awk: field filters, sums, counting with arrays, `sort | uniq -c | sort -rn`

## About the simulator

Your scripts run in a Bash and Git simulator written in JavaScript, entirely inside your browser.
You work as a normal user (not root), so permissions behave like on Linux. For example, `rm` needs
write permission on the **directory**, and moving a directory to a new parent needs write
permission on the directory itself.

**Supported:** `ls cd pwd cat echo printf touch mkdir rmdir rm cp mv chmod umask find grep cut head tail wc
sort (-k -t -n -r -u) uniq (-c -d -u) tr sed (s///) awk xargs stat tree basename dirname bash/sh source`,
`file` `base64` (`-d`) `tar` (`-c -x -t -z -v -f -C`) `gzip`/`gunzip`/`zcat` `zip`/`unzip` (`-l -d`), and `man` for the
commands the questions rely on, plus pipes, `;` `&&` `||`,
redirects (`>` `>>` `<` `2>` `2>&1` `&>`), heredocs (`<< 'EOF'`), wildcards, `{a,b}` braces, quotes,
`$VAR`, `$(cmd)`, `$$`, `$!`, and running scripts with `./script` or from `$PATH`.

**Processes:** `ps` (`aux`, `-ef`, `-o pid,stat,...`, `--sort`, `-p`, `-C`, `-u`), `pgrep`/`pkill`
(`-l -a -f -x -o -n -c -u`), `pidof`, `kill` (`-l`, `-0`, `-9`, `-TERM`, `-s SIG`, `%job`), `killall`,
`jobs -l`, `bg`/`fg`, `wait`, `sleep`, `nohup`, `cmd &`, and `top -b -n 1`. Some questions start with
processes already running. **Final files** lists the processes left at the end and every signal sent.

> There is no `kill -p` in Bash. Bash's built-in `kill` reports `kill: p: invalid signal specification`
> (only the util-linux `/bin/kill` has a `-p` "print PID" option). To find a PID, use `pgrep name`,
> `pidof name` or `ps`. To check whether a PID is alive, use `kill -0 PID`, which sends nothing and
> only sets the exit status.

**Git:** `init clone status add rm restore reset commit (--amend) log (--oneline --graph --all, A..B)
show (ref:path) diff branch (-d -D -m -a -v -u) switch/checkout (-b/-c, detached) merge (--no-ff,
--abort) rebase (--continue --skip --abort) cherry-pick stash (push pop list) fetch pull (--rebase)
push (-u, --force-with-lease, --delete) remote rev-parse`. Merges and rebases produce real
`<<<<<<<`/`=======`/`>>>>>>>` conflict markers. `git rebase -i` isn't available (it needs an editor).

**Not supported:** `for`/`while`/`if` blocks, text editors (`nano`, `vim`), `sudo`, and Python.
`sleep` returns immediately, and background jobs stay running until you signal them.
To write a file, use `echo`, `printf` or a heredoc:

```bash
cat > notes.txt << 'EOF'
line one
line two
EOF
```

`ls` sorts in plain C order, so a real terminal may list some files in a slightly different order.

## Fair play: how progress is protected

The lab runs entirely in your browser, so it guards against the easy ways of faking progress:

- **Nothing is reachable from the console.** The simulator, the grader, the questions and your
  progress all live inside one closure, and nothing is attached to `window`. Typing `SAI`,
  `SAI_QUESTIONS` or `solved` in DevTools gives `undefined`. The questions are also frozen, so their
  checks can't be rewritten.
- **"Solved" is re-checked, never trusted.** When you get Accepted, the page saves the script that
  passed. On every load it grades that script again, and only then shows the ✓. Editing
  localStorage (for example setting `solved` to `true`) does nothing. Replace the saved script with
  one that doesn't pass, and the ✓ disappears.
- **Solutions aren't in plain text.** Reference solutions ship encoded inside `index.html`, so
  *View Source* or Ctrl+F won't show them. Each one is decoded only when you reveal it after
  3 submissions or after solving the question.

**Limits.** A purely client-side page can't be made fully cheat-proof. Someone who sets DevTools
breakpoints, or decodes the solutions from `build.js`, can still get around it. These measures
stop casual console tricks. They don't replace server-side grading. If progress ever needs to
count for marks, grading must happen on a server the student doesn't control.

## Project layout

```
index.html        ← the built page (open this)
build.js          ← rebuilds index.html from src/ (bundles everything into one closure, encodes solutions)
src/
  engine.js       ← the Bash + Git simulator
  questions.js    ← questions, starting files, checks, hints, solutions
  ui.html         ← page template
```

## Adding or editing a question

1. Edit `src/questions.js`. Each question has a `setup` (starting files), `checks`
   (what Submit verifies), `hints` and a `solution`.
2. Rebuild the page (needs Node.js):
   ```bash
   node build.js
   ```
3. Open `index.html`. Check that the reference solution gets **Accepted** and an empty script fails.
4. Commit both `src/` and the rebuilt `index.html`.

## Note

This is an unofficial study aid made by students. It isn't affiliated with Newton School,
and it contains no questions copied from the portal.
