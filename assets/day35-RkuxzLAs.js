var e={day:35,phase:5,title:`Kubernetes for AI Workloads`,tagline:`Running an AI application and its model server on Kubernetes: Deployments, Services, probes, resource requests and limits, GPU scheduling, secrets, autoscaling and disruption budgets, with policy checks that run before anything reaches a cluster.`,estimatedMinutes:140,objectives:[`Describe the Kubernetes objects an AI application needs and what each one does.`,`Write manifests for a stateless API and a GPU model server with probes, resources, security settings and persistent model storage.`,`Explain how GPUs are requested and scheduled, and why model servers scale differently from APIs.`,`Deliver secrets as files and configuration through ConfigMaps, and understand what a Kubernetes Secret does and does not protect.`,`Check manifests automatically in CI before deployment.`],introduction:"Day 32 packaged the triage API as an image and Day 34 measured a model server under load. Production teams usually run both on **Kubernetes**, which schedules containers across machines, restarts them when they fail, rolls out new versions and scales them with demand.\n\n**What was and was not run today.** The course laptop has `kubectl` v1.36.1 (bundled with Docker Desktop) but **no cluster**. Docker Desktop's Kubernetes is disabled, and downloading a local-cluster tool was not permitted in this environment. So nothing below was deployed. These parts were really run:\n\n- `kubectl kustomize k8s` rendered the manifests into **8 objects** in the `ai-triage` namespace without errors.\n- A policy checker passed all 8 objects. On a deliberately bad Deployment (`vllm/vllm-openai:latest` with a literal `HF_TOKEN`) it reported **5 problems** and exited with code 1.\n- The pod's secret-file setup was tested with the real Day 32 image in Docker, with the same user, read-only filesystem and mount path. `/health` reported `claude_key_configured: true`. A first attempt mounted the file under the wrong name, and `/health` reported `false`, which shows why such a check is useful.\n\nThe lesson gives you the commands to deploy the same manifests on any cluster (kind, minikube, Docker Desktop or a cloud cluster).",whyItExists:`One container on one machine is easy to run. Ten services, each with several replicas across many machines, some needing GPUs, all being updated several times a week, are not. Kubernetes provides a declarative API: you describe the desired state (three replicas of this image, with these resources, behind this service name) and controllers continuously make reality match it.

AI workloads stress Kubernetes in particular ways. GPUs are scarce, expensive and allocated in whole units. Model servers take minutes to start and hold gigabytes of state in memory. Traffic is bursty and requests are long. Most platform teams running AI at scale therefore build on Kubernetes plus GPU-specific add-ons.`,problemItSolves:`- **Self-healing:** failed containers restart, and unready pods stop receiving traffic.
- **Safe rollouts:** new versions replace old ones gradually and can be rolled back.
- **Scheduling:** pods land on nodes with enough CPU, memory and GPUs, or wait until such nodes exist.
- **Service discovery:** applications reach each other by stable names such as \`http://ollama:11434\`.
- **Scaling:** autoscalers add or remove replicas based on load.
- **Consistency:** the same manifests describe development, staging and production, and are reviewed like code.`,internalWorking:`#### The objects you need

- **Pod:** one or more containers scheduled together on one node. You rarely create pods directly.
- **Deployment:** keeps N identical pods running and performs rolling updates. It suits stateless APIs and single-replica model servers.
- **Service:** a stable virtual IP and DNS name that load-balances across the ready pods matching a label selector.
- **ConfigMap / Secret:** configuration and sensitive values, injected as environment variables or files.
- **PersistentVolumeClaim:** storage that outlives pods, used here to keep downloaded model weights.
- **HorizontalPodAutoscaler (HPA):** changes the replica count based on metrics such as CPU use.
- **PodDisruptionBudget (PDB):** limits how many pods voluntary actions (node drains, upgrades) may remove at once.

#### Requests, limits and probes

The scheduler places a pod only on a node with enough unreserved **requests**. **Limits** are enforced at run time by cgroups, as in Day 32: going over the memory limit kills the container. Three probes tell Kubernetes about health:

- **startupProbe:** gives slow starters, such as a model server loading weights, time before the other probes begin.
- **readinessProbe:** a pod is added to the Service only while this passes, so no traffic reaches a server that has not loaded its model.
- **livenessProbe:** restarts a container that stops responding. Make it cheap, and never make it depend on the model backend, or one slow model makes every API pod restart.

#### GPUs

Nodes advertise GPUs as an extended resource, \`nvidia.com/gpu\`, through the **NVIDIA device plugin** (usually installed by the NVIDIA GPU Operator, which also adds labels such as \`nvidia.com/gpu.present\`). A container requests whole GPUs in \`limits\`. GPU nodes are often **tainted**, so only pods that tolerate the taint run there, which stops ordinary pods from occupying expensive machines. Sharing one GPU between pods needs extra features (time-slicing or MIG partitions on supported GPUs).

#### Stateless API versus model server

| | Triage API | Model server |
|---|---|---|
| Start time | seconds | minutes (pull and load weights) |
| Scaling | HPA on CPU or requests | by queue length and KV usage, one GPU per replica |
| Rollout | rolling, maxUnavailable 0 | Recreate: the GPU and the volume can be used by only one pod |
| State | none | model weights on a persistent volume |

#### Secrets

A Kubernetes Secret is **base64-encoded, not encrypted**: \`kubectl create secret ... -o yaml\` printed the dummy key as \`bm90LWEtcmVhbC1rZXktZm9yLWxvY2FsLXRlc3RpbmcK\`, which anyone can decode. Protect Secrets with RBAC (who can read them), encryption at rest in etcd, and ideally an external secret manager. Mount them as files and never commit them to Git.`,architecture:{overview:`The ai-triage namespace on a cluster with CPU and GPU nodes.`,diagram:`
  client ──> Ingress / gateway (auth, TLS) ──> Service triage-api :80
                                                 │ load-balances ready pods only
           ┌─────────────── CPU nodes ───────────┴────────────────────────┐
           │ Deployment triage-api (HPA 2-6 replicas, PDB minAvailable 1) │
           │  pod: uid 10001, read-only fs, 250m/128Mi req, 1/512Mi limit │
           │       ConfigMap -> env;  Secret llm-keys -> /etc/llm-keys    │
           └───────────────────────────┬──────────────────────────────────┘
                                       │ http://ollama:11434 (Service DNS)
           ┌──────── GPU node (taint nvidia.com/gpu) ─┴───────────────────┐
           │ Deployment ollama (1 replica, Recreate)                      │
           │  limits nvidia.com/gpu: 1, startupProbe up to 10 min         │
           │  PVC ollama-models 20Gi -> /root/.ollama                     │
           │  NVIDIA device plugin advertises the GPU to the scheduler    │
           └──────────────────────────────────────────────────────────────┘`,steps:[`You apply manifests; the API server stores the desired state.`,`The scheduler places each pod on a node with enough requested CPU, memory and GPUs, respecting taints and node selectors.`,`The kubelet starts the containers, mounts ConfigMaps, Secrets and volumes, and runs the probes.`,`Services route traffic only to ready pods; the HPA adjusts the API replica count from CPU metrics.`,`Rollouts replace pods gradually, and the PDB keeps at least one API pod running during node maintenance.`]},terminology:[{term:`Deployment`,definition:`A controller that keeps a set of identical pods running and performs rolling updates and rollbacks.`},{term:`Service`,definition:`A stable name and virtual IP that load-balances to ready pods selected by labels.`},{term:`Requests and limits`,definition:`Resources reserved for scheduling (requests) and enforced maximums at run time (limits).`},{term:`Readiness probe`,definition:`A check that decides whether a pod receives traffic.`},{term:`Device plugin`,definition:`A node component that advertises hardware such as GPUs (nvidia.com/gpu) to the scheduler.`},{term:`Taint and toleration`,definition:`A taint repels pods from a node unless they declare a matching toleration; used to reserve GPU nodes.`},{term:`Kustomize`,definition:`A tool built into kubectl that combines and customises YAML manifests without templates.`}],realWorldExamples:[`LLM gateways and RAG APIs on CPU node pools, with model servers on separate GPU node pools.`,`vLLM or Triton deployments with startup probes that allow several minutes for model loading.`,`GPU node pools that autoscale from zero for batch inference jobs and shrink when idle.`,`Admission policies (Kyverno, OPA Gatekeeper) that reject unpinned images or containers running as root.`],cppBridge:`Kubernetes manages processes, and its ideas resemble systems you know from C++:

- **Declarative reconciliation is a control loop.** Each controller runs "observe, compare with the desired state, act" continuously, like a fixed-rate loop in embedded or robotics code that drives an actuator towards a set point.
- **Requests and limits are a resource budget.** Requests are like reserving capacity in a pool; limits are hard caps enforced by the kernel. A C++ service that grows its heap past the limit is OOM-killed, so size memory from measurements, including allocator fragmentation.
- **Probes are health contracts.** A C++ server should expose a cheap health endpoint that does not take the same locks as the request path, otherwise one stuck request can fail the liveness probe and cause a restart loop.
- **Graceful shutdown.** Kubernetes sends SIGTERM and waits (30 s by default) before SIGKILL. A C++ server should catch SIGTERM, stop accepting new work, finish in-flight requests and exit, just as uvicorn does when it is PID 1 (Day 32).
- **The device plugin** is a small gRPC service (written in Go for NVIDIA) that talks to the kubelet. It is the cluster version of enumerating devices with the CUDA driver API.`,implementation:"Prepare and check the manifests (no cluster needed):\n\n1. Create `k8s/triage-api.yaml`, `k8s/ollama.yaml` and `k8s/kustomization.yaml` as shown below.\n2. Render them: `kubectl kustomize k8s > rendered.yaml` and read the output.\n3. Run the policy check: `kubectl kustomize k8s | python check_manifests.py`. Then make a bad manifest with `kubectl create deployment llm-demo --image=vllm/vllm-openai:latest --dry-run=client -o yaml` and check it too.\n\nDeploy them when you have a cluster (kind, minikube, Docker Desktop's Kubernetes or a cloud cluster):\n\n4. `kubectl create namespace ai-triage`, then create the secret from a file: `kubectl -n ai-triage create secret generic llm-keys --from-file=anthropic_api_key=secrets/anthropic_api_key.txt`.\n5. Make the image available to the cluster (for kind: `kind load docker-image triage-api:1.0`), then `kubectl apply -k k8s`.\n6. Watch it: `kubectl -n ai-triage get pods -w`, `kubectl -n ai-triage describe pod <name>` for events, and `kubectl -n ai-triage port-forward svc/triage-api 8080:80` to test `/health`.\n7. Without a GPU node, the ollama pod stays **Pending** with a FailedScheduling event, because no node offers `nvidia.com/gpu`. Point `OLLAMA_URL` at a model server outside the cluster instead.",codeExamples:[{id:`triage-k8s`,title:`k8s/triage-api.yaml — the stateless API`,language:`yaml`,code:`apiVersion: v1
kind: ConfigMap
metadata:
  name: triage-config
data:
  LLM_PROVIDER: ollama
  LLM_MODEL: llama3.2
  OLLAMA_URL: http://ollama:11434        # the model server's Service name inside the cluster
  ANTHROPIC_API_KEY_FILE: /etc/llm-keys/anthropic_api_key   # read by secret() in app/main.py
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: triage-api
spec:
  replicas: 2
  selector:
    matchLabels: {app: triage-api}
  strategy:
    rollingUpdate: {maxUnavailable: 0, maxSurge: 1}   # never drop below 2 ready pods during a rollout
  template:
    metadata:
      labels: {app: triage-api}
    spec:
      automountServiceAccountToken: false               # the app never calls the Kubernetes API
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        seccompProfile: {type: RuntimeDefault}
      containers:
        - name: api
          image: triage-api:1.0          # Day 32 image; in production a registry path set by CI, never :latest
          imagePullPolicy: IfNotPresent
          ports: [{containerPort: 8000}]
          envFrom: [{configMapRef: {name: triage-config}}]
          resources:
            requests: {cpu: 250m, memory: 128Mi}           # what the scheduler reserves
            limits: {cpu: "1", memory: 512Mi}              # hard cap (OOM kill above it)
          readinessProbe:                                  # receive traffic only when ready
            httpGet: {path: /health, port: 8000}
            periodSeconds: 10
          livenessProbe:                                   # restart if it stops answering
            httpGet: {path: /health, port: 8000}
            periodSeconds: 20
            failureThreshold: 3
          securityContext:
            readOnlyRootFilesystem: true
            allowPrivilegeEscalation: false
            capabilities: {drop: [ALL]}
          volumeMounts:
            - {name: tmp, mountPath: /tmp}
            - {name: llm-keys, mountPath: /etc/llm-keys, readOnly: true}
      volumes:
        - name: tmp
          emptyDir: {medium: Memory, sizeLimit: 64Mi}
        - name: llm-keys
          secret:
            secretName: llm-keys                          # created out of band, never committed
            items: [{key: anthropic_api_key, path: anthropic_api_key}]
---
apiVersion: v1
kind: Service
metadata:
  name: triage-api
spec:
  selector: {app: triage-api}
  ports: [{port: 80, targetPort: 8000}]
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: triage-api
spec:
  scaleTargetRef: {apiVersion: apps/v1, kind: Deployment, name: triage-api}
  minReplicas: 2
  maxReplicas: 6
  metrics:
    - type: Resource
      resource: {name: cpu, target: {type: Utilization, averageUtilization: 70}}
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: triage-api
spec:
  minAvailable: 1
  selector:
    matchLabels: {app: triage-api}`,walkthrough:[{lines:`1-9`,text:`Non-secret configuration, including the in-cluster address of the model server and the path where the key file will appear.`},{lines:`15-20`,text:`Two replicas, and rolling updates that add a new pod before removing an old one, so capacity never drops.`},{lines:`24-29`,text:`No service-account token (the app never calls the Kubernetes API), a non-root user matching the Day 32 image, and the default seccomp profile.`},{lines:`31-38`,text:`A pinned image, configuration from the ConfigMap, and requests and limits sized from the Day 32 measurement (about 41 MiB at idle).`},{lines:`39-45`,text:`Readiness and liveness probes on /health, which does not call the model, so a slow model cannot cause restarts.`},{lines:`46-59`,text:`Read-only root filesystem, no privilege escalation, all Linux capabilities dropped, an in-memory /tmp, and the Secret mounted as a file.`},{lines:`61-88`,text:`A Service for stable access, an HPA scaling between 2 and 6 replicas at 70% CPU, and a PDB that keeps at least one pod during node maintenance.`}],runNote:'Real run (kubectl v1.36.1, no cluster): `kubectl kustomize k8s` rendered 8 objects (ConfigMap, 2 Deployments, HPA, PVC, PDB, 2 Services), all in namespace ai-triage. Not deployed. The pod\'s secret setup was simulated with the Day 32 image: `docker run --read-only --user 10001 --cap-drop ALL -e ANTHROPIC_API_KEY_FILE=/etc/llm-keys/anthropic_api_key -v .../anthropic_api_key.txt:/etc/llm-keys/anthropic_api_key:ro triage-api:1.0` → /health {"claude_key_configured": true}. Mounting the directory instead, so the file was named anthropic_api_key.txt, gave false.'},{id:`ollama-k8s`,title:`k8s/ollama.yaml — a GPU model server with persistent weights`,language:`yaml`,code:`apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ollama-models
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests: {storage: 20Gi}             # model weights survive pod restarts
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ollama
spec:
  replicas: 1
  strategy: {type: Recreate}              # one GPU and one RWO volume: stop the old pod first
  selector:
    matchLabels: {app: ollama}
  template:
    metadata:
      labels: {app: ollama}
    spec:
      nodeSelector:
        nvidia.com/gpu.present: "true"    # label added by NVIDIA's GPU feature discovery
      tolerations:
        - {key: nvidia.com/gpu, operator: Exists, effect: NoSchedule}
      containers:
        - name: ollama
          image: ollama/ollama:0.40.22
          ports: [{containerPort: 11434}]
          env:
            - {name: OLLAMA_NUM_PARALLEL, value: "4"}
            - {name: OLLAMA_CONTEXT_LENGTH, value: "2048"}
            - {name: OLLAMA_KEEP_ALIVE, value: "24h"}     # keep the model loaded between requests
          resources:
            requests: {cpu: "2", memory: 6Gi}
            limits: {memory: 12Gi, nvidia.com/gpu: 1}     # GPUs are requested in whole units
          startupProbe:                                   # model pulls and loads can take minutes
            httpGet: {path: /, port: 11434}
            periodSeconds: 10
            failureThreshold: 60
          readinessProbe:
            httpGet: {path: /, port: 11434}
            periodSeconds: 10
          volumeMounts:
            - {name: models, mountPath: /root/.ollama}
      volumes:
        - name: models
          persistentVolumeClaim: {claimName: ollama-models}
---
apiVersion: v1
kind: Service
metadata:
  name: ollama
spec:
  selector: {app: ollama}
  ports: [{port: 11434, targetPort: 11434}]`,walkthrough:[{lines:`1-8`,text:`A 20 Gi volume claim so downloaded models survive pod restarts and rescheduling.`},{lines:`15-16`,text:`One replica with the Recreate strategy: the old pod releases the GPU and the ReadWriteOnce volume before the new one starts.`},{lines:`23-26`,text:`Run only on GPU nodes (a label from NVIDIA's feature discovery) and tolerate the GPU taint.`},{lines:`28-34`,text:`A pinned image and the serving settings measured on Day 34: 4 parallel sequences with a modest context, and a long keep-alive so the model stays loaded.`},{lines:`35-37`,text:`Memory sized for the runtime, and one whole GPU requested through the device plugin's resource name.`},{lines:`38-44`,text:`A startup probe allows up to 10 minutes (60 × 10 s) for start-up before readiness and liveness checks apply.`},{lines:`45-57`,text:`Mount the volume where Ollama stores models, and expose the server inside the cluster as http://ollama:11434.`}],runNote:`Rendered by kustomize and checked by the policy script; not deployed (no cluster, and the laptop's GPU is not available to Kubernetes). The image tag ollama/ollama:0.40.22 was confirmed on Docker Hub on 2026-12-13. In a cluster without GPU nodes this pod would stay Pending, because no node advertises nvidia.com/gpu.`},{id:`policy-check`,title:`check_manifests.py — policy checks before deployment`,language:`python`,code:`"""Policy checks for AI workloads on Kubernetes, run before anything reaches a cluster (in CI).
Usage: kubectl kustomize k8s | python check_manifests.py"""
import re
import sys

import yaml

SECRET_NAME = re.compile(r"(KEY|TOKEN|SECRET|PASSWORD)", re.I)
ROOT_ALLOWED = {"ollama"}            # documented exception: the official image writes to /root/.ollama


def check(doc):
    kind, name = doc["kind"], doc["metadata"]["name"]
    if kind not in ("Deployment", "StatefulSet", "Job"):
        return []
    pod = doc["spec"]["template"]["spec"]
    problems = []
    for c in pod["containers"]:
        where = f"{kind}/{name} container {c['name']}"
        image = c["image"]
        if ":" not in image.rsplit("/", 1)[-1] or image.endswith(":latest"):
            problems.append(f"{where}: image '{image}' is not pinned to a version")
        res = c.get("resources", {})
        if "memory" not in res.get("requests", {}) or "memory" not in res.get("limits", {}):
            problems.append(f"{where}: needs memory requests and limits")
        if "readinessProbe" not in c:
            problems.append(f"{where}: no readinessProbe, so traffic may reach it before it is ready")
        for env in c.get("env", []):
            if SECRET_NAME.search(env["name"]) and "value" in env:
                problems.append(f"{where}: {env['name']} has a literal value; use a Secret")
        gpus = res.get("limits", {}).get("nvidia.com/gpu")
        if gpus and not pod.get("tolerations"):
            problems.append(f"{where}: requests GPUs but tolerates no GPU taint")
    non_root = pod.get("securityContext", {}).get("runAsNonRoot")
    if not non_root and name not in ROOT_ALLOWED:
        problems.append(f"{kind}/{name}: runAsNonRoot is not set")
    return problems


docs = [d for d in yaml.safe_load_all(sys.stdin) if d]
problems = [p for d in docs for p in check(d)]
print(f"checked {len(docs)} objects: {', '.join(sorted({d['kind'] for d in docs}))}")
for p in problems:
    print("FAIL", p)
print("all policies passed" if not problems else f"{len(problems)} problem(s)")
sys.exit(1 if problems else 0)`,walkthrough:[{lines:`8-9`,text:`Environment variable names that look like secrets, and an explicit, documented exception list for images that must run as root.`},{lines:`12-17`,text:`Only workload objects (Deployments, StatefulSets, Jobs) have pod templates to check.`},{lines:`18-33`,text:`Per container: a pinned image tag, memory requests and limits, a readiness probe, no literal secret values, and a GPU taint toleration when GPUs are requested.`},{lines:`34-36`,text:`The pod must declare runAsNonRoot unless it is on the exception list.`},{lines:`40-46`,text:`Read multi-document YAML from stdin, print every problem, and exit non-zero so a CI job fails.`}],runNote:'Real runs: `kubectl kustomize k8s | python check_manifests.py` → "checked 8 objects: ConfigMap, Deployment, HorizontalPodAutoscaler, PersistentVolumeClaim, PodDisruptionBudget, Service / all policies passed" (exit 0). A Deployment made with `kubectl create deployment llm-demo --image=vllm/vllm-openai:latest --dry-run=client` plus `kubectl set env --local ... HF_TOKEN=...` → 5 problems: unpinned image, no memory requests/limits, no readinessProbe, literal HF_TOKEN, runAsNonRoot not set (exit 1).'}],exercises:[{title:`Read the rendered output`,level:`beginner`,task:"Run `kubectl kustomize k8s` and find what kustomize added to every object compared with the source files.",solution:"It added `namespace: ai-triage` and the label `part-of: ai-triage` to the metadata of all 8 objects. With the `labels` field, selectors and pod templates are left unchanged unless you set includeSelectors or includeTemplates. That is deliberate: a Deployment's selector cannot be changed after creation. Kustomize applies such cross-cutting changes without editing each file."},{title:`Extend the policy`,level:`intermediate`,task:`Add rules to check_manifests.py: every container must set readOnlyRootFilesystem, and every Deployment with more than one replica must have a PodDisruptionBudget.`,solution:'Check `c.get("securityContext", {}).get("readOnlyRootFilesystem")`, with the documented exception for ollama. For PDBs, collect PDB selectors first and match them against each Deployment\'s pod labels. In real clusters, admission controllers such as Kyverno or Gatekeeper enforce the same rules at apply time.'},{title:`Deploy on a local cluster`,level:`intermediate`,task:`If you can install kind or enable Docker Desktop's Kubernetes, deploy the triage API with OLLAMA_URL pointing at your host's Ollama, and observe the ollama pod stay Pending.`,solution:"On Docker Desktop, host.docker.internal usually resolves from pods as well; on other clusters use the host's network address. `kubectl describe pod` for ollama shows a FailedScheduling event mentioning insufficient nvidia.com/gpu. Delete or scale that Deployment to 0 and the API still serves through the external model server."},{title:`Scale the model server properly`,level:`advanced`,task:`CPU-based autoscaling suits the API but not the model server. Design autoscaling for vLLM replicas using its metrics from Day 34.`,solution:`Expose vllm:num_requests_waiting and vllm:kv_cache_usage_perc to the autoscaler (Prometheus Adapter for the HPA, or KEDA) and scale on sustained queueing, with a long stabilisation window because each new replica needs a GPU and minutes to load. Use the cluster autoscaler for GPU nodes, and consider a minimum of one warm replica to avoid cold starts.`}],commonMistakes:[`No readiness probe on a model server, so traffic arrives before the model has loaded.`,`A liveness probe that calls the model, so a slow backend makes every pod restart.`,`Requesting GPUs without tolerations or node selectors, or letting ordinary pods occupy GPU nodes.`,`Treating Kubernetes Secrets as encrypted and committing them to Git.`,`Rolling updates on a single-GPU model server that cannot run two copies at once.`,`Using :latest tags, so different nodes run different versions.`,`Omitting requests, so the scheduler overpacks nodes and pods are evicted under memory pressure.`],industryUseCases:[`Platform teams offering "model as a service" on shared GPU clusters.`,`KServe, the vLLM production stack and NVIDIA NIM as Kubernetes-native model serving layers.`,`Batch embedding and evaluation jobs scheduled as Kubernetes Jobs on GPU node pools.`,`GitOps (Argo CD, Flux) deploying reviewed manifests to many clusters.`],interviewQuestions:[{question:`How do you make sure a model server receives traffic only after the model is loaded?`,answer:`Give it a startup probe with enough time for downloading and loading weights, and a readiness probe that passes only when the server can answer. The Service routes only to ready pods. Keep the liveness probe cheap so a long load or a slow request does not trigger restarts.`},{question:`How are GPUs scheduled in Kubernetes?`,answer:`The NVIDIA device plugin advertises nvidia.com/gpu on each GPU node; pods request whole GPUs in their limits, and the scheduler places them only where enough are free. GPU nodes are usually tainted so only tolerating pods land there. Sharing a GPU needs time-slicing or MIG.`},{question:`Is a Kubernetes Secret safe to commit to Git?`,answer:`No. Its data is only base64-encoded. Use RBAC to limit reads, enable encryption at rest, prefer an external secret manager or sealed or encrypted secrets, and mount secrets as files.`},{question:`Why use the Recreate strategy for a single-GPU model server?`,answer:`A rolling update would start the new pod before stopping the old one, but the new pod cannot get the only GPU or attach the ReadWriteOnce volume, so it stays Pending. Recreate stops the old pod first and accepts a short outage. With several replicas or spare GPUs, rolling updates work.`}],checkpoint:[`Can you list the Kubernetes objects an AI application needs and explain each one?`,`Can you write probes, requests and limits suited to an API and to a model server?`,`Can you explain GPU scheduling with device plugins, taints and tolerations?`,`Can you check manifests automatically before they reach a cluster?`],summary:[`Kubernetes keeps declared state running: Deployments, Services, ConfigMaps, Secrets, volumes, HPAs and PDBs.`,`APIs scale horizontally and roll out gradually; model servers need GPUs, long start-up and persistent weights.`,`Readiness decides traffic, liveness decides restarts, and startup protects slow loaders.`,`Secrets are only base64-encoded: protect them with RBAC, encryption and secret managers.`,`Render and policy-check manifests in CI. Here, 8 objects passed and a bad Deployment failed with 5 problems.`],resources:[{title:`Kubernetes — Deployments`,url:`https://kubernetes.io/docs/concepts/workloads/controllers/deployment/`},{title:`Kubernetes — Liveness, readiness and startup probes`,url:`https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/`},{title:`Kubernetes — Schedule GPUs`,url:`https://kubernetes.io/docs/tasks/manage-gpus/scheduling-gpus/`},{title:`Kubernetes — Horizontal Pod Autoscaling`,url:`https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/`},{title:`Kubernetes — Secrets`,url:`https://kubernetes.io/docs/concepts/configuration/secret/`},{title:`Kubernetes — Pod Security Standards`,url:`https://kubernetes.io/docs/concepts/security/pod-security-standards/`},{title:`kind — Quick start (local clusters in Docker)`,url:`https://kind.sigs.k8s.io/docs/user/quick-start/`}],versionNotes:["Checked with kubectl v1.36.1 (Kustomize v5.8.1) from Docker Desktop 29.9.3, without a cluster. Manifests use apps/v1, autoscaling/v2 and policy/v1. GPU labels and taints depend on how your cluster installs NVIDIA's device plugin or GPU Operator; check your nodes with `kubectl describe node`."]};export{e as default};