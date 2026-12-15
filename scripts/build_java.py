# SPDX-License-Identifier: GPL-3.0-only
"""Compile the Java storage process from source and package it for PassMan."""

from pathlib import Path
import shutil
import subprocess
import tempfile


CORE = Path(__file__).resolve().parents[1] / "core"


def main() -> None:
    for command in ("java", "javac", "jar"):
        if not shutil.which(command):
            raise SystemExit(f"Missing {command}. Install JDK 21 and add its bin folder to PATH.")

    sources = sorted((CORE / "java").glob("*.java"))
    if not sources:
        raise SystemExit("No Java sources found in core/java.")

    # Keep previous builds intact if compilation or packaging fails.
    with tempfile.TemporaryDirectory(dir=CORE) as tmp:
        build = Path(tmp)
        classes = build / "classes"
        classes.mkdir()
        output = build / "BookManager.jar"
        subprocess.run(
            ["javac", "-encoding", "UTF-8", "-d", classes, *sources], check=True
        )
        subprocess.run(
            ["jar", "--create", "--file", output, "--main-class", "BookManager",
             "-C", classes, "."],
            check=True,
        )
        output.replace(CORE / output.name)
    print("Built core/BookManager.jar")


if __name__ == "__main__":
    main()
