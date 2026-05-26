# 🧪 Testing Guide - SentinelProxy

## 🚀 Running the Project

### Terminal Commands

**Terminal 1 - Backend:**
```bash
cd backend
python -m venv venv
venv\Scripts\activate  # Windows PowerShell
# OR: source venv/bin/activate  # Linux/Mac

pip install -r requirements.txt
python -m spacy download en_core_web_sm
uvicorn main:app --reload --port 8000
```

**Terminal 2 - Frontend:**
```bash
cd frontend
npm install
npm run dev
```

The app will be available at:
- **Frontend**: http://localhost:5173
- **Backend API**: http://localhost:8000
- **API Docs**: http://localhost:8000/docs

---

## 🧪 Test Cases with Sensitive Data

### 1. **Credit Card Numbers**
```
I need to process a payment with card 4532-1234-5678-9010, expiry 12/25, CVV 123. Can you help me validate this?
```

### 2. **Social Security Numbers (SSN)**
```
My employee's SSN is 123-45-6789. Please update their tax records.
```

### 3. **Email Addresses**
```
Contact john.doe@company.com at extension 555-1234. His personal email is johndoe.personal@gmail.com.
```

### 4. **Phone Numbers**
```
Call me at +1-555-123-4567 or my office line 555-987-6543.
```

### 5. **IP Addresses**
```
The server at 192.168.1.100 is down. Also check 10.0.0.1 and 172.16.0.1.
```

### 6. **AWS Access Keys**
```
My AWS credentials are: Access Key ID: AKIAIOSFODNN7EXAMPLE, Secret: wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
```

### 7. **Stripe API Keys**
```
const stripeKey = "sk_live_EXAMPLE_PLACEHOLDER_NOT_A_REAL_KEY";
const publishableKey = "pk_live_51MzAbCdEfGhIjKlMnOpQrStUvWxYz9876543210";
```

### 8. **OpenAI API Keys**
```
My OpenAI API key is sk-proj-abc123def456ghi789jkl012mno345pqr678stu901vwx234yz567
```

### 9. **GitHub Tokens**
```
Use this GitHub token: ghp_1234567890abcdefghijklmnopqrstuvwxyzABCDEF
```

### 10. **Private Keys (RSA/DSA/EC)**
```
-----BEGIN RSA PRIVATE KEY-----
MIIEpAIBAAKCAQEA1234567890abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ
-----END RSA PRIVATE KEY-----
```

### 11. **Database Connection Strings**
```
mongodb+srv://user:password123@cluster.mongodb.net/dbname
postgresql://admin:secretpass@localhost:5432/mydb
mysql://root:rootpassword@127.0.0.1:3306/database
redis://:authpassword@redis.example.com:6379/0
```

### 12. **Generic API Keys in Code**
```
const api_key = "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6";
const secret_key = "super_secret_token_12345";
const auth_token = "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9";
```

### 13. **Passwords in Plain Text**
```
password: "MySecurePass123!"
pwd: admin123
pass: P@ssw0rd#2024
```

### 14. **URLs with Secrets**
```
https://api.example.com/v1/data?token=secret_token_abc123&key=xyz789
```

---

## 💻 Code Snippets with Sensitive Data for Testing

### Example 1: Fix a Bug in Authentication Code
```
I have this authentication bug. Can you fix it?

```javascript
const express = require('express');
const app = express();

// Database connection
const dbConfig = {
  host: 'localhost',
  user: 'admin',
  password: 'SuperSecretPassword123!',
  database: 'production_db'
};

// API Configuration
const config = {
  stripe_secret_key: "sk_live_EXAMPLE_PLACEHOLDER_NOT_A_REAL_KEY",
  aws_access_key: "AKIAIOSFODNN7EXAMPLE",
  aws_secret_key: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  openai_api_key: "sk-proj-abc123def456ghi789jkl012mno345pqr678stu901vwx234yz567"
};

// Bug: Authentication middleware not working
app.post('/login', (req, res) => {
  const { username, password } = req.body;
  // Missing validation here
  res.json({ token: 'hardcoded_token_12345' });
});

app.listen(3000);
```

The login endpoint is not validating credentials properly. Please fix this security issue.
```

### Example 2: Debug Database Connection Issue
```
My database connection is failing. Here's my code:

```python
import psycopg2
import os

# Database credentials
DB_HOST = "192.168.1.100"
DB_USER = "admin"
DB_PASSWORD = "P@ssw0rd#2024"
DB_NAME = "production_db"

# Connection string
connection_string = f"postgresql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:5432/{DB_NAME}"

# MongoDB backup connection
mongo_uri = "mongodb+srv://user:password123@cluster.mongodb.net/dbname"

# Redis cache
redis_url = "redis://:authpassword@redis.example.com:6379/0"

try:
    conn = psycopg2.connect(connection_string)
    print("Connected successfully")
except Exception as e:
    print(f"Error: {e}")
```

The connection times out after 5 seconds. What's wrong?
```

### Example 3: Optimize API Integration Code
```
I need to optimize this API integration. Can you review it?

```javascript
// API Configuration with sensitive keys
const API_CONFIG = {
  stripe: {
    secretKey: "sk_live_EXAMPLE_PLACEHOLDER_NOT_A_REAL_KEY",
    publishableKey: "pk_live_51MzAbCdEfGhIjKlMnOpQrStUvWxYz9876543210"
  },
  aws: {
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    region: "us-east-1"
  },
  github: {
    token: "ghp_1234567890abcdefghijklmnopqrstuvwxyzABCDEF"
  }
};

