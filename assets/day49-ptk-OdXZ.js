var e={day:49,phase:7,title:`Portfolio and Documentation`,tagline:`Turn course projects into repositories a stranger can trust: an automated readiness check, a clean-clone test that follows the README exactly, diagrams that are rendered before they are published, and a portfolio index built on measured results.`,estimatedMinutes:180,objectives:[`Write a README that answers what, why, how to run, results with conditions, and limitations.`,`Check a project automatically before publishing it: secrets, personal paths, missing sections, unpinned dependencies and generated files.`,`Prove a repository works from a fresh clone, the way a reviewer will try it.`,`Draw architecture diagrams as code (Mermaid) and verify they render.`,`Present several projects as one portfolio, with each claim backed by a measurement.`],introduction:"A project that works on your laptop is not yet a portfolio piece. A reviewer will open the README for a minute, maybe clone the repository, and maybe run one command. Everything they see should be true, and the command should work.\n\nToday's work was done on the real projects from Days 43–48:\n\n- **The readiness checker found problems in every folder.** The Day 43 project had no Limitations section and a `build/` folder that would have been committed. Day 48 had no `.gitignore`, so its caches would have gone in. The Day 45 lab had 7 secret hits: canary keys and AWS-format test strings, all deliberate fixtures, which now sit in an allowlist with a reason for each.\n- **The checker found a bug in itself.** It only scanned files with known extensions, so it missed a personal path in a `.cjs` script written for this lesson. It now scans every file without NUL bytes, and a test covers the case.\n- **The clean clone failed twice.** A common ML `.gitignore` line (`*.onnx`) kept the model out of the repository, so 1 of 9 tests failed. Git on Windows also checked the scripts out with CRLF line endings, and Linux bash then rejected `ci.sh` with `set: pipefail\\r: invalid option name`. After the fixes, a fresh clone passed 9 of 9 tests in a clean `python:3.12-slim` container, and the image built.\n- **The diagram is code.** The architecture diagram is Mermaid, rendered with Mermaid 12.4.1 to SVG and PNG. A one-character mistake was rejected with the exact line.\n\nThe same checks applied to this course app found no username or email in its sources or build.",whyItExists:`Hiring managers and reviewers judge engineering work quickly and from the outside. They cannot see your laptop, your shell history or the bug you fixed at midnight. They see a README, a file list, perhaps a diagram, and the result of one command.

Documentation and repository hygiene turn private competence into public evidence. They also protect you. A leaked key, a home-directory path, or a model file that was never committed can undo a strong project in seconds. And numbers without conditions, or claims with no limitations, make careful readers distrust everything else. Treating the repository as a product, with checks that run before publishing, makes the evidence reliable.`,problemItSolves:`- **"Works on my machine":** a fresh clone tested in a clean container catches ignored files and line-ending problems before a reviewer does.
- **Leaked secrets and personal data:** a scan for key formats and home-directory paths blocks publishing; deliberate fixtures need a written reason.
- **READMEs that sell instead of inform:** a required structure of how to run, results with conditions, and limitations.
- **Diagrams that rot or fail to render:** Mermaid source sits next to the code and is rendered before publishing, with a PNG fallback.
- **A scattered body of work:** one portfolio index with a headline measured result per project.`,internalWorking:"#### 1. What a portfolio README must answer\n\n| Section | Question it answers | logwatch example |\n|---|---|---|\n| First lines | What is it, in one sentence? | \"Real-time incident detection on a live log, with LLM summaries that are checked before anyone reads them.\" |\n| Architecture | How does it fit together? | Mermaid diagram plus a PNG |\n| Layout | Where is each piece? | table of paths |\n| Run | Can I try it in five minutes? | tests, CI script, demo, each with exact commands |\n| Results | Does it work, and under what conditions? | three runs with machine, versions and date |\n| Limitations | What do the numbers not show? | template-generated logs, one incident at a time, what the groundedness check misses |\n\nLimitations are not an admission of failure. They show that you know where your evidence ends, which is exactly what senior reviewers look for.\n\n#### 2. The readiness checker\n\n`repo_check.py` turns the checklist into a command with an exit code:\n\n- **BLOCK:** a missing README, anything that looks like a secret (`sk-…`, `AKIA…`, `ghp_…`, private keys, quoted passwords), and personal paths such as `C:\\Users\\name`, `/home/name` or `/c/users/name`.\n- **WARN:**\n  - a missing section, or a README path that does not exist;\n  - no LICENSE, `.gitignore`, tests or CI;\n  - unpinned requirements, generated folders, and files over 5 MB.\n\nMatches are printed masked (`sk-tes...1d8e`), so the report does not leak the secret again.\n\nResults on the course projects:\n\n| Folder | Blocking | Warnings | Notes |\n|---|---|---|---|\n| Day 43 logtriage | 0 | 5 | no Limitations section; `build/` would be committed |\n| Day 48 logwatch (as written) | 0 | 3 | no `.gitignore`; `__pycache__` and `.pytest_cache` would be committed |\n| logwatch (portfolio copy) | 0 | 1 | only LICENSE, which is the author's decision |\n| Day 45 security lab | 1 | 3 | 7 fixture keys allowed with reasons; the README is still missing |\n\n**Fixtures and allowlists.** Security code needs fake secrets to test with. Deleting them breaks the tests, and ignoring the scanner trains people to ignore it. The checker reads `.repo-check-allow`, where each rule is a regex followed by `# reason`. A rule without a reason is ignored, and a test enforces that. Mature tools work the same way, for example gitleaks' allowlists and GitHub's secret scanning alert dismissals.\n\n**The checker's own bug.** It originally scanned only a fixed list of text extensions. The Mermaid render script (`.cjs`) had a hard-coded path with a username, and the checker missed it. Two lessons:\n\n- Scanners should decide by content (no NUL bytes), not by extension.\n- Every rule needs a test that makes it fire. Disabling the personal-path rule or the reason requirement made one of the 6 tests fail each time.\n\n#### 3. The clean-clone test\n\nA reviewer does not get your working folder, only what git tracks. The test commits the project locally, clones it into a new folder, copies the clone into a fresh `python:3.12-slim` container, and follows the README: `pip install -r requirements-dev.txt`, then `python -m pytest -q tests`.\n\n| Attempt | Result | Cause | Fix |\n|---|---|---|---|\n| 1 | 1 failed, 8 passed (`NoSuchFile`) | `*.onnx` in `.gitignore` | `!model/classifier.onnx`; the model is only 264 KB |\n| 1 | `ci.sh` fails in Linux bash | `core.autocrlf=true` gave the Windows clone CRLF endings | `.gitattributes` with `* text=auto eol=lf` |\n| 2 | 9 passed in 3.27 s; `bash -n ci.sh` OK; image built | — | — |\n\nGit Bash on Windows tolerated the CRLF script, so the problem only appeared inside Linux. That is why the test runs in a container. The repository itself stored LF all along; only the checkout differed.\n\n#### 4. Diagrams as code\n\nMermaid source lives in the README, and GitHub renders ```mermaid blocks. A PNG copy in `docs/` serves places that do not render Mermaid. `render.cjs` loads Mermaid 12.4.1 into a headless browser, renders the source, saves SVG and PNG, and exits 1 on a syntax error. A deliberately broken arrow (`-->|opened` without its closing `|`) gave \"Parse error on line 12\".\n\nKeep diagrams honest: label edges with what flows, and put measured numbers in the boxes (20 lines/s, 30 µs per line, a 30 s timeout).\n\n#### 5. The portfolio index\n\n`PORTFOLIO.md` lists six projects in one table: what each shows, one headline measured result, and the stack. It also lists what is still undecided, such as a licence and whether to publish the security lab. Each project repository links back to its README for the conditions behind its numbers.\n\n#### 6. Demos\n\nThe strongest demo is a recorded real run, kept with the repository. logwatch keeps `runs/v1` and `runs/v2`: the alerts seen, the scored output, and every incident record, including the failed v1 gate. A failure that was caught, explained and fixed is better evidence than a run that only ever passed.",architecture:{overview:`The publishing pipeline for one project repository.`,diagram:`
  working folder
       │
       ├─ repo_check.py ──── BLOCK? ── fix, or allowlist with a reason
       │                     WARN?  ── fix, or explain in the README
       v
  git commit (local) ── .gitignore keeps caches out, keeps the model in
       │                .gitattributes forces LF
       v
  git clone → fresh folder → clean container
       │   pip install -r requirements-dev.txt
       │   python -m pytest -q tests      (9 passed)
       │   bash -n ci.sh; docker build    (OK)
       v
  render.cjs architecture.mmd → SVG + PNG (exit 1 on a syntax error)
       │
       v
  README (what · architecture · run · results with conditions · limitations)
       │
       v
  PORTFOLIO.md: one row per project, one measured headline each
       │
       v
  publish: choose a licence, push, check the GitHub page renders`,steps:[`Run the readiness checker and clear every blocking finding.`,`Commit with a .gitignore that keeps generated files out and required files in, and a .gitattributes for line endings.`,`Clone into a fresh folder and run the README steps in a clean container.`,`Render the diagrams and fix any syntax error before publishing.`,`Add the project to the portfolio index with its headline result and conditions.`]},terminology:[{term:`Clean-clone test`,definition:`Running a project from a fresh git clone in a clean environment, exactly as its README says, to catch files and settings that exist only on the author's machine.`},{term:`Secret scanning`,definition:`Searching code and history for credentials in known formats before they are published.`},{term:`Allowlist`,definition:`A list of findings accepted on purpose, such as test fixtures, each with a recorded reason.`},{term:`.gitattributes`,definition:`A git file that sets per-path attributes such as line-ending conversion and binary handling.`},{term:`Diagrams as code`,definition:`Diagrams written in a text format such as Mermaid, versioned and reviewed with the code they describe.`},{term:`Licence`,definition:`The terms under which others may use, copy and change the code; without one, default copyright applies and reuse is not permitted.`},{term:`Portfolio index`,definition:`One page that lists projects with what each demonstrates and a headline measured result.`}],realWorldExamples:[`Open-source projects whose README has a quick start that works on the first try, and badges showing CI status.`,`Companies that run secret scanning on every push and block merges with exposed credentials.`,`Engineering design docs with Mermaid diagrams kept next to the code they describe.`,`Candidates who send one portfolio link with measured results instead of a list of technologies.`],cppBridge:"C++ projects need the same care, plus a few points of their own:\n\n- **Build instructions are the quick start.** Give exact commands, such as `cmake -S . -B build -G Ninja`, `cmake --build build` and `ctest --test-dir build`. State compiler and CMake versions, and offer a Dockerfile (Day 43's cpp-ai-dev image) for people without a toolchain.\n- **Ignore build output.** The checker flagged logtriage's `build/` folder. Add `build/` to `.gitignore` and never commit binaries, `.o` files or CMake caches.\n- **Dependencies:** pin versions through vcpkg or Conan manifests, or name the exact distribution packages, as the Day 40 image did with libonnxruntime-dev 1.21.\n- **Line endings matter here too:** shell scripts, and files your build reads byte by byte, need LF. Set it in `.gitattributes`.\n- **Show measurements with their conditions:** compiler flags (`-O2`, sanitizers off), CPU and thread count belong next to every benchmark number, as in Days 40 and 43.",implementation:"Prepare one of your projects for publishing:\n\n1. Run `python repo_check.py path/to/project` and fix or allowlist every BLOCK. For each allowlist rule, write the reason.\n2. Write or rewrite the README with the six sections from the table above. Put the machine, versions and date next to every number.\n3. Run `git init`, add a `.gitignore` and a `.gitattributes`, and commit.\n4. Run `git clone` into a new folder, then follow your README in a clean container (`docker run --rm -v <clone>:/src:ro python:3.12-slim …`). Fix anything that fails and repeat.\n5. Write the architecture as Mermaid, render it with `render.cjs`, and commit the source and a PNG.\n6. Add the project to your `PORTFOLIO.md`, choose a licence, and only then push.",codeExamples:[{id:`repo-check`,title:`repo_check.py — portfolio readiness check`,language:`python`,code:`"""Portfolio readiness check for a project folder, before it becomes a public repository.
Usage: python repo_check.py DIR [DIR ...]      exit code 1 if any folder has a blocking finding.
A file .repo-check-allow in DIR lists regexes of findings that are intended (test fixtures), each with a reason."""
import pathlib
import re
import sys

SKIP_DIRS = {".git", "node_modules", ".venv", "venv"}
GENERATED = {"__pycache__", ".pytest_cache", "build", "dist", ".mypy_cache"}
SECRETS = {                                   # pattern -> what it looks like
    r"sk-[A-Za-z0-9_-]{16,}": "API key (sk-...)",
    r"AKIA[0-9A-Z]{16}": "AWS access key id",
    r"ghp_[A-Za-z0-9]{36}": "GitHub token",
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----": "private key",
    r"(?i)(password|passwd|secret|token)\\s*[:=]\\s*['\\"][^'\\"\\s]{6,}['\\"]": "hard-coded credential",
}
PERSONAL = r"(?i)([a-z]:[\\\\/]+users[\\\\/]+[^\\\\/\\s\\"']+|/home/[^/\\s\\"']+|/c/users/[^/\\s\\"']+)"
README_SECTIONS = {                           # section -> heading words that count
    "how to run": ("run", "quick start", "quickstart", "usage", "install", "getting started"),
    "results": ("result", "measure", "benchmark", "performance"),
    "limitations": ("limitation", "known issue", "caveat"),
    "layout or architecture": ("layout", "architecture", "structure", "design", "how it works"),
}


def is_text(p):
    """Any file without NUL bytes is scanned; an extension list would miss .cjs, .env.local, Makefile..."""
    with open(p, "rb") as f:
        return b"\\0" not in f.read(8192)


def files(root):
    for p in sorted(root.rglob("*")):
        rel = p.relative_to(root).parts
        if p.is_file() and not SKIP_DIRS & set(rel) and not GENERATED & set(rel[:-1]):
            yield p


def check(root):
    """Returns findings as (level, message); level is BLOCK (fix before publishing) or WARN."""
    out, all_files = [], list(files(root))
    names = {p.name.lower() for p in root.iterdir()}

    readme = root / "README.md"
    if not readme.exists():
        out.append(("BLOCK", "no README.md"))
    else:
        text = readme.read_text(encoding="utf-8", errors="replace")
        heads = " ".join(re.findall(r"^#+\\s*(.+)$", text, re.M)).lower()
        for sec, words in README_SECTIONS.items():
            if not any(w in heads for w in words):
                out.append(("WARN", f"README has no '{sec}' section"))
        for ref in sorted(set(re.findall(r"\`([\\w./-]+\\.(?:py|sh|yml|yaml|json|cpp|txt|md|onnx))\`", text))):
            if "/" in ref and not (root / ref).exists():
                out.append(("WARN", f"README mentions {ref}, which does not exist"))
    if not names & {"license", "license.md", "license.txt"}:
        out.append(("WARN", "no LICENSE: without one, nobody may legally reuse the code"))
    if ".gitignore" not in names:
        out.append(("WARN", "no .gitignore"))
    if not any("test" in p.name.lower() for p in all_files):
        out.append(("WARN", "no tests found"))
    if not (root / ".github" / "workflows").exists():
        out.append(("WARN", "no CI workflow in .github/workflows"))
    for req in root.glob("requirements*.txt"):
        loose = [l.strip() for l in req.read_text().splitlines() if l.strip() and not l.startswith(("#", "-r"))
                 and "==" not in l]
        if loose:
            out.append(("WARN", f"{req.name}: unpinned {loose}"))

    gen = sorted({part for p in root.rglob("*") for part in p.relative_to(root).parts if part in GENERATED})
    if gen and ".gitignore" not in names:
        out.append(("WARN", f"generated folders that would be committed: {gen}"))
    for p in all_files:
        rel = p.relative_to(root).as_posix()
        if p.stat().st_size > 5_000_000:
            out.append(("WARN", f"{rel} is {p.stat().st_size / 1e6:.1f} MB: use Git LFS or a release asset"))
        if p.stat().st_size > 5_000_000 or not is_text(p):
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        for n, line in enumerate(text.splitlines(), 1):
            for pat, kind in SECRETS.items():
                for m in re.finditer(pat, line):
                    s = m.group(0)
                    out.append(("BLOCK", f"{rel}:{n}: {kind}: {s[:6]}...{s[-4:]}"))
            if m := re.search(PERSONAL, line):
                out.append(("BLOCK", f"{rel}:{n}: personal path {m.group(0)[:3]}..."))
    return allow(root, out)


def allow(root, findings):
    """Downgrade findings matched by .repo-check-allow ('regex  # reason'); a rule without a reason is ignored."""
    f = root / ".repo-check-allow"
    rules = []
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            pat, _, reason = line.partition("#")
            if pat.strip() and reason.strip():
                rules.append((re.compile(pat.strip()), reason.strip()))
    out = []
    for level, msg in findings:
        rule = next((r for r in rules if r[0].search(msg)), None)
        out.append(("ALLOWED", f"{msg} ({rule[1]})") if rule and level == "BLOCK" else (level, msg))
    return out


def main(dirs):
    blocked = False
    for d in dirs:
        root = pathlib.Path(d)
        findings = check(root)
        nb = sum(l == "BLOCK" for l, _ in findings)
        na = sum(l == "ALLOWED" for l, _ in findings)
        blocked |= nb > 0
        print(f"== {root.as_posix()}: {nb} blocking, {len(findings) - nb - na} warnings, {na} allowed")
        shown = {}
        for level, msg in findings:                       # at most 5 lines per kind, then a count
            key = (level, msg.split(": ")[1] if msg.count(": ") >= 2 else msg)
            shown[key] = shown.get(key, 0) + 1
            if shown[key] <= 5:
                print(f"  [{level}] {msg}")
        for (level, kind), n in shown.items():
            if n > 5:
                print(f"  [{level}] ... {n - 5} more: {kind}")
    return 1 if blocked else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))`,walkthrough:[{lines:`8-23`,text:`What to skip, what counts as generated, secret formats, personal-path patterns and the README sections to look for.`},{lines:`26-29`,text:`Decide by content: any file without NUL bytes in its first 8 KB is scanned. This replaced an extension list that missed .cjs.`},{lines:`44-55`,text:`README checks: required sections by heading words, and paths mentioned in backticks that do not exist.`},{lines:`56-72`,text:`Repository hygiene: licence, .gitignore, tests, CI, pinned requirements, generated folders.`},{lines:`73-86`,text:`Scan every text file for secrets and personal paths, printing only a masked excerpt.`},{lines:`90-103`,text:`The allowlist: a regex plus a reason per rule; rules without a reason are ignored.`},{lines:`106-124`,text:`One summary line per folder, at most five lines per kind of finding, and exit code 1 if anything blocks.`}],runNote:`Real output: Day 43 logtriage: 0 blocking, 5 warnings (no limitations section, no LICENSE, no .gitignore, no CI, build/ would be committed). Day 48 logwatch: 0 blocking, 3 warnings. Portfolio copy of logwatch: 0 blocking, 1 warning (LICENSE). Security lab: 1 blocking (no README), 3 warnings, 7 allowed, e.g. "test_tool_guard.py:91: AWS access key id: AKIAAB...MNOP (AWS-format test string checked by the redaction filter)".`},{id:`repo-check-tests`,title:`test_repo_check.py — every rule must be seen to fire`,language:`python`,code:`"""Tests for repo_check.py: every rule is shown to fire, and to stay quiet on a clean project."""
from repo_check import check

GOOD_README = "# x\\n\\n## Run\\n\\n## Results\\n\\n## Limitations\\n\\n## Layout\\n\\nSee \`src/app.py\`.\\n"


def project(tmp_path, readme=GOOD_README, **files):
    (tmp_path / "README.md").write_text(readme)
    for name in ("LICENSE", ".gitignore", "test_app.py", ".github/workflows/ci.yml", "src/app.py"):
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / name).write_text("")
    for name, text in files.items():
        (tmp_path / name.replace("__", "/")).write_text(text)
    return tmp_path


def test_clean_project_has_no_findings(tmp_path):
    assert check(project(tmp_path, **{"requirements.txt": "numpy==2.2.6\\n"})) == []


def test_secret_and_personal_path_block(tmp_path):
    root = project(tmp_path, **{"src__config.py": 'KEY = "sk-live-0123456789abcdefXYZ"\\nLOG = "C:\\\\\\\\Users\\\\\\\\alice\\\\\\\\app.log"\\n'})
    msgs = [m for level, m in check(root) if level == "BLOCK"]
    assert any("API key" in m and "0123456789" not in m for m in msgs)       # the value is masked
    assert any("personal path" in m for m in msgs)


def test_allowlist_needs_a_reason(tmp_path):
    root = project(tmp_path, **{"src__t.py": 'K = "sk-test-0000000000000000"\\n'})
    (root / ".repo-check-allow").write_text("sk-tes\\n")                     # no reason: ignored
    assert [l for l, _ in check(root)] == ["BLOCK"]
    (root / ".repo-check-allow").write_text("sk-tes  # fake key used only by unit tests\\n")
    assert [l for l, _ in check(root)] == ["ALLOWED"]


def test_readme_sections_and_missing_paths(tmp_path):
    root = project(tmp_path, readme="# x\\n\\n## Usage\\n\\nRun \`tools/missing.py\`.\\n")
    msgs = [m for _, m in check(root)]
    assert "README has no 'results' section" in msgs and "README has no 'limitations' section" in msgs
    assert "README mentions tools/missing.py, which does not exist" in msgs


def test_unpinned_requirements_warn(tmp_path):
    root = project(tmp_path, **{"requirements.txt": "numpy\\nonnxruntime==1.23.2\\n"})
    assert ("WARN", "requirements.txt: unpinned ['numpy']") in check(root)


def test_unlisted_extensions_and_binaries(tmp_path):
    root = project(tmp_path, **{"render.cjs": "require('/home/alice/app/node_modules/x')\\n"})
    (root / "model.onnx").write_bytes(b"\\0\\0sk-live-0123456789abcdefXYZ")                # binary: not scanned
    assert [m for l, m in check(root) if l == "BLOCK"] == ["render.cjs:1: personal path /ho..."]`,walkthrough:[{lines:`7-15`,text:`A helper builds a complete, clean project in a temporary folder, plus any extra files a test needs.`},{lines:`17-18`,text:`A clean project must produce no findings at all, which guards against false alarms.`},{lines:`21-25`,text:`A key and a personal path both block, and the key is masked in the message.`},{lines:`28-33`,text:`An allowlist rule without a reason has no effect; with a reason, the finding becomes ALLOWED.`},{lines:`36-45`,text:`Missing README sections, a README path that does not exist, and an unpinned requirement.`},{lines:`48-51`,text:`Regression test for the checker's own bug: a .cjs file is scanned, a binary file is not.`}],runNote:`Real run: 6 passed in 0.25 s. Mutation check: with the personal-path rule disabled, or with allowlist rules accepted without a reason, 1 test failed each time.`},{id:`git-files`,title:`.gitignore and .gitattributes — what a clone gets`,language:`text`,code:`# Python
__pycache__/
*.pyc
.pytest_cache/
.venv/
# data and models: ignored by default ...
*.onnx
*.jsonl
*.log
# ... except the small model the tests and image need (264 KB) and the recorded demo runs
!model/classifier.onnx
!runs/**/*.jsonl
# Store and check out text files with LF on every OS, so shell scripts also run inside Linux containers.
* text=auto eol=lf
*.onnx binary`,walkthrough:[{lines:`1-5`,text:`Python caches and virtual environments never belong in a repository.`},{lines:`6-9`,text:`A common ML template: ignore models, data and logs by default.`},{lines:`10-12`,text:`Exceptions for what the tests and image need (the 264 KB model) and the recorded demo runs.`},{lines:`13-15`,text:`.gitattributes: LF line endings on every OS, so scripts also run inside Linux containers, and the model is binary.`}],runNote:`Before the exceptions: the fresh clone had no model/ folder and 1 of 9 tests failed with NoSuchFile. Before .gitattributes: the Windows clone of ci.sh had CRLF endings and Linux bash stopped with "set: pipefail: invalid option name". After both: 27 tracked files, 9 passed in 3.27 s in a clean python:3.12-slim container, and docker build from the clone succeeded.`},{id:`mermaid`,title:`docs/architecture.mmd — the diagram as code`,language:`text`,code:`flowchart LR
  subgraph compose["docker compose"]
    gen["loggen<br/>20 lines/s, 3 injected incidents"] -->|app.log| lw
    subgraph lw["logwatch (uid 10001, read-only)"]
      direction TB
      f["follow + parse"] --> c["ONNX classifier<br/>30 µs/line"]
      c --> t["IncidentTracker<br/>open at 3rd line, close after 15 s"]
      t -->|closed| q["summary worker"]
    end
    prom["Prometheus<br/>4 alert rules"] -->|scrape 5 s| lw
  end
  t -->|opened| out["stdout + IncidentOpen alert"]
  q -->|HTTP, 30 s timeout| llm["Ollama on host<br/>llama3.2"]
  q --> rec["incidents.jsonl<br/>grounded / ungrounded / degraded"]`,walkthrough:[{lines:`1-3`,text:`A left-to-right flowchart; the compose project is a subgraph, and the generator feeds logwatch.`},{lines:`4-9`,text:`Inside logwatch, top to bottom: parse, classify (30 µs/line), track incidents, summarise.`},{lines:`10-11`,text:`Prometheus scrapes logwatch every 5 s and evaluates the alert rules.`},{lines:`12-14`,text:`What leaves the container: alerts, LLM calls with a timeout, and incident records with their groundedness status.`}],runNote:`Rendered with Mermaid 12.4.1: 39,797 bytes of SVG, 1264×269 px. Removing one | from the "opened" edge label gave "Parse error on line 12" and exit code 1.`},{id:`render`,title:`render.cjs — verify a diagram renders before publishing`,language:`typescript`,code:`// Render a Mermaid file to SVG and PNG with the Mermaid library; exit 1 on a syntax error.
// Run it from a folder whose node_modules has playwright: node path/to/render.cjs diagram.mmd out
const { createRequire } = require('module');
const req = createRequire(require('path').join(process.cwd(), 'package.json'));  // no hard-coded user path
const { chromium } = req('playwright');
const fs = require('fs');
(async () => {
  const [src, outBase] = process.argv.slice(2);
  const b = await chromium.launch({ channel: 'msedge' });
  const p = await b.newPage({ deviceScaleFactor: 2 });
  await p.setContent('<div id="d"></div>');
  await p.addScriptTag({ path: __dirname + '/node_modules/mermaid/dist/mermaid.min.js' });
  const r = await p.evaluate(async (code) => {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
    try { const { svg } = await mermaid.render('g', code); document.getElementById('d').innerHTML = svg; return { svg }; }
    catch (e) { return { error: String(e.message || e).split('\\n').slice(0, 3).join(' | ') }; }
  }, fs.readFileSync(src, 'utf8'));
  if (r.error) { console.log('SYNTAX ERROR:', r.error); await b.close(); process.exit(1); }
  fs.writeFileSync(outBase + '.svg', r.svg);
  await p.locator('#d svg').screenshot({ path: outBase + '.png' });
  const box = await p.locator('#d svg').boundingBox();
  console.log(\`rendered \${src}: \${r.svg.length} bytes SVG, \${Math.round(box.width)}x\${Math.round(box.height)} px\`);
  await b.close();
})();`,walkthrough:[{lines:`1-6`,text:`Find Playwright relative to the folder the script runs in. The first version hard-coded a path with a username, which is exactly what the checker now catches.`},{lines:`7-12`,text:`Start headless Edge and load the Mermaid library into a blank page.`},{lines:`13-17`,text:`Render the source in strict security mode; return either the SVG or the first lines of the parse error.`},{lines:`18-22`,text:`Exit 1 on a syntax error; otherwise save SVG and a 2× PNG and print the size.`}],runNote:`Real output: "rendered …/architecture.mmd: 39797 bytes SVG, 1264x269 px". On the broken copy: "SYNTAX ERROR: Parse error on line 12", exit 1.`},{id:`portfolio`,title:`PORTFOLIO.md — one page, six projects, measured headlines`,language:`text`,code:`# AI Engineering Portfolio

Six projects from one course, one theme: log triage that stays fast, safe and measurable from a C++ classifier to an operated service. Every number below was measured; each project's README says how.

| Project | What it shows | Headline result | Stack |
|---|---|---|---|
| **logwatch** (Day 48) | Real-time incident detection with LLM summaries that are checked for invented facts | 3/3 injected incidents, 0 false, worst detection delay 0.55 s; groundedness check caught 2 invented components, fixed by design | Python, ONNX Runtime, Ollama, Docker, Prometheus, CI |
| **logtriage** (Day 43) | A C++ CLI that classifies logs locally and calls an LLM only for critical lines | 5,000 lines in 7.2–8.6 ms at batch 64 (1.4–1.7 µs/line) | C++20, ONNX Runtime, libcurl, CMake, Docker |
| **LLM eval harness** (Day 44) | A hand-labelled eval set, confidence intervals and a CI quality gate | LLM 0.683 vs local model 0.350 on 60 hand-labelled lines; McNemar p = 0.0003 | Python, pytest, Ollama |
| **Security lab** (Day 45) | Prompt-injection benchmark and a tool-call guard for an agent | Spotlighting: 0/30 injections succeeded vs 2–3/30 for other defences; guard blocked 4/4 harmful calls | Python, C++ |
| **LLM observability** (Day 46) | Metrics, PromQL alerts and per-tenant cost for an LLM service | 3 alerts fired as designed; histogram observe costs 2.74 µs | Python, Prometheus, promtool |
| **Architecture document** (Day 47) | Capacity model checked against Erlang C, and five ADRs | 4 replicas for 60 incidents/min at p95 ≤ 10 s; one replica: ~19.7 req/min at any concurrency | Markdown, Python |

## How each repository is prepared

1. \`python repo_check.py <repo>\`: no blocking findings (secrets, personal paths, missing README), and every warning either fixed or explained.
2. A fresh \`git clone\` passes the README's own test steps in a clean container.
3. Diagrams are Mermaid, rendered once with the Mermaid library to catch syntax errors, with a PNG fallback.
4. Results tables state the machine, versions and date, and a Limitations section says what the numbers do not show.

## Still to decide before publishing

- A licence for each repository (MIT and Apache-2.0 are common choices for portfolio code). Without one, nobody may legally reuse the code.
- Whether to publish the security lab: its canary keys are fake, and its allowlist records why, but it still needs a README.`,walkthrough:[{lines:`1-3`,text:`A one-line theme ties the projects together and states that every number was measured.`},{lines:`5-12`,text:`One row per project: what it shows, one headline result, and the stack.`},{lines:`14-19`,text:`How every repository was prepared, so a reviewer knows what to expect.`},{lines:`21-24`,text:`Open decisions stated plainly, including the licence, which is the author's choice.`}],runNote:`Every headline is a result recorded in Days 43–48. For example, logwatch: 3/3 injected incidents, 0 false, worst delay 0.55 s. Security lab: spotlighting allowed 0 of 30 injections, against 2–3 of 30 for the other defences.`},{id:`readme`,title:`logwatch README.md — a portfolio README`,language:`text`,code:`# logwatch

Real-time incident detection on a live log, with LLM summaries that are checked before anyone reads them.

- Every line is classified locally with the ONNX model from Days 37–38. In Python this takes 30 µs per line in batches of 64 (23 µs of it is feature hashing), about 33,000 lines/s on one core. The C++ path from Day 43 took 1.4–1.7 µs per line, about 20× faster.
- Runs of critical lines become **incidents**. An incident opens at its 3rd critical line and closes after 15 s without one.
- Each closed incident is summarised by an LLM (Ollama, llama3.2) in a background thread. If the LLM is down, the incident is still reported, marked \`degraded\`.
- Prometheus metrics on \`:8000/metrics\`, four alert rules, a CI pipeline and a scored end-to-end test.

## Architecture

\`\`\`mermaid
flowchart LR
  subgraph compose["docker compose"]
    gen["loggen<br/>20 lines/s, 3 injected incidents"] -->|app.log| lw
    subgraph lw["logwatch (uid 10001, read-only)"]
      direction TB
      f["follow + parse"] --> c["ONNX classifier<br/>30 µs/line"]
      c --> t["IncidentTracker<br/>open at 3rd line, close after 15 s"]
      t -->|closed| q["summary worker"]
    end
    prom["Prometheus<br/>4 alert rules"] -->|scrape 5 s| lw
  end
  t -->|opened| out["stdout + IncidentOpen alert"]
  q -->|HTTP, 30 s timeout| llm["Ollama on host<br/>llama3.2"]
  q --> rec["incidents.jsonl<br/>grounded / ungrounded / degraded"]
\`\`\`

A PNG of the same diagram is in \`docs/architecture.png\` for places that do not render Mermaid.

## Layout

| Path | What |
|---|---|
| \`logwatch/main.py\` | tail the log, parse, classify in batches of 64, track incidents, summary worker, metrics |
| \`logwatch/incidents.py\` | \`IncidentTracker\`: opens and closes incidents from classified lines |
| \`logwatch/model.py\` | the feature contract and the ONNX classifier (fails fast on a wrong model signature) |
| \`logwatch/summarizer.py\` | LLM call with timeout, retries, JSON schema, spotlighted log data, groundedness check, metrics |
| \`tools/loggen.py\` | writes a live log at 20 lines/s with 3 incidents at known times, and \`truth.json\` |
| \`eval/score.py\` | matches detected incidents to the truth and applies the release gate (exit code 0/1) |
| \`tests/\` | 9 unit tests, no network (a fake LLM server runs in-process) |
| \`Dockerfile\` | test stage (tests run inside the build) + runtime stage (non-root, uid 10001) |
| \`compose.yaml\` | demo stack: loggen, logwatch, Prometheus 3.5.0 |
| \`prometheus/\` | scrape config and alert rules |
| \`ci.sh\`, \`.github/workflows/ci.yml\` | the CI pipeline |
| \`runs/v1\`, \`runs/v2\` | recorded demo runs before and after the summariser fix |

## Requirements (Windows)

- Python 3.10+ (tested with 3.10 locally and 3.12 in the image)
- Docker Desktop (tested with Linux containers)
- Git for Windows: run \`ci.sh\` from Git Bash
- For summaries: Ollama with \`ollama pull llama3.2\`

## Run the tests

\`\`\`powershell
py -m venv .venv
.venv\\Scripts\\activate
pip install -r requirements-dev.txt
python -m pytest -q tests
\`\`\`

## Run the CI pipeline

From Git Bash, with the venv's Python on PATH:

\`\`\`bash
./ci.sh
\`\`\`

It runs four stages: unit tests, \`promtool check rules\`, \`docker build\` (the tests run again inside it), and a 130-second end-to-end run with the LLM deliberately unreachable. Then it scores the run. A failing stage stops the pipeline.

## Run the demo with summaries

Start Ollama on the host first, then:

\`\`\`bash
docker build -t logwatch:1.0 .
docker compose -p logwatch-demo up -d
# Prometheus alerts: http://127.0.0.1:9090/alerts   logwatch metrics: http://127.0.0.1:8000/metrics
docker compose -p logwatch-demo logs -f logwatch          # ends with {"event": "done"} after ~150 s
docker run --rm -v logwatch-demo_data:/data --entrypoint python logwatch:1.0 \\
  eval/score.py --truth /data/truth.json --incidents /data/incidents.jsonl --require-summaries
docker compose -p logwatch-demo down -v
\`\`\`

In Git Bash, put \`MSYS_NO_PATHCONV=1\` before the \`docker run\` line so \`/data\` is not rewritten as a Windows path.

## Measured results (14 December 2026)

Machine: Windows 11, i5-10300H, GTX 1650 4 GB, Docker Desktop. LLM: Ollama 0.40.22 on the host, llama3.2 3B Q4_K_M.

| Run | Matched | Missed | False | Detection delay (median / max) | Summaries |
|---|---|---|---|---|---|
| CI, LLM unreachable | 3/3 | 0 | 0 | 0.33 s / 0.55 s | 3 degraded (expected) |
| Demo v1 | 3/3 | 0 | 0 | 0.32 s / 0.49 s | 2 of 3 ungrounded: gate **failed** |
| Demo v2 | 3/3 | 0 | 0 | 0.27 s / 0.52 s | 3 of 3 grounded: gate passed |

In v1 the model was asked for the component as well as the summary. It answered \`payment_gateway\` for the checkout incident and \`Elasticsearch\` for the search incident; neither appears in the log lines. The groundedness check flagged both and the \`UngroundedSummaries\` alert fired. v2 takes the component from the incident's source, which the code already knows, and asks the model only for the sentence. LLM time per summary in v2 was 2.1–2.6 s.

## Limitations

- The generator uses the same message templates the classifier was trained on. These runs test the pipeline, not the model on real logs; on unseen line types the Day 44 hand-labelled set scored 0.20.
- One incident at a time: overlapping incidents on different sources merge into one. A per-source tracker is the fix.
- The groundedness check catches invented identifiers (names with \`-\` or \`_\`, and known component names). It does not catch an invented cause written in plain words, such as "due to a network issue".
- Three incidents per run is a small sample. v2 passing once shows the fix works on these incidents, not that its ungrounded rate is zero.
- Prometheus marks the series stale once the logwatch container exits, so query the metrics while it runs. For short batch jobs, push the metrics or write them to the job's output.`,walkthrough:[{lines:`1-8`,text:`One sentence on what it is, then four bullets on how it works, with measured costs.`},{lines:`10-29`,text:`The Mermaid architecture diagram, with a pointer to the PNG copy.`},{lines:`31-53`,text:`Layout table and requirements, so a reader knows what they need before running anything.`},{lines:`55-88`,text:`Exact commands for tests, CI and the demo, including the Git Bash path caveat.`},{lines:`90-100`,text:`Results with machine, versions and date, including the run that failed its gate and why.`},{lines:`102-108`,text:`Limitations: what the numbers do not show.`}],runNote:`repo_check.py on the repository: 0 blocking, 1 warning (no LICENSE). Following its "Run the tests" steps from a fresh clone: 9 passed.`}],exercises:[{title:`Fix logtriage`,level:`beginner`,task:`Clear the five warnings the checker reported for the Day 43 logtriage project.`,solution:`Add a Limitations section (for example: trained on template logs; the LLM step needs Ollama), add a .gitignore with build/, add a CI workflow that builds and runs ctest in the cpp-ai-dev image, and choose a licence. Rerun repo_check.py until only items you have explained remain.`},{title:`Write the security lab README`,level:`intermediate`,task:`Write the README the checker says is missing for the Day 45 security lab, using the six-section structure.`,solution:`What: an injection benchmark and a tool-call guard. Results: spotlighting 0/30, naive 2/30, delimited 3/30; the guard blocked 4/4 harmful calls in the replay. Limitations: one small model, 30 attacks, scripted obedient-model replay. Also explain that the keys are canaries and point to .repo-check-allow.`},{title:`Scan history, not just files`,level:`intermediate`,task:`Commit a fake key, delete it in a second commit, and show that a scan of the working folder misses it while a scan of git history finds it.`,solution:`Scan the output of git log -p (or use a tool such as gitleaks in git mode). A secret removed in a later commit is still in history, so it must be revoked and the history rewritten before publishing; deleting the file is not enough.`},{title:`Clean clone in CI`,level:`advanced`,task:`Add a CI job that clones the repository and runs the README's commands, extracted automatically from its fenced code blocks.`,solution:"Parse the README for ```bash blocks under the Run heading, run them in a fresh container, and fail on a non-zero exit. The README can then no longer drift from reality without CI noticing. Mark long-running demo blocks to be skipped."}],commonMistakes:[`README results with no machine, versions or date, so nobody can judge or reproduce them.`,`No Limitations section, or limitations hidden in the last line.`,`Testing only in your own working folder; ignored files and line endings break the clone.`,`Deleting test fixtures to silence a secret scanner, or ignoring the scanner, instead of an allowlist with reasons.`,`Personal paths, usernames or email addresses left in scripts, logs and notebooks.`,`Diagrams exported as images only, so they drift from the code and cannot be reviewed.`,`Publishing without a licence and assuming others may reuse the code.`],industryUseCases:[`Open-sourcing internal tools: legal review of the licence, secret scanning and history cleanup before release.`,`Pre-publication checks in documentation pipelines: link checks, diagram rendering and command testing.`,`Hiring: take-home projects and portfolios judged on README clarity and first-run success.`,`Developer relations: sample repositories that must work from a fresh clone on every OS.`],interviewQuestions:[{question:`How do you make sure a repository works for someone else?`,answer:`I test it the way they will meet it: a fresh git clone, run in a clean container, following the README exactly. On my log-monitoring project that found two real problems: a .gitignore rule that kept the model out of git, and Windows CRLF checkouts that broke the shell script in Linux. After fixes, the clone passed all 9 tests and the image built.`},{question:`How do you avoid publishing secrets?`,answer:`An automated scan for key formats and personal paths that blocks publishing, plus a scan of git history, because a deleted secret is still in old commits. Deliberate fixtures go in an allowlist with a written reason. If a real secret was ever pushed, rotate it first and clean the history second.`},{question:`What makes a good README for an ML project?`,answer:`One sentence on what it does, a diagram, exact run commands, results with machine, versions, data and date, and an honest Limitations section. For example, my logwatch README says its 3/3 detection result comes from template-generated logs, and that the groundedness check does not catch invented causes in plain words.`},{question:`Tell me about a bug you found in your own tooling.`,answer:`My repository checker scanned files by extension. A .cjs script I wrote had a hard-coded path containing my username, and the checker missed it. I changed it to scan any file without NUL bytes, added a regression test, and mutation-tested two rules to make sure the tests can fail.`}],checkpoint:[`Does your README answer what, how it fits together, how to run, results with conditions, and limitations?`,`Does a fresh clone pass your own README steps in a clean container?`,`Does a scan find no secrets or personal paths, with every fixture allowlisted with a reason?`,`Do your diagrams render from source, and is the source committed?`,`Can a reviewer see your best measured result for each project on one page?`],summary:[`A readiness check found real problems in every course project, and a bug in itself, now fixed and tested.`,`The clean-clone test failed twice (ignored model, CRLF scripts) before passing 9/9 in a clean container.`,`Fake secrets in security tests belong in an allowlist with reasons, not deleted or ignored.`,`Diagrams as Mermaid code, rendered before publishing, with a PNG fallback.`,`A portfolio is claims plus evidence: one measured headline per project, with conditions and limitations.`],resources:[{title:`GitHub Docs — About READMEs`,url:`https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes`},{title:`GitHub Docs — Creating diagrams (Mermaid)`,url:`https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams`},{title:`Mermaid — Flowchart syntax`,url:`https://mermaid.js.org/syntax/flowchart.html`},{title:`Git — gitignore documentation`,url:`https://git-scm.com/docs/gitignore`},{title:`Git — gitattributes documentation`,url:`https://git-scm.com/docs/gitattributes`},{title:`GitHub Docs — Secret scanning`,url:`https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning`},{title:`gitleaks — secret scanner for git repositories`,url:`https://github.com/gitleaks/gitleaks`},{title:`Choose an open source license`,url:`https://choosealicense.com/`}],versionNotes:[`Run on Windows 11 with Git for Windows 2.55.0 (core.autocrlf=true), Docker Desktop with Linux containers, Python 3.10 (checker) and python:3.12-slim (clean clone).`,`Mermaid 12.4.1 from npm, rendered in headless Microsoft Edge through Playwright.`,`The local git repository was committed with a generic demo identity (portfolio-demo) and never pushed; publishing to GitHub is left to the author, after choosing a licence.`]};export{e as default};