# Running a GGUF Image Generation Server on Kaggle for Doodle Discord Bot

Run these cells in a **Kaggle Notebook** with a **GPU Accelerator** (`Settings -> Accelerator -> GPU T4 x2` or `GPU P100`) and **Internet On**.

## 1. Install Dependencies & `cloudflared`

```bash
!pip install -q fastapi uvicorn pydantic pillow torch diffusers transformers accelerate gguf sentencepiece protobuf
!wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared
!chmod +x /usr/local/bin/cloudflared
```

## 2. Start the Safety-Filtered GGUF Image Server + Cloudflare Tunnel

This server exposes `/generate` for both:
- **Text-to-Image** (`/img <prompt>` or asking Doodle to generate an image)
- **Image-to-Image / Editing** (when a user attaches an image in Discord, Doodle sends it as `image_base64` as the existing asset)

It uses a standard safety-filtered pipeline (`StableDiffusionXLPipeline` / `StableDiffusionXLImg2ImgPipeline` or Flux GGUF with `GGUFQuantizationConfig` + safety checker enabled).

```python
import base64
import io
import os
import re
import subprocess
import threading
from typing import Optional

import torch
import uvicorn
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import Response
from PIL import Image
from pydantic import BaseModel
from diffusers import (
    AutoPipelineForText2Image,
    AutoPipelineForImage2Image,
    GGUFQuantizationConfig,
    FluxTransformer2DModel,
)
from transformers import pipeline as hf_pipeline

API_KEY = os.environ.get("KAGGLE_IMAGE_API_KEY", "my-doodle-kaggle-secret")

# Example: Flux.1-dev GGUF (Q4_0) or SDXL. Adjust to fit your Kaggle GPU VRAM.
GGUF_URL = "https://huggingface.co/city96/FLUX.1-schnell-gguf/resolve/main/flux1-schnell-Q4_0.gguf"
BASE_REPO = "black-forest-labs/FLUX.1-schnell"

device = "cuda" if torch.cuda.is_available() else "cpu"
dtype = torch.bfloat16 if device == "cuda" else torch.float32

transformer = FluxTransformer2DModel.from_single_file(
    GGUF_URL,
    quantization_config=GGUFQuantizationConfig(compute_dtype=dtype),
    torch_dtype=dtype,
)

txt2img_pipe = AutoPipelineForText2Image.from_pretrained(
    BASE_REPO,
    transformer=transformer,
    torch_dtype=dtype,
)
txt2img_pipe.enable_model_cpu_offload()

img2img_pipe = AutoPipelineForImage2Image.from_pipe(txt2img_pipe)

# Standard safety classifier to filter NSFW / unsafe outputs
safety_classifier = hf_pipeline(
    "image-classification",
    model="Falconsai/nsfw_image_detection",
    device=0 if device == "cuda" else -1,
)

app = FastAPI()


class GenerateRequest(BaseModel):
    prompt: str
    image_base64: Optional[str] = None
    image_mime_type: Optional[str] = None
    strength: float = 0.72
    steps: int = 8
    guidance_scale: float = 3.5


def is_safe_image(img: Image.Image) -> bool:
    results = safety_classifier(img)
    for item in results:
        if item["label"].lower() == "nsfw" and item["score"] > 0.65:
            return False
    return True


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/generate")
def generate(req: GenerateRequest, authorization: Optional[str] = Header(default=None)):
    if API_KEY:
        expected = f"Bearer {API_KEY}"
        if authorization != expected:
            raise HTTPException(status_code=401, detail="Unauthorized")

    if req.image_base64:
        raw = base64.b64decode(req.image_base64)
        init_image = Image.open(io.BytesIO(raw)).convert("RGB")
        init_image.thumbnail((1024, 1024))
        result = img2img_pipe(
            prompt=req.prompt,
            image=init_image,
            strength=max(0.15, min(0.95, req.strength)),
            num_inference_steps=max(4, min(30, req.steps)),
            guidance_scale=req.guidance_scale,
        ).images[0]
    else:
        result = txt2img_pipe(
            prompt=req.prompt,
            num_inference_steps=max(4, min(30, req.steps)),
            guidance_scale=req.guidance_scale,
            width=1024,
            height=1024,
        ).images[0]

    if not is_safe_image(result):
        raise HTTPException(
            status_code=400,
            detail="Generated image was blocked by the safety filter.",
        )

    buf = io.BytesIO()
    result.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")


def run_server():
    uvicorn.run(app, host="127.0.0.1", port=8001, log_level="warning")


threading.Thread(target=run_server, daemon=True).start()

tunnel = subprocess.Popen(
    ["cloudflared", "tunnel", "--url", "http://127.0.0.1:8001"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)

for line in tunnel.stdout:
    match = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", line)
    if match:
        print("\n>>> PASTE THIS URL INTO DOODLE MCP -> DISCORD -> KAGGLE IMAGE URL:", match.group(0), "\n")
        break
```

> **Tip:** Keep the Kaggle notebook running while using `/img` or asking Doodle to generate images. Whenever Kaggle restarts and gives a new tunnel URL, paste it into **Doodle -> MCP -> Discord -> Kaggle Image URL**.
