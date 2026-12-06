# EVO Research

EVO is an Electron research chat client with streaming answers, ArXiv and web search, short-term conversation memory, OpenAI/Gemini model selection, and rendered Markdown. Speech input and output are not included. Users provide their own model API key; it is held in the current window and sent only with chat requests.

## Run locally

1. Install Python 3.11+ and Node.js 22.12+.
2. Create and activate a project virtual environment, then install dependencies:

   ```bash
   python -m venv .venv
   # Linux/macOS: source .venv/bin/activate
   # Windows PowerShell: .venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

3. Start the bundled SearXNG service using the steps below.
4. Start the desktop app:

   ```bash
   cd desktop
   npm install
   npm start
   ```

5. Choose OpenAI or Gemini in the sidebar, choose a model, and paste an API key from that provider.

## Start SearXNG

Docker must be installed and running. From the project root, create SearXNG's environment file and replace its sample secret with a generated one:

```bash
cd searxng-docker
cp .env.example .env
SECRET_KEY=$(python3 -c "import secrets; print(secrets.token_bytes(32).hex())")
sed -i.bak "s/SEARXNG_SECRET=.*/SEARXNG_SECRET=\"$SECRET_KEY\"/" .env
```

On Windows PowerShell, generate and set the secret this way after `cd searxng-docker` and copying `.env.example` to `.env`:

```powershell
$key = python -c "import secrets; print(secrets.token_bytes(32).hex())"
$content = Get-Content .env
$content = $content -replace 'SEARXNG_SECRET=.*', "SEARXNG_SECRET=$key"
Set-Content .env $content
```

Start the containers and check that SearXNG responds:

```bash
docker compose up -d
curl -f http://localhost:8080/healthz
```

SearXNG is available at <http://localhost:8080>. EVO defaults to this address; set `SEARXNG_URL` in the project `.env` if you use a different endpoint. To stop the service, run this from `searxng-docker`:

```bash
docker compose down
```

## Make it available to other people

### Simplest distribution: desktop installers

Build installers for each target operating system with Electron Forge or electron-builder, and distribute them from your release page. Users install Python dependencies and run a local API alongside the client, or point the client at a hosted API using `RESEARCH_API_URL`. For a nontechnical audience, package the Python service with the desktop installer and test the bundle on clean machines before release.

### Hosted API for a shared deployment

The current interface is an Electron desktop app, not a browser website. To share the backend:

1. Push the project to a private or public Git repository.
2. Provision a Linux host/container with Python 3.11+, persistent storage if you want memory persistence, and an accessible SearXNG service.
3. Set `API_HOST=0.0.0.0`, `API_PORT=8000`, and `SEARXNG_URL` in the host environment. Install `requirements.txt` and run `uvicorn src.api:app --host 0.0.0.0 --port 8000` behind a TLS reverse proxy such as Caddy or Nginx.
4. Put authentication, request limits, and abuse protection at the reverse proxy or a gateway before exposing the API publicly. The chat endpoint accepts user supplied provider keys, so avoid logging request bodies or API keys. Use HTTPS.
5. Launch the desktop client with `RESEARCH_API_URL=https://your-api.example.com` set in its environment. The client skips starting a local backend when this setting is present.
6. Publish platform-specific Electron installers. Each user selects a provider and enters their own API key in the app.

For a browser-based public application, the renderer needs to be adapted into a web frontend, with proper CORS, user authentication, per-user rate limits, and a secure key storage design. Do not place a shared provider key in frontend code or a public repository.

## Configuration

- `SEARXNG_URL`: SearXNG endpoint (default `http://localhost:8080`).
- `RESEARCH_API_URL`: optional remote API URL for the desktop client. Omit it to start the local FastAPI service on `127.0.0.1:8765`.
- `API_HOST` and `API_PORT`: local API bind address and port.

The sidebar API key is held in window memory and is not saved between app restarts. Conversation session IDs are saved locally; the server currently stores the latest ten exchanges in process memory.
