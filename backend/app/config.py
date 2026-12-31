import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BACKEND_DIR = Path(__file__).resolve().parent.parent

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "20"))
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")


DATA_DIR = Path(os.getenv("DATA_DIR", str(BACKEND_DIR / "data")))

# Rough cap on how much contract text goes into a single prompt
MAX_CONTEXT_CHARS = 120_000
MAX_QUESTION_CHARS = 2_000

ALLOWED_EXTENSIONS = {".pdf", ".docx"}

# First bytes of a real file of each type (DOCX is a zip archive)
FILE_SIGNATURES = {
    ".pdf": b"%PDF",
    ".docx": b"PK\x03\x04",
}
DATABASE_URL = os.getenv("DATABASE_URL")
TTL_SECONDS = max(60, int(os.getenv("TTL_SECONDS", "86400")))
RATE_LIMIT = max(1, int(os.getenv("RATE_LIMIT", "60")))
SECURE_COOKIE = os.getenv("SECURE_COOKIE") == "1"
MAX_PARTS = max(1, min(8, int(os.getenv("MAX_PARTS", "4"))))
