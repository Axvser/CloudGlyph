#!/usr/bin/env python3
"""
CloudGlyph Template Sync Script
Syncs the local repository with the latest remote template, preserving user documents.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

# ---- Configuration ----
# Paths that are USER-owned in a child wiki repo and must never be overwritten by a sync:
# the wiki content itself, and the local config (site title in site.json, the language map in
# languages.json). Everything else (app code, skills, validators) is replaced from the template.
#
# The legacy src/CloudGlyph/Assets/* entries are kept for one release: an existing child repo
# may still run its OLD copy of this script first, and that copy only knows those paths. The
# migration below moves them to the root Assets/ layout before the new sync runs.
PRESERVE_RELATIVES = (
    "Assets/Docs/content",
    "Assets/Docs/config",
    "src/CloudGlyph/Assets/Docs/content",
    "src/CloudGlyph/Assets/Docs/config",
)
# A tracked root file the static viewer reads at runtime and the template must never replace.
PRESERVE_FILES = {"config.json"}
PRESERVE_PARTS = [tuple(Path(p).parts) for p in PRESERVE_RELATIVES]
IGNORE_DIRS = {".git", "bin", "obj", ".vs", "node_modules", "dist", ".vite"}
# `.gitattributes` is repo-owned; plantuml.jar is a locally downloaded validator artifact
# (gitignored) that must survive a sync instead of being pruned as "not in the template".
IGNORE_FILES = {".gitattributes", "plantuml.jar"}


def is_preserved(rel_parts: tuple[str, ...]) -> bool:
    """True for user-owned paths (content/config trees and the root config.json)."""
    if rel_parts and rel_parts[0] in PRESERVE_FILES:
        return True
    return any(rel_parts[: len(pp)] == pp for pp in PRESERVE_PARTS)


REPO_URL = "https://github.com/Axvser/CloudGlyph.git"
BRANCH = "master"


def log(msg: str) -> None:
    print(f"[sync] {msg}", flush=True)


def run_git(cmd: list[str], cwd: Path | None = None, check: bool = True) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(["git", *cmd], cwd=cwd, capture_output=True, text=True, check=check)
    except FileNotFoundError:
        log("ERROR: 'git' command not found. Please install Git.")
        sys.exit(1)
    except subprocess.CalledProcessError as exc:
        stderr = exc.stderr.strip() if exc.stderr else "(no stderr)"
        log(f"ERROR: git {' '.join(cmd)} failed (exit {exc.returncode}):")
        for line in stderr.splitlines():
            log(f"  git: {line}")
        sys.exit(1)


# Legacy layout -> shared layout. The legacy files win on conflicts: they are the user's wiki,
# while Assets/ may contain a template seed copied by an older sync run.
LEGACY_ASSET_DIRS = (
    ("src/CloudGlyph/Assets/Docs/content", "Assets/Docs/content"),
    ("src/CloudGlyph/Assets/Docs/config", "Assets/Docs/config"),
    ("src/CloudGlyph/Assets/Fonts", "Assets/Fonts"),
)
LEGACY_ASSET_FILES = (
    ("src/CloudGlyph/Assets/avalonia-logo.ico", "Assets/avalonia-logo.ico"),
    ("src/CloudGlyph/Assets/Docs/scripts/plantuml.jar", "Assets/Docs/scripts/plantuml.jar"),
)


def migrate_legacy_assets(repo_root: Path) -> None:
    """Move an existing child repo's assets from src/CloudGlyph/Assets to root Assets/.

    This runs before the clone/cleanup. Without it, the cleanup would see the old tree as
    absent from the new template and delete the user's wiki content.
    """
    for old_rel, new_rel in LEGACY_ASSET_DIRS:
        old, new = repo_root / old_rel, repo_root / new_rel
        if not old.is_dir():
            continue
        new.mkdir(parents=True, exist_ok=True)
        log(f"Migrating {old_rel} -> {new_rel} (legacy files win on conflicts)")
        shutil.copytree(old, new, dirs_exist_ok=True)
        shutil.rmtree(old)
    for old_rel, new_rel in LEGACY_ASSET_FILES:
        old, new = repo_root / old_rel, repo_root / new_rel
        if not old.is_file():
            continue
        new.parent.mkdir(parents=True, exist_ok=True)
        log(f"Migrating {old_rel} -> {new_rel}")
        shutil.copy2(old, new)
        old.unlink()
    legacy_root = repo_root / "src/CloudGlyph/Assets"
    if legacy_root.is_dir() and not any(legacy_root.iterdir()):
        legacy_root.rmdir()
        log("Removed empty src/CloudGlyph/Assets")


def seed_root_config(repo_root: Path, source: Path) -> None:
    """Copy the template's config.json only when the child has none; never overwrite it."""
    target = repo_root / "config.json"
    if target.exists():
        return
    template = source / "config.json"
    if template.is_file():
        log("Seeding root config.json from the template (it did not exist locally)")
        shutil.copy2(template, target)


