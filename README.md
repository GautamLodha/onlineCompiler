# 🧠 Online Compiler

A web-based online code compiler and executor supporting **C++, Java, Python, and JavaScript**, with sandboxed, isolated code execution powered by Docker containers.

---

## 🎥 Demo Video

> _[Video will be added here]_

`https://github.com/user-attachments/assets/b96de7d2-316a-4d5b-b023-42e543f1b187`

---

## 📌 Overview

This project lets users write and run code in the browser across 4 languages. Submissions are queued and processed asynchronously, and each execution happens inside a fresh, isolated, resource-limited Docker container — not directly on the host machine — to safely handle untrusted user code.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U[👤 User] -->|Writes code, hits Run| FE[Frontend<br/>React UI]
    FE -->|POST /run| BE[Backend API<br/>Bun + Express]
    BE -->|Enqueues job| Q[(Redis Queue<br/>BullMQ)]
    Q -->|Job picked up| W[Worker Process<br/>Bun]
    W -->|Writes code to<br/>temp job folder| FS[(Host Filesystem<br/>worker/code/&lt;jobId&gt;)]
    W -->|Spawns container<br/>via Dockerode| DC[🐳 Docker Container<br/>Isolated Sandbox]
    FS -->|Bind mount| DC
    DC -->|Compiles + Executes| RES[stdout / stderr / exit code]
    RES -->|Result returned| W
    W -->|Job result stored| Q
    Q -->|Result fetched| BE
    BE -->|Response| FE
    FE -->|Displays output| U

    style DC fill:#1a73e8,color:#fff
    style Q fill:#dc382d,color:#fff
    style W fill:#f7df1e,color:#000
```

**Flow summary:**
1. User writes code in the browser and selects a language
2. Frontend sends the code + language + input to the backend API
3. Backend pushes a job onto a **Redis-backed BullMQ queue** (ensures serialized, one-at-a-time processing — no race conditions between concurrent submissions)
4. Worker picks up the job, writes the source code to a per-job temp directory
5. Worker spins up an **isolated Docker container**, bind-mounting only that job's folder in
6. Code is compiled (if needed) and executed **inside the container**, completely isolated from the host
7. stdout / stderr / exit code / timeout status is captured and returned
8. Container is destroyed immediately after execution
9. Result flows back through the queue → backend → frontend → displayed to the user

---

## ⚙️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React (code editor UI) |
| Backend API | Bun runtime + Express.js |
| Queue | Redis + BullMQ |
| Worker | Bun runtime |
| Sandboxing | Docker + Dockerode |
| Languages Supported | C++ (g++), Java (JDK 17), Python 3, JavaScript (Node.js) |

---

## 📁 Project Structure

```
onlineCompiler/
├── backend/          # Bun + Express API — receives code, enqueues job via BullMQ
│   ├── index.ts
│   ├── queue.ts
│   └── package.json
│
├── frontend/         # Code editor UI
│
└── worker/           # Job consumer — executes code inside Docker containers
    ├── code/         # Per-job temp folders (auto-created, cleaned up after run)
    ├── docker/
    │   └── runner.Dockerfile   # Image with g++, python3, JDK 17, Node.js
    ├── dockerRunner.ts         # Dockerode wrapper — creates/runs/removes containers
    ├── index.ts                # BullMQ worker — dispatches by language
    └── package.json
```

---

## 🔒 Sandboxing & Security Measures

Every code submission runs inside a **fresh, disposable Docker container** with the following hardening applied:

| Control | Setting | Purpose |
|---|---|---|
| Non-root execution | `User: 1000:1000` | Prevents privilege escalation inside container |
| Memory limit | `256MB` | Prevents memory-bomb submissions |
| CPU limit | `0.5 core` | Prevents CPU-hogging / busy-loop abuse |
| Process limit | `PidsLimit: 64` | Prevents fork bombs |
| Network access | `NetworkMode: none` | Blocks reverse shells, data exfiltration, external calls |
| Root filesystem | `ReadonlyRootfs: true` | Only the mounted job folder + tmpfs are writable |
| Linux capabilities | `CapDrop: ALL` | Removes all elevated kernel capabilities |
| Privilege escalation | `no-new-privileges` | Blocks setuid-based privilege escalation |
| Execution timeout | `5 seconds` (configurable) | Kills infinite loops / hung processes |
| Container lifecycle | Created fresh per job, force-removed after | No state leaks between submissions |

**Queue-level protection:** BullMQ processes jobs with `concurrency: 1`, ensuring executions are serialized rather than racing for host resources.

---

## 🧩 Supported Languages & Execution Flow

| Language | Compile Step | Run Command |
|---|---|---|
| C++ | `g++ main.cpp -o main -O2` | `./main` |
| Java | `javac Main.java` | `java Main` |
| Python | — (interpreted) | `python3 main.py` |
| JavaScript | — (interpreted) | `node main.js` |

Standard input (stdin) is supported for all languages via file redirection (`< input.txt`) inside the container.

**Error handling covers:**
- ✅ Successful execution → stdout returned
- ❌ Compile errors (C++/Java) → compiler stderr returned separately
- ❌ Runtime errors → non-zero exit code + stderr returned
- ⏱️ Timeouts → long-running/infinite-loop code is forcibly killed after the time limit

---

## 🚀 Running Locally

**Prerequisites:** Docker Desktop, Redis, Bun

```bash
# 1. Build the sandbox image
cd worker
docker build -t code-runner:latest -f docker/runner.Dockerfile .

# 2. Start Redis
docker run -d -p 6379:6379 redis

# 3. Start the backend
cd backend
bun install
bun run index.ts

# 4. Start the worker
cd worker
bun install
bun run index.ts

# 5. Start the frontend
cd frontend
bun install
bun run dev
```

Open the frontend in your browser, write code, select a language, and hit Run.

---

## ☁️ On Deployment

This project spawns **sibling Docker containers** per submission (Docker-in-Docker style access), which requires a host that exposes a real Docker daemon to the running app. Most free hosting platforms (Render, Railway, Vercel, and standard Fly.io VMs) intentionally **don't** expose this, as a security boundary on their end.

Deploying this to production would require either:
- A VPS/VM with genuine Docker access (e.g. a self-managed Linux server), or
- Swapping the sandbox layer for gVisor/Firecracker microVMs — the approach used by real-world online judges like Judge0

Given this constraint, the project is demonstrated via the **video above**, showing full end-to-end execution across all 4 supported languages — including successful runs, compile errors, runtime errors, and timeout handling — running locally with the exact architecture described here.

---

## 🛠️ Possible Future Improvements

- Rate limiting per user/IP at the API layer
- Output size capping to prevent log-flooding attacks
- Disk quota enforcement on per-job mounted folders
- Warm container pooling to reduce cold-start latency
- Migrating sandbox layer to gVisor/Firecracker for production-grade isolation
