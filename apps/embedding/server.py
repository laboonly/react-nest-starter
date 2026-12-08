import threading
import os
from contextlib import asynccontextmanager
from typing import Literal

import torch
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer
from model import MODEL, REVISION, DIRECTORY

encoder = None
lock = threading.Lock()


@asynccontextmanager
async def lifespan(app):
    global encoder
    if not (DIRECTORY / "pytorch_model.bin").exists():
        raise RuntimeError("Model missing. Run pnpm embedding:download first.")
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    if device == "cpu":
        torch.set_num_threads(min(4, os.cpu_count() or 1))
    encoder = SentenceTransformer(str(DIRECTORY), device=device, local_files_only=True, trust_remote_code=False)
    if encoder.get_sentence_embedding_dimension() != 1024:
        raise RuntimeError("Unexpected BGE model dimensions.")
    encoder.max_seq_length = 512
    print(f"Loaded {MODEL} on {device}", flush=True)
    yield


app = FastAPI(lifespan=lifespan)


class EmbeddingRequest(BaseModel):
    model: Literal["BAAI/bge-large-zh-v1.5"]
    input: list[str] = Field(min_length=1, max_length=16)
    encoding_format: Literal["float"] = "float"


@app.get("/health")
def health():
    return {"model": MODEL, "revision": REVISION, "dimensions": 1024, "max_tokens": 512}


@app.post("/v1/embeddings")
def embeddings(body: EmbeddingRequest):
    if any(not text.strip() or len(text) > 8000 for text in body.input):
        raise HTTPException(422, "Inputs must contain 1-8000 characters.")
    # Reject overlong input instead of silently truncating document tails.
    lengths = [len(ids) for ids in encoder.tokenizer(body.input, truncation=False)["input_ids"]]
    if max(lengths) > 512:
        raise HTTPException(422, "Input exceeds 512 tokens. Split the document or shorten the query.")
    if not lock.acquire(blocking=False):
        raise HTTPException(503, "Embedding worker busy. Retry later.")
    try:
        vectors = encoder.encode(body.input, batch_size=4, normalize_embeddings=True, show_progress_bar=False).tolist()
    finally:
        lock.release()
    return {
        "object": "list", "model": MODEL,
        "data": [{"object": "embedding", "index": i, "embedding": vector} for i, vector in enumerate(vectors)],
        "usage": {"prompt_tokens": sum(lengths), "total_tokens": sum(lengths)},
    }
