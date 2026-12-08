"""Unit tests for mechanically verifiable repository invariants from CLAUDE.md."""

import json
import re
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


class TestRepoInvariants(unittest.TestCase):
    def test_no_literal_replacement_char_in_runtime_source(self) -> None:
        """src/runtime/ must not contain literal U+FFFD (rolldown strips allowlist comments)."""
        runtime_dir = REPO_ROOT / "src" / "runtime"
        self.assertTrue(runtime_dir.is_dir(), f"Missing {runtime_dir}")
        offenders: list[str] = []
        for path in sorted(runtime_dir.rglob("*.js")):
            text = path.read_text(encoding="utf-8")
            if "\ufffd" in text:
                offenders.append(str(path.relative_to(REPO_ROOT)))
        self.assertEqual(offenders, [], f"Literal U+FFFD found in: {offenders}")

    def test_package_json_and_lock_versions_match(self) -> None:
        """package.json and package-lock.json must declare the same version."""
        pkg = json.loads((REPO_ROOT / "package.json").read_text(encoding="utf-8"))
        lock = json.loads((REPO_ROOT / "package-lock.json").read_text(encoding="utf-8"))
        self.assertEqual(pkg["version"], lock["version"])
        root_pkg = lock.get("packages", {}).get("", {})
        if "version" in root_pkg:
            self.assertEqual(pkg["version"], root_pkg["version"])

    def test_citation_and_changelog_versions_match(self) -> None:
        """CITATION.cff version must match the latest release heading in CHANGELOG.md."""
        citation = (REPO_ROOT / "CITATION.cff").read_text(encoding="utf-8")
        m_cit = re.search(r"^version:\s*(\S+)", citation, re.MULTILINE)
        self.assertIsNotNone(m_cit, "version: not found in CITATION.cff")

        changelog = (REPO_ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
        m_chg = re.search(r"^##\s+\[?v?(\d+\.\d+\.\d+)\]?", changelog, re.MULTILINE)
        self.assertIsNotNone(m_chg, "No release heading found in CHANGELOG.md")
        self.assertEqual(m_cit.group(1), m_chg.group(1))


if __name__ == "__main__":
    unittest.main()
