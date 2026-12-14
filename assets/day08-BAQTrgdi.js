var e={day:8,phase:2,title:`Python Fundamentals`,tagline:`Python for a C++ developer: the object model, built-in types, collections, comprehensions and control flow — with a real log-analysis script.`,estimatedMinutes:120,objectives:[`Explain Python's execution and object model (everything is an object, names are references) and contrast it with C++ values and pointers.`,`Use the core built-in types correctly: int, float, bool, str, bytes, None, and know which are mutable.`,`Choose between list, tuple, dict, set and collections helpers (Counter, defaultdict, deque) for a task.`,`Write idiomatic control flow: for over iterables, enumerate, zip, comprehensions, match statements and exceptions as control flow.`,`Build a small script that parses and summarises a log file.`],introduction:`Python is the lingua franca of AI engineering: model training (PyTorch), inference libraries (Transformers, vLLM), API servers (FastAPI), data tooling and almost every LLM SDK are Python-first. You do not need to love it, but you need to read and write it fluently.

As a C++ developer you already know programming; what you need is the **Python mental model**, which differs in a few important ways:

- **Dynamic typing:** types belong to *objects*, not to *variables*. A name can be rebound to an object of any type. (Type hints exist and you will use them, but they are not enforced at runtime.)
- **Names are references:** \`b = a\` never copies an object; it makes \`b\` refer to the same object.
- **Batteries included:** a large standard library (files, JSON, HTTP, regex, dates, concurrency) — you rarely write data structures yourself.
- **Interpreted bytecode:** CPython compiles source to bytecode and runs it in a virtual machine. Pure-Python loops are slow (often 10–100× slower than C++); fast code pushes the heavy work into C/C++ libraries such as NumPy and PyTorch.

This lesson targets Python 3.10+ (3.12 or newer recommended).`,whyItExists:`Python was designed by Guido van Rossum (first release 1991) to be **readable and productive**: significant indentation, minimal syntax, and a "there should be one obvious way to do it" philosophy. It became dominant in data science and AI because:

- It is an excellent **glue language**: thin Python APIs over fast C/C++/CUDA kernels (NumPy, PyTorch, ONNX Runtime) give productivity *and* performance.
- Interactive use (REPL, Jupyter notebooks) suits exploratory work with data and models.
- The ecosystem snowballed: once researchers published in Python, everyone followed.

For you, Python is the language of the *control plane* of AI systems — orchestration, APIs, evaluation, data pipelines — while C++ often remains in the *data plane*: inference runtimes and performance-critical components.`,problemItSolves:`Python solves the problem of **moving fast with complex libraries**. Writing a FastAPI service that calls an LLM, validates JSON, logs metrics and talks to a vector database takes tens of lines in Python versus hundreds in C++. For AI engineering, where experimentation and integration dominate, that speed of iteration matters more than raw interpreter speed — the expensive computation happens inside compiled libraries anyway.`,internalWorking:'#### Everything is an object; names are references\n\n```python\na = [1, 2, 3]\nb = a            # b refers to the SAME list object\nb.append(4)\nprint(a)         # [1, 2, 3, 4]\nprint(a is b)    # True  (identity, like comparing pointers)\nprint(a == b)    # True  (equality, like operator==)\nc = list(a)      # explicit shallow copy\n```\n\nEvery object has an identity (`id()`), a type (`type()`) and a value. CPython manages memory with **reference counting** plus a cycle-detecting garbage collector — conceptually close to `std::shared_ptr` everywhere, with extra cycle collection.\n\n#### Mutable vs immutable\n\n- **Immutable:** `int`, `float`, `bool`, `str`, `bytes`, `tuple`, `frozenset`, `None`. "Modifying" creates a new object.\n- **Mutable:** `list`, `dict`, `set`, `bytearray`, most user-defined objects.\n- Only **hashable** (in practice, immutable) objects can be dict keys or set members.\n\n#### Numbers and strings\n\n- `int` is arbitrary precision: `2**100` just works — no overflow, unlike `int64_t`.\n- `float` is a C `double` (IEEE-754 binary64).\n- `/` is true division (`7 / 2 == 3.5`); `//` is floor division (`-7 // 2 == -4`, unlike C++ truncation toward zero).\n- `str` is immutable Unicode text; `bytes` is immutable raw bytes. Convert explicitly with `.encode("utf-8")` / `.decode("utf-8")`.\n- f-strings format values: `f"{latency_ms:.1f} ms"`.\n\n#### Collections\n\n| Type | C++ analogue | Notes |\n|---|---|---|\n| `list` | `std::vector<PyObject*>` | ordered, mutable, O(1) append, O(n) insert at front |\n| `tuple` | `std::tuple` / const array | immutable, hashable if elements are |\n| `dict` | `std::unordered_map` | insertion-ordered since 3.7; O(1) average lookup |\n| `set` | `std::unordered_set` | membership tests, deduplication |\n| `collections.deque` | `std::deque` | O(1) append/pop at both ends |\n| `collections.Counter` | map<key,int> | counting made trivial |\n| `collections.defaultdict` | map with default ctor | no "key exists?" boilerplate |\n\n#### Control flow\n\n- `for` iterates over **any iterable** (lists, dict keys, file lines, generators) — there is no C-style index loop; use `range`, `enumerate` and `zip`.\n- **Comprehensions** build collections declaratively: `[x * 2 for x in xs if x > 0]`, `{k: v for k, v in pairs}`.\n- **Generators** (`(x for x in xs)`, functions with `yield`) produce values lazily — essential for streaming large files and LLM token streams.\n- `match` (3.10+) provides structural pattern matching — richer than `switch`.\n- **Truthiness:** empty containers, `0`, `""` and `None` are falsy.\n- **Exceptions** are the normal error mechanism (EAFP: "easier to ask forgiveness than permission"): `try/except/else/finally`.\n\n#### Scope\n\nIndentation defines blocks. Variables are function-scoped (an `if` or `for` block does not create a new scope). Use `if __name__ == "__main__":` so a file can be both imported as a module and run as a script.',architecture:{overview:`How Python code runs, and where performance comes from:`,diagram:`
  your_script.py ──> [CPython compiler] ──> bytecode (.pyc cached in __pycache__)
                                                  │
                                                  v
                                     [CPython virtual machine]  (one bytecode at a time;
                                                  │               GIL: one thread runs
                                                  │               Python bytecode at once*)
            ┌─────────────────────────────────────┼──────────────────────────────┐
            v                                     v                              v
   pure-Python loops (slow)        C extensions: NumPy, PyTorch,         I/O (files, sockets)
                                   ONNX Runtime, tokenizers (fast,        release the GIL while
                                   release the GIL, use SIMD/GPUs)        waiting

  * CPython 3.13+ also offers an optional free-threaded build without the GIL.
`,steps:[`Write readable Python that orchestrates the work.`,`Push heavy numeric loops into vectorised libraries (NumPy, PyTorch) or C/C++ extensions.`,`Use generators to stream large data instead of loading everything into memory.`,"Profile before optimising (`python -m cProfile script.py`)."]},terminology:[{term:`CPython`,definition:`The reference Python implementation, written in C; compiles source to bytecode and interprets it.`},{term:`Dynamic typing`,definition:`Types are attached to objects at runtime, not to variable names.`},{term:`Reference`,definition:`A name bound to an object. Assignment rebinds names; it never copies objects.`},{term:`Mutable / immutable`,definition:`Whether an object's value can change in place (list, dict) or not (str, tuple, int).`},{term:`Hashable`,definition:`Has a stable hash and equality; required for dict keys and set members.`},{term:`Iterable / iterator`,definition:`An iterable can produce an iterator; an iterator yields values one at a time via next().`},{term:`Comprehension`,definition:`Compact syntax that builds a list, dict, set or generator from an iterable.`},{term:`Generator`,definition:`A lazily evaluated iterator created by a generator expression or a function using yield.`},{term:`GIL`,definition:`Global Interpreter Lock: in standard CPython only one thread executes Python bytecode at a time.`},{term:`EAFP`,definition:`"Easier to ask forgiveness than permission": try the operation and handle exceptions rather than pre-checking.`},{term:`Truthiness`,definition:`How objects behave in boolean context; empty containers, 0, "" and None are false.`},{term:`f-string`,definition:`Formatted string literal: f"{value:.2f}" embeds expressions in strings.`}],realWorldExamples:[`**Log triage scripts** that count error types and top offending services before an incident review.`,`**Data preparation** for fine-tuning: reading JSONL, deduplicating with sets, filtering with comprehensions.`,`**Glue code** that calls an inference server, post-processes results and writes metrics.`,`**Jupyter notebooks** for exploring a dataset or comparing model outputs side by side.`,`**CLI tools** (argparse + standard library) distributed to an SRE team.`],cppBridge:`Side-by-side translations:

\`\`\`cpp
// C++: count errors per service
std::unordered_map<std::string, int> counts;
for (const auto& line : lines) {
    if (line.find("ERROR") != std::string::npos) {
        auto svc = extractService(line);
        ++counts[svc];
    }
}
\`\`\`

\`\`\`python
# Python
from collections import Counter
counts = Counter(extract_service(line) for line in lines if "ERROR" in line)
top3 = counts.most_common(3)
\`\`\`

Key differences to internalise:

- **No copies by default.** C++ copies values unless you use references/pointers; Python always shares references. Passing a list to a function lets the function mutate your list.
- **No compile-time type checks.** Typos in attribute names fail at runtime. Compensate with type hints + a checker (mypy/pyright), tests and linters (ruff).
- **Integer semantics differ.** No overflow; floor division rounds toward −∞; \`%\` follows the sign of the divisor.
- **RAII ≈ context managers.** \`with open(path) as f:\` closes the file deterministically, like a destructor at scope exit.
- **Templates ≈ duck typing.** A function works on any object that has the needed methods, like an unconstrained template — checked at runtime instead of compile time.
- **Performance model.** Each bytecode operation costs tens of nanoseconds; a tight loop over 10 million elements takes seconds. Vectorise or move the loop into C/C++.`,implementation:'Build `log_summary.py`: read a log file, count log levels, find the top error messages and services, and compute the error rate per minute. It uses only the standard library.\n\nInstall Python 3.12+ (python.org installer on Windows: tick "Add python.exe to PATH"), then check:\n\n```bash\npython --version\npython -c "import sys; print(sys.executable)"\n```\n\nCreate a sample log `app.log` with lines in the format:\n\n```text\n2026-01-10T10:00:01Z INFO  auth     user login ok\n2026-01-10T10:00:02Z ERROR payments timeout calling bank-api\n2026-01-10T10:01:15Z WARN  auth     slow response 1200ms\n```',codeExamples:[{id:`log-summary`,title:`log_summary.py — counting, grouping and summarising`,language:`python`,code:`import sys
from collections import Counter, defaultdict

def parse(line: str):
    parts = line.split(maxsplit=3)            # timestamp, level, service, message
    if len(parts) < 4:
        return None                           # skip malformed lines
    ts, level, service, message = parts
    return ts, level.upper(), service, message.strip()

def summarise(lines):
    levels = Counter()
    errors_by_service = Counter()
    error_messages = Counter()
    per_minute = defaultdict(int)
    skipped = 0
    for line in lines:
        rec = parse(line)
        if rec is None:
            skipped += 1
            continue
        ts, level, service, message = rec
        levels[level] += 1
        if level == "ERROR":
            errors_by_service[service] += 1
            error_messages[message] += 1
            per_minute[ts[:16]] += 1          # "YYYY-MM-DDTHH:MM"
    return levels, errors_by_service, error_messages, per_minute, skipped

if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else "app.log"
    with open(path, encoding="utf-8") as f:   # file closed automatically
        levels, by_svc, msgs, per_min, skipped = summarise(f)
    total = sum(levels.values())
    print(f"{total} lines parsed, {skipped} skipped")
    for level, n in levels.most_common():
        print(f"  {level:<5} {n:>6}  ({n / total:.1%})")
    print("top error services:", by_svc.most_common(3))
    print("top error messages:", [m for m, _ in msgs.most_common(3)])
    worst = max(per_min.items(), key=lambda kv: kv[1], default=None)
    if worst:
        print(f"worst minute: {worst[0]} with {worst[1]} errors")`,walkthrough:[{lines:`1-2`,text:"Standard library only: `sys` for arguments, `Counter` and `defaultdict` from `collections`."},{lines:`4-9`,text:'`parse` splits a line into at most 4 fields (the message keeps its spaces). Malformed lines return `None`, Python\'s "no value". The tuple return is unpacked by the caller.'},{lines:`11-16`,text:"Four accumulators. `Counter` is a dict that defaults missing keys to 0; `defaultdict(int)` does the same for any dict usage."},{lines:`17-21`,text:"`for line in lines` works for a list, a generator or an open file (which yields lines lazily — the whole file is never loaded into memory). `continue` skips malformed lines."},{lines:`22-23`,text:`Tuple unpacking, then counting by level. No "if key in dict" checks needed.`},{lines:`24-27`,text:`For errors, count by service, by message, and by minute — slicing the ISO timestamp string to 16 characters gives "YYYY-MM-DDTHH:MM".`},{lines:`28`,text:`Return multiple values as a tuple.`},{lines:`30-31`,text:`Runs only when executed as a script, not when imported. Default to app.log when no argument is given.`},{lines:`32-33`,text:"`with` is a context manager: the file is closed when the block exits, even on exceptions — like RAII. Always pass an explicit encoding."},{lines:`34-37`,text:"f-string formatting: `<5` left-aligns, `>6` right-aligns, `.1%` formats a fraction as a percentage."},{lines:`38-39`,text:"`most_common(n)` returns the top n (key, count) pairs; the list comprehension keeps only the messages."},{lines:`40-42`,text:"`max` with a `key` function finds the busiest minute; `default=None` avoids an exception when there were no errors."}],runNote:'Run `python log_summary.py app.log`. Works on any file with "timestamp level service message" lines.'},{id:`gotchas`,title:`gotchas.py — the semantics that surprise C++ developers`,language:`python`,code:`# 1. Assignment shares objects
a = [1, 2]
b = a
b.append(3)
print(a)                      # [1, 2, 3]

# 2. Mutable default arguments are created ONCE
def add_item(item, bucket=[]):          # bug!
    bucket.append(item)
    return bucket
print(add_item(1), add_item(2))         # [1, 2] [1, 2]

def add_item_ok(item, bucket=None):
    if bucket is None:
        bucket = []
    bucket.append(item)
    return bucket

# 3. Integer division and big ints
print(-7 // 2, -7 % 2, 2**80)          # -4 1 1208925819614629174706176

# 4. Floats are IEEE doubles
print(0.1 + 0.2 == 0.3, abs(0.1 + 0.2 - 0.3) < 1e-9)   # False True

# 5. Copies: shallow vs deep
import copy
grid = [[0] * 2] * 2                    # same inner list twice!
grid[0][0] = 9
print(grid)                             # [[9, 0], [9, 0]]
grid = [[0] * 2 for _ in range(2)]      # independent rows
deep = copy.deepcopy(grid)

# 6. Generators are lazy and single-use
squares = (x * x for x in range(3))
print(list(squares), list(squares))     # [0, 1, 4] []`,walkthrough:[{lines:`2-5`,text:"Assignment binds a second name to the same list; mutating through `b` is visible through `a`."},{lines:`8-11`,text:`Default argument values are evaluated once, at function definition. The same list is reused on every call, so state leaks between calls — a classic bug.`},{lines:`13-17`,text:"The idiom: default to `None` and create a fresh object inside the function."},{lines:`20`,text:`Floor division rounds toward negative infinity (C++ truncates toward zero, giving −3 and −1). Ints never overflow.`},{lines:`23`,text:"Same IEEE-754 behaviour as C++ doubles: compare floats with a tolerance (or `math.isclose`)."},{lines:`26-30`,text:"`[[0] * 2] * 2` repeats a reference to one inner list, so both rows change. A comprehension creates independent rows."},{lines:`31`,text:"`copy.deepcopy` recursively copies nested objects when you really need an independent copy."},{lines:`34-35`,text:"A generator can be consumed only once; the second `list()` gets nothing. Materialise with `list()` if you need to iterate twice."}],runNote:"Run `python gotchas.py` and compare each printed line with your C++ expectation."}],exercises:[{title:`Comprehension drills`,level:`beginner`,task:"Given `latencies = [120, 85, 2300, 95, 410, 3000, 77]` (ms), write one-liners for: (a) values above 1000; (b) the values converted to seconds; (c) a dict mapping index → latency for slow requests (> 400); (d) the p50 (median) using `statistics.median`.",solution:"(a) `[x for x in latencies if x > 1000]` (b) `[x / 1000 for x in latencies]` (c) `{i: x for i, x in enumerate(latencies) if x > 400}` (d) `import statistics; statistics.median(latencies)` → 120."},{title:`Extend the log summariser`,level:`intermediate`,task:'Add (1) a `--level` filter option using `argparse`, (2) handling of gzip-compressed logs (`.gz`) via `gzip.open(path, "rt", encoding="utf-8")`, and (3) a check that prints a warning when more than 5% of lines are malformed.',hint:'Pick the opener with a conditional expression: `opener = gzip.open if path.endswith(".gz") else open`.',solution:"Because `summarise` accepts any iterable of lines, supporting gzip only changes how the file is opened — a good example of duck typing. Compute `skipped / (total + skipped)` for the malformed-line ratio."},{title:`Measure the interpreter cost`,level:`advanced`,task:"Sum the squares of 0..10,000,000 three ways: a `for` loop, `sum(x*x for x in range(n))`, and NumPy (`(np.arange(n, dtype=np.int64)**2).sum()`). Time each with `time.perf_counter()` and explain the differences.",solution:`The pure-Python versions take on the order of a second because every iteration executes several bytecodes on boxed integer objects; NumPy runs one compiled, vectorised loop over a contiguous array and is typically 20–100× faster. This is why AI code keeps hot loops inside NumPy/PyTorch.`}],commonMistakes:[`Assuming assignment copies — then being surprised that a function mutated the caller's list or dict.`,"Using a mutable default argument (`def f(x, cache={})`).",'Opening files without `with` (leaking handles) or without an explicit `encoding="utf-8"` (on Windows the default may be a legacy code page).',"Writing C-style index loops (`for i in range(len(xs))`) instead of iterating directly or using `enumerate`/`zip`.","Catching every exception with a bare `except:` and hiding real bugs.","Loading a multi-GB file with `f.read()` instead of iterating over lines.","Comparing to `None` with `==` instead of `is None`."],industryUseCases:[`Evaluation harnesses for LLM features are almost always Python scripts reading JSONL datasets.`,`MLOps pipelines (data validation, training orchestration) are Python.`,`SRE tooling: log parsers, report generators, Kubernetes automation with the Python client.`,`Glue between C++ inference engines and services through Python bindings (pybind11, nanobind).`],interviewQuestions:[{question:"What is the difference between `is` and `==` in Python?",answer:"`is` compares identity — whether two names refer to the same object (like comparing pointers). `==` compares values via `__eq__` (like operator==). Use `is` only for singletons such as `None`."},{question:`Explain mutable vs immutable types and why it matters for dict keys.`,answer:`Immutable objects (int, str, tuple) cannot change after creation; mutable ones (list, dict, set) can. Dict keys and set members must be hashable, which requires the hash to stay constant over the object's lifetime, so in practice they must be immutable.`},{question:`What is the GIL and when does it matter?`,answer:`In standard CPython the Global Interpreter Lock allows only one thread to execute Python bytecode at a time. It limits CPU-bound multi-threading in pure Python, but not I/O-bound threads or C extensions such as NumPy and PyTorch that release the GIL. For CPU-bound Python use multiprocessing or native code; CPython 3.13+ also has an optional free-threaded build.`},{question:`What is a generator and why is it useful in AI applications?`,answer:`A generator yields values lazily, one at a time, keeping only its local state. It lets you stream large files or datasets without loading them into memory and is the natural way to process streamed LLM tokens as they arrive.`},{question:`Why can a Python loop be 50× slower than the equivalent C++ loop, and what do you do about it?`,answer:`Each iteration executes several interpreted bytecodes on heap-allocated, dynamically typed objects with reference counting, instead of a few machine instructions on unboxed values. Move hot loops into vectorised libraries (NumPy, PyTorch), use built-ins implemented in C, or write a C/C++ extension.`}],checkpoint:["What does `b = a` do when `a` is a list? How do you make an independent copy?",`Name three immutable and three mutable built-in types.`,"Rewrite `for i in range(len(xs)): print(i, xs[i])` idiomatically.","What does `-7 // 2` evaluate to, and why does it differ from C++?","Why should file reading use `with` and an explicit encoding?"],summary:[`Python names are references to objects; assignment never copies.`,`Know mutability: str/int/tuple are immutable; list/dict/set are mutable; keys must be hashable.`,`Use the right collection: list, tuple, dict, set, deque, Counter, defaultdict.`,`Iterate directly; use enumerate, zip, comprehensions and generators.`,"Context managers (`with`) give RAII-style cleanup.",`Pure-Python loops are slow; heavy work belongs in NumPy/PyTorch/C++.`],resources:[{title:`The Python Tutorial (official)`,url:`https://docs.python.org/3/tutorial/`},{title:`Python data model`,url:`https://docs.python.org/3/reference/datamodel.html`,note:`objects, identity, mutability`},{title:`collections — container datatypes`,url:`https://docs.python.org/3/library/collections.html`},{title:`Using Python on Windows`,url:`https://docs.python.org/3/using/windows.html`}],versionNotes:["`match` statements require Python 3.10+. The free-threaded (no-GIL) build is available from CPython 3.13 as an optional variant.",`Dicts preserve insertion order as a language guarantee from Python 3.7.`]};export{e as default};