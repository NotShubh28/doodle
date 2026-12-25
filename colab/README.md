# Running a Heavy GGUF Model on Google Colab for Doodle & Discord Bot

Run these cells in a **Google Colab** notebook with a **GPU runtime** (`Runtime -> Change runtime type -> T4 GPU` or `L4/A100`).

## 1. Install `llama.cpp` (with CUDA) & `cloudflared`

```bash
!apt-get update -qq && apt-get install -y -qq pciutils build-essential cmake curl libcurl4-openssl-dev
!git clone https://github.com/ggml-org/llama.cpp /content/llama.cpp
!cmake -B /content/llama.cpp/build -S /content/llama.cpp -DGGML_CUDA=ON -DLLAMA_CURL=ON
!cmake --build /content/llama.cpp/build --config Release -j --target llama-server
!wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared
!chmod +x /usr/local/bin/cloudflared
```

## 2. Download a GGUF Model & Start `llama-server` + Cloudflare Tunnel

Pick any Hugging Face GGUF repo (example below uses Qwen 2.5 14B Instruct Q4_K_M, which fits on a free 16GB T4):

```python
import subprocess, time, re

MODEL_REPO = "Qwen/Qwen2.5-14B-Instruct-GGUF"
MODEL_FILE = "qwen2.5-14b-instruct-q4_k_m-00001-of-00003.gguf"  # or any single-file GGUF
API_KEY = "my-doodle-colab-secret"  # optional, match this in Doodle Settings

# Start llama-server in the background
server_cmd = [
    "/content/llama.cpp/build/bin/llama-server",
    "-hf", f"{MODEL_REPO}:{MODEL_FILE}",
    "--host", "127.0.0.1",
    "--port", "8000",
    "-ngl", "99",
    "-c", "16384",
    "--jinja",
    "--api-key", API_KEY,
]
subprocess.Popen(server_cmd, stdout=open("/content/llama.log", "w"), stderr=subprocess.STDOUT)

# Start Cloudflare Quick Tunnel and print the public URL
tunnel = subprocess.Popen(
    ["cloudflared", "tunnel", "--url", "http://127.0.0.1:8000"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)

for line in tunnel.stdout:
    match = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", line)
    if match:
        print("\n>>> PASTE THIS URL INTO DOODLE SETTINGS:", match.group(0), "\n")
        break
```

> **Tip:** Keep the Colab cell running while using Doodle or the Discord bot. Whenever Colab restarts and gives a new URL, paste the new URL into **Doodle -> Settings -> Google Colab (GGUF Backend)** and click **Save**.
