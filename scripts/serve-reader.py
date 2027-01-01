#!/usr/bin/env python3
"""Run the agent2reader gateway on the KBs of agent2kb project folders.

    scripts/serve-reader.py [--save-answers] KB_DIR [KB_DIR ...]

Each folder's KB is found with agent2kb's own config resolution, as `a2kb` run in that
folder finds it. The gateway gets a config file that holds no secret (endpoint, bucket,
prefix) and each KB's storage key in its environment only: nothing secret is written to
disk or printed. Then this process becomes the gateway (exec), so a supervisor sees it.

Also read from ~/.secrets (all mode 600):
  reader-gateway-token    the bearer token the Cloudflare Worker uses (READER_TOKEN; made here if missing)
  reader-session-secret   signs sign-in sessions (only with a users file; made here if missing)
  reader-users.yaml       who may sign in (see docs/users.md); optional

Environment: READER_BIND (default 127.0.0.1:8780); A2KB_PATH, an agent2kb checkout to
import instead of the installed package; READER_KB_PACKAGE, another package with the same
config API (default agent2kb).
"""

import json
import os
import re
import secrets
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SECRETS = Path.home() / ".secrets"


def die(message: str) -> None:
    print(f"serve-reader: {message}", file=sys.stderr)
    sys.exit(2)


def secret(name: str) -> str:
    """The secret in ~/.secrets/<name>; a random one is made, mode 600, when there is none."""
    path = SECRETS / name
    try:
        if not path.exists():
            SECRETS.mkdir(mode=0o700, exist_ok=True)
            with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
                f.write(secrets.token_urlsafe(48) + "\n")
            print(f"serve-reader: created {path}", file=sys.stderr)
        if path.stat().st_mode & 0o077:
            die(f"{path} is readable by others; chmod 600 it")
        value = path.read_text().strip()
    except OSError as e:
        die(f"{path}: {e.strerror}")
    if not value:
        die(f"{path} is empty; delete it to have a new one made")
    return value


def kb_config():
    """The config module of agent2kb (or of READER_KB_PACKAGE), from A2KB_PATH if given."""
    import importlib

    if os.environ.get("A2KB_PATH"):
        sys.path.insert(0, os.environ["A2KB_PATH"])
    package = os.environ.get("READER_KB_PACKAGE") or "agent2kb"
    try:
        return importlib.import_module(f"{package}.config")
    except ImportError:
        die(f"cannot import {package}: install agent2kb, or set A2KB_PATH to a checkout")


def profile_for(directory: Path):
    config = kb_config()
    ENV_PREFIX, autodetect_profile, resolve_profile = (
        config.ENV_PREFIX, config.autodetect_profile, config.resolve_profile
    )

    saved = os.getcwd()
    os.environ.pop(ENV_PREFIX + "PROFILE", None)
    try:
        os.chdir(directory)
        name = autodetect_profile(None)
        profile = resolve_profile(name, None, None) if name else None
    except Exception as e:  # the message could quote the config file, secrets included
        die(f"{directory}: its KB config could not be loaded ({type(e).__name__}); run `a2kb doctor` there")
    finally:
        os.chdir(saved)
    if profile is None or profile.is_super:
        die(f"{directory}: no servable KB there (admin KBs are never served)")
    if not (profile.access_key and profile.secret_key and profile.s3_endpoint):
        die(f"{directory}: the KB needs an S3 endpoint and its own key pair")
    return profile


def main() -> None:
    args = sys.argv[1:]
    save = "--save-answers" in args
    dirs = [Path(a).resolve() for a in args if not a.startswith("--")]
    if not dirs:
        die("usage: serve-reader.py [--save-answers] KB_DIR [KB_DIR ...]")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("KB_", "READER_", "AWS_"))}
    kbs = {}
    for directory in dirs:
        p = profile_for(directory)
        name = re.sub(r"[^A-Za-z0-9._-]", "-", p.name)
        if name in kbs:
            die(f"two folders hold the KB '{name}'")
        var = re.sub(r"[^A-Z0-9]", "_", name.upper())
        env[f"READER_S3_{var}_ACCESS"] = p.access_key
        env[f"READER_S3_{var}_SECRET"] = p.secret_key
        kbs[name] = {
            "layout": "agent2kb",
            "save_answers": save,
            "s3": {
                "endpoint": p.s3_endpoint,
                "bucket": p.bucket,
                "prefix": p.prefix,
                **({"region": p.region} if p.region else {}),
                "access_key_env": f"READER_S3_{var}_ACCESS",
                "secret_key_env": f"READER_S3_{var}_SECRET",
            },
        }

    env["READER_TOKEN"] = secret("reader-gateway-token")

    # JSON is YAML: the config holds names and addresses only.
    state = Path(os.environ.get("XDG_STATE_HOME", Path.home() / ".local" / "state")) / "agent2reader"
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    config = state / "reader.yaml"
    config.write_text(json.dumps({"kbs": kbs}, indent=2) + "\n")

    argv = [
        "node", str(ROOT / "server" / "dist" / "gateway.mjs"),
        "--config", str(config),
        "--listen", os.environ.get("READER_BIND", "127.0.0.1:8780"),
        "--web-dir", str(ROOT / "dist"),
    ]
    users = SECRETS / "reader-users.yaml"
    if users.exists():
        argv += ["--users", str(users)]
        # Without users it means a one-person sign-in, whose password the gateway then asks for.
        env["READER_SESSION_SECRET"] = secret("reader-session-secret")
    print(f"serve-reader: {', '.join(kbs)}{' (answers can be saved)' if save else ''}", file=sys.stderr)
    os.execvpe("node", argv, env)


if __name__ == "__main__":
    main()
