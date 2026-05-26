"""
SentinelProxy - AI Airlock Backend
A privacy-preserving middleware that sanitizes sensitive data before sending to LLMs.
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Dict, Optional
import redis
import uuid
import json
import os
from datetime import datetime
from groq import Groq
from presidio_analyzer import AnalyzerEngine, RecognizerResult
from presidio_anonymizer import AnonymizerEngine as PresidioAnonymizer
from presidio_anonymizer.entities import OperatorConfig
from dotenv import load_dotenv
from sqlalchemy import create_engine, Column, String, Integer, DateTime, Text, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship

# Load environment variables
load_dotenv()

app = FastAPI(title="SentinelProxy API", version="1.0.0")

# Initialize Groq client
try:
    groq_api_key = os.environ.get("GROQ_API_KEY")
    if not groq_api_key:
        raise ValueError("GROQ_API_KEY not found in environment variables")
    groq_client = Groq(api_key=groq_api_key)
    print("✓ Groq client initialized successfully")
except Exception as e:
    print(f"⚠ Warning: Failed to initialize Groq client: {str(e)}")
    groq_client = None

# CORS middleware for frontend connection
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Redis connection (fallback to in-memory dict if Redis unavailable)
try:
    redis_client = redis.Redis(host='localhost', port=6379, db=0, decode_responses=True)
    redis_client.ping()
except:
    redis_client = None
    print("Warning: Redis not available, using in-memory storage (not persistent)")

# In-memory fallback storage
memory_store: Dict[str, Dict] = {}

# SQLite Database Setup
DATABASE_URL = "sqlite:///./chat_history.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


# Database Models
class DBSession(Base):
    __tablename__ = "sessions"
    
    id = Column(String, primary_key=True, index=True)
    title = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class DBMessage(Base):
    __tablename__ = "messages"
    
    id = Column(String, primary_key=True, index=True)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False, index=True)
    role = Column(String, nullable=False)  # "user" or "assistant"
    content_original = Column(Text, nullable=False)  # Original user prompt or rehydrated AI response
    content_sanitized = Column(Text, nullable=True)  # Sanitized version (for user messages)
    redacted_items = Column(Text, nullable=True)  # JSON string of redacted items
    created_at = Column(DateTime, default=datetime.utcnow)


# Create tables
Base.metadata.create_all(bind=engine)


# Database dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


class ChatRequest(BaseModel):
    prompt: str
    sensitivity_level: str = "medium"  # "low", "medium", "high" (default: medium)
    session_id: Optional[str] = None


class ChatResponse(BaseModel):
    response: str
    session_id: str
    redacted_items: List[Dict[str, str]]
    threats_prevented: int
    sanitized_prompt: Optional[str] = None


class AuditLogEntry(BaseModel):
    timestamp: str
    redacted_items: List[Dict[str, str]]
    threats_prevented: int
    sensitivity_level: str


class SentinelAnonymizer:
    """Custom anonymizer that handles different paranoia levels with enhanced developer-focused detection"""
    
    # Entity types for each sensitivity level
    ENTITY_MAP = {
        "low": ["CREDIT_CARD", "CRYPTO", "IP_ADDRESS"],  # Minimal protection - only financial and network
        "medium": ["CREDIT_CARD", "CRYPTO", "IP_ADDRESS", 
                   "EMAIL_ADDRESS", "PHONE_NUMBER", "URL"],  # + Contact info
        "high": ["CREDIT_CARD", "CRYPTO", "IP_ADDRESS",
                 "EMAIL_ADDRESS", "PHONE_NUMBER", "URL",
                 "PERSON", "LOCATION", "DATE_TIME"]  # + Personal identifiers
    }
    
    # Custom patterns for developer secrets (used in high paranoia, and medium for critical secrets)
    # Order matters - more specific patterns first, then general ones
    DEVELOPER_PATTERNS = [
        # Private Key Blocks (must come first - they're multi-line and very specific)
        (r"(?s)(-----BEGIN\s+(?:RSA|DSA|EC|OPENSSH|PRIVATE)\s+PRIVATE KEY-----.*?-----END\s+(?:RSA|DSA|EC|OPENSSH|PRIVATE)\s+PRIVATE KEY-----)", "PRIVATE_KEY_BLOCK"),
        (r"(?s)(-----BEGIN\s+PRIVATE KEY-----.*?-----END\s+PRIVATE KEY-----)", "PRIVATE_KEY_BLOCK"),
        
        # Database Connection Strings (must come before password patterns to capture full string)
        (r"(?i)(mongodb[+srv]?://[^\s\"'<>]+)", "MONGODB_CONNECTION"),
        (r"(?i)(postgresql://[^\s\"'<>]+)", "POSTGRES_CONNECTION"),
        (r"(?i)(postgres://[^\s\"'<>]+)", "POSTGRES_CONNECTION"),
        (r"(?i)(mysql://[^\s\"'<>]+)", "MYSQL_CONNECTION"),
        (r"(?i)(redis://[^\s\"'<>]+)", "REDIS_CONNECTION"),
        (r"(?i)(connection[_-]?string|conn[_-]?str)\s*[:=]\s*['\"]?([^\s\"']+)['\"]?", "CONNECTION_STRING"),
        
        # Stripe API Keys (specific patterns - very common in code)
        (r"\b(sk_live_[a-zA-Z0-9]{24,})\b", "STRIPE_SECRET_KEY"),
        (r"\b(sk_test_[a-zA-Z0-9]{24,})\b", "STRIPE_SECRET_KEY"),
        (r"\b(pk_live_[a-zA-Z0-9]{24,})\b", "STRIPE_PUBLIC_KEY"),
        (r"\b(pk_test_[a-zA-Z0-9]{24,})\b", "STRIPE_PUBLIC_KEY"),
        (r"(?i)(stripe[_-]?secret[_-]?key|stripe[_-]?api[_-]?key)\s*[:=]\s*['\"]?(sk_[a-zA-Z0-9]{24,})['\"]?", "STRIPE_SECRET_KEY"),
        (r"(?i)(stripe[_-]?key)\s*[:=]\s*['\"]?(sk_[a-zA-Z0-9]{24,})['\"]?", "STRIPE_SECRET_KEY"),
        
        # OpenAI API Keys (specific patterns first)
        (r"\b(sk-[a-zA-Z0-9]{20,})\b", "OPENAI_API_KEY"),
        (r"\b(sk-proj-[a-zA-Z0-9]{20,})\b", "OPENAI_API_KEY"),
        (r"(?i)(openai[_-]?api[_-]?key|openai_key)\s*[:=]\s*['\"]?(sk-[a-zA-Z0-9]{20,})['\"]?", "OPENAI_API_KEY"),
        
        # GitHub Tokens (specific patterns - handle variable lengths)
        (r"\b(ghp_[a-zA-Z0-9]{36,})\b", "GITHUB_TOKEN"),
        (r"\b(gho_[a-zA-Z0-9]{36,})\b", "GITHUB_TOKEN"),
        (r"\b(ghu_[a-zA-Z0-9]{36,})\b", "GITHUB_TOKEN"),
        (r"\b(ghr_[a-zA-Z0-9]{36,})\b", "GITHUB_TOKEN"),
        (r"(?i)(github[_-]?token)\s*[:=]\s*['\"]?([a-zA-Z0-9_\-]{20,})['\"]?", "GITHUB_TOKEN"),
        
        # AWS Keys (enhanced patterns)
        (r"\b(AKIA[0-9A-Z]{16})\b", "AWS_ACCESS_KEY"),
        (r"(?i)(aws[_-]?access[_-]?key[_-]?id)\s*[:=]\s*['\"]?(AKIA[0-9A-Z]{16})['\"]?", "AWS_ACCESS_KEY"),
        (r"(?i)(aws[_-]?access[_-]?key[_-]?id)\s*[:=]\s*['\"]?([A-Z0-9]{20})['\"]?", "AWS_ACCESS_KEY"),
        (r"(?i)(aws[_-]?secret[_-]?access[_-]?key)\s*[:=]\s*['\"]?([A-Za-z0-9/+=]{40})['\"]?", "AWS_SECRET_KEY"),
        (r"(?i)(aws[_-]?secret)\s*[:=]\s*['\"]?([A-Za-z0-9/+=]{40})['\"]?", "AWS_SECRET_KEY"),
        
        # Generic API Keys in code context (works with const, let, var, =, :, etc.)
        (r"(?i)(?:const|let|var|final|private|public|protected)\s+\w*[_-]?api[_-]?key\w*\s*[:=]\s*['\"]?([a-zA-Z0-9_\-]{20,})['\"]?", "API_KEY"),
        (r"(?i)(?:const|let|var|final|private|public|protected)\s+\w*[_-]?secret\w*\s*[:=]\s*['\"]?([a-zA-Z0-9_\-]{20,})['\"]?", "SECRET_KEY"),
        (r"(?i)(api[_-]?key|apikey|api_key)\s*[:=]\s*['\"]?([a-zA-Z0-9_\-]{20,})['\"]?", "API_KEY"),
        
        # Secret Keys
        (r"(?i)(secret[_-]?key|secretkey|secret_key)\s*[:=]\s*['\"]?([a-zA-Z0-9_\-]{20,})['\"]?", "SECRET_KEY"),
        (r"(?i)(private[_-]?key|privatekey)\s*[:=]\s*['\"]?([a-zA-Z0-9_\-+/=]{40,})['\"]?", "PRIVATE_KEY"),
        
        # Tokens
        (r"(?i)(bearer\s+[a-zA-Z0-9_\-.]{32,})", "AUTH_TOKEN"),
        (r"(?i)(token|auth[_-]?token|access[_-]?token)\s*[:=]\s*['\"]?([a-zA-Z0-9_\-]{32,})['\"]?", "AUTH_TOKEN"),
        (r"(?i)(jwt|json[_-]?web[_-]?token)\s*[:=]\s*['\"]?([a-zA-Z0-9_\-.]{50,})['\"]?", "JWT_TOKEN"),
        
        # Passwords (after connection strings to avoid partial matches)
        (r"(?i)(password|pwd|pass)\s*[:=]\s*['\"]?([^\s\"']{8,})['\"]?", "PASSWORD"),
        
        # Environment Variables that might contain secrets
        (r"(?i)(\$\{[A-Z_]+[_-]?(KEY|SECRET|TOKEN|PASSWORD|PWD|PASS)\})", "ENV_SECRET_VAR"),
        
        # Credit Card (improved pattern)
        (r"\b(4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13}|3[0-9]{13}|6(?:011|5[0-9]{2})[0-9]{12})\b", "CREDIT_CARD"),
        
        # SSH Keys (single line pattern for BEGIN)
        (r"(?i)(-----BEGIN\s+(RSA|DSA|EC|OPENSSH)\s+PRIVATE KEY-----)", "SSH_PRIVATE_KEY"),
        
        # URLs with tokens/secrets
        (r"(?i)(https?://[^\s\"']*[?&](?:token|key|secret|api[_-]?key|auth)=[^\s\"'&]+)", "URL_WITH_SECRET"),
        
        # IP Addresses in code (IPv4)
        (r"\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b", "IP_ADDRESS"),
    ]
    
    def __init__(self):
        self.analyzer = AnalyzerEngine()
        self.anonymizer = PresidioAnonymizer()
    
    def sanitize(self, text: str, sensitivity_level: str) -> tuple[str, List[str], Dict[str, str]]:
        """
        Sanitize text using Presidio - detect and replace sensitive entities.
        Returns: (sanitized_text, redacted_items_list, mapping_dict)
        """
        entities_to_detect = self.ENTITY_MAP.get(sensitivity_level.lower(), self.ENTITY_MAP["medium"])
        
        # For high and medium sensitivity, check for critical developer secrets using custom patterns
        # This must run BEFORE Presidio to prevent false positives (e.g., connection strings being detected as emails)
        # Medium level: Only critical secrets (API keys, tokens, private keys)
        # High level: All developer patterns
        import re
        developer_results = []
        
        # Critical patterns that should be detected even at medium level
        critical_patterns = [
            # Private keys
            (r"(?s)(-----BEGIN\s+(?:RSA|DSA|EC|OPENSSH|PRIVATE)\s+PRIVATE KEY-----.*?-----END\s+(?:RSA|DSA|EC|OPENSSH|PRIVATE)\s+PRIVATE KEY-----)", "PRIVATE_KEY_BLOCK"),
            (r"(?s)(-----BEGIN\s+PRIVATE KEY-----.*?-----END\s+PRIVATE KEY-----)", "PRIVATE_KEY_BLOCK"),
            # Stripe keys
            (r"\b(sk_live_[a-zA-Z0-9]{24,})\b", "STRIPE_SECRET_KEY"),
            (r"\b(sk_test_[a-zA-Z0-9]{24,})\b", "STRIPE_SECRET_KEY"),
            # OpenAI keys
            (r"\b(sk-[a-zA-Z0-9]{20,})\b", "OPENAI_API_KEY"),
            (r"\b(sk-proj-[a-zA-Z0-9]{20,})\b", "OPENAI_API_KEY"),
            # AWS keys
            (r"\b(AKIA[0-9A-Z]{16})\b", "AWS_ACCESS_KEY"),
            # GitHub tokens
            (r"\b(ghp_[a-zA-Z0-9]{36,})\b", "GITHUB_TOKEN"),
            # Generic API keys in code
            (r"(?i)(?:const|let|var)\s+\w*[_-]?api[_-]?key\w*\s*[:=]\s*['\"]?([a-zA-Z0-9_\-]{20,})['\"]?", "API_KEY"),
        ]
        
        patterns_to_use = self.DEVELOPER_PATTERNS if sensitivity_level.lower() == "high" else critical_patterns
        
        for pattern, entity_type in patterns_to_use:
                matches = re.finditer(pattern, text)
                for match in matches:
                    # For patterns with capture groups, use the full match or the captured group
                    match_start = match.start()
                    match_end = match.end()
                    
                    # If pattern has capture groups, prefer the captured group if it exists
                    if match.groups():
                        # Use the last non-empty group (usually the actual secret)
                        for i in range(len(match.groups()), 0, -1):
                            if match.group(i):
                                # Adjust start/end to the captured group
                                match_start = match.start(i)
                                match_end = match.end(i)
                                break
                    
                    # Check if this range overlaps with any existing developer result
                    overlap = False
                    for existing_result in developer_results:
                        if not (match_end <= existing_result.start or match_start >= existing_result.end):
                            overlap = True
                            break
                    
                    if not overlap:
                        developer_results.append(RecognizerResult(
                            entity_type=entity_type,
                            start=match_start,
                            end=match_end,
                            score=0.9
                        ))
        
        # Use Presidio to analyze the text
        results = self.analyzer.analyze(
            text=text,
            entities=entities_to_detect,
            language="en"
        )
        
        # For high and medium paranoia, merge developer results and filter out Presidio results that overlap
        if sensitivity_level.lower() in ["high", "medium"] and developer_results:
            # Remove Presidio results that overlap with developer-detected secrets
            filtered_results = []
            for presidio_result in results:
                overlap = False
                for dev_result in developer_results:
                    if not (presidio_result.end <= dev_result.start or presidio_result.start >= dev_result.end):
                        overlap = True
                        break
                if not overlap:
                    filtered_results.append(presidio_result)
            
            # Combine developer results with filtered Presidio results
            results = developer_results + filtered_results
        
        # Remove DATE_TIME false positives that look like credit cards (for all paranoia levels)
        import re
        # Credit card pattern: 4 groups of 4 digits, optionally with dashes/spaces
        credit_card_pattern = r'\b(?:\d{4}[-\s]?){3}\d{4}\b'
        credit_card_matches = list(re.finditer(credit_card_pattern, text))
        
        # Remove DATE_TIME results that match credit card pattern
        results = [r for r in results if not (
            r.entity_type == "DATE_TIME" and 
            any(cc_match.start() <= r.start and cc_match.end() >= r.end 
                for cc_match in credit_card_matches)
        )]
        
        # Add proper CREDIT_CARD results (for all paranoia levels that include CREDIT_CARD)
        if "CREDIT_CARD" in entities_to_detect:
            for cc_match in credit_card_matches:
                # Check if already covered by another result
                already_covered = any(
                    r.start <= cc_match.start() and r.end >= cc_match.end()
                    for r in results
                )
                if not already_covered:
                    # Verify it looks like a credit card (has dashes or spaces, or is 16 digits)
                    cc_text = cc_match.group().replace('-', '').replace(' ', '')
                    if len(cc_text) == 16 and cc_text.isdigit():
                        results.append(RecognizerResult(
                            entity_type="CREDIT_CARD",
                            start=cc_match.start(),
                            end=cc_match.end(),
                            score=0.95
                        ))
        
        if not results:
            return text, [], {}
        
        # Remove overlapping results - keep the one with higher score or longer match
        # This prevents corruption when multiple entities detect the same text (e.g., URL and EMAIL_ADDRESS)
        filtered_results = []
        for i, result1 in enumerate(results):
            is_overlapping = False
            for j, result2 in enumerate(results):
                if i != j:
                    # Check if results overlap
                    if not (result1.end <= result2.start or result1.start >= result2.end):
                        # They overlap - keep the one with higher score, or longer match if scores equal
                        if result2.score > result1.score or (
                            result2.score == result1.score and 
                            (result2.end - result2.start) > (result1.end - result1.start)
                        ):
                            is_overlapping = True
                            break
            if not is_overlapping:
                filtered_results.append(result1)
        
        results = filtered_results
        
        # Sort results by start position (reverse order for safe replacement)
        results = sorted(results, key=lambda x: x.start, reverse=True)
        
        # Build mapping and replace entities
        mapping: Dict[str, str] = {}
        redacted_items: List[str] = []
        sanitized_text = text
        entity_counter: Dict[str, int] = {}  # Track occurrences of each entity type
        
        for result in results:
            original_value = text[result.start:result.end]
            entity_type = result.entity_type
            
            # Track unique entity types for redacted_items list
            if entity_type not in redacted_items:
                redacted_items.append(entity_type)
            
            # Create unique placeholder for each occurrence: <EMAIL_ADDRESS_0>, <EMAIL_ADDRESS_1>, etc.
            if entity_type not in entity_counter:
                entity_counter[entity_type] = 0
            else:
                entity_counter[entity_type] += 1
            
            placeholder = f"<{entity_type}_{entity_counter[entity_type]}>"
            
            # Store mapping: placeholder -> original value
            mapping[placeholder] = original_value
            
            # Replace the entity with placeholder in the text
            # Processing backwards ensures indices remain valid
            sanitized_text = sanitized_text[:result.start] + placeholder + sanitized_text[result.end:]
        
        return sanitized_text, redacted_items, mapping
    
    def rehydrate(self, text: str, mapping: Dict[str, str]) -> str:
        """Re-insert original values back into text"""
        rehydrated_text = text
        for placeholder, original_value in mapping.items():
            rehydrated_text = rehydrated_text.replace(placeholder, original_value)
        return rehydrated_text


# Global anonymizer instance
anonymizer_engine = SentinelAnonymizer()

# Session storage for mappings (simple in-memory dict)
session_mappings: Dict[str, Dict[str, str]] = {}


def store_mapping(session_id: str, mapping: Dict[str, str], ttl: int = 3600):
    """Store mapping in Redis or memory"""
    data = json.dumps(mapping)
    if redis_client:
        redis_client.setex(f"mapping:{session_id}", ttl, data)
    else:
        memory_store[f"mapping:{session_id}"] = {
            "data": mapping,
            "expires_at": datetime.now().timestamp() + ttl
        }


def get_mapping(session_id: str) -> Optional[Dict[str, str]]:
    """Retrieve mapping from Redis or memory"""
    if redis_client:
        data = redis_client.get(f"mapping:{session_id}")
        if data:
            return json.loads(data)
    else:
        if session_id in memory_store:
            entry = memory_store[session_id]
            if datetime.now().timestamp() < entry["expires_at"]:
                return entry["data"]
            else:
                del memory_store[session_id]
    return None


def store_audit_log(entry: AuditLogEntry):
    """Store audit log entry"""
    log_key = f"audit:{datetime.now().isoformat()}"
    log_data = entry.dict()
    if redis_client:
        redis_client.lpush("audit_logs", json.dumps(log_data))
        redis_client.ltrim("audit_logs", 0, 99)  # Keep last 100 entries
    else:
        if "audit_logs" not in memory_store:
            memory_store["audit_logs"] = []
        memory_store["audit_logs"].insert(0, log_data)
        memory_store["audit_logs"] = memory_store["audit_logs"][:100]


def get_audit_logs(limit: int = 50) -> List[Dict]:
    """Retrieve audit logs"""
    if redis_client:
        logs = redis_client.lrange("audit_logs", 0, limit - 1)
        return [json.loads(log) for log in logs]
    else:
        return memory_store.get("audit_logs", [])[:limit]


def call_groq_ai(sanitized_prompt: str) -> str:
    """
    Call Groq AI API with the sanitized prompt.
    Returns the AI response.
    """
    if not groq_client:
        raise HTTPException(
            status_code=500,
            detail="Groq Cloud Authorization Failed. Please check your API key."
        )
    
    try:
        system_prompt = (
            "You are a helpful assistant. You will receive text with PII placeholders "
            "like <PERSON_1>, <EMAIL_ADDRESS_0>, etc. Treat them as real data and answer "
            "the user naturally. Do not mention that you see placeholders."
        )
        
        # SECURITY VERIFICATION: Log exactly what we're sending to Groq
        print(f"\n{'='*80}")
        print(f"[SECURITY VERIFICATION] What we're sending to Groq API:")
        print(f"{'='*80}")
        print(f"System Prompt: {system_prompt}")
        print(f"User Prompt (SANITIZED - this is what Groq sees):")
        print(f"  {sanitized_prompt}")
        print(f"{'='*80}")
        
        # Log the exact JSON payload being sent
        import json
        payload = {
            "model": "llama-3.1-8b-instant",
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": sanitized_prompt}
            ],
            "temperature": 0.7,
            "max_tokens": 1024
        }
        print(f"[SECURITY VERIFICATION] Full request payload (JSON):")
        print(json.dumps(payload, indent=2))
        print(f"{'='*80}\n")
        
        response = groq_client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=payload["messages"],
            temperature=0.7,
            max_tokens=1024
        )
        
        ai_raw_response = response.choices[0].message.content
        
        # Log what we received back (before rehydration)
        print(f"[SECURITY VERIFICATION] What we received from Groq (with placeholders):")
        print(f"  {ai_raw_response[:300]}...")
        print(f"{'='*80}\n")
        
        return ai_raw_response
    
    except Exception as e:
        import traceback
        error_trace = traceback.format_exc()
        error_msg = str(e).lower()
        print(f"\n{'='*60}")
        print(f"ERROR in call_groq_ai: {str(e)}")
        print(f"{'='*60}")
        print(error_trace)
        print(f"{'='*60}\n")
        
        if "api key" in error_msg or "authorization" in error_msg or "unauthorized" in error_msg:
            raise HTTPException(
                status_code=401,
                detail="Groq Cloud Authorization Failed. Please check your API key."
            )
        else:
            raise HTTPException(
                status_code=500,
                detail=f"Groq API error: {str(e)}"
            )


def generate_session_title(prompt: str) -> str:
    """
    Generate a session title from the first prompt using AI summary
    """
    # Sanitize the prompt first to avoid sending secrets to title generation
    try:
        sanitized_prompt, _, _ = anonymizer_engine.sanitize(prompt, "high")
    except:
        sanitized_prompt = prompt
    
    # Use Groq to generate a concise title (max 5 words, 50 chars)
    if groq_client:
        try:
            title_prompt = f"Create a very short title (max 5 words, max 50 characters) for this conversation starter: {sanitized_prompt[:200]}"
            response = groq_client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=[
                    {"role": "system", "content": "You are a helpful assistant. Generate very short, descriptive titles (max 5 words, max 50 characters) for conversations. Only return the title, nothing else."},
                    {"role": "user", "content": title_prompt}
                ],
                temperature=0.7,
                max_tokens=20
            )
            title = response.choices[0].message.content.strip()
            # Remove quotes if present
            title = title.strip('"\'')
            # Limit to 50 characters
            if len(title) > 50:
                title = title[:47] + "..."
            return title if title else "New Chat"
        except Exception as e:
            print(f"Error generating AI title: {e}")
            # Fallback to simple extraction
            pass
    
    # Fallback: Take first meaningful words (skip common words)
    common_words = {"the", "a", "an", "is", "are", "was", "were", "be", "been", "being", "have", "has", "had", "do", "does", "did", "will", "would", "should", "could", "can", "may", "might", "must"}
    words = [w for w in prompt.split() if w.lower() not in common_words][:5]
    title = " ".join(words) if words else prompt.split()[:5]
    title = " ".join(title) if isinstance(title, list) else title
    if len(title) > 50:
        title = title[:47] + "..."
    return title if title else "New Chat"


@app.get("/")
async def root():
    return {"message": "SentinelProxy API is running", "status": "operational"}


@app.post("/sessions")
async def create_session():
    """
    Create a new chat session
    """
    db = next(get_db())
    try:
        session_id = str(uuid.uuid4())
        new_session = DBSession(
            id=session_id,
            title="New Chat",
            created_at=datetime.utcnow()
        )
        db.add(new_session)
        db.commit()
        db.refresh(new_session)
        return {"id": session_id, "title": new_session.title, "created_at": new_session.created_at.isoformat()}
    finally:
        db.close()


@app.get("/sessions")
async def list_sessions():
    """
    List all chat sessions (for sidebar)
    """
    db = next(get_db())
    try:
        sessions = db.query(DBSession).order_by(DBSession.created_at.desc()).all()
        return [
            {
                "id": session.id,
                "title": session.title,
                "created_at": session.created_at.isoformat()
            }
            for session in sessions
        ]
    finally:
        db.close()


@app.get("/sessions/{session_id}/messages")
async def get_session_messages(session_id: str):
    """
    Load conversation history for a session
    """
    db = next(get_db())
    try:
        # Verify session exists
        session = db.query(DBSession).filter(DBSession.id == session_id).first()
        if not session:
            raise HTTPException(status_code=404, detail="Session not found")
        
        messages = db.query(DBMessage).filter(DBMessage.session_id == session_id).order_by(DBMessage.created_at.asc()).all()
        return [
            {
                "id": msg.id,
                "role": msg.role,
                "content": msg.content_original,
                "content_sanitized": msg.content_sanitized,
                "redacted_items": json.loads(msg.redacted_items) if msg.redacted_items else [],
                "created_at": msg.created_at.isoformat()
            }
            for msg in messages
        ]
    finally:
        db.close()


@app.delete("/sessions/{session_id}")
async def delete_session(session_id: str):
    """
    Delete a chat session and all its messages
    """
    db = next(get_db())
    try:
        # Verify session exists
        session = db.query(DBSession).filter(DBSession.id == session_id).first()
        if not session:
            raise HTTPException(status_code=404, detail="Session not found")
        
        # Delete all messages in the session
        db.query(DBMessage).filter(DBMessage.session_id == session_id).delete()
        
        # Delete the session
        db.delete(session)
        db.commit()
        
        return {"message": "Session deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error deleting session: {str(e)}")
    finally:
        db.close()


@app.get("/debug/verify-sanitization")
async def verify_sanitization(prompt: Optional[str] = None, sensitivity_level: str = "medium"):
    """
    Debug endpoint to verify sanitization is working.
    Shows how data is sanitized before sending to Groq.
    
    Query parameters:
    - prompt: Your custom prompt to test (optional, uses default if not provided)
    - sensitivity_level: low, medium, or high (default: medium)
    """
    if not prompt:
        # Default test prompt if none provided
        test_prompt = "My email is test@example.com and my name is John Doe. Call me at 555-123-4567"
    else:
        test_prompt = prompt
    
    sanitized, redacted, mapping = anonymizer_engine.sanitize(test_prompt, sensitivity_level)
    
    return {
        "original_prompt": test_prompt,
        "sanitized_prompt": sanitized,
        "redacted_items": redacted,
        "mapping_keys": list(mapping.keys()),
        "sensitivity_level": sensitivity_level,
        "verification": "✅ This sanitized prompt is what would be sent to Groq API",
        "note": "Check backend console logs during /chat requests to see exact payloads sent to Groq",
        "example_groq_payload": {
            "model": "llama-3.1-8b-instant",
            "messages": [
                {
                    "role": "system",
                    "content": "You are a helpful assistant. You will receive text with PII placeholders..."
                },
                {
                    "role": "user",
                    "content": sanitized
                }
            ]
        },
        "usage": "Add ?prompt=YOUR_TEXT&sensitivity_level=high to test custom prompts"
    }


@app.post("/secure_chat")
async def secure_chat_endpoint(request: ChatRequest):
    """
    Secure chat endpoint that returns detailed sanitization info.
    Returns: original_prompt, sanitized_prompt, redacted_items
    """
    try:
        # Step 1: Sanitize the prompt using Presidio
        sanitized_prompt, redacted_items_list, mapping = anonymizer_engine.sanitize(
            request.prompt,
            request.sensitivity_level
        )
        
        # Step 2: Store mapping
        session_id = request.session_id or str(uuid.uuid4())
        if mapping:
            session_mappings[session_id] = mapping
        
        # Step 3: Groq AI processes ONLY the sanitized prompt
        ai_response = call_groq_ai(sanitized_prompt)
        
        return {
            "original_prompt": request.prompt,
            "sanitized_prompt": sanitized_prompt,
            "redacted_items": redacted_items_list,
            "ai_response": ai_response,
            "session_id": session_id,
            "mapping": {k: "REDACTED" for k in mapping.keys()}  # Don't expose actual values
        }
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error processing request: {str(e)}")


@app.post("/chat", response_model=ChatResponse)
async def chat_endpoint(request: ChatRequest):
    """
    Main airlock endpoint: sanitizes input, sends to AI, rehydrates output
    Saves messages to database automatically
    """
    db = next(get_db())
    try:
        # Generate or use existing session ID
        session_id = request.session_id or str(uuid.uuid4())
        
        # Create session if it doesn't exist
        session = db.query(DBSession).filter(DBSession.id == session_id).first()
        if not session:
            # Create a temporary title first (will be updated by background thread)
            title = "New Chat"
            new_session = DBSession(
                id=session_id,
                title=title,
                created_at=datetime.utcnow()
            )
            db.add(new_session)
            db.commit()
            db.refresh(new_session)
            session = new_session  # Assign the new session to session variable
        elif not session.title or session.title == "New Chat":
            # Update title if it's still the default (synchronous for immediate update)
            try:
                title = generate_session_title(request.prompt)
                session.title = title
                db.commit()
            except Exception as e:
                print(f"Error generating title synchronously: {e}")
                # Keep default title if generation fails
        
        # Step 1: Sanitize the prompt using Presidio
        try:
            sanitized_prompt, redacted_items_list, mapping = anonymizer_engine.sanitize(
                request.prompt,
                request.sensitivity_level
            )
        except Exception as sanitize_error:
            import traceback
            print(f"\n{'='*60}")
            print(f"ERROR in sanitize(): {str(sanitize_error)}")
            print(f"{'='*60}")
            print(traceback.format_exc())
            print(f"{'='*60}\n")
            raise
        
        # Step 2: Store mapping in session storage
        if mapping:
            session_mappings[session_id] = mapping
            # Also store in Redis/memory for audit
            store_mapping(session_id, mapping)
        
        # Step 3: Send SANITIZED prompt to Groq AI - sensitive data never reaches here!
        print(f"\n[SECURITY CHECK] Original prompt: {request.prompt}")
        print(f"[SECURITY CHECK] Sanitized prompt (sent to Groq): {sanitized_prompt}")
        print(f"[SECURITY CHECK] Mapping stored: {list(mapping.keys())}\n")
        
        ai_response = call_groq_ai(sanitized_prompt)
        
        # Step 4: Rehydrate the response - restore original sensitive data
        # IMPORTANT: Groq only saw placeholders. We now replace them back with real values.
        rehydrated_response = anonymizer_engine.rehydrate(ai_response, mapping)
        print(f"[SECURITY CHECK] After rehydration (what user sees): {rehydrated_response[:200]}...\n")
        
        # Step 5: Create audit log entry
        redacted_items = [
            {"type": item_type, "value": "REDACTED"}
            for item_type in redacted_items_list
        ]
        
        threat_count = len(redacted_items_list)
        
        audit_entry = AuditLogEntry(
            timestamp=datetime.now().isoformat(),
            redacted_items=redacted_items,
            threats_prevented=threat_count,
            sensitivity_level=request.sensitivity_level
        )
        store_audit_log(audit_entry)
        
        # Step 6: Save messages to database
        # Save user message
        user_message = DBMessage(
            id=str(uuid.uuid4()),
            session_id=session_id,
            role="user",
            content_original=request.prompt,
            content_sanitized=sanitized_prompt,
            redacted_items=json.dumps(redacted_items),
            created_at=datetime.utcnow()
        )
        db.add(user_message)
        
        # Save assistant message
        assistant_message = DBMessage(
            id=str(uuid.uuid4()),
            session_id=session_id,
            role="assistant",
            content_original=rehydrated_response,
            content_sanitized=ai_response,  # Store the version with placeholders
            redacted_items=json.dumps(redacted_items),
            created_at=datetime.utcnow()
        )
        db.add(assistant_message)
        
        # Step 7: Generate and update session title asynchronously (don't block response)
        # Update title if it's still default or needs refresh (only if session exists)
        if session and (not session.title or session.title == "New Chat" or (session.title and len(session.title.split()) <= 3)):
            try:
                # Generate title in background (non-blocking)
                def update_title():
                    try:
                        new_title = generate_session_title(request.prompt)
                        # Create a new database session for the background thread
                        from sqlalchemy.orm import sessionmaker
                        background_db = sessionmaker(bind=engine)()
                        try:
                            session_to_update = background_db.query(DBSession).filter(DBSession.id == session_id).first()
                            if session_to_update:
                                session_to_update.title = new_title
                                background_db.commit()
                        except Exception as e:
                            background_db.rollback()
                            print(f"Error updating title in background: {e}")
                        finally:
                            background_db.close()
                    except Exception as e:
                        print(f"Error in title update thread: {e}")
                
                # Run in background thread
                import threading
                threading.Thread(target=update_title, daemon=True).start()
            except Exception as e:
                print(f"Error starting title update thread: {e}")
        
        db.commit()
        
        return ChatResponse(
            response=rehydrated_response,
            session_id=session_id,
            redacted_items=redacted_items,
            threats_prevented=threat_count,
            sanitized_prompt=sanitized_prompt
        )
    
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error processing request: {str(e)}")
    finally:
        db.close()


@app.get("/audit")
async def get_audit_logs_endpoint(limit: int = 50):
    """Get audit logs"""
    logs = get_audit_logs(limit)
    return {"logs": logs, "total": len(logs)}


@app.get("/stats")
async def get_stats():
    """Get aggregated statistics"""
    logs = get_audit_logs(100)
    total_requests = len(logs)
    total_threats = sum(log.get("threats_prevented", 0) for log in logs)
    
    # Calculate threats prevented today
    today = datetime.now().date()
    today_threats = 0
    for log in logs:
        log_timestamp = datetime.fromisoformat(log.get("timestamp", "")).date()
        if log_timestamp == today:
            today_threats += log.get("threats_prevented", 0)
    
    return {
        "requests_processed": total_requests,
        "threats_prevented": total_threats,
        "threats_prevented_today": today_threats,
        "recent_redactions": logs[:10] if logs else []
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)

