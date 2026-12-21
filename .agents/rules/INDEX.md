# Module index

Read during Setup (AGENTS.md §2). Select every module whose "Load when" matches the
project's requirements; a project can and usually does need several. Modules add to the
global rules; they never relax §6 to §8.

| Module | Load when the project... |
|--------|--------------------------|
| `architecture.md` | has more than one deployable part, integrates external systems, needs a new system design, or the user asks for design docs or diagrams |
| `frontend-web.md` | has a browser UI: web app, site, dashboard, browser extension, embedded widget |
| `backend-api.md` | exposes or consumes an HTTP/RPC API, runs a server, worker or serverless function |
| `database.md` | stores data in a database or changes a schema |
| `data-engineering.md` | moves or transforms data on a schedule: ETL/ELT, pipelines, scraping, warehouses |
| `ml-data-science.md` | trains or evaluates models, runs experiments, does statistical analysis or notebooks |
| `llm-agents.md` | calls an LLM, builds an AI agent, RAG, MCP server or tool, or uses prompts in the product |
| `containers-docker.md` | has a Dockerfile, compose file or ships as a container image |
| `kubernetes.md` | deploys to Kubernetes, or has Helm charts or manifests |
| `infra-cicd.md` | has infrastructure as code, CI/CD pipelines, cloud resources or deploy scripts |
| `library-cli.md` | publishes a package, SDK or command-line tool for others to use |
| `mobile.md` | builds an iOS, Android or cross-platform mobile app |
| `desktop-apps.md` | builds a desktop app (Electron, Tauri, native Windows/macOS/Linux) |
| `embedded-firmware.md` | runs on a microcontroller or device: firmware, RTOS, drivers, IoT |
| `game-dev.md` | builds a game or real-time interactive simulation (Unity, Unreal, Godot, custom engine) |
| `static-sites.md` | builds a static site, blog, landing page or documentation site |
| `security-sensitive.md` | handles auth, payments, personal or health/financial data, multiple tenants, or a compliance regime |

## Examples
- SaaS web app: frontend-web, backend-api, database, security-sensitive, containers-docker
- AI agent for a website: llm-agents, frontend-web, backend-api
- Churn model: ml-data-science, data-engineering
- CLI tool: library-cli
- Microservices on a cluster: architecture, backend-api, database, containers-docker, kubernetes, infra-cicd

## When nothing matches
If part of the project fits no module (a browser extension's store rules, a smart
contract, a data-science dashboard, ...), the global rules still apply. Say so at Setup and
propose a new module for that part from `_TEMPLATE.md`, for the user to approve.

## Adding a module
Copy `_TEMPLATE.md` (it explains the format), add a row above, and put the new file in
the kit's `rules/` folder so every project gets it on the next install and refresh.
