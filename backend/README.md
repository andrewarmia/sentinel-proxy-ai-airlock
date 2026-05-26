# SentinelProxy Backend

## Setup

1. Install dependencies:
```bash
pip install -r requirements.txt
```

2. Download spaCy language model (required for Presidio):
```bash
python3 -m spacy download en_core_web_sm
```

3. (Optional) Start Redis:
```bash
redis-server
```
If Redis is not available, the app will use in-memory storage (not persistent).

4. Run the server:
```bash
python3 main.py
```

Or with uvicorn:
```bash
uvicorn main:app --reload --port 8000
```

The API will be available at `http://localhost:8000`

## API Endpoints

- `POST /chat` - Main airlock endpoint
- `GET /audit` - Get audit logs
- `GET /stats` - Get aggregated statistics