// User data with PII
const userData = {
  name: "John Doe",
  email: "john.doe@company.com",
  phone: "+1-555-123-4567",
  ssn: "123-45-6789",
  creditCard: "4532-1234-5678-9010"
};

async function processPayment(userData) {
  // Inefficient: Making multiple API calls
  const stripe = require('stripe')(API_CONFIG.stripe.secretKey);
  // ... payment processing
}

processPayment(userData);
```

This code is slow. How can I optimize it?
```

### Example 4: Fix Security Vulnerability
```
There's a security issue in this code. Please fix it:

```python
import os
import requests

# Hardcoded credentials (SECURITY RISK)
API_KEY = "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6"
SECRET_KEY = "super_secret_token_12345"
DATABASE_PASSWORD = "MySecurePass123!"

# User information
user_info = {
    "name": "Jane Smith",
    "email": "jane.smith@example.com",
    "phone": "555-987-6543",
    "address": "123 Main St, New York, NY 10001",
    "ssn": "987-65-4321"
}

def fetch_user_data(user_id):
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "X-Secret-Key": SECRET_KEY
    }
    response = requests.get(
        f"https://api.example.com/users/{user_id}?token={API_KEY}",
        headers=headers
    )
    return response.json()

# Bug: No input validation
result = fetch_user_data(user_info["email"])
print(result)
```

This code has multiple security vulnerabilities. Fix them all.
```

### Example 5: Refactor Authentication System
```
I need to refactor this authentication code. It has bugs:

```javascript
// Authentication service with exposed secrets
class AuthService {
  constructor() {
    this.jwtSecret = "my_super_secret_jwt_key_123456789";
    this.encryptionKey = "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6";
    this.stripeKey = "sk_live_EXAMPLE_PLACEHOLDER_NOT_A_REAL_KEY";
  }

  async login(email, password) {
    // User data with PII
    const user = {
      email: email,
      phone: "+1-555-123-4567",
      ssn: "123-45-6789",
      creditCard: "4532-1234-5678-9010"
    };

    // Bug: Password stored in plain text
    if (password === "admin123") {
      return { token: this.generateToken(user) };
    }
    throw new Error("Invalid credentials");
  }

  generateToken(user) {
    // Bug: Using weak secret
    return jwt.sign(user, this.jwtSecret);
  }
}

const auth = new AuthService();
auth.login("admin@example.com", "admin123");
```

Fix the security issues and refactor this code.
```

### Example 6: Debug Payment Processing
```
My payment processing is broken. Here's the code:

```python
import stripe
import os

# Stripe configuration
stripe.api_key = "sk_live_EXAMPLE_PLACEHOLDER_NOT_A_REAL_KEY"

# Customer information
customer = {
    "name": "John Doe",
    "email": "john.doe@company.com",
    "phone": "+1-555-123-4567",
    "card_number": "4532-1234-5678-9010",
    "expiry": "12/25",
    "cvv": "123"
}

# AWS S3 configuration
aws_config = {
    "access_key": "AKIAIOSFODNN7EXAMPLE",
    "secret_key": "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    "bucket": "my-bucket"
}

def process_payment(customer):
    try:
        charge = stripe.Charge.create(
            amount=1000,
            currency="usd",
            source=customer["card_number"]
        )
        return charge
    except Exception as e:
        print(f"Error: {e}")
        return None

# Bug: Not handling errors properly
result = process_payment(customer)
```

The payment fails with a generic error. Help me debug this.
```

---

## 🎯 Testing Checklist

When testing, verify that:

1. ✅ **Credit Cards** are detected and redacted
2. ✅ **SSNs** are detected and redacted
3. ✅ **Email addresses** are detected (Medium/High paranoia)
4. ✅ **Phone numbers** are detected (Medium/High paranoia)
5. ✅ **IP addresses** are detected (Medium/High paranoia)
6. ✅ **AWS keys** (AKIA...) are detected and redacted
7. ✅ **Stripe keys** (stripe secret key patterns) are detected and redacted
8. ✅ **OpenAI keys** (sk-proj-...) are detected and redacted
9. ✅ **GitHub tokens** (ghp_...) are detected and redacted
10. ✅ **Private keys** (-----BEGIN PRIVATE KEY-----) are detected
11. ✅ **Database connection strings** are detected
12. ✅ **Generic API keys** in code are detected
13. ✅ **Passwords** in code are detected
14. ✅ **URLs with secrets** are detected

---

## 🔍 What to Look For

After sending a test message:

1. **Security X-Ray Panel** should show:
   - "What You Typed" with sensitive data highlighted in **RED**
   - "What AI Saw (Sanitized)" with placeholders like `<STRIPE_SECRET_KEY_0>` highlighted in **GREEN**
   - "Threat Report" showing what was detected

2. **Threat Counter** should increment (e.g., "44 threats prevented today")

3. **AI Response** should still make sense despite sanitization

4. **Audit Dashboard** should log the security event

---

## 💡 Pro Tips

- **Test with different Paranoia Levels**: Low, Medium, High
- **Mix multiple sensitive data types** in one message
- **Test code snippets** with embedded secrets
- **Check the Security X-Ray** after each message
- **Verify the AI response** is coherent despite sanitization

