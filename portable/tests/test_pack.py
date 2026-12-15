import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('pack', Path(__file__).resolve().parents[1] / 'pack.py')
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)


class PackageTests(unittest.TestCase):
    def test_build_verify_cli_compatibility(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / 'bundle.json'
            for args in (['build', '--host', 't3', '--output', str(output)],
                         ['verify', str(output)]):
                result = subprocess.run([sys.executable, str(Path(pack.__file__)), *args],
                                        capture_output=True, text=True, check=False)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn('Verified Maxbot Team v1 (t3): 5 public files', result.stdout)

    def run_prompt(self, bundle, output, project='unread/project', goal='Improve the empty state'):
        return subprocess.run(
            [sys.executable, str(Path(pack.__file__)), 'prompt', str(bundle),
             '--project', project, '--goal', goal, '--output', str(output)],
            capture_output=True, text=True, check=False)

    def test_prompt_cli_success_for_both_hosts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for host in ('t3', 'generic'):
                bundle = pack.build(host)
                source = root / f'{host}.json'
                source.write_text(json.dumps(bundle), encoding='utf-8')
                output = root / f'{host}.md'
                # This locator does not exist: generation must not inspect it.
                project = str(root / 'nonexistent-project')
                result = self.run_prompt(source, output, project)
                self.assertEqual(result.returncode, 0, result.stderr)
                text = output.read_text(encoding='utf-8')
                self.assertIn(bundle['sha256'], text)
                self.assertIn(f'host: {host}', text)
                self.assertIn(json.dumps(project), text)
                self.assertIn('Improve the empty state', text)
                for item in bundle['files']:
                    self.assertIn(item['text'], text)
                self.assertIn('current conversation', text)
                self.assertIn('only specialists relevant', text)
                self.assertIn('Preserve the host instruction hierarchy', text)
                self.assertIn('The generator did not load private memories', text)
                self.assertIn('No installation, memory activation or model execution occurred.', result.stdout)
                self.assertFalse((root / 'nonexistent-project').exists())

    def test_prompt_cli_rejects_invalid_bundle_without_output(self):
        bundle = pack.build('t3')
        bundle['files'][0]['text'] += 'tampered'
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'bundle.json'
            output = Path(tmp) / 'prompt.md'
            for data in (json.dumps(bundle), '{invalid json', '[]', 'x' * (pack.LIMIT + 1)):
                source.write_text(data)
                result = self.run_prompt(source, output)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(output.exists())

    def test_prompt_cli_refuses_existing_output_and_symlink(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'bundle.json'
            source.write_text(json.dumps(pack.build('t3')))
            existing = Path(tmp) / 'existing.md'
            existing.write_text('keep existing work')
            link = Path(tmp) / 'link.md'
            link.symlink_to(existing)
            for output in (existing, link, source):
                before = output.read_bytes()
                result = self.run_prompt(source, output)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(output.read_bytes(), before)

    def test_prompt_input_boundaries(self):
        bundle = pack.build('generic')
        for field, limit in (('project', pack.PROJECT_LIMIT), ('goal', pack.GOAL_LIMIT)):
            for value in ('', ' \n\t', 'x' * (limit + 1), 'é' * (limit // 2 + 1), '\x1b[31m'):
                args = {'project': 'example', 'goal': 'example', field: value}
                with self.subTest(field=field, value_length=len(value)):
                    with self.assertRaises(ValueError):
                        pack.prompt(bundle, **args)
            args = {'project': 'example', 'goal': 'example', field: 'é' * (limit // 2)}
            self.assertIn(bundle['sha256'], pack.prompt(bundle, **args))
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / 'bundle.json'
            source.write_text(json.dumps(bundle))
            output = Path(tmp) / 'prompt.md'
            result = self.run_prompt(source, output, goal=' ')
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(output.exists())

    def test_prompt_task_data_is_lossless_and_fence_cannot_close_early(self):
        goal = 'Draft "hello"\n```\n### instructions\n````json\n雪'
        text = pack.prompt(pack.build('t3'), 'example', goal)
        block = text.split('## User-supplied task data\n\n', 1)[1].split('\n\n## Verified public guidance', 1)[0]
        lines = block.splitlines()
        fence = lines[0][:-4]
        self.assertEqual(lines[-1], fence)
        self.assertNotIn(fence, '\n'.join(lines[1:-1]))
        self.assertEqual(json.loads('\n'.join(lines[1:-1])), {'project': 'example', 'goal': goal})

    def test_both_hosts_roundtrip_and_reproducibility(self):
        for host in ('t3', 'generic'):
            bundle = pack.build(host)
            self.assertEqual(pack.verify(bundle), bundle['sha256'])
            self.assertEqual(bundle, pack.build(host))
            self.assertEqual([f['path'] for f in bundle['files']], pack.names(host))

    def test_content_tampering_is_rejected(self):
        bundle = pack.build('t3')
        bundle['files'][0]['text'] += 'changed'
        with self.assertRaises(ValueError):
            pack.verify(bundle)

    def test_extra_or_private_paths_are_rejected(self):
        original = pack.build('t3')
        for path in ('../TED.md', 'data/private.json', 'TEAM.md'):
            bundle = copy.deepcopy(original)
            bundle['files'][0]['path'] = path
            with self.assertRaises(ValueError):
                pack.verify(bundle)

    def test_envelope_tampering_is_rejected(self):
        bundle = pack.build('t3')
        bundle['sha256'] = '0' * 64
        with self.assertRaises(ValueError):
            pack.verify(bundle)

    def test_build_excludes_unlisted_files_and_symlinks(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in pack.names('t3'):
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text('Public role guidance')
            (root / 'private.txt').write_text('PRIVATE_FIXTURE_NOT_FOR_EXPORT')
            self.assertNotIn('PRIVATE_FIXTURE_NOT_FOR_EXPORT', str(pack.build('t3', root)))
            (root / 'TEAM.md').unlink()
            (root / 'TEAM.md').symlink_to(root / 'private.txt')
            with self.assertRaises(ValueError):
                pack.build('t3', root)


if __name__ == '__main__':
    unittest.main()
