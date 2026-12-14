var e={day:13,phase:2,title:`FastAPI and Pydantic`,tagline:`Typed, validated, self-documenting APIs: Pydantic models, FastAPI routes, response models, dependencies, error handling and automatic OpenAPI docs.`,estimatedMinutes:120,objectives:[`Define Pydantic models with types, constraints, defaults and custom validators, and understand validation vs type hints.`,`Build FastAPI routes with path/query/body parameters and response models.`,`Return correct status codes and structured errors with HTTPException and exception handlers.`,"Use dependency injection (`Depends`) for settings, clients and authentication.",`Explore the generated OpenAPI schema and interactive docs, and explain sync vs async endpoints.`],introduction:`**FastAPI** is the most common way to put an AI model or LLM workflow behind an HTTP API in Python. It is built on two libraries:

- **Starlette** — the ASGI web toolkit (routing, requests, responses, streaming).
- **Pydantic** — data validation and serialization using Python type hints.

You declare *what* your API accepts and returns with type-annotated classes; FastAPI then **validates every request** (returning 422 with details on bad input), **serialises every response**, and **generates OpenAPI documentation** with an interactive UI at \`/docs\` — no extra code.

Pydantic is also used on its own throughout AI engineering: validating LLM structured outputs (Day 17), tool arguments (Day 18), configuration and dataset records. It is arguably the most important Python library for reliable LLM applications.`,whyItExists:'Type hints in plain Python are not enforced: `def f(x: int)` happily accepts `"abc"`. At API boundaries that is dangerous — external input is untrusted and frequently malformed. Writing manual validation for every field is tedious and inconsistent.\n\nPydantic turns type hints into **runtime validation and parsing**: "this must be an integer between 1 and 1000, this a non-empty string, this a list of at most 500 strings". FastAPI (released 2018) combined this with modern async Python and OpenAPI generation, so a single source of truth — your models — drives validation, serialization, documentation and client generation.',problemItSolves:`- **Untrusted input:** malformed or malicious requests are rejected with clear 422 errors before your code runs.
- **Consistency:** responses always match the declared schema (extra internal fields are filtered out).
- **Documentation drift:** docs are generated from code, so they are always current.
- **Boilerplate:** parsing, conversion (strings to ints, ISO strings to datetimes) and error formatting are automatic.
- **Testability:** dependencies such as model clients can be overridden in tests.`,internalWorking:'#### Pydantic models\n\n```python\nfrom pydantic import BaseModel, Field, field_validator\n\nclass SummariseRequest(BaseModel):\n    service: str = Field(min_length=1, max_length=64, pattern=r"^[a-z0-9-]+$")\n    log_lines: list[str] = Field(min_length=1, max_length=500)\n    style: Literal["short", "detailed"] = "short"\n\n    @field_validator("log_lines")\n    @classmethod\n    def strip_empty(cls, v: list[str]) -> list[str]:\n        cleaned = [line.strip() for line in v if line.strip()]\n        if not cleaned:\n            raise ValueError("log_lines must contain non-empty lines")\n        return cleaned\n```\n\n- `SummariseRequest.model_validate(data)` / `model_validate_json(text)` parse and validate; invalid data raises `ValidationError` listing every problem with its location.\n- `model.model_dump()` / `model_dump_json()` serialise.\n- `model_json_schema()` produces a JSON Schema — the same schema you will give LLMs for structured output.\n- Pydantic v2\'s core is written in Rust (pydantic-core), so validation is fast.\n- By default Pydantic **coerces** compatible values ("5" → 5 for an `int`); use `strict=True` (per model or field) to disallow coercion.\n\n#### FastAPI routing\n\n```python\napp = FastAPI(title="Incident Summariser", version="1.0.0")\n\n@app.post("/v1/summaries", response_model=SummariseResponse, status_code=201)\ndef create_summary(req: SummariseRequest, model: ChatModel = Depends(get_model)):\n    ...\n```\n\nFastAPI inspects the function signature:\n\n- **Path parameters** come from the URL template (`/incidents/{incident_id}`).\n- Simple-typed parameters not in the path are **query parameters** (`?limit=10`).\n- Pydantic-model parameters are read from the **JSON body**.\n- `Depends(...)` parameters are produced by **dependency functions** — FastAPI calls them per request (with caching within the request) and supports `yield` dependencies for setup/teardown.\n- `response_model` validates and filters the return value; `status_code` sets the success code.\n\n#### Errors\n\n- Raise `HTTPException(status_code=404, detail="...")` for expected failures.\n- Validation failures automatically return **422** with a list of errors (location, message, type).\n- Register `@app.exception_handler(SomeError)` to map domain exceptions (e.g. `ModelUnavailable`) to responses (503) consistently.\n\n#### Sync vs async endpoints\n\n- `def` endpoints run in a thread pool — fine for blocking libraries.\n- `async def` endpoints run on the event loop — use them with async libraries (`httpx.AsyncClient`) for high concurrency when waiting on slow LLM APIs. **Never call blocking code inside `async def`**: it stalls every request on that worker.\n\n#### Running\n\nFastAPI apps are **ASGI** applications served by **Uvicorn** (or Hypercorn, Granian): `uvicorn app:app --reload` for development; multiple workers or replicas behind a load balancer in production. Recent FastAPI versions also provide a `fastapi dev` / `fastapi run` CLI when installed with `fastapi[standard]`.',architecture:{overview:`How a request flows through a FastAPI service:`,diagram:`
 HTTP request
     │
     v
 [Uvicorn (ASGI server)] -> [Starlette routing] -> match path + method
     │
     v
 [FastAPI parameter resolution]
     ├─ path params  ──> converted & validated (int, UUID...)
     ├─ query params ──> converted & validated
     ├─ JSON body    ──> Pydantic model.model_validate()  ──x──> 422 + error list
     └─ Depends(...) ──> settings, model client, auth user   ──x──> 401/403
     │
     v
 [your endpoint function]  ── raises HTTPException / domain error ──> handler -> 4xx/5xx JSON
     │ returns object
     v
 [response_model validation + serialization] -> JSON -> HTTP response

 /openapi.json  and  /docs (Swagger UI), /redoc  generated from the same models
`,steps:[`Define request and response models with Pydantic.`,`Write endpoint functions with typed parameters and dependencies.`,`Map domain errors to HTTP errors with HTTPException or exception handlers.`,`Run with Uvicorn and explore /docs.`,`Override dependencies in tests to avoid real model calls.`]},terminology:[{term:`Pydantic model`,definition:`A class inheriting BaseModel whose type-annotated fields are validated and parsed at runtime.`},{term:`ValidationError`,definition:`Pydantic exception listing every invalid field with its location and reason.`},{term:`Field()`,definition:`Declares constraints and metadata for a model field: min/max length, ranges, patterns, descriptions, examples.`},{term:`Validator`,definition:`A custom function (@field_validator / @model_validator) adding validation or normalisation logic.`},{term:`JSON Schema`,definition:`A standard vocabulary for describing JSON structure; Pydantic generates it from models.`},{term:`FastAPI`,definition:`A Python web framework that uses type hints and Pydantic for validation, serialization and OpenAPI docs.`},{term:`ASGI`,definition:`Asynchronous Server Gateway Interface: the standard between async Python web apps and servers like Uvicorn.`},{term:`Uvicorn`,definition:`A fast ASGI server used to run FastAPI applications.`},{term:`response_model`,definition:`The declared output schema; FastAPI validates and filters the endpoint's return value against it.`},{term:`Dependency injection (Depends)`,definition:`FastAPI mechanism that computes shared resources (settings, clients, users) per request and allows overriding in tests.`},{term:`HTTPException`,definition:`Exception that FastAPI converts into an HTTP error response with a status code and detail.`},{term:`OpenAPI`,definition:`Machine-readable API description, generated automatically at /openapi.json.`}],realWorldExamples:[`Most open-source LLM servers and AI microservices expose FastAPI- or Starlette-based HTTP APIs; vLLM's OpenAI-compatible server is built on FastAPI.`,`Internal "model gateway" services validate request size (max lines, max tokens) with Pydantic before spending money on an LLM call.`,`Teams generate typed TypeScript or C++ clients from the FastAPI OpenAPI schema.`,`Pydantic models validate LLM JSON output in production pipelines (Day 17).`],cppBridge:`**Pydantic ≈ a schema-validated deserializer** — think of nlohmann/json with \`from_json\` functions plus all the validation you would hand-write (ranges, lengths, regexes), generated from a declaration. Or of Protocol Buffers' generated parsers, but defined in Python classes.

**FastAPI ≈ a typed RPC framework** (like gRPC service definitions) where the "IDL" is your Python type hints and the wire format is JSON over HTTP; OpenAPI plays the role of the \`.proto\` file for client generation.

**Depends ≈ constructor injection / a service locator per request.** Instead of a global singleton for the model client, the framework supplies it, and tests swap it:

\`\`\`python
app.dependency_overrides[get_model] = lambda: FakeModel(replies=["ok"])
\`\`\`

which is the Python equivalent of injecting a mock implementation of an abstract interface in a C++ unit test.

**async ≈ an event loop like Boost.Asio**: one thread multiplexes many waiting requests. Blocking calls inside it are as harmful as blocking inside an Asio handler.`,implementation:'Build `app.py`: an Incident Summariser API with:\n\n- `GET /health` — liveness check.\n- `POST /v1/summaries` — validates a `SummariseRequest` and returns a `SummariseResponse` (summary text, line count, model name).\n- `GET /v1/summaries/{summary_id}` — returns 404 if unknown.\n- A `ChatModel` dependency that returns a fake model by default (real LLMs arrive on Day 15).\n- A domain exception `ModelUnavailable` mapped to 503.\n\n```bash\npip install "fastapi[standard]"      # FastAPI + uvicorn + extras\nuvicorn app:app --reload             # then open http://127.0.0.1:8000/docs\n```',codeExamples:[{id:`fastapi-app`,title:`app.py — a validated, documented FastAPI service`,language:`python`,code:`import uuid
from typing import Literal, Protocol
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

class ChatModel(Protocol):
    name: str
    def generate(self, prompt: str) -> str: ...

class FakeModel:
    name = "fake-model"
    def generate(self, prompt: str) -> str:
        return "Payments service timed out calling bank-api; retries exhausted."

class ModelUnavailable(Exception):
    pass

class SummariseRequest(BaseModel):
    service: str = Field(min_length=1, max_length=64, pattern=r"^[a-z0-9-]+$", examples=["payments"])
    log_lines: list[str] = Field(min_length=1, max_length=500)
    style: Literal["short", "detailed"] = "short"

    @field_validator("log_lines")
    @classmethod
    def drop_blank(cls, v: list[str]) -> list[str]:
        cleaned = [line.strip() for line in v if line.strip()]
        if not cleaned:
            raise ValueError("log_lines must contain at least one non-empty line")
        return cleaned

class SummariseResponse(BaseModel):
    id: str
    service: str
    summary: str
    lines_used: int
    model: str

app = FastAPI(title="Incident Summariser", version="0.1.0")
_store: dict[str, SummariseResponse] = {}

def get_model() -> ChatModel:
    return FakeModel()

@app.exception_handler(ModelUnavailable)
def model_unavailable(_: Request, exc: ModelUnavailable) -> JSONResponse:
    return JSONResponse(status_code=503, content={"error": {"type": "model_unavailable", "message": str(exc)}})

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}

@app.post("/v1/summaries", response_model=SummariseResponse, status_code=201)
def create_summary(req: SummariseRequest, model: ChatModel = Depends(get_model)) -> SummariseResponse:
    prompt = f"Summarise ({req.style}) the incident in {req.service}:\\n" + "\\n".join(req.log_lines)
    try:
        text = model.generate(prompt)
    except TimeoutError as exc:
        raise ModelUnavailable("the model did not respond in time") from exc
    result = SummariseResponse(id=str(uuid.uuid4()), service=req.service, summary=text,
                               lines_used=len(req.log_lines), model=model.name)
    _store[result.id] = result
    return result

@app.get("/v1/summaries/{summary_id}", response_model=SummariseResponse)
def get_summary(summary_id: str) -> SummariseResponse:
    if summary_id not in _store:
        raise HTTPException(status_code=404, detail="summary not found")
    return _store[summary_id]`,walkthrough:[{lines:`1-5`,text:"FastAPI building blocks plus Pydantic's `BaseModel`, `Field` and validators."},{lines:`7-9`,text:"The model-client interface from Day 9, now with a `name` attribute for reporting."},{lines:`11-14`,text:`A fake model so the API runs and tests without network access or cost.`},{lines:`16-17`,text:`A domain exception for "the model is down" that the HTTP layer will translate.`},{lines:`19-22`,text:"Request schema with constraints: service name pattern and length, 1–500 log lines, and a `Literal` restricting `style` to two values. Violations produce 422 automatically."},{lines:`24-30`,text:"A field validator that strips blank lines and rejects inputs with nothing left. Raising `ValueError` becomes a structured validation error."},{lines:`32-37`,text:`Response schema: clients get exactly these fields, documented in OpenAPI.`},{lines:`39-40`,text:`Create the app (title/version appear in the docs) and an in-memory store (a database in real life).`},{lines:`42-43`,text:"Dependency provider: endpoints ask for a `ChatModel` and receive this. Tests and configuration can replace it."},{lines:`45-47`,text:`Map the domain exception to a consistent 503 JSON error body everywhere.`},{lines:`49-51`,text:`Health endpoint for load balancers and Kubernetes probes.`},{lines:`53-55`,text:"POST endpoint: FastAPI validates the body into `req`, injects `model`, and returns 201 on success. The prompt is built from validated, bounded input only."},{lines:`56-59`,text:"Translate low-level timeouts into the domain error (`from exc` preserves the cause for logs)."},{lines:`60-63`,text:`Build the response object, store it and return it; FastAPI serialises it to JSON.`},{lines:`65-69`,text:"Path parameter `summary_id` comes from the URL; unknown IDs produce a clean 404."}],runNote:'`pip install "fastapi[standard]"` then `uvicorn app:app --reload`; open http://127.0.0.1:8000/docs and try the endpoints. Send an empty `log_lines` list to see a 422 response.'},{id:`pydantic-standalone`,title:`pydantic_demo.py — validation errors and JSON Schema`,language:`python`,code:`import json
from pydantic import BaseModel, Field, ValidationError

class Ticket(BaseModel):
    id: str = Field(pattern=r"^T-\\d+$")
    priority: int = Field(ge=1, le=4)
    tags: list[str] = []

print(Ticket.model_validate({"id": "T-7", "priority": "2"}))   # "2" coerced to 2

try:
    Ticket.model_validate({"id": "7", "priority": 9})
except ValidationError as e:
    for err in e.errors():
        print(err["loc"], err["msg"])

print(json.dumps(Ticket.model_json_schema(), indent=2)[:300])`,walkthrough:[{lines:`4-7`,text:`A model with a regex-constrained id, an integer priority between 1 and 4, and a tags list defaulting to empty (Pydantic copies mutable defaults safely).`},{lines:`9`,text:`Valid input; the string "2" is coerced to the integer 2 in the default (lax) mode. Prints \`id='T-7' priority=2 tags=[]\`.`},{lines:`11-15`,text:`Invalid input: Pydantic reports *all* problems at once, with locations — here the id pattern and the priority range.`},{lines:`17`,text:`The generated JSON Schema — the same artifact FastAPI publishes in OpenAPI and that you will give to LLMs to constrain their output.`}]}],exercises:[{title:`Explore the docs`,level:`beginner`,task:'Run the app and open `/docs`. Use "Try it out" to send: a valid request, a request with `service: "Payments!"`, one with 501 log lines, and one with `style: "long"`. Record the status codes and the error locations reported.',solution:'Valid → 201. The invalid ones → 422 with `loc` values like ["body","service"], ["body","log_lines"] and ["body","style"] and messages describing the pattern, max length and literal violations.'},{title:`Add a query-parameter list endpoint`,level:`intermediate`,task:"Add `GET /v1/summaries?service=payments&limit=10` returning a list of summaries, with `limit` constrained to 1–100 (use `Query(ge=1, le=100)`). Return `list[SummariseResponse]`.",solution:"`def list_summaries(service: str | None = None, limit: int = Query(10, ge=1, le=100)) -> list[SummariseResponse]` filtering `_store.values()`. Invalid limits produce 422 automatically."},{title:`API-key dependency`,level:`advanced`,task:"Write a dependency `require_api_key(x_api_key: str = Header(...))` that compares the header with a key from an environment variable using `secrets.compare_digest`, raising 401 on mismatch. Apply it to the POST endpoint only. Explain why `compare_digest` is used.",solution:"Add `_: None = Depends(require_api_key)` to the endpoint signature (or `dependencies=[Depends(require_api_key)]` in the decorator). `compare_digest` runs in constant time, avoiding timing side channels that leak how many leading characters matched."}],commonMistakes:[`Assuming type hints validate data on their own; only Pydantic models and FastAPI parameters are validated.`,"Calling blocking code (requests, time.sleep, heavy CPU) inside `async def` endpoints, freezing the event loop.","Returning internal objects without a `response_model`, accidentally leaking fields such as internal IDs or secrets.",`Unbounded inputs (no max length on lists/strings) — an easy way to receive a 50 MB prompt and a large bill.`,"Mixing Pydantic v1 and v2 APIs from old tutorials (`.dict()`/`.parse_obj()` vs `.model_dump()`/`.model_validate()`).",`Catching every exception and returning 200 with an error message.`],industryUseCases:[`Model-serving wrappers (pre/post-processing around an inference runtime) exposed as FastAPI services.`,`LLM gateways enforcing input limits and schemas before calling providers.`,`Internal tools for evaluation and data labelling with auto-generated docs for other teams.`,`Agent tool servers whose tool schemas are derived from Pydantic models.`],interviewQuestions:[{question:`How does FastAPI use type hints?`,answer:`It inspects endpoint signatures to decide where each parameter comes from (path, query, body, header, dependency), converts and validates them (via Pydantic for bodies), serialises return values through the response_model, and generates an OpenAPI schema and interactive docs from the same type information.`},{question:`What happens when a request body fails validation in FastAPI?`,answer:`Pydantic raises a ValidationError, and FastAPI returns HTTP 422 with a JSON list of errors, each with the location (e.g. body → field), a message and an error type. The endpoint function is never called.`},{question:`When should you use async def endpoints?`,answer:`When the endpoint awaits I/O through async libraries (httpx.AsyncClient, async database drivers), allowing many concurrent requests per worker — valuable for slow LLM calls. Use plain def for blocking libraries, which FastAPI runs in a threadpool. Never block inside async def.`},{question:`How do you test a FastAPI endpoint that calls an LLM?`,answer:`Use TestClient (or httpx with ASGI transport) and override the model dependency with a fake via app.dependency_overrides, so tests are fast, deterministic and offline. Separately, write a small number of integration tests against the real provider, run less frequently.`}],checkpoint:["Where does FastAPI read a `str` parameter from if it is not in the path?","What does `response_model` protect against?",`Which status code does FastAPI return for validation errors?`,`How do you replace the model client in tests?`,"Why is `async def` with a blocking call harmful?"],summary:[`Pydantic turns type hints into runtime validation, parsing, serialization and JSON Schema.`,`FastAPI reads path, query, body, header and dependency parameters from function signatures.`,`Validation errors → 422 automatically; use HTTPException and exception handlers for domain errors.`,`Depends provides injectable resources and makes testing easy.`,`OpenAPI docs at /docs are generated from your models; bound every input.`],resources:[{title:`FastAPI documentation`,url:`https://fastapi.tiangolo.com/`},{title:`FastAPI tutorial — Dependencies`,url:`https://fastapi.tiangolo.com/tutorial/dependencies/`},{title:`Pydantic documentation`,url:`https://pydantic.dev/docs/validation/latest/get-started/`},{title:`Pydantic — Validators`,url:`https://pydantic.dev/docs/validation/latest/concepts/validators/`},{title:`Uvicorn documentation`,url:`https://uvicorn.dev/`}],versionNotes:["This lesson uses Pydantic v2 APIs (`model_validate`, `model_dump`, `field_validator`). Pydantic v1 code (`parse_obj`, `dict()`, `@validator`) still appears in older tutorials.","FastAPI is pre-1.0 and releases frequently; the `fastapi` CLI (`fastapi dev` / `fastapi run`) requires installing `fastapi[standard]`."]};export{e as default};