# SentinelProxy — AI Airlock

A privacy-preserving **AI middleware** (“airlock”) that sits between users and large language models. Sensitive data — PII, API keys, passwords, connection strings — is **detected and redacted** before prompts leave your network, then **restored** in the response so the user experience stays seamless.

**Course:** Laws & Ethics · AAST  
**Author:** Andrew Armia Kamal

---

## Why this project?

Sending prompts to cloud LLMs can leak secrets. SentinelProxy applies **Microsoft Presidio** plus custom regex patterns (Stripe keys, OpenAI keys, AWS credentials, JWTs, etc.) with a configurable **Paranoia Slider** (Low / Medium / High). An audit dashboard tracks what was redacted.

---

## Features

- Automatic PII and secret detection (Presidio + custom patterns)
- Three paranoia levels with different pattern sets
- Session-based token mapping (Redis or in-memory fallback)
- **FastAPI** backend with Groq LLM integration
- **React + TypeScript + Tailwind** frontend (dark cyber-security theme)
- Real-time audit log of redactions
- Chat UI with transparent restore of placeholders

---

## Architecture

```
┌─────────────┐     ┌──────────────────┐     ┌─────────────┐
│  React UI   │────▶│  FastAPI backend │────▶│  Groq API   │
│  :5173      │     │  Presidio + map  │     │  (LLM)      │
└─────────────┘     └────────┬─────────┘     └─────────────┘
                             │
                      Redis (optional)
```

---

## Quick start

### Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python -m spacy download en_core_web_sm

# Create .env
echo GROQ_API_KEY=your_key_here > .env

python main.py
# API: http://localhost:8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
# UI: http://localhost:5173
```

### Optional: Redis

```bash
redis-server
```

If Redis is unavailable, the app uses in-memory storage (non-persistent).

---

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `GROQ_API_KEY` | Yes | Groq API key for LLM calls |

---

## Security

- **Never commit** `.env` or API keys.
- This repo ships with **no embedded secrets** — set `GROQ_API_KEY` locally.
- For production: HTTPS, auth, rate limiting, and Redis persistence.

See `TEST_GUIDE.md` for manual test scenarios.

---

## Tech stack

FastAPI · Presidio · Groq · Redis · SQLAlchemy · React · TypeScript · Vite · Tailwind CSS

---

## License

Academic coursework — AAST.
