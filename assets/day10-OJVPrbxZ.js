var e={day:10,phase:2,title:`Environments and Packages`,tagline:`Reproducible Python projects: virtual environments, pip, pyproject.toml, lock files, project layout and configuration via environment variables.`,estimatedMinutes:120,objectives:[`Explain how Python finds packages (sys.path, site-packages) and why per-project virtual environments are required.`,`Create, activate and use a venv on Windows and Linux; install, freeze and upgrade packages with pip.`,`Describe a modern project layout with pyproject.toml, a src/ package, tests and a lock file.`,`Pin dependencies reproducibly and understand version specifiers and wheels.`,`Load configuration and secrets from environment variables, never from source code.`],introduction:`"It works on my machine" is the oldest bug in software, and Python's packaging ecosystem makes it easy to hit: AI projects pull in heavy, fast-moving dependencies (PyTorch, Transformers, CUDA wheels, tokenizers) whose versions must agree with each other and with the hardware.

The fix is discipline:

1. **One virtual environment per project** — an isolated set of installed packages.
2. **Declared dependencies** in \`pyproject.toml\` (or \`requirements.txt\`).
3. **Locked versions** for applications so every install is identical.
4. **Configuration from the environment** so the same code runs on a laptop, in CI and in a container.

This is the Python equivalent of what you already do in C++ with CMake, vcpkg/Conan and toolchain files — and it is the foundation for Docker images (Day 32) and deployments.`,whyItExists:'By default, `pip install` puts packages into the interpreter\'s global `site-packages` directory. With several projects on one machine you quickly get conflicts: project A needs `transformers==4.40`, project B needs a newer version; upgrading one breaks the other. System Python on Linux is also used by the OS itself, and modifying it can break system tools (modern distributions block it with an "externally managed environment" error).\n\n**Virtual environments** (the built-in `venv` module since Python 3.3) give each project its own `site-packages` while sharing the interpreter. **pyproject.toml** (PEP 518/621) standardised project metadata so tools agree on one file. **Lock files** exist because version *ranges* resolve to different concrete versions over time; locking records the exact resolution.',problemItSolves:`- **Isolation:** each project gets exactly the packages it declares.
- **Reproducibility:** the same lock file produces the same environment on every machine and in CI/Docker.
- **Safe upgrades:** you change versions deliberately, test, and commit the new lock.
- **Security and auditability:** you know exactly which versions you ship (important for vulnerability scanning).
- **Portability of configuration:** environment variables decouple code from deployment-specific values such as API keys, model names and endpoints.`,internalWorking:"#### How imports are resolved\n\n`import requests` searches the directories in `sys.path` in order: the script's directory, `PYTHONPATH` entries, the standard library, then `site-packages`. A virtual environment works by providing its own `site-packages` and a `python` executable that points there.\n\n```text\nmyproject/.venv/\n  pyvenv.cfg               # points at the base interpreter\n  Scripts/ (Windows)  or  bin/ (Linux/macOS)\n      python(.exe), pip(.exe), activate scripts\n  Lib/site-packages/  or  lib/python3.12/site-packages/\n```\n\n**Activation** only prepends the venv's `Scripts`/`bin` directory to `PATH`. You can skip activation entirely and call `.venv/Scripts/python` (Windows) or `.venv/bin/python` directly — this is what Dockerfiles and CI scripts usually do.\n\n#### pip, wheels and indexes\n\n- `pip` installs from **PyPI** (or another index) and resolves dependencies.\n- **Wheels** (`.whl`) are pre-built packages, often containing compiled C/C++/CUDA code for a specific Python version, OS and CPU architecture (e.g. `cp312-win_amd64`). If no matching wheel exists, pip builds from source (needing a compiler).\n- PyTorch publishes CPU and CUDA builds on its own index (`--index-url https://download.pytorch.org/whl/cpu` or a CUDA variant) — a common source of \"wrong torch\" bugs.\n- Always run pip as `python -m pip` so you know *which* interpreter you are installing into.\n\n#### Version specifiers\n\n```text\nfastapi==0.115.6      exact pin (applications, lock files)\nfastapi>=0.110,<1.0   range (libraries)\nfastapi~=0.115.0      compatible release: >=0.115.0, <0.116\n```\n\nLibraries should declare **ranges** (to avoid conflicts for their users); applications should **lock** exact versions.\n\n#### pyproject.toml\n\nA single declarative file for project metadata, dependencies, optional dependency groups and tool configuration (pytest, ruff, mypy). Build backends (setuptools, hatchling, poetry-core) read it to build your package.\n\n#### Lock files and tools\n\n- `pip freeze > requirements.txt` captures the current environment exactly (simple but includes everything installed).\n- **pip-tools** (`pip-compile`) resolves `pyproject.toml` dependencies into a fully pinned `requirements.txt`, optionally with hashes.\n- **uv** (from Astral) is a fast, Rust-based tool that creates venvs, resolves and locks (`uv.lock`) and installs, as a largely drop-in alternative to pip/venv. **Poetry** and **PDM** offer similar project management.\n- **conda** manages non-Python binaries too (CUDA libraries, compilers) and is common in data science.\n\nWhichever tool you choose, the principles are identical: isolated env, declared deps, locked versions.\n\n#### Configuration and secrets\n\nFollow the **twelve-factor** principle: configuration that varies between deployments comes from **environment variables**. For local development a `.env` file can be loaded (e.g. with `python-dotenv` or Pydantic Settings), but `.env` must be listed in `.gitignore`. Secrets (API keys) never go into source code, notebooks, logs or Docker images.",architecture:{overview:"A recommended layout for an AI service project. The `src/` layout prevents accidentally importing the local directory instead of the installed package, and keeps tests honest.",diagram:`
 incident-summariser/
 ├── pyproject.toml          # metadata, dependencies, tool config
 ├── requirements.lock       # (or uv.lock) exact pinned versions for the app
 ├── .env.example            # documented config keys, NO real secrets
 ├── .gitignore              # .venv/, .env, __pycache__/, dist/
 ├── README.md
 ├── src/
 │   └── incident_summariser/
 │       ├── __init__.py
 │       ├── config.py       # reads env vars once, validates them
 │       ├── models.py       # model client protocol + implementations
 │       └── api.py          # FastAPI app (Day 13)
 └── tests/
     └── test_config.py

 dev laptop:  python -m venv .venv  ->  pip install -e ".[dev]"
 CI/Docker:   python -m venv /opt/venv -> pip install -r requirements.lock -> pip install --no-deps .
`,steps:["Create the project folder and a `.venv` inside it (ignored by git).",`Declare runtime and dev dependencies in pyproject.toml.`,"Install in editable mode (`pip install -e .`) for development.",`Generate a lock file and commit it; CI and Docker install from the lock.`,`Read configuration from environment variables via one config module.`]},terminology:[{term:`Virtual environment (venv)`,definition:`An isolated directory with its own site-packages and python executable, per project.`},{term:`site-packages`,definition:`The directory where installed third-party packages live.`},{term:`sys.path`,definition:`The list of directories Python searches when importing modules.`},{term:`pip`,definition:"The standard package installer for Python; use it as `python -m pip`."},{term:`PyPI`,definition:`The Python Package Index, the default public package repository.`},{term:`Wheel`,definition:`A pre-built binary package (.whl) for a given Python version, OS and architecture.`},{term:`pyproject.toml`,definition:`The standard file declaring project metadata, dependencies and tool configuration.`},{term:`Lock file`,definition:`A file recording the exact resolved versions (and optionally hashes) of every dependency.`},{term:`Editable install`,definition:"`pip install -e .` links the project source into the environment so code changes apply without reinstalling."},{term:`Version specifier`,definition:`Constraint such as ==, >=, <, ~= describing acceptable package versions.`},{term:`Environment variable`,definition:`Key-value configuration provided by the process environment; the standard way to pass config and secrets.`},{term:`uv`,definition:`A fast Rust-based Python package and project manager that can replace pip, venv and pip-tools.`}],realWorldExamples:["A CUDA mismatch: someone installs the default `torch` wheel in a GPU container and inference silently runs on CPU — prevented by pinning the right index and wheel in the lock file.",`CI fails because a transitive dependency released a breaking version overnight — prevented by a lock file.`,"A leaked API key in a public repository is found by automated scanners within minutes — prevented by env vars and `.gitignore`d `.env` files.",`Docker builds that install from a lock file are reproducible and cache well.`],cppBridge:`| C++ world | Python world |
|---|---|
| CMakeLists.txt + project() | pyproject.toml |
| vcpkg.json / conanfile.txt | dependencies in pyproject.toml |
| vcpkg baseline / Conan lockfile | requirements.lock / uv.lock / poetry.lock |
| per-build-dir install prefix | virtual environment |
| ABI / triplet (x64-windows, linux-gcc12) | wheel tags (cp312-win_amd64, manylinux) |
| \`LD_LIBRARY_PATH\` / include paths | \`sys.path\` / \`PYTHONPATH\` |
| \`find_package\` failing | \`ModuleNotFoundError\` |
| static vs shared libs | pure-Python vs compiled extension wheels |

Lessons from C++ that transfer directly:

- **ABI compatibility matters.** Compiled wheels are tied to the Python minor version (3.11 vs 3.12) and platform, just like C++ binaries are tied to compiler and standard library versions.
- **Pin your toolchain.** Pin the Python version (e.g. \`requires-python = ">=3.11,<3.13"\` and a matching Docker base image) like you pin compiler versions.
- **Hermetic builds.** Install from a lock file in CI, the same way you avoid floating dependency versions in a C++ release build.`,implementation:`Create a reproducible project skeleton for the API you will build on Days 13–14.

On **Windows (PowerShell)**:

\`\`\`powershell
mkdir incident-summariser; cd incident-summariser
py -3.12 -m venv .venv            # 'py' launcher picks the version
.\\.venv\\Scripts\\Activate.ps1      # if blocked: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
python -m pip install --upgrade pip
\`\`\`

On **Linux/macOS**:

\`\`\`bash
mkdir incident-summariser && cd incident-summariser
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
\`\`\`

Then add the \`pyproject.toml\` below, install in editable mode with dev extras, and lock:

\`\`\`bash
pip install -e ".[dev]"
pip freeze --exclude-editable > requirements.lock     # simple lock
# or: pip install pip-tools && pip-compile --extra dev -o requirements.lock pyproject.toml
\`\`\``,codeExamples:[{id:`pyproject`,title:`pyproject.toml — declaring the project`,language:`toml`,code:`[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[project]
name = "incident-summariser"
version = "0.1.0"
description = "Summarise incident logs with an LLM"
requires-python = ">=3.11"
dependencies = [
  "fastapi>=0.110",
  "uvicorn[standard]>=0.29",
  "pydantic>=2.6",
  "httpx>=0.27",
]

[project.optional-dependencies]
dev = ["pytest>=8", "ruff>=0.5", "mypy>=1.10"]

[tool.pytest.ini_options]
testpaths = ["tests"]

[tool.ruff]
line-length = 100`,walkthrough:[{lines:`1-3`,text:`Which build backend creates wheels for this project. Hatchling is small and standard-compliant; setuptools also works.`},{lines:`5-9`,text:"Project metadata (PEP 621). `requires-python` prevents installation on unsupported interpreters."},{lines:`10-15`,text:"Runtime dependencies with lower bounds. Exact versions belong in the lock file, not here. `uvicorn[standard]` installs an optional extras group."},{lines:`17-18`,text:"Optional dependency groups: developers install `.[dev]`; production images do not get test tools."},{lines:`20-24`,text:"Tool configuration lives in the same file: pytest discovers tests in `tests/`, ruff enforces style."}]},{id:`config`,title:`src/incident_summariser/config.py — configuration from the environment`,language:`python`,code:`import os
from dataclasses import dataclass

class ConfigError(RuntimeError):
    pass

@dataclass(frozen=True)
class Settings:
    model_name: str
    api_base_url: str
    api_key: str | None
    request_timeout_s: float
    max_log_lines: int

    def __repr__(self) -> str:                      # never print secrets
        key = "set" if self.api_key else "missing"
        return f"Settings(model={self.model_name!r}, base={self.api_base_url!r}, api_key={key})"

def _float(name: str, default: str) -> float:
    raw = os.environ.get(name, default)
    try:
        return float(raw)
    except ValueError:
        raise ConfigError(f"{name} must be a number, got {raw!r}") from None

def load_settings() -> Settings:
    settings = Settings(
        model_name=os.environ.get("MODEL_NAME", "local-model"),
        api_base_url=os.environ.get("API_BASE_URL", "http://localhost:11434"),
        api_key=os.environ.get("LLM_API_KEY"),        # optional for local models
        request_timeout_s=_float("REQUEST_TIMEOUT_S", "30"),
        max_log_lines=int(os.environ.get("MAX_LOG_LINES", "500")),
    )
    if not settings.api_base_url.startswith(("http://", "https://")):
        raise ConfigError("API_BASE_URL must start with http:// or https://")
    return settings

if __name__ == "__main__":
    print(load_settings())`,walkthrough:[{lines:`1-2`,text:"Only the standard library: `os.environ` holds the process environment. (Pydantic Settings, Day 13, can do this with validation built in.)"},{lines:`4-5`,text:`A dedicated exception type makes configuration failures easy to recognise and fail fast at start-up.`},{lines:`7-13`,text:`An immutable settings object: configuration is read once and passed around, not read ad hoc all over the code.`},{lines:`15-17`,text:"Custom `__repr__` so logging the settings never leaks the API key — only whether it is set."},{lines:`19-24`,text:"Parse numbers with clear error messages that name the variable. `from None` hides the less useful inner traceback."},{lines:`26-33`,text:`Read each variable with a sensible default. The API key has no default: secrets must come from the environment or a secret manager.`},{lines:`34-35`,text:`Validate early: an invalid URL fails at start-up instead of on the first user request.`},{lines:`38-39`,text:`Running the module prints the effective (redacted) configuration — handy for debugging deployments.`}],runNote:'PowerShell: `$env:MODEL_NAME="llama3.2"; python -m incident_summariser.config`. Bash: `MODEL_NAME=llama3.2 python -m incident_summariser.config`.'},{id:`gitignore`,title:`.gitignore and .env.example`,language:`bash`,code:`# .gitignore
.venv/
__pycache__/
*.pyc
.env
dist/
.pytest_cache/

# .env.example  (commit this; copy to .env locally and fill in real values)
MODEL_NAME=llama3.2
API_BASE_URL=http://localhost:11434
LLM_API_KEY=
REQUEST_TIMEOUT_S=30
MAX_LOG_LINES=500`,walkthrough:[{lines:`1-4`,text:`Never commit the virtual environment (it is machine-specific, large and rebuilt from the lock file) or Python bytecode caches, which are regenerated automatically.`},{lines:`5-7`,text:"The real `.env` holds secrets and must never reach git. Build output (`dist/`) and test caches are generated artefacts, so they are ignored too."},{lines:`9-11`,text:"A committed `.env.example` documents every configuration key with safe example values, so new developers know what to set without seeing anyone's secrets."},{lines:`12-14`,text:"`LLM_API_KEY=` is deliberately left empty: each developer pastes their own key into their local `.env`. Numeric settings get sensible defaults that the config loader validates at startup."}]}],exercises:[{title:`Prove isolation`,level:`beginner`,task:'Create two venvs, install `requests==2.31.0` in one and the latest `requests` in the other. In each, print `requests.__version__` and `sys.prefix`. Then run `python -c "import sys; print(sys.path)"` inside and outside a venv and compare.',solution:"Each venv reports its own version and its own prefix; `sys.path` inside a venv lists the venv's site-packages instead of the global one. Activation only changes PATH — calling the venv python by full path gives the same result."},{title:`Lock and reproduce`,level:`intermediate`,task:'Install the project with `pip install -e ".[dev]"`, generate `requirements.lock` with pip-tools, delete `.venv`, recreate it, and install only from the lock file. Verify `pip freeze` output is identical (apart from the editable project).',hint:"`pip-compile --extra dev -o requirements.lock pyproject.toml`, then `pip install -r requirements.lock` and `pip install --no-deps -e .`",solution:"Diffing the two `pip freeze` outputs shows no changes: the lock file fully determines the environment. Commit it and use it in CI and Docker."},{title:`Try uv`,level:`advanced`,task:'Install uv (see its documentation) and run `uv init`, `uv add fastapi`, `uv run python -c "import fastapi"`. Compare the time to create the environment and the generated `uv.lock` with the pip workflow. Note which files you would commit.',solution:"uv typically resolves and installs much faster thanks to parallel downloads and caching. Commit `pyproject.toml` and `uv.lock` (and `.python-version` if created); never commit `.venv`."}],commonMistakes:["Running `pip install` without an active venv (or with a different interpreter than the one running the code). Use `python -m pip` and check `sys.executable`.","Committing `.venv/` or `.env` to git.",`Pinning nothing in an application, so builds change over time; or pinning exact versions in a reusable library, causing conflicts for its users.`,"Installing the default PyPI `torch` in a GPU image without the CUDA index, or mixing CUDA versions between torch and other packages.",`Hard-coding API keys, endpoints or model names in source code and notebooks.`,"On Windows, mixing the Microsoft Store Python and python.org installs, and getting confused about which `python` is on PATH (use the `py` launcher)."],industryUseCases:[`Reproducible Docker builds for model-serving and RAG services that install from lock files.`,`Supply-chain security: scanning locked dependencies for known vulnerabilities (pip-audit, Dependabot).`,`Internal package indexes (Artifactory, Nexus) mirroring PyPI for air-gapped or regulated environments.`,`Monorepos where each service has its own environment and lock file.`],interviewQuestions:[{question:`What is a virtual environment and how does it work?`,answer:`It is an isolated directory containing a Python executable linked to a base interpreter plus its own site-packages. Running that python (or activating, which just changes PATH) makes imports resolve to the environment's packages, isolating each project's dependencies from others and from the system Python.`},{question:`How do you make a Python application's builds reproducible?`,answer:`Declare dependencies in pyproject.toml, resolve them into a lock file with exact versions (and ideally hashes) using pip-tools, uv or Poetry, commit the lock, pin the Python version and base image, and install from the lock in CI and Docker. Upgrade deliberately by regenerating the lock and running tests.`},{question:`Why should libraries use version ranges but applications use exact pins?`,answer:`A library is installed alongside many other packages; strict pins would create unresolvable conflicts for its users. An application is the final deployable artifact, so exact pins guarantee the tested combination is what runs in production.`},{question:`How should an AI service handle API keys and other configuration?`,answer:`Read them from environment variables (or a secret manager injected as env vars or files) at start-up, validate them once into a settings object, never log their values, keep a .env.example without secrets, and exclude .env from version control and images.`}],checkpoint:[`What does activating a venv actually change?`,"Why use `python -m pip` rather than `pip`?","What is the difference between `fastapi>=0.110` in pyproject.toml and `fastapi==0.115.6` in a lock file?",`What is a wheel tag and why does it matter for PyTorch?`,`Where should the LLM API key for your service come from?`],summary:["One venv per project; call `.venv` python directly or activate it.",`pyproject.toml declares metadata, dependency ranges, extras and tool config.`,`Applications lock exact versions (pip-tools, uv, Poetry); CI/Docker install from the lock.`,`Compiled wheels are tied to Python version, OS and architecture (and CUDA for GPU builds).`,"Configuration and secrets come from environment variables; never commit `.env` or keys."],resources:[{title:`venv — Creation of virtual environments`,url:`https://docs.python.org/3/library/venv.html`},{title:`Python Packaging User Guide — Writing pyproject.toml`,url:`https://packaging.python.org/en/latest/guides/writing-pyproject-toml/`},{title:`pip documentation`,url:`https://pip.pypa.io/en/stable/`},{title:`uv documentation`,url:`https://docs.astral.sh/uv/`},{title:`pip-tools (GitHub)`,url:`https://github.com/pypa/pip-tools`},{title:`The Twelve-Factor App — Config`,url:`https://12factor.net/config`}],versionNotes:[`uv evolves quickly; command names and lock-file format may change between releases — check its docs for the installed version.`,`PyTorch's CUDA wheel indexes (e.g. cu121, cu124, cu128) change with each release; use the selector on pytorch.org.`]};export{e as default};