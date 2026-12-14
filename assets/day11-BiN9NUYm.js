var e={day:11,phase:2,title:`Files and Data`,tagline:`pathlib, text vs binary I/O, JSON and JSONL, CSV, exception handling and safe serialization — the data plumbing of every AI pipeline.`,estimatedMinutes:120,objectives:[`Read and write files safely with pathlib and context managers, including encodings and large files.`,`Serialise and parse JSON and JSONL, including custom types (dates, dataclasses).`,`Design exception handling: specific exceptions, custom exception types, chaining and cleanup.`,`Write files atomically so crashes never leave corrupt data.`,`Explain why pickle is unsafe for untrusted data and choose safe formats (JSON, safetensors, Parquet).`],introduction:`AI engineering is data plumbing as much as modelling. Evaluation datasets, fine-tuning data, chat transcripts, model configs, embeddings caches and logs all live in files — and almost all of them are **JSON** or **JSONL** (JSON Lines: one JSON object per line).

Today you learn to move data in and out of Python reliably:

- **pathlib** for paths that work on Windows and Linux.
- **Text vs binary** modes and explicit encodings.
- **JSON/JSONL** for structured data, CSV for tabular data.
- **Exceptions** for robust error handling.
- **Safe serialization** — including the security trap of \`pickle\` and why model weights are now distributed as \`safetensors\`.

By the end you will build a small cleaning job that reads a messy JSONL file, rejects bad records with a reason, removes duplicates and writes the result atomically — the same shape as real dataset-preparation pipelines.`,whyItExists:`Data crosses boundaries: between processes, services, languages and time (stored today, read next month). Each boundary needs a **serialization format** both sides agree on:

- **JSON** became the universal interchange format of web APIs — every LLM API speaks JSON.
- **JSONL** exists because JSON arrays must be loaded whole, while JSONL can be streamed and appended line by line — ideal for datasets with millions of records and for logs.
- **Exceptions** exist because I/O fails in many ways (missing file, permission denied, disk full, malformed data) and error codes threaded through every call are noisy and easy to ignore.`,problemItSolves:`- Reading a 5 GB JSONL dataset without running out of memory (stream line by line).
- Surviving one malformed record without losing the whole job (per-record error handling with counts).
- Never leaving a half-written results file after a crash (atomic writes).
- Exchanging data with services written in other languages (JSON).
- Loading model files from the internet without executing attacker code (safetensors instead of pickle).`,internalWorking:'#### Paths with pathlib\n\n```python\nfrom pathlib import Path\ndata_dir = Path("data") / "eval"            # "/" joins paths portably\nfor p in data_dir.glob("*.jsonl"): ...\np.exists(); p.suffix; p.stem; p.stat().st_size\np.read_text(encoding="utf-8"); p.write_text(s, encoding="utf-8")\n```\n\n#### Text vs binary\n\n- `open(path, "r", encoding="utf-8")` returns `str`, decoding bytes with the given encoding and translating newlines.\n- `open(path, "rb")` returns raw `bytes` — for images, model weights, archives.\n- Always specify `encoding="utf-8"` for text: on Windows the default can still be a legacy code page in older Python versions, causing `UnicodeDecodeError` or mojibake. Python 3.15 is planned to make UTF-8 the default; until then, be explicit. Use `errors="replace"` when reading logs that may contain invalid bytes.\n- Iterating over a file object yields lines lazily — constant memory for any file size.\n\n#### JSON\n\n```python\nimport json\nobj = json.loads(\'{"a": 1}\')                 # str -> Python objects\ntext = json.dumps(obj, indent=2, ensure_ascii=False)\njson.dump(obj, f); json.load(f)              # file versions\n```\n\nMapping: object ↔ dict, array ↔ list, string ↔ str, number ↔ int/float, true/false ↔ True/False, null ↔ None. JSON has no dates, bytes, sets or tuples — convert them explicitly (ISO-8601 strings for dates, base64 for bytes) using a `default=` function or Pydantic (Day 13).\n\n#### JSONL\n\nOne compact JSON object per line, newline-separated. Write with `f.write(json.dumps(rec) + "\\n")`; read by iterating lines and `json.loads` each. A bad line affects only that record. Most LLM fine-tuning and batch APIs, and evaluation tools, use JSONL.\n\n#### Exceptions\n\n```python\ntry:\n    data = json.loads(line)\nexcept json.JSONDecodeError as e:       # specific exception\n    log.warning("bad line %d: %s", n, e)\nelse:\n    process(data)                        # runs only if no exception\nfinally:\n    cleanup()                            # always runs\n```\n\n- Catch the **most specific** exception you can handle; let others propagate.\n- Define **custom exceptions** for your domain (`class DatasetError(Exception)`).\n- **Chain** with `raise NewError(...) from err` to keep the root cause.\n- Exceptions are hierarchical: `FileNotFoundError` ⊂ `OSError` ⊂ `Exception`. Never catch `BaseException` (it includes `KeyboardInterrupt` and `SystemExit`).\n\n#### Atomic writes\n\nWriting directly to `results.json` and crashing midway leaves a truncated file. Instead write to a temporary file in the same directory, flush and `fsync`, then `os.replace(tmp, final)` — an atomic rename on both POSIX and Windows when source and target are on the same filesystem.\n\n#### Serialization safety\n\n- **pickle** can serialise almost any Python object, but **unpickling executes code chosen by the file\'s author**. Never unpickle untrusted data. Older PyTorch checkpoints (`.bin`, `.pt`) are pickle-based; `torch.load` now defaults to `weights_only=True` for this reason.\n- **safetensors** stores only tensors plus a JSON header: no code execution, memory-mappable, fast. It is the standard for sharing model weights on Hugging Face.\n- **Parquet** (columnar, compressed) is the standard for large tabular datasets.',architecture:{overview:`A robust batch data step — e.g. preparing an evaluation dataset — follows the same shape every time: stream in, validate per record, write atomically, report counts.`,diagram:`
 raw/tickets.jsonl  (may contain bad lines, wrong types, duplicates)
        │  stream line by line (constant memory)
        v
 ┌───────────────────────────┐   json.JSONDecodeError / missing field / wrong type
 │ parse + validate record   │──────────────────────────────> rejects.jsonl  (+ reason)
 └───────────────────────────┘
        │ valid records
        v
 normalise (strip, lowercase labels, dedupe by id)
        │
        v
 write to clean.jsonl.tmp ──flush+fsync──> os.replace() ──> clean.jsonl   (atomic)
        │
        v
 summary: read=10,000  ok=9,870  rejected=130  duplicates=42
`,steps:[`Open input lazily and iterate line by line.`,`Parse each line; on failure record the reason and continue.`,`Validate required fields and types; normalise values.`,`Write output to a temporary file, then atomically replace the target.`,`Report counts so silent data loss is visible.`]},terminology:[{term:`pathlib.Path`,definition:`Object-oriented, cross-platform file path API in the standard library.`},{term:`Encoding`,definition:`The mapping between text and bytes, e.g. UTF-8. Must match when writing and reading.`},{term:`JSON`,definition:`JavaScript Object Notation: text format for objects, arrays, strings, numbers, booleans and null.`},{term:`JSONL`,definition:`JSON Lines: one JSON value per line; streamable and appendable.`},{term:`Serialization`,definition:`Converting in-memory objects to bytes/text for storage or transmission (and back: deserialization).`},{term:`Context manager`,definition:"An object used with `with` that guarantees setup and cleanup, e.g. closing files."},{term:`Exception chaining`,definition:"`raise X from err` links a new exception to its cause for clearer tracebacks."},{term:`Atomic write`,definition:`Writing to a temp file and renaming it over the target so readers never see partial data.`},{term:`pickle`,definition:`Python-specific object serialization; loading it can execute arbitrary code.`},{term:`safetensors`,definition:`A safe, fast, memory-mappable format for storing tensors, standard for model weights.`},{term:`Parquet`,definition:`A compressed columnar file format for large tabular data.`},{term:`EAFP`,definition:`Python style of attempting an operation and handling the exception, rather than checking first.`}],realWorldExamples:['**Fine-tuning datasets** are JSONL files of `{"messages": [...]}` objects.',`**Batch inference APIs** accept JSONL request files and return JSONL results.`,`**Evaluation suites** store test cases as JSONL and write per-run results as JSON reports.`,"**Model hubs** distribute weights as `.safetensors` files with a JSON `config.json` alongside.",`**Log pipelines** emit structured JSON logs (one object per line) for ingestion into Elasticsearch or Loki.`],cppBridge:'- `with open(...) as f` ≈ an `std::ifstream` whose destructor closes the file at scope exit (RAII).\n- `pathlib.Path` ≈ `std::filesystem::path` (C++17): `/` operator, `exists()`, `extension()` vs `suffix`.\n- `json` module ≈ nlohmann/json — but Python\'s dynamic types make it even more direct: parsed JSON *is* dicts and lists.\n- Exceptions: Python uses them for all errors including expected ones like "file not found" or "key missing", and they are cheap enough to use for control flow (EAFP). In C++ you might prefer `std::optional`/`std::expected` for expected failures; in Python, exceptions are idiomatic.\n- `try/finally` ≈ a scope guard; `raise ... from err` ≈ `std::throw_with_nested`.\n- **pickle ≈ deserialising a vtable pointer from a file**: you would never trust a binary blob that controls which code runs — the same reasoning makes pickle unsafe.\n- Atomic rename via `os.replace` ≈ `std::filesystem::rename` / POSIX `rename(2)`, the standard crash-safe write pattern.',implementation:'Build `clean_dataset.py`: it reads a raw JSONL file of support tickets, validates and normalises each record, deduplicates by id, writes clean records atomically, writes rejects with reasons, and prints a summary.\n\nInput records should look like:\n\n```json\n{"id": "T-1001", "text": "Cannot log in after password reset", "label": "Auth", "created": "2026-01-03T10:00:00Z"}\n```\n\nCreate a small test file with a few deliberately broken lines (invalid JSON, missing `text`, label not a string, duplicate id) and check that each lands in `rejects.jsonl` with a clear reason.',codeExamples:[{id:`clean-dataset`,title:`clean_dataset.py — validate JSONL and write atomically`,language:`python`,code:`import json
import os
import sys
import tempfile
from pathlib import Path

class RecordError(ValueError):
    """A single record is invalid; processing continues."""

def validate(rec: object) -> dict:
    if not isinstance(rec, dict):
        raise RecordError("record is not a JSON object")
    for field in ("id", "text", "label"):
        if not isinstance(rec.get(field), str) or not rec[field].strip():
            raise RecordError(f"field '{field}' missing or not a non-empty string")
    return {"id": rec["id"].strip(), "text": " ".join(rec["text"].split()),
            "label": rec["label"].strip().lower()}

def atomic_write_jsonl(path: Path, records) -> None:
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\\n") as f:
            for r in records:
                f.write(json.dumps(r, ensure_ascii=False) + "\\n")
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)                          # atomic on the same filesystem
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise

def clean(src: Path, out: Path, rejects: Path) -> dict:
    good, bad, seen = [], [], set()
    stats = {"read": 0, "ok": 0, "rejected": 0, "duplicates": 0}
    with src.open(encoding="utf-8", errors="replace") as f:
        for lineno, line in enumerate(f, start=1):
            if not line.strip():
                continue
            stats["read"] += 1
            try:
                rec = validate(json.loads(line))
            except json.JSONDecodeError as e:
                bad.append({"line": lineno, "reason": f"invalid JSON: {e.msg}"})
            except RecordError as e:
                bad.append({"line": lineno, "reason": str(e)})
            else:
                if rec["id"] in seen:
                    stats["duplicates"] += 1
                    continue
                seen.add(rec["id"])
                good.append(rec)
    stats["ok"], stats["rejected"] = len(good), len(bad)
    atomic_write_jsonl(out, good)
    atomic_write_jsonl(rejects, bad)
    return stats

if __name__ == "__main__":
    src = Path(sys.argv[1] if len(sys.argv) > 1 else "raw.jsonl")
    try:
        print(clean(src, src.with_name("clean.jsonl"), src.with_name("rejects.jsonl")))
    except FileNotFoundError:
        sys.exit(f"input file not found: {src}")`,walkthrough:[{lines:`1-5`,text:`Standard library only: json, os (fsync, replace), tempfile (safe temp names) and pathlib.`},{lines:`7-8`,text:'A custom exception for "this record is bad", subclassing `ValueError`, so callers can handle it separately from real bugs.'},{lines:`10-17`,text:`Validate type and required fields, then normalise: collapse whitespace in the text and lowercase the label. Return a new clean dict rather than mutating the input.`},{lines:`19-20`,text:`Create the temp file **in the same directory** as the target, so the final rename stays on the same filesystem and is atomic.`},{lines:`21-26`,text:"Write one JSON object per line with `\\n` newlines (even on Windows), flush Python's buffer and `fsync` the OS buffer to disk."},{lines:`27`,text:"`os.replace` atomically swaps the new file into place: readers see either the old or the new file, never a partial one."},{lines:`28-30`,text:`On any failure (even Ctrl+C) remove the temp file, then re-raise so the error is not hidden.`},{lines:`32-35`,text:'Accumulators and counters. `errors="replace"` keeps going if the input contains invalid UTF-8 bytes.'},{lines:`36-39`,text:`Stream the file line by line with line numbers (constant memory); skip blank lines.`},{lines:`40-44`,text:`Handle the two *expected* failure types specifically and record a reason with the line number; any other exception is a bug and propagates.`},{lines:`45-50`,text:"`else` runs only when no exception occurred: deduplicate by id with a set, keep the first occurrence."},{lines:`51-54`,text:`Record counts and write both outputs atomically.`},{lines:`56-61`,text:`Script entry point with a friendly message for the most common operational error (missing input).`}],runNote:"Run `python clean_dataset.py raw.jsonl`; it writes clean.jsonl and rejects.jsonl next to the input and prints a stats dict."},{id:`json-types`,title:`json_types.py — dates, dataclasses and the pickle warning`,language:`python`,code:`import json
from dataclasses import asdict, dataclass
from datetime import datetime, timezone

@dataclass
class EvalResult:
    case_id: str
    passed: bool
    latency_ms: float
    at: datetime

def to_json(obj):
    if isinstance(obj, datetime):
        return obj.isoformat()
    raise TypeError(f"{type(obj).__name__} is not JSON serialisable")

r = EvalResult("c-17", True, 412.5, datetime(2026, 1, 3, 10, 0, tzinfo=timezone.utc))
text = json.dumps(asdict(r), default=to_json)
print(text)

back = json.loads(text)
back["at"] = datetime.fromisoformat(back["at"])
print(EvalResult(**back) == r)                 # True

# Never do this with files from the internet:
#   import pickle; pickle.load(open("model.pkl", "rb"))   # can run arbitrary code
# Prefer safetensors for weights and JSON/Parquet for data.`,walkthrough:[{lines:`5-10`,text:"A dataclass with a `datetime` field — a type JSON cannot represent natively."},{lines:`12-15`,text:"A `default=` hook for `json.dumps`: it is called for objects JSON does not understand. Convert datetimes to ISO-8601 strings; refuse anything else loudly."},{lines:`17-19`,text:'`asdict` converts the dataclass to a dict, then dump it. Output: `{"case_id": "c-17", "passed": true, "latency_ms": 412.5, "at": "2026-01-03T10:00:00+00:00"}`.'},{lines:`21-23`,text:`Deserialise: parse JSON, convert the ISO string back to a datetime and rebuild the dataclass. The round trip compares equal.`},{lines:`25-27`,text:`The security rule: never unpickle untrusted data. Pydantic (Day 13) automates the typed conversion shown here.`}]}],exercises:[{title:`JSON ↔ JSONL converter`,level:`beginner`,task:'Write `to_jsonl.py` that converts a JSON file containing a top-level array into JSONL, and `from_jsonl.py` that does the reverse. Handle non-ASCII text correctly (test with "naïve café").',solution:'Use `json.load` + a loop writing `json.dumps(x, ensure_ascii=False) + "\\n"`, and for the reverse `[json.loads(l) for l in f if l.strip()]` + `json.dump(..., ensure_ascii=False, indent=2)`. Always open with `encoding="utf-8"`.'},{title:`Fine-tuning data validator`,level:`intermediate`,task:'Adapt `clean_dataset.py` to validate chat fine-tuning records: `{"messages": [{"role": "system|user|assistant", "content": "..."}]}`. Rules: at least one user and one assistant message, roles valid, last message from the assistant, content non-empty.',solution:'Check `isinstance(rec.get("messages"), list)`, iterate messages validating role in an allowed set and content type, then check presence of roles and `messages[-1]["role"] == "assistant"`. Raise `RecordError` with a precise reason for each rule.'},{title:`Crash test the atomic writer`,level:`advanced`,task:"Write 1,000,000 records with `atomic_write_jsonl` and kill the process (Ctrl+C or Task Manager) halfway. Verify the previous version of the output file is intact and no `.tmp` files remain (or explain when one could remain). Then compare with a naive direct write.",solution:`With the atomic writer, the target keeps its old content and Ctrl+C cleans up the temp file via the except block; a hard kill (SIGKILL / End Task) can leave a stray .tmp file — clean those on start-up. The naive writer leaves a truncated target file.`}],commonMistakes:['Omitting `encoding="utf-8"`, causing platform-dependent behaviour on Windows.',"Calling `f.read()` or `json.load` on huge files instead of streaming JSONL.","Catching `Exception` around a whole loop, so one bad record silently aborts the job — or swallowing every error so data loss goes unnoticed.",`Writing outputs in place, leaving corrupt files after crashes.`,"Using `pickle` (or old `torch.load` defaults) on files from untrusted sources.",`Serialising datetimes without timezone information, causing off-by-hours bugs across systems.`],industryUseCases:[`Data validation steps in fine-tuning pipelines that reject malformed conversations before expensive GPU jobs start.`,`Evaluation result stores: JSONL per run, aggregated into dashboards.`,`Secure model ingestion: platforms converting or rejecting pickle checkpoints in favour of safetensors.`,`Structured logging for LLM requests (prompt hash, model, tokens, latency) as JSON lines.`],interviewQuestions:[{question:`Why is JSONL preferred over a single JSON array for large datasets?`,answer:`JSONL can be streamed line by line with constant memory, appended to without rewriting the file, processed in parallel by splitting on lines, and a corrupt line affects only one record. A JSON array must be parsed as a whole.`},{question:`Why is pickle dangerous and what do you use instead?`,answer:`Unpickling can invoke arbitrary callables specified in the file, so loading a malicious pickle executes the attacker's code. Use data-only formats: JSON for structured data, Parquet for tables, safetensors for tensors/model weights, and torch.load with weights_only=True when legacy checkpoints are unavoidable.`},{question:`How do you write a file so that a crash never leaves it corrupted?`,answer:`Write to a temporary file in the same directory, flush and fsync, then atomically rename it over the destination with os.replace. Readers see either the old or the new complete file. Clean up stray temp files on failure or start-up.`},{question:`What are good exception-handling practices in a data pipeline?`,answer:`Catch specific, expected exceptions at the record level, record reasons and counts, let unexpected exceptions propagate, use custom exception types for domain errors, chain exceptions to preserve causes, use finally or context managers for cleanup, and report totals so dropped data is visible.`}],checkpoint:[`How do you iterate over a 10 GB JSONL file without loading it into memory?`,"What does `os.replace` guarantee and what is the same-filesystem requirement about?",`Which Python types does JSON not support, and how do you handle datetimes?`,"When does the `else` block of a try statement run?",`Why is safetensors safer than pickle-based checkpoints?`],summary:['Use pathlib for paths and `with open(..., encoding="utf-8")` for text.',`JSON is the interchange format of APIs; JSONL is the format of datasets and logs.`,`Handle expected errors per record, count them, and let bugs surface.`,`Write atomically: temp file → flush/fsync → os.replace.`,`Never unpickle untrusted data; prefer JSON, Parquet and safetensors.`],resources:[{title:`pathlib — Object-oriented filesystem paths`,url:`https://docs.python.org/3/library/pathlib.html`},{title:`json — JSON encoder and decoder`,url:`https://docs.python.org/3/library/json.html`},{title:`Python tutorial — Errors and Exceptions`,url:`https://docs.python.org/3/tutorial/errors.html`},{title:`pickle — security warning`,url:`https://docs.python.org/3/library/pickle.html`,note:`read the warning at the top of the page`},{title:`safetensors documentation`,url:`https://huggingface.co/docs/safetensors/index`},{title:`JSON Lines`,url:`https://jsonlines.org/`}],versionNotes:[`PEP 686 makes UTF-8 mode the default in Python 3.15; for earlier versions always pass encoding explicitly.`,"`torch.load` defaults to `weights_only=True` from PyTorch 2.6."]};export{e as default};