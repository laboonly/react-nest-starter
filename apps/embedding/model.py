import os
from pathlib import Path

MODEL = "BAAI/bge-large-zh-v1.5"
REVISION = "79e7739b6ab944e86d6171e44d24c997fc1e0116"
DIRECTORY = Path(__file__).resolve().parent / ".models" / REVISION
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
