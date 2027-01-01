#!/usr/bin/env python3
"""Give the Cloudflare Worker (worker/wrangler.cloud[.local].jsonc) its KBs: the READER_KBS secret.

    CF_ENV_PREFIX=WORK_ scripts/cloud-kbs.py [--save-answers] KB_DIR [KB_DIR ...]
    scripts/cloud-kbs.py --check KB_DIR ...     # show what would be sent, keys left out

Each folder's KB is found with agent2kb's own config resolution (as scripts/serve-reader.py
does; the same A2KB_PATH and READER_KB_PACKAGE apply). The JSON holds the storage keys, so it goes straight from this process to
`wrangler secret put` on stdin: never written to disk, never printed.
"""

import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent

spec = importlib.util.spec_from_file_location("serve_reader", HERE / "serve-reader.py")
serve_reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(serve_reader)


def cloud_config() -> Path:
    """Your deployment's Worker config (gitignored) when there is one, else the template."""
    local = ROOT / "worker" / "wrangler.cloud.local.jsonc"
    return local if local.exists() else ROOT / "worker" / "wrangler.cloud.jsonc"


def main() -> None:
    args = sys.argv[1:]
    save = "--save-answers" in args
    check = "--check" in args
    dirs = [Path(a).resolve() for a in args if not a.startswith("--")]
    if not dirs:
        serve_reader.die("usage: cloud-kbs.py [--save-answers] [--check] KB_DIR [KB_DIR ...]")
    kbs = {}
    for directory in dirs:
        p = serve_reader.profile_for(directory)
        name = re.sub(r"[^A-Za-z0-9._-]", "-", p.name)
        if name in kbs:
            serve_reader.die(f"two folders hold the KB '{name}'")
        kbs[name] = {
            "layout": "agent2kb",
            "save_answers": save,
            "s3": {
                "endpoint": p.s3_endpoint,
                "bucket": p.bucket,
                "prefix": p.prefix,
                **({"region": p.region} if p.region else {}),
                "access_key": p.access_key,
                "secret_key": p.secret_key,
            },
        }
    if check:
        for name, kb in kbs.items():
            s3 = kb["s3"]
            print(f"{name}\t{s3['endpoint']}\tbucket={s3['bucket']}\tprefix={s3['prefix']}\tsave_answers={kb['save_answers']}\tkeys=(hidden)")
        return
    cmd = [str(ROOT / "worker" / "cf-env.sh"), "npx", "wrangler", "secret", "put", "READER_KBS",
           "-c", str(cloud_config())]
    done = subprocess.run(cmd, input=json.dumps(kbs), text=True, cwd=ROOT,
                          stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    if done.returncode:
        # wrangler's own message; it never contains the secret's value
        serve_reader.die("wrangler secret put failed: " + done.stderr.strip().splitlines()[-1][:200])
    print(f"cloud-kbs: READER_KBS set for {', '.join(kbs)}" + (" (answers can be saved)" if save else ""),
          file=sys.stderr)


if __name__ == "__main__":
    main()
