"""Offline checks for the public snapshot. No external services are called."""
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def main():
    notebooks = sorted((ROOT / "notebooks").glob("*.ipynb"))
    if len(notebooks) != 5:
        raise ValueError("Expected five archived notebooks")
    for path in notebooks:
        nb = json.loads(path.read_text(encoding="utf-8"))
        for i, cell in enumerate(nb["cells"]):
            if cell.get("outputs") or cell.get("execution_count") is not None or cell.get("attachments"):
                raise ValueError(f"Clear notebook output before sharing {path.name}, cell {i}")
            if cell["cell_type"] == "code":
                compile("".join(cell["source"]), f"{path.name} cell {i}", "exec")
    print("All five notebook sources compiled with no saved outputs.", flush=True)
    code = (ROOT / "bot" / "Code.gs").read_text(encoding="utf-8")
    subprocess.run(["node"], input=(code + "\ntestV18();\n").encode(), check=True, timeout=30)


if __name__ == "__main__":
    main()