def clone_to_temp(repo_root: Path) -> Path:
    """Clone the repository to a temporary directory and return its path."""
    tmp = Path(tempfile.mkdtemp(prefix="cloudglyph_sync_"))
    log(f"Cloning into temporary directory: {tmp}")
    run_git(["clone", "--branch", BRANCH, REPO_URL, str(tmp)])
    return tmp


def sync_files(source: Path, target: Path) -> None:
    """Copy all files from source to target, preserving user-owned paths and ignoring build artifacts."""

    for pr in PRESERVE_RELATIVES:
        log(f"Preserving user-owned: {pr}")

    for src_path in source.rglob("*"):
        # Normalize to relative path
        rel = src_path.relative_to(source)
        parts = rel.parts

        # Skip ignored root-level files
        if rel.name in IGNORE_FILES:
            continue

        # Skip if any component in the relative path is an ignored directory
        if any(part in IGNORE_DIRS for part in parts):
            continue

        # Skip the user-owned preserve paths and everything under them
        if is_preserved(parts):
            continue

        dst_path = target / rel

        if src_path.is_dir():
            dst_path.mkdir(parents=True, exist_ok=True)
        else:
            dst_path.parent.mkdir(parents=True, exist_ok=True)
            try:
                shutil.copy2(src_path, dst_path)
                log(f"  Copied: {rel}")
            except Exception as e:
                log(f"  WARNING: Could not copy {rel}: {e}")

    # Remove target entries absent from the template, outside the user-owned preserve area.
    # os.walk (not rglob) lets us prune ignored directories before descending, so a large
    # src/web/node_modules or bin/obj is never traversed.
    log("Cleaning up stale files...")
    for root, dirnames, filenames in os.walk(target, topdown=True):
        root_path = Path(root)
        kept_dirs: list[str] = []
        for dirname in dirnames:
            if dirname in IGNORE_DIRS:
                continue
            rel = (root_path / dirname).relative_to(target)
            if is_preserved(rel.parts):
                continue
            if not (source / rel).exists():
                try:
                    shutil.rmtree(root_path / dirname)
                    log(f"  Removed dir: {rel}")
                except Exception as e:
                    log(f"  WARNING: Could not remove {rel}: {e}")
                continue
            kept_dirs.append(dirname)
        dirnames[:] = kept_dirs

        for filename in filenames:
            if filename in IGNORE_FILES:
                continue
            rel = (root_path / filename).relative_to(target)
            if is_preserved(rel.parts):
                continue
            if not (source / rel).exists():
                try:
                    (root_path / filename).unlink()
                    log(f"  Removed file: {rel}")
                except Exception as e:
                    log(f"  WARNING: Could not remove {rel}: {e}")

    log("Sync complete.")


def main() -> None:
    repo_root = Path(__file__).resolve().parent

    # A submodule checkout stores .git as a file, not a directory.
    has_git = (repo_root / ".git").exists()
    if not has_git:
        log("Warning: No .git directory found. Template files will be synced, but version history (.git) will not be copied.")

    if not shutil.which("git"):
        log("ERROR: Git is not installed or not in PATH.")
        sys.exit(1)

    log(f"Repository root: {repo_root}")

    # Move the pre-shared-layout tree before cleanup can see it as stale.
    migrate_legacy_assets(repo_root)

    # Clone template to temp directory and sync
    tmp = clone_to_temp(repo_root)

    try:
        # Seed the preserved root config only when the child has none.
        seed_root_config(repo_root, tmp)
        # Sync files from template to local repository
        sync_files(tmp, repo_root)
    finally:
        # Cleanup temp directory
        log(f"Cleaning up temporary directory: {tmp}")
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
