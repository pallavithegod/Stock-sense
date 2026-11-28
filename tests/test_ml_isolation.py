"""The free-tier boundary: training libraries must never reach the Render web service."""

from __future__ import annotations

import ast
import subprocess
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRAINING_ONLY = ("sklearn", "scipy", "statsmodels", "arch", "lightgbm", "xgboost", "torch", "tensorflow")
TRAINING_DISTRIBUTIONS = ("scikit-learn", "scipy", "statsmodels", "arch", "lightgbm", "xgboost", "torch", "tensorflow")

BLOCKER = f"""
import sys
BLOCKED = {TRAINING_ONLY!r}
class Blocker:
    def find_spec(self, name, path=None, target=None):
        if name.split('.')[0] in BLOCKED:
            raise ImportError(name + ' is a training-only library and must not be imported by the web app')
sys.meta_path.insert(0, Blocker())
"""


def test_web_app_and_harness_start_with_every_training_library_blocked():
    code = BLOCKER + """
from backend.app import create_app
import backend.ml.baselines, backend.ml.evaluation
create_app()
loaded = sorted(m for m in sys.modules if m.split('.')[0] in BLOCKED)
assert not loaded, loaded
print('ok')
"""
    env = {
        "APP_ENV": "testing",
        "TESTING": "True",
        "DISABLE_STARTUP_NETWORK": "True",
        "PYTHON_DOTENV_DISABLED": "1",
        "OPEN_BROWSER": "False",
        "PYTHONPATH": str(ROOT),
        "SYSTEMROOT": __import__("os").environ.get("SYSTEMROOT", ""),
        "PATH": __import__("os").environ.get("PATH", ""),
    }
    result = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=ROOT, env=env, timeout=120)

    assert result.returncode == 0, result.stderr[-1500:]
    assert result.stdout.strip().endswith("ok")


def test_the_import_blocker_itself_works():
    """Guards against the isolation test passing vacuously."""
    for module in ("scipy", "sklearn", "arch"):
        result = subprocess.run(
            [sys.executable, "-c", BLOCKER + f"import {module}"], capture_output=True, text=True, cwd=ROOT, timeout=60
        )

        assert result.returncode != 0
        assert "training-only library" in result.stderr, result.stderr[-300:]


def _imported_top_level_modules(path: Path) -> set[str]:
    """Modules imported at module level (not inside a function, where lazy import is allowed)."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    found: set[str] = set()
    for node in tree.body:
        for child in ast.walk(node) if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) else []:
            if isinstance(child, ast.Import):
                found |= {alias.name.split(".")[0] for alias in child.names}
            elif isinstance(child, ast.ImportFrom) and child.module and not child.level:
                found.add(child.module.split(".")[0])
    return found


def test_backend_has_no_module_level_import_of_a_training_library():
    offenders = {}
    for path in (ROOT / "backend").rglob("*.py"):
        bad = _imported_top_level_modules(path) & set(TRAINING_ONLY)
        if bad:
            offenders[str(path.relative_to(ROOT))] = sorted(bad)

    assert offenders == {}, "import training libraries lazily inside the training path only"


def test_training_libraries_are_not_runtime_dependencies():
    config = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    runtime = {requirement.split("=")[0].split("[")[0].strip().lower() for requirement in config["project"]["dependencies"]}
    extras = config["project"]["optional-dependencies"]

    assert runtime.isdisjoint(TRAINING_DISTRIBUTIONS)
    assert {"arch", "scikit-learn", "scipy"} <= {r.split("=")[0].lower() for r in extras["train"]}
    assert "train" not in extras["dev"]


def test_render_image_installs_the_base_package_only():
    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    installs = [line for line in dockerfile.splitlines() if "pip install" in line]

    assert installs, "Dockerfile should install the package"
    assert all("[train]" not in line and "[dev" not in line for line in installs), installs
    for requirements in ("requirements.txt",):
        text = (ROOT / requirements).read_text(encoding="utf-8")
        assert "train" not in text
