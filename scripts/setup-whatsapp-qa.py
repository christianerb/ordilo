"""One-time setup after npm ci on a Linux x86-64 Cloud runner with Docker."""
import hashlib
import io
import json
from pathlib import Path
import platform
import shutil
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
IMAGE = "public.ecr.aws/supabase/postgres"
TAG = IMAGE + ":15.8.1.085"
REF = IMAGE + "@sha256:caae3d066f437332d593011e3e7ecf78ab005ce9b89378efd53f97f0410563ad"


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def binary(directory, project, release, asset, expected, name):
    url = f"https://github.com/{project}/releases/download/{release}/{asset}"
    archive = directory / asset
    subprocess.run(["curl", "-fsSL", "--retry", "3", url, "-o", archive], check=True)
    if checksum(archive) != expected:
        raise RuntimeError(f"Checksum mismatch: {asset}")
    path = directory / name
    with tarfile.open(archive) as source, source.extractfile(name) as data, path.open("xb") as dest:
        shutil.copyfileobj(data, dest)
    path.chmod(0o700)
    return path


def add_json(archive, name, data):
    raw = json.dumps(data).encode()
    entry = tarfile.TarInfo(name)
    entry.size = len(raw)
    archive.addfile(entry, io.BytesIO(raw))


def prepare_postgres(directory):
    # vfs copies the entire filesystem for every image layer. A normal pull
    # of this particular multi-layer image exceeds a 32 GB Cloud disk.
    crane = binary(directory, "google/go-containerregistry", "v0.20.6",
                   "go-containerregistry_Linux_x86_64.tar.gz",
                   "c1d593d01551f2c9a3df5ca0a0be4385a839bd9b86d4a76e18d7b17d16559127", "crane")
    layer = directory / "pg.tar"
    config = json.loads(subprocess.check_output([crane, "config", REF]))
    subprocess.run([crane, "export", REF, layer], check=True)
    config["rootfs"]["diff_ids"] = ["sha256:" + checksum(layer)]
    config.pop("history", None)
    with subprocess.Popen(["docker", "load"], stdin=subprocess.PIPE) as docker:
        with tarfile.open(fileobj=docker.stdin, mode="w|") as archive:
            add_json(archive, "config.json", config)
            add_json(archive, "manifest.json", [
                {"Config": "config.json", "RepoTags": [TAG], "Layers": ["pg.tar"]}
            ])
            archive.add(layer, arcname="pg.tar")
        docker.stdin.close()
        if docker.wait():
            raise RuntimeError("Docker load failed")


def main():
    if platform.system() != "Linux" or platform.machine() != "x86_64":
        raise SystemExit("Install Supabase CLI 2.75.0 for your platform. See docs/quality/whatsapp-qa.md")
    if not (ROOT / "node_modules/.bin/vitest").exists():
        raise SystemExit("Run npm ci first.")
    for tool in ("curl", "docker", "jq"):
        if not shutil.which(tool):
            raise SystemExit(f"Missing dependency: {tool}")
    driver = subprocess.check_output(["docker", "info", "--format", "{{.Driver}}"], text=True).strip()
    with tempfile.TemporaryDirectory(dir=ROOT / "node_modules") as temp:
        directory = Path(temp)
        target = ROOT / "node_modules/.bin/supabase"
        if not target.exists() and not shutil.which("supabase"):
            cli = binary(directory, "supabase/cli", "v2.75.0", "supabase_linux_amd64.tar.gz",
                         "e5597462f865d5ac72af0453358e37ecb0d85962ad6914a114a53de847303bde", "supabase")
            cli.rename(target)
        if driver == "vfs" and not subprocess.check_output(["docker", "image", "ls", "-q", TAG]).strip():
            print(f"Preparing a single local layer for {TAG} on vfs.", flush=True)
            prepare_postgres(directory)
    print("Ready for npm run qa:whatsapp")


if __name__ == "__main__":
    main()
