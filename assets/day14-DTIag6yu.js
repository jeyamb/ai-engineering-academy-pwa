var e={day:14,phase:2,title:`Build a Python REST API`,tagline:`Phase 2 project: structure, implement, test and run a small production-style FastAPI service with pytest, dependency overrides and a smoke test.`,estimatedMinutes:120,objectives:[`Organise a FastAPI project into modules: config, schemas, services, API routes.`,`Write unit and API tests with pytest and FastAPI's TestClient, using dependency overrides and fixtures.`,`Test validation failures, error mapping and happy paths, and measure coverage of behaviour.`,`Add operational basics: request IDs, structured logs, health/readiness endpoints, input limits.`,`Run the service locally with Uvicorn and verify it with a smoke-test script.`],introduction:`This is the Phase 2 capstone. You will turn the pieces from Days 8–13 — Python idioms, classes and protocols, environments, JSON handling, HTTP semantics and FastAPI/Pydantic — into a small but **properly engineered** service: the *Incident Notes API*.

It stores incidents with log excerpts and produces summaries through a pluggable \`Summariser\` (a deterministic rule-based summariser today; an LLM tomorrow). The point is not the business logic but the **engineering**: clean module boundaries, validated input, explicit errors, tests that run in milliseconds without network access, and a service you can run and poke with real HTTP.

Everything you build here is reused: on Day 15 you swap the summariser for an LLM client, on Day 22 you add retrieval, and on Day 32 you put it in a Docker container.`,whyItExists:`Most AI features fail in production for ordinary software reasons: unvalidated input, missing timeouts, untested error paths, configuration mistakes, no observability. A model integrated into a sloppy service is a sloppy product, and users blame the AI for failures that were really missing engineering basics.

Building a small service end-to-end with tests establishes the baseline you will extend: if the non-AI parts are solid and tested, any problem you see later is genuinely about the model — and you can swap models with confidence because tests pin down the contract.`,problemItSolves:`- **Separation of concerns:** HTTP handling, validation, business logic and external clients live in different modules, so each can change independently.
- **Fast feedback:** tests with fakes run in well under a second and in CI.
- **Confidence in error handling:** 404/422/503 paths are tested, not discovered by users.
- **Operability:** request IDs and structured logs make a single request traceable.`,internalWorking:`#### Project layout

\`\`\`text
incident-notes/
├── pyproject.toml
├── src/incident_notes/
│   ├── __init__.py
│   ├── schemas.py      # Pydantic request/response models
│   ├── services.py     # Summariser protocol, implementations, repository
│   └── main.py         # FastAPI app: routes, dependencies, error handlers, middleware
└── tests/
    └── test_api.py
\`\`\`

#### Layers

- **schemas.py** — the API contract. No business logic.
- **services.py** — plain Python: a \`Summariser\` protocol, a \`RuleBasedSummariser\`, and an \`IncidentRepository\` (in-memory here; a database later). No FastAPI imports, so it is testable in isolation.
- **main.py** — wiring: dependencies return the repository and summariser; routes translate between HTTP and services; exception handlers map domain errors to status codes.

#### Testing strategy (the test pyramid)

1. **Unit tests** of services: pure functions and classes, no HTTP.
2. **API tests** with \`TestClient\`: real routing, validation and serialization, but fake dependencies via \`app.dependency_overrides\`.
3. **Smoke test** against a running server (Uvicorn) to verify packaging and configuration.
4. (Later) **Integration tests** against real LLMs, run less often — and **evaluations** (Day 44) for output quality.

pytest essentials: test functions named \`test_*\`, plain \`assert\` statements (pytest rewrites them to show detailed diffs), **fixtures** for setup (\`@pytest.fixture\`) injected by parameter name, and \`@pytest.mark.parametrize\` for table-driven tests.

#### Request IDs and logging

A small **middleware** reads \`X-Request-ID\` from the incoming request (or generates one), stores it, adds it to the response headers and to every log line. Logs are structured (key=value or JSON) so they can be searched. Never log full request bodies that may contain secrets or personal data.

#### Health vs readiness

- \`/health\` (liveness): the process is up.
- \`/ready\` (readiness): dependencies are usable (model reachable, database connected). Kubernetes uses these separately (Day 35).`,architecture:{overview:`The service and its test harness:`,diagram:`
              ┌──────────────── main.py (FastAPI) ────────────────┐
 HTTP ──> middleware (X-Request-ID, timing log)                    │
              │                                                    │
              ├─ POST /v1/incidents              -> repo.add()     │
              ├─ GET  /v1/incidents/{id}         -> repo.get()  404│
              ├─ POST /v1/incidents/{id}/summary -> summariser   503│
              ├─ GET  /health, /ready                              │
              │        Depends(get_repo)   Depends(get_summariser) │
              └──────────────────────┬──────────────┬─────────────┘
                                     v              v
                     services.py: IncidentRepository  Summariser (Protocol)
                                                      ├─ RuleBasedSummariser (today)
                                                      └─ LlmSummariser (Day 15)

 tests/test_api.py:  TestClient(app) + dependency_overrides -> FakeSummariser / fresh repo per test
`,steps:[`Write schemas first (the contract).`,`Implement services as plain Python and unit-test them.`,`Wire routes with dependencies and error handlers.`,`Write API tests with dependency overrides and fixtures.`,`Run with Uvicorn and execute a smoke test with real HTTP.`]},terminology:[{term:`pytest`,definition:`The de facto Python test framework: test discovery, plain asserts, fixtures and plugins.`},{term:`Fixture`,definition:`A pytest function providing setup (and teardown) for tests, injected by parameter name.`},{term:`Parametrize`,definition:`pytest feature running one test function with multiple input/expected-output cases.`},{term:`TestClient`,definition:`FastAPI/Starlette test client that calls the app in-process without a network server.`},{term:`dependency_overrides`,definition:`FastAPI mapping used to replace dependencies (e.g. model clients) in tests.`},{term:`Middleware`,definition:`Code that runs around every request/response, e.g. for request IDs, logging or timing.`},{term:`Repository pattern`,definition:`An abstraction over data storage so business logic does not depend on a specific database.`},{term:`Smoke test`,definition:`A quick end-to-end check that a deployed or running service basically works.`},{term:`Liveness / readiness`,definition:`Health signals: process alive vs able to serve traffic (dependencies ready).`},{term:`Test pyramid`,definition:`Many fast unit tests, fewer API/integration tests, very few slow end-to-end tests.`}],realWorldExamples:[`AI platform teams publish service templates (layout, logging, health checks, tests, Dockerfile) so every new model service starts from this baseline.`,`CI pipelines run the fast test suite on every commit and block merges on failure.`,`Kubernetes readiness probes keep traffic away from pods whose model has not finished loading.`,`Incident response: a request ID from a user's bug report finds every log line of that request across services.`],cppBridge:"| C++ practice | Python equivalent here |\n|---|---|\n| GoogleTest `TEST(Suite, Name)` | `def test_name():` discovered by pytest |\n| `EXPECT_EQ(a, b)` | `assert a == b` (pytest shows a rich diff on failure) |\n| test fixtures (`SetUp`/`TearDown`) | `@pytest.fixture` with `yield` for teardown |\n| `INSTANTIATE_TEST_SUITE_P` | `@pytest.mark.parametrize` |\n| GoogleMock / interface injection | Protocol + fake class + `dependency_overrides` |\n| linking test binary against the library | importing the package installed in editable mode |\n\nThe design principle is the one you use in C++: **depend on interfaces, inject implementations, test against fakes**. Python just removes the ceremony (no mocks generated from headers, no build step).",implementation:'Create the project (reuse the Day 10 skeleton) and add three source files and one test file shown below. Then:\n\n```bash\npip install "fastapi[standard]" pytest\npip install -e .                         # if using the src/ layout with pyproject.toml\npytest -q                                # run tests\nuvicorn incident_notes.main:app --reload # run the server\npython smoke.py                     # in another terminal\n```\n\nTo keep the examples self-contained, the code below can also live in a single folder: `schemas.py`, `services.py`, `main.py`, `test_api.py` side by side, imported as plain modules.',codeExamples:[{id:`schemas-services`,title:`schemas.py + services.py — contract and business logic (two files)`,language:`python`,code:`# ---- schemas.py ----
from datetime import datetime
from pydantic import BaseModel, Field

class IncidentIn(BaseModel):
    service: str = Field(min_length=1, max_length=64, pattern=r"^[a-z0-9-]+$")
    title: str = Field(min_length=3, max_length=200)
    log_lines: list[str] = Field(default_factory=list, max_length=1000)

class Incident(IncidentIn):
    id: int
    created_at: datetime

class Summary(BaseModel):
    incident_id: int
    text: str
    error_count: int

# ---- services.py ----
from collections import Counter
from datetime import datetime, timezone
from typing import Protocol
from schemas import Incident, IncidentIn, Summary

class SummariserUnavailable(Exception):
    pass

class Summariser(Protocol):
    def summarise(self, incident: Incident) -> Summary: ...

class RuleBasedSummariser:
    def summarise(self, incident: Incident) -> Summary:
        errors = [l for l in incident.log_lines if " ERROR " in f" {l} "]
        top = Counter(e.split(maxsplit=3)[-1] for e in errors).most_common(1)
        detail = f" Most frequent: '{top[0][0]}' ({top[0][1]}x)." if top else ""
        text = f"{incident.service}: {len(errors)} error lines out of {len(incident.log_lines)}.{detail}"
        return Summary(incident_id=incident.id, text=text, error_count=len(errors))

class IncidentRepository:
    def __init__(self) -> None:
        self._items: dict[int, Incident] = {}
        self._next_id = 1

    def add(self, data: IncidentIn) -> Incident:
        incident = Incident(id=self._next_id, created_at=datetime.now(timezone.utc), **data.model_dump())
        self._items[incident.id] = incident
        self._next_id += 1
        return incident

    def get(self, incident_id: int) -> Incident | None:
        return self._items.get(incident_id)`,walkthrough:[{lines:`5-8`,text:`Input schema: validated service name, title length limits and a bounded list of log lines (bounding input is also cost control once an LLM is involved).`},{lines:`10-12`,text:`The stored incident extends the input with server-assigned fields. Inheritance between Pydantic models reuses field definitions.`},{lines:`14-17`,text:`Response schema for summaries.`},{lines:`19-23`,text:"Second file. `services.py` imports the schemas it works with; the dependency points from services to schemas, never to FastAPI."},{lines:`25-26`,text:`A domain exception the API will map to 503.`},{lines:`28-29`,text:`The protocol every summariser implements — rule-based today, LLM-based tomorrow.`},{lines:`31-37`,text:`A deterministic summariser: find ERROR lines, count the most frequent message, build a sentence. Deterministic logic is easy to test exactly — a luxury you lose with LLMs.`},{lines:`39-42`,text:`Repository: an in-memory dict hidden behind methods, so swapping in a database later does not touch the routes.`},{lines:`44-48`,text:"Create a stored incident from validated input: `model_dump()` turns the input model into keyword arguments, plus id and UTC timestamp."},{lines:`50-51`,text:"Return the incident or `None`; the HTTP layer decides that `None` means 404."}]},{id:`main-app`,title:`main.py — routes, dependencies, middleware, error mapping`,language:`python`,code:`import logging
import time
import uuid
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from schemas import Incident, IncidentIn, Summary
from services import IncidentRepository, RuleBasedSummariser, Summariser, SummariserUnavailable

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("incident_notes")

app = FastAPI(title="Incident Notes API", version="1.0.0")
_repo = IncidentRepository()

def get_repo() -> IncidentRepository:
    return _repo

def get_summariser() -> Summariser:
    return RuleBasedSummariser()

@app.middleware("http")
async def request_context(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - start) * 1000
    response.headers["X-Request-ID"] = request_id
    log.info("request_id=%s method=%s path=%s status=%s ms=%.1f",
             request_id, request.method, request.url.path, response.status_code, elapsed_ms)
    return response

@app.exception_handler(SummariserUnavailable)
def summariser_unavailable(_: Request, exc: SummariserUnavailable) -> JSONResponse:
    return JSONResponse(status_code=503, content={"error": {"type": "summariser_unavailable", "message": str(exc)}})

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}

@app.post("/v1/incidents", response_model=Incident, status_code=201)
def create_incident(data: IncidentIn, repo: IncidentRepository = Depends(get_repo)) -> Incident:
    return repo.add(data)

@app.get("/v1/incidents/{incident_id}", response_model=Incident)
def read_incident(incident_id: int, repo: IncidentRepository = Depends(get_repo)) -> Incident:
    incident = repo.get(incident_id)
    if incident is None:
        raise HTTPException(status_code=404, detail=f"incident {incident_id} not found")
    return incident

@app.post("/v1/incidents/{incident_id}/summary", response_model=Summary)
def summarise(incident_id: int, repo: IncidentRepository = Depends(get_repo),
              summariser: Summariser = Depends(get_summariser)) -> Summary:
    incident = read_incident(incident_id, repo)
    return summariser.summarise(incident)`,walkthrough:[{lines:`1-7`,text:`Standard library for logging/timing/IDs, FastAPI, and the two local modules. Routes depend on services, never the other way round.`},{lines:`9-10`,text:`Basic logging configuration with timestamps. In production you would emit JSON logs.`},{lines:`12-13`,text:`The app and a process-wide repository instance.`},{lines:`15-19`,text:`Dependency providers — the seams that tests override.`},{lines:`21-30`,text:"HTTP middleware: reuse the caller's `X-Request-ID` or create one, time the request, echo the ID in the response, and log one structured line per request (no bodies, no secrets)."},{lines:`32-34`,text:`Map the domain exception to 503 with the standard error body.`},{lines:`36-38`,text:`Liveness endpoint.`},{lines:`40-42`,text:`Create: validated body in, 201 and the stored incident out.`},{lines:`44-49`,text:'Read: `incident_id: int` means "/v1/incidents/abc" is rejected with 422 automatically; unknown IDs give 404.'},{lines:`51-55`,text:`Summarise: reuse the read logic (including its 404), then delegate to whatever summariser is injected.`}],runNote:"Run `uvicorn main:app --reload` in the folder containing the three files, then open http://127.0.0.1:8000/docs."},{id:`tests`,title:`test_api.py — fast, offline API tests with pytest`,language:`python`,code:`import pytest
from fastapi.testclient import TestClient
from main import app, get_repo, get_summariser
from schemas import Incident, Summary
from services import IncidentRepository, SummariserUnavailable

class FailingSummariser:
    def summarise(self, incident: Incident) -> Summary:
        raise SummariserUnavailable("model timed out")

@pytest.fixture
def client():
    repo = IncidentRepository()                       # fresh state per test
    app.dependency_overrides[get_repo] = lambda: repo
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

def make_incident(client, **overrides):
    body = {"service": "payments", "title": "Timeouts to bank-api",
            "log_lines": ["t1 ERROR payments timeout calling bank-api",
                          "t2 INFO payments retry scheduled",
                          "t3 ERROR payments timeout calling bank-api"]}
    body.update(overrides)
    return client.post("/v1/incidents", json=body)

def test_create_and_read(client):
    r = make_incident(client)
    assert r.status_code == 201
    incident = r.json()
    assert client.get(f"/v1/incidents/{incident['id']}").json()["title"] == "Timeouts to bank-api"
    assert "X-Request-ID" in r.headers

@pytest.mark.parametrize("field,value", [("service", "Payments!"), ("title", "x"), ("log_lines", ["l"] * 1001)])
def test_validation_errors(client, field, value):
    r = make_incident(client, **{field: value})
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"][-1] == field

def test_missing_incident_is_404(client):
    assert client.get("/v1/incidents/999").status_code == 404

def test_rule_based_summary(client):
    incident_id = make_incident(client).json()["id"]
    s = client.post(f"/v1/incidents/{incident_id}/summary").json()
    assert s["error_count"] == 2
    assert "timeout calling bank-api" in s["text"]

def test_summariser_failure_maps_to_503(client):
    app.dependency_overrides[get_summariser] = lambda: FailingSummariser()
    incident_id = make_incident(client).json()["id"]
    r = client.post(f"/v1/incidents/{incident_id}/summary")
    assert r.status_code == 503
    assert r.json()["error"]["type"] == "summariser_unavailable"`,walkthrough:[{lines:`1-5`,text:`pytest, the in-process TestClient, and the app plus its dependency providers.`},{lines:`7-9`,text:`A fake summariser that always fails — the cheapest way to test the error path.`},{lines:`11-17`,text:"A fixture: each test gets a fresh repository (no shared state between tests), and overrides are cleared afterwards. `yield` splits setup and teardown."},{lines:`19-25`,text:`A helper building a valid request body, with keyword overrides for negative tests.`},{lines:`27-32`,text:`Happy path: create returns 201, reading it back works, and the middleware added a request ID header.`},{lines:`34-38`,text:`Table-driven validation tests: each invalid field must produce 422, and the error location must name that field.`},{lines:`40-41`,text:`Unknown IDs return 404.`},{lines:`43-47`,text:`The deterministic summariser counts exactly 2 ERROR lines and names the most frequent message.`},{lines:`49-54`,text:`Override the summariser with the failing fake and verify the 503 mapping and error body.`}],runNote:"Run `pytest -q` in the folder. Expected: 7 passed (the parametrised test counts as three), in well under a second after imports."},{id:`smoke`,title:`smoke.py — real HTTP against the running server`,language:`python`,code:`import sys
import httpx

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"

with httpx.Client(base_url=BASE, timeout=5.0) as c:
    assert c.get("/health").json() == {"status": "ok"}
    created = c.post("/v1/incidents", json={
        "service": "auth", "title": "Login failures",
        "log_lines": ["t1 ERROR auth token signature invalid"]})
    created.raise_for_status()
    incident_id = created.json()["id"]
    summary = c.post(f"/v1/incidents/{incident_id}/summary").json()
    print("OK:", summary["text"], "| request id:", created.headers["X-Request-ID"])`,walkthrough:[{lines:`4`,text:`Target URL from the command line, so the same script checks local, Docker and staging deployments.`},{lines:`6`,text:`A client with a base URL and a short timeout — a smoke test should fail fast.`},{lines:`7-11`,text:`Exercise the critical path over real HTTP: health, create (raise on any non-2xx).`},{lines:`12-14`,text:`Summarise and print a one-line result including the request ID for log lookup.`}],runNote:"Start the server, then run `python smoke.py`. (Do not name it `smoke_test.py`: pytest collects files matching `test_*.py` and `*_test.py` and would try to run it as a test.) Expected: \"OK: auth: 1 error lines out of 1. Most frequent: 'token signature invalid' (1x). | request id: …\"."}],exercises:[{title:`Readiness endpoint`,level:`beginner`,task:'Add `GET /ready` that calls a `ping()` method on the summariser (add it to the protocol) and returns 200 `{"ready": true}` or 503 if it raises. Write two tests: ready and not ready.',solution:"Add `def ping(self) -> None` to the protocol and implementations; the route wraps it in try/except and returns `JSONResponse(status_code=503, ...)` on failure. Test with a fake whose `ping` raises."},{title:`List and paginate`,level:`intermediate`,task:'Add `GET /v1/incidents?service=&limit=&offset=` returning `{"items": [...], "total": n}`. Validate limit 1–100 and offset ≥ 0. Write parametrised tests covering filtering and boundaries.',solution:"Add a `list(service, limit, offset)` method to the repository returning a slice and the total; use `Query(20, ge=1, le=100)` and `Query(0, ge=0)`. Test limit=0 → 422, limit=101 → 422, offset beyond total → empty items."},{title:`Persist with SQLite`,level:`advanced`,task:"Implement `SqliteIncidentRepository` with the standard `sqlite3` module (store log_lines as a JSON string), select it via an environment variable, and run the same API tests against both repositories using a parametrised fixture.",hint:'Use `@pytest.fixture(params=["memory", "sqlite"])` and `tmp_path` for a temporary database file.',solution:"Because routes only use `add`/`get`, the new class drops in without route changes. Running the same tests against both implementations is a contract test — the same technique you will use to compare model providers."}],commonMistakes:[`Sharing state between tests (a global repository) so test order changes results.`,"Forgetting to clear `dependency_overrides`, leaking fakes into other tests.",`Putting business logic inside route functions, making it untestable without HTTP.`,`Testing only the happy path; the 404/422/503 paths are where production bugs live.`,`Calling real LLM APIs in unit tests — slow, flaky, costly and non-deterministic.`,`Logging request bodies (personal data, secrets) instead of IDs and metadata.`],industryUseCases:[`Service templates ("golden paths") for AI microservices in platform engineering teams.`,`Contract tests that run the same suite against multiple implementations (providers, storage backends).`,`CI gates: tests + type checks + lint before deployment.`,`Smoke tests as the last step of a deployment pipeline before shifting traffic.`],interviewQuestions:[{question:`How do you structure a FastAPI service for maintainability and testability?`,answer:`Separate schemas (API contract), services (business logic with no web framework imports) and the app layer (routes, dependencies, middleware, error handlers). External systems sit behind interfaces injected via Depends, so tests can override them with fakes and business logic can be unit-tested without HTTP.`},{question:`How would you test an endpoint whose dependency is an LLM?`,answer:`Override the dependency with a deterministic fake via app.dependency_overrides and use TestClient for fast, offline tests of routing, validation and error mapping, including failure modes. Keep a small set of separately scheduled integration tests against the real model, and evaluate output quality with an evaluation dataset rather than unit tests.`},{question:`What is the purpose of a request ID and how do you implement it?`,answer:`It correlates all logs and traces of one request across services. Middleware accepts an incoming X-Request-ID or generates a UUID, attaches it to the request context and every log line, passes it to downstream calls, and returns it in the response header so users can report it.`},{question:`What is the difference between liveness and readiness checks?`,answer:`Liveness answers whether the process is running and should be restarted if not; readiness answers whether it can serve traffic now (e.g. model loaded, dependencies reachable). Orchestrators restart on liveness failure but only stop routing traffic on readiness failure.`}],checkpoint:[`Which module may import FastAPI, and which must not?`,`How does a pytest fixture provide teardown?`,`Why is each test given a fresh repository?`,`What does the middleware add to every request?`,`Which status codes does your API return, and in which situations?`],summary:[`Split the service into schemas, services and app wiring.`,`Depend on protocols; inject implementations with Depends; override them in tests.`,`pytest: plain asserts, fixtures for isolation, parametrize for tables of cases.`,`Test validation (422), not found (404) and dependency failure (503) paths, not only success.`,`Add request IDs, structured logs and health endpoints from day one; verify with a smoke test.`],resources:[{title:`FastAPI — Testing`,url:`https://fastapi.tiangolo.com/tutorial/testing/`},{title:`FastAPI — Testing dependencies with overrides`,url:`https://fastapi.tiangolo.com/advanced/testing-dependencies/`},{title:`FastAPI — Bigger applications (multiple files)`,url:`https://fastapi.tiangolo.com/tutorial/bigger-applications/`},{title:`pytest documentation`,url:`https://docs.pytest.org/en/stable/`},{title:`pytest — How to use fixtures`,url:`https://docs.pytest.org/en/stable/how-to/fixtures.html`}],versionNotes:["TestClient is built on httpx in current Starlette/FastAPI versions; `httpx` must be installed (it is included in `fastapi[standard]`)."]};export{e as default};