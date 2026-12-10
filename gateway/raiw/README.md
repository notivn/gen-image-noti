# RAIW Gateway - Remove AI Invisible Watermarks

Thin HTTP wrapper around [remove-ai-watermarks](https://github.com/wiltodelta/remove-ai-watermarks)
(Apache-2.0) for invisible watermark removal (SynthID, DWT-DCT) via diffusion regeneration.

Research use only, on images this project generated.

## Requirements

- NVIDIA GPU with >= 6 GB VRAM (8 GB recommended), linux/amd64
- NVIDIA driver with CUDA 13 support (>= 580): torch 2.15.0 from PyPI is the CUDA 13.2 build
- NVIDIA Container Toolkit on the host, Docker with `--gpus` support

Without a usable GPU the gateway still starts, reports `gpu.available: false` on `/health`
and answers 503 to every image; the app then refuses to enable SynthID removal.

## Endpoints

| Method | Path                          | Description                                      |
| ------ | ----------------------------- | ------------------------------------------------ |
| POST   | `/v1/images/remove-invisible` | Upload image, get cleaned PNG back (503 w/o GPU) |
| GET    | `/health`                     | Liveness, model status, busy flag, GPU info      |

## Environment

| Variable       | Default       | Description                                      |
| -------------- | ------------- | ------------------------------------------------ |
| `RAIW_API_KEY` | (empty)       | Bearer key (required in production, >= 32 chars) |
| `RAIW_BACKEND` | `qwen-zimage` | Diffusion pipeline profile                       |
| `RAIW_TIMEOUT` | `300`         | Per-image timeout (seconds)                      |
| `RAIW_PRELOAD` | `0`           | `1` to load the model at startup                 |

## Build, test and run

```bash
docker build --target test gateway/raiw          # pytest (no torch, no GPU)
docker build -t gen-image-raiw:local gateway/raiw
docker run --gpus all -e RAIW_API_KEY=your-secret -p 127.0.0.1:44454:8000 gen-image-raiw:local
```

## Dependencies

Exact pins, every package released >= 3 days before the lock (AGENTS.md rule 9):

- `requirements.in` -> `requirements.lock` (runtime, with hashes, linux x86_64, Python 3.13)
- `requirements-dev.in` -> `requirements-dev.lock` (test stage only, `-c requirements.lock`)

The regenerate commands are in the header of each `.in` file. The Dockerfile installs only from
the locks (`pip install --no-deps --require-hashes`).

## Limitations

- Diffusion regeneration may alter fine details (faces, text, small patterns)
- One image at a time (GPU memory constraint)
- First request is slow (model download + loading)
- Image size: ~10-15 GB (PyTorch + CUDA + diffusion stack), models are downloaded at runtime
