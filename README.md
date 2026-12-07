# S&AI Practice Lab: CLI, Permissions & Git

Practice for the **S&AI (System and AI Essentials)** coding questions, Medium and Hard level.
Write Bash scripts in your browser and get them graded on the final state of the files,
the same way the exam grades them.

All 14 questions are original. They follow the patterns of the course's Medium and Hard
questions: file management, hidden files, `find` and `grep` hunts, `chmod` puzzles,
and Git workflows.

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
| **Hints / Solution** | Hints for each question, and a reference solution that stays hidden until you choose to reveal it |

Your code and solved questions are saved in your own browser, so each person's progress is separate.

## Questions

**Medium: CLI**
- The Kiosk With Secret Settings: hidden files, `ls -a`, joining files in a set order
- The Only Readable Badge File: one readable file among many locked at `000`
- Trace the Incident Code: `grep -r` with decoy lines, then `cut` out the value
- Repair the Site Generator: fix a broken script on `$PATH`, `chmod +x`, run it
- Photo Club Shoot Organizer: `mkdir`, `cp`, `mv`, `rm` to an exact structure

**Medium: Permissions**
- Replace the Locked Invoice Template: deleting inside a `555` directory
- Research Lab Access Matrix: role-based `chmod` with wildcards
- Intern Handover Kit: `chmod`, moving a directory, appending

**Medium: Git**
- Split the Work Into Two Commits: stage one file per commit
- Join the Inventory Team: clone → pull → stage only some files → commit → push
- Sync Before You Push: a push without pulling first is rejected

**Hard**
- Museum Archive Transfer: moving a `555` directory, temporary permissions
- Hospital Census Lockdown: permissions described in words, 12 steps in order, wildcard purge
- Farewell Fest Memory Box: spaces in names, a `-dash` file, hidden files, wildcard traps

## About the simulator

Your scripts run in a Bash and Git simulator written in JavaScript, entirely inside your browser.
You work as a normal user (not root), so permissions behave like on Linux. For example, `rm` needs
write permission on the **directory**, and moving a directory to a new parent needs write
permission on the directory itself.

**Supported:** `ls cd pwd cat echo printf touch mkdir rmdir rm cp mv chmod find grep cut head tail wc
sort uniq tr sed (s///) stat tree basename dirname bash/sh source`, plus pipes, `;` `&&` `||`,
redirects (`>` `>>` `<` `2>` `2>&1` `&>`), heredocs (`<< 'EOF'`), wildcards, `{a,b}` braces, quotes,
`$VAR`, `$(cmd)`, and running scripts with `./script` or from `$PATH`.

**Git:** `init clone status add commit log diff restore reset rm pull push fetch remote branch show`.

**Not supported:** `for`/`while`/`if` blocks, text editors (`nano`, `vim`), `sudo`, and Python.
To write a file, use `echo`, `printf` or a heredoc:

```bash
cat > notes.txt << 'EOF'
line one
line two
EOF
```

`ls` sorts in plain C order, so a real terminal may list some files in a slightly different order.

## Project layout

```
index.html        ← the built page (open this)
build.js          ← rebuilds index.html from src/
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
