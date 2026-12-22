import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import tomllib
import unittest

SOURCE = Path(__file__).resolve().parents[1] / 'install.py'
spec = importlib.util.spec_from_file_location('install', SOURCE)
install = importlib.util.module_from_spec(spec)
spec.loader.exec_module(install)


class InstallTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.project = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def run_install(self, **kwargs):
        kwargs.setdefault('rev', 'test')
        return install.install(self.project, **kwargs)

    def test_installs_skill_references_and_agents_for_both_hosts(self):
        report = self.run_install()
        self.assertFalse(report['skipped'])
        for skill in ('.claude/skills/maxbot-team', '.agents/skills/maxbot-team'):
            text = (self.project / skill / 'SKILL.md').read_text(encoding='utf-8')
            self.assertTrue(text.startswith('---\nname: maxbot-team\ndescription: '))
            for name in install.REFERENCES:
                self.assertEqual((self.project / skill / name).read_text(encoding='utf-8'),
                                 (install.ROOT / name).read_text(encoding='utf-8'))
        roles = install.roles((install.ROOT / 'TEAM.md').read_text(encoding='utf-8'))
        self.assertEqual(len(roles), 14)
        self.assertNotIn('ted', [role[0] for role in roles])
        sam = (self.project / '.claude/agents/maxbot-sam.md').read_text(encoding='utf-8')
        self.assertIn('name: maxbot-sam', sam)
        self.assertNotIn('tools:', sam)
        popo = (self.project / '.claude/agents/maxbot-popo.md').read_text(encoding='utf-8')
        self.assertIn('tools: Read, Grep, Glob, WebFetch, WebSearch', popo)
        codex = tomllib.loads((self.project / '.codex/agents/maxbot-popo.toml').read_text(encoding='utf-8'))
        self.assertEqual(codex['name'], 'maxbot-popo')
        self.assertEqual(codex['sandbox_mode'], 'read-only')
        self.assertIn('You are Popo', codex['developer_instructions'])
        frank = (self.project / '.claude/agents/maxbot-frank.md').read_text(encoding='utf-8')
        self.assertNotIn('tools:', frank)
        self.assertIn("owner's own typed word", frank)
        self.assertIn("Only the FloorTest Desk session that currently holds the role, as FloorTest's own handoff notes say, merges.", frank)
        for skill in ('.claude/skills/maxbot-team', '.agents/skills/maxbot-team'):
            agreement = (self.project / skill / 'WORKING-AGREEMENT.md').read_text(encoding='utf-8')
            self.assertIn("No other session merges or ships in FloorTest, and no helper or specialist started inside any session does, including inside the Desk's own; they support the Desk.", agreement)
        for path in self.project.rglob('*'):
            if path.is_file():
                text = path.read_text(encoding='utf-8')
                # No credential or private host paths are installed.
                for marker in ('GH_TOKEN', '~/.config/', 'TOKEN_FILE'):
                    self.assertNotIn(marker, text, path)
        self.assertTrue((self.project / '.codex/agents/maxbot-lawyer-k.toml').exists())
        manifest = json.loads((self.project / '.maxbot/install.json').read_text(encoding='utf-8'))
        self.assertEqual(manifest['revision'], 'test')
        self.assertEqual(len(manifest['files']), len(report['written']))

    def test_rerun_is_a_no_op(self):
        first = self.run_install()
        second = self.run_install()
        self.assertEqual(second['written'], [])
        self.assertEqual(len(second['unchanged']), len(first['written']))

    def test_project_edits_are_preserved_unless_forced(self):
        self.run_install()
        edited = self.project / '.claude/agents/maxbot-sam.md'
        edited.write_text('project-specific Sam', encoding='utf-8')
        report = self.run_install(rev='newer')
        self.assertIn('.claude/agents/maxbot-sam.md', report['skipped'])
        self.assertEqual(edited.read_text(encoding='utf-8'), 'project-specific Sam')
        # Untouched installed files still update to the new revision.
        self.assertIn('.claude/skills/maxbot-team/SKILL.md', report['written'])
        self.run_install(force=True)
        self.assertIn('You are Sam', edited.read_text(encoding='utf-8'))

    def test_existing_unmanaged_file_is_not_overwritten(self):
        target = self.project / '.claude/agents/maxbot-pho.md'
        target.parent.mkdir(parents=True)
        target.write_text('mine', encoding='utf-8')
        report = self.run_install()
        self.assertIn('.claude/agents/maxbot-pho.md', report['skipped'])
        self.assertEqual(target.read_text(encoding='utf-8'), 'mine')

    def test_dry_run_writes_nothing(self):
        report = self.run_install(dry_run=True)
        self.assertTrue(report['written'])
        self.assertEqual(list(self.project.iterdir()), [])

    def test_single_host_and_removal_of_dropped_files(self):
        self.run_install()
        report = install.install(self.project, hosts=('claude',), rev='test')
        self.assertFalse((self.project / '.codex/agents/maxbot-sam.toml').exists())
        self.assertIn('.codex/agents/maxbot-sam.toml', report['removed'])
        self.assertTrue((self.project / '.claude/agents/maxbot-sam.md').exists())

    def test_refuses_symlinked_destination(self):
        outside = tempfile.TemporaryDirectory()
        self.addCleanup(outside.cleanup)
        os.symlink(outside.name, self.project / '.claude')
        with self.assertRaises(ValueError):
            self.run_install()
        self.assertEqual(list(Path(outside.name).iterdir()), [])

    def test_cli(self):
        result = subprocess.run([sys.executable, str(SOURCE), str(self.project), '--host', 'codex'],
                                capture_output=True, text=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Wrote', result.stdout)
        self.assertTrue((self.project / '.agents/skills/maxbot-team/SKILL.md').exists())
        self.assertFalse((self.project / '.claude').exists())


if __name__ == '__main__':
    unittest.main()
