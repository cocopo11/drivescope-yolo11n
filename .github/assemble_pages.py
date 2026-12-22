"""Build an exact, digest-pinned Pages artifact without copying the repository."""
import hashlib
import re
from pathlib import Path

EXPECTED = {
    "index.html", "replay/index.html", "replay/drive.mp4", "replay/measurements.js",
    "replay/app.js", "replay/graphics.js", "replay/player.js", "replay/study.js",
    "replay/style.css", "replay/replay.css", "replay/mark.svg", "replay/catalog.json",
    "replay/assets/PretendardVariable.woff2", "replay/assets/Pretendard-LICENSE.txt",
    "replay/assets/A2.webp", "replay/assets/C5-10.webp",
    "replay/assets/C4-10.webp", "replay/assets/C5-15-R1.webp",
    "replay/assets/accuracy_speed.png", "replay/assets/architecture.png",
    "replay/assets/class_comparison.png", "replay/assets/closed_loop.png",
    "replay/assets/error_analysis.png", "replay/assets/latency_distribution.png",
    "replay/assets/model_comparison.png", "replay/assets/training_curves.png",
    "replay/records/A2/0.json", "replay/records/A2/trace.json",
}
for clip in ("C4-10", "C5-10", "C5-15-R1"):
    for asset in ("drive.mp4", "trace.json", "0.json", "1.json", "2.json", "3.json"):
        EXPECTED.add(f"replay/records/{clip}/{asset}")

COUNT = 46
LOCK = Path(".github/pages.sha256")
OUT = Path("pages-site")


def regular(path):
    if not path.is_file() or path.resolve() != path.absolute() or path.stat().st_size == 0:
        raise ValueError(f"Invalid file or symlink: {path}")
    return path


def content(name):
    source = Path("replay/index.html" if name == "index.html" else name)
    data = regular(source).read_bytes()
    if name == "index.html":
        for attr in (b'src="./', b'href="./'):
            data = data.replace(attr, attr + b"replay/")
    return data


def assemble():
    hashes = {}
    for line in regular(LOCK).read_text().splitlines():
        digest, name = line.split("  ", 1)
        if name not in EXPECTED or name in hashes or not re.fullmatch("[0-9a-f]{64}", digest):
            raise ValueError(f"Unapproved or duplicate path, or invalid hash: {name}")
        hashes[name] = digest
    if set(hashes) != EXPECTED or len(hashes) != COUNT:
        raise ValueError("Missing Pages files or incorrect file count")
    # The historical repository-only illustration never enters the artifact.
    for path in Path("replay").rglob("*"):
        if path.is_symlink() or (not path.is_dir() and path.as_posix() not in EXPECTED | {"replay/assets/a2.png"}):
            raise ValueError(f"Unexpected replay source: {path}")
    OUT.mkdir()
    for name, expected in hashes.items():
        data = content(name)
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f"SHA-256 mismatch: {name}")
        dest = OUT / name
        dest.parent.mkdir(exist_ok=True, parents=True)
        with dest.open("xb") as f:
            f.write(data)
    built = {regular(p).relative_to(OUT).as_posix() for p in OUT.rglob("*") if not p.is_dir() or p.is_symlink()}
    if built != EXPECTED or len(built) != COUNT:
        raise ValueError("Unexpected Pages artifact")
    print(f"Verified {len(built)} files")


if __name__ == "__main__":
    assemble()
