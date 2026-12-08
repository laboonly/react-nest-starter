import hashlib
import os
import requests
from concurrent.futures import ThreadPoolExecutor
from model import MODEL, REVISION, DIRECTORY

endpoint = os.environ.get("HF_ENDPOINT", "https://huggingface.co").rstrip("/")
metadata = requests.get(f"{endpoint}/api/models/{MODEL}/tree/{REVISION}?recursive=true", timeout=30)
metadata.raise_for_status()
for entry in metadata.json():
    name = entry["path"]
    if entry["type"] != "file" or name not in {
        "config.json", "config_sentence_transformers.json", "modules.json", "sentence_bert_config.json",
        "special_tokens_map.json", "tokenizer.json", "tokenizer_config.json", "vocab.txt",
        "1_Pooling/config.json", "pytorch_model.bin",
    }:
        continue
    target = DIRECTORY / name
    expected = entry.get("lfs", {}).get("oid") or entry["oid"]
    # Verify both the pinned Git blobs and the large-file SHA256.
    def digest(path):
        checksum = hashlib.sha256() if "lfs" in entry else hashlib.sha1()
        if "lfs" not in entry:
            checksum.update(f"blob {path.stat().st_size}\0".encode())
        with path.open("rb") as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                checksum.update(block)
        return checksum.hexdigest()
    if target.exists() and digest(target) == expected:
        continue
    target.parent.mkdir(parents=True, exist_ok=True)
    route = "resolve" if "lfs" in entry else "raw"
    print(f"Downloading {name} ({entry['size']} bytes)", flush=True)
    temporary = target.with_suffix(target.suffix + ".part")
    url = f"{endpoint}/{MODEL}/{route}/{REVISION}/{name}?download=true"
    if "lfs" in entry:
        total = entry["size"]
        def fetch_range(bounds):
            offset, end = bounds
            for attempt in range(3):
                try:
                    response = requests.get(f"{url}&part={offset}", headers={"Range": f"bytes={offset}-{end}"}, timeout=(30, 60))
                    response.raise_for_status()
                    if response.status_code != 206 or not response.headers.get("Content-Range", "").startswith(f"bytes {offset}-{end}/"):
                        raise RuntimeError("Server did not honor the requested byte range.")
                    if len(response.content) != end - offset + 1:
                        raise RuntimeError("Incomplete download chunk.")
                    return response.content
                except requests.RequestException:
                    if attempt == 2:
                        raise
        with ThreadPoolExecutor(max_workers=4) as pool:
            while (offset := temporary.stat().st_size if temporary.exists() else 0) < total:
                ranges = [(start, min(start + 8 * 1024 * 1024, total) - 1)
                          for start in range(offset, min(offset + 32 * 1024 * 1024, total), 8 * 1024 * 1024)]
                # Append in order so interruption always leaves a resumable prefix.
                for data in pool.map(fetch_range, ranges):
                    with temporary.open("ab") as output:
                        output.write(data)
                print(f"Downloaded {temporary.stat().st_size}/{total} bytes", flush=True)
    else:
        response = requests.get(url, timeout=30)
        response.raise_for_status()
        temporary.write_bytes(response.content)
    if digest(temporary) != expected:
        raise RuntimeError(f"Checksum mismatch: {name}")
    temporary.replace(target)
print(f"Model ready: {MODEL} @ {REVISION}")
