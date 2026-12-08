# Local BGE embedding worker

This loopback-only service uses `BAAI/bge-large-zh-v1.5` at revision
`79e7739b6ab944e86d6171e44d24c997fc1e0116`. It produces normalized 1024-dimensional
CLS embeddings, using the model's SentenceTransformer pooling configuration.
The model window is 512 tokens. Overlong requests return 422 rather than silently
discarding text. No cloud embedding API is used.

From the repository root, with Python 3.12:

```sh
python3 -m venv apps/embedding/.venv
apps/embedding/.venv/bin/pip install -r apps/embedding/requirements.txt
pnpm embedding:download
pnpm embedding:serve
```

If Hugging Face is inaccessible, the optional mirror can be selected explicitly:

```sh
HF_ENDPOINT=https://hf-mirror.com pnpm embedding:download
```

The downloader uses a pinned revision, verifies Git blob hashes and the LFS
SHA256, and resumes large weights in byte ranges. Weights are approximately
1.3 GB, excluding Python dependencies. They live in ignored `apps/embedding/.models/`.
The service loads only local files and does not execute repository remote code.
Apple Silicon uses MPS when available, otherwise CPU.

In another terminal, with MySQL and the API available:

```sh
pnpm db:migrate
pnpm prisma:generate
pnpm knowledge:vector-index
pnpm knowledge:vector-test
pnpm knowledge:vector-verify
```

`GET http://127.0.0.1:8001/health` reports the pinned model revision and dimensions.
`POST /v1/embeddings` accepts the OpenAI-compatible `model`, `input` (1-16
strings), and `encoding_format: "float"` fields. The service serializes inference;
concurrent requests return 503 instead of building an unbounded queue.

The API adds the Chinese retrieval instruction only to queries. Documents use
360-character chunks with 60-character overlap, plus bounded title/heading text.
Runtime token validation remains authoritative. New or changed documents require
`pnpm knowledge:vector-index`; unchanged chunks reuse the MySQL cache. Do not
run indexing and chat concurrently on this single worker.

This model worker is not suitable for Vercel serverless. Remote deployment needs
a separate inference host, authentication, and a revised trusted endpoint policy.
Do not expose this unauthenticated local service publicly.
