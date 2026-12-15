#!/usr/bin/env python3
"""Owner-run, standard-library-only Hermes document export. No API, CLI or model calls."""
import argparse
import errno
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import stat
import sys
from datetime import datetime, timezone

MAX_FILE = 256_000
MAX_BUNDLE = 800_000
MAX_RECORDS = 500
MAX_FILES = 4000
MAX_TOTAL = 16_000_000
ALIASES = {'chief': 'ted', 'fred': 'archivist', 'frank': 'scout', 'ben': 'finance',
           'mimi': 'marketing', 'paul': 'support', 'kojo': 'sales', 'lawyer-k': 'legal',
           'sam': 'tester', 'qa': 'tester', 'jessy': 'designer', 'builder': 'pho', 'inbox': 'ama'}
SENSITIVE_NAME = re.compile(r'(^|[._-])(credentials?|secrets?|tokens?|passwords?|auth|oauth|cookies?|sessions?)([._-]|$)', re.I)
# These are leak indicators, not a guarantee that arbitrary prose contains no secrets.
SECRET = re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-|ghp_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{16,}|\bAKIA[0-9A-Z]{16}\b|\bBearer\s+[A-Za-z0-9._~+/-]{16,}|\b(?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|password|secret)\s*[:=]\s*[\"\']?[A-Za-z0-9/+_.-]{16,}', re.I)


class ExportError(Exception):
    """A fixed diagnostic authored here, never a source-content exception."""


def agent_id(value):
    value = value.strip().lower()
    value = ALIASES.get(value, value)
    if not re.fullmatch(r'[a-z][a-z0-9-]{0,63}', value):
        raise ExportError('Invalid agent identifier.')
    return value


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def read_selected(home, relative):
    """Open each component without following links; never read credentials by discovery."""
    parts = Path(relative).parts
    if not parts or any(p in ('.', '..') or p.startswith('.') or SENSITIVE_NAME.search(p) for p in parts):
        return None, 'excluded-name'
    directory = os.open(home, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    fd = None
    try:
        for part in parts[:-1]:
            next_dir = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=directory)
            os.close(directory)
            directory = next_dir
        fd = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
        before = os.fstat(fd)
        if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
            return None, 'not-single-regular-file'
        if before.st_size > MAX_FILE:
            return None, 'file-too-large'
        chunks = []
        total = 0
        while total <= MAX_FILE:
            chunk = os.read(fd, min(65536, MAX_FILE + 1 - total))
            if not chunk:
                break
            chunks.append(chunk)
            total += len(chunk)
        after = os.fstat(fd)
        if total > MAX_FILE:
            return None, 'file-too-large'
        if (before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_size, after.st_mtime_ns, after.st_ctime_ns):
            return None, 'file-changed-during-read'
        raw = b''.join(chunks)
        try:
            text = raw.decode('utf-8')
        except UnicodeDecodeError:
            return None, 'not-utf8'
        if not text.strip():
            return None, 'empty'
        if '\x00' in text or any(ord(c) < 32 and c not in '\n\r\t' for c in text):
            return None, 'non-text-content'
        if SECRET.search(text):
            return None, 'possible-secret-content'
        return text, None
    except FileNotFoundError:
        return None, 'missing'
    except OSError:
        return None, 'unreadable-or-linked'
    finally:
        if fd is not None:
            os.close(fd)
        os.close(directory)


def selections(home, limits, skip_skills=False, skill_dir=None):
    # No config files, databases, history, environment, auth, pending approvals or scripts.
    yield 'SOUL.md', 'role'
    yield 'AGENTS.md', 'role'
    yield 'memories/MEMORY.md', 'memory'
    yield 'memories/USER.md', 'memory'
    if skip_skills:
        limits.append({'reason': 'skills-not-selected'})
        return
    skills = home / 'skills'
    if skills.is_symlink():
        limits.append({'reason': 'linked-skills-root-not-selected'})
        return
    if skill_dir:
        parts = Path(skill_dir).parts
        if Path(skill_dir).is_absolute() or not parts or any(p in ('.', '..') or p.startswith('.') or SENSITIVE_NAME.search(p) for p in parts):
            raise ExportError('Skill directory must be a relative non-sensitive path within skills.')
        for part in parts:
            skills = skills / part
            if skills.is_symlink():
                raise ExportError('Selected skill directory is linked.')
        if not skills.is_dir():
            raise ExportError('Selected skill directory does not exist.')
    if not skills.is_dir() or skills.is_symlink():
        return
    count = 0
    for directory, dirs, files in os.walk(skills, followlinks=False):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.') and not SENSITIVE_NAME.search(d)
                         and d not in ('node_modules', '__pycache__', 'venv')
                         and not (Path(directory) / d).is_symlink())
        if len(Path(directory).relative_to(skills).parts) >= 8:
            dirs[:] = []
        for name in sorted(files, key=lambda n: (n != 'SKILL.md', n)):
            count += 1
            if count > MAX_FILES:
                limits.append({'reason': 'skill-scan-limit', 'limit': MAX_FILES,
                               'stoppedBefore': str((Path(directory) / name).relative_to(home))})
                return
            # Include Markdown procedures and references, never executable companion assets.
            if name.lower().endswith('.md'):
                yield str((Path(directory) / name).relative_to(home)), 'skill'


def collect(home, agent, label, skip_skills=False, skill_dir=None):
    records, files = [], []
    total_bytes = 0
    source = {'system': 'hermes', 'reference': f'Owner-selected Hermes home: {home}'}
    if len(source['reference']) > 1000:
        raise ExportError('Source reference too long.')
    limits = []
    for relative, kind in selections(home, limits, skip_skills, skill_dir):
        ref = f'{label}/{relative}'
        if len(ref) > 950:
            raise ExportError('Source file reference too long.')
        text, reason = read_selected(home, relative)
        if reason:
            files.append({'agent': agent, 'path': ref, 'status': 'skipped', 'reason': reason})
            continue
        length = len(text.encode('utf-8'))
        if total_bytes + length > MAX_TOTAL:
            limits.append({'reason': 'document-byte-limit', 'limit': MAX_TOTAL, 'stoppedBefore': relative})
            break
        total_bytes += length
        digest = hashlib.sha256(text.encode('utf-8')).hexdigest()
        # At most 22,000 UTF-16 code units, below Maxbot's 24,000-character record limit.
        parts = [text[i:i + 11000] for i in range(0, len(text), 11000)]
        for index, part in enumerate(parts):
            record_id = 'hermes-' + hashlib.sha256(ref.encode('utf-8')).hexdigest()[:24] + f'-{index + 1:04d}'
            records.append({'id': record_id, 'agent': agent, 'kind': kind, 'text': part,
                            'sourceRef': f'{ref} (part {index + 1}/{len(parts)})',
                            'sourceApproval': 'unknown', 'provenance': source})
        files.append({'agent': agent, 'path': ref, 'status': 'included', 'sha256': digest, 'parts': len(parts)})
    return records, files, limits


def export(home, agent, output, profiles=(), owner=None, skip_skills=False, skill_dir=None):
    home = Path(home).absolute()
    if home.is_symlink():
        raise ExportError('Selected home is a symlink. Select its real Hermes home directory explicitly.')
    if not home.is_dir():
        raise ExportError('Selected Hermes home does not exist or is not an accessible directory.')
    home = home.resolve()
    output = Path(output).absolute()
    # Output must be new and outside every input home; no overwrites or source changes.
    parent = output.parent.resolve(strict=True)
    output = parent / output.name
    if output == home or home in output.parents:
        raise ExportError('Output must be outside the source home.')
    if output.exists() or output.is_symlink():
        raise ExportError('Output already exists; choose a new directory.')
    agent = agent_id(agent)
    homes = [(home, agent, 'default')]
    mapped = set()
    for mapping in profiles:
        name, separator, who = mapping.partition('=')
        if not separator or not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', name) or name in mapped:
            raise ExportError('Use a unique --profile directory-name=agent-id mapping.')
        mapped.add(name)
        profile = home / 'profiles' / name
        if (home / 'profiles').is_symlink() or profile.is_symlink() or not profile.is_dir():
            raise ExportError('Selected profile is missing or linked.')
        homes.append((profile, agent_id(who), f'profiles/{name}'))
    target_owner = pwd.getpwnam(owner) if owner else None
    if target_owner and target_owner.pw_uid != os.geteuid() and os.geteuid() != 0:
        raise ExportError('Changing export ownership requires owner-run sudo.')
    records, files = [], []
    selection_limits = []
    total_bytes = 0
    for selected, who, label in homes:
        new_records, new_files, limits = collect(selected, who, label, skip_skills, skill_dir)
        selection_limits.extend({'agent': who, 'home': label, **limit} for limit in limits)
        total_bytes += sum(len(r['text'].encode('utf-8')) for r in new_records)
        if total_bytes > MAX_TOTAL:
            raise ExportError('Export exceeds total document budget; export agents separately.')
        records.extend(new_records)
        files.extend(new_files)
    available = []
    directory = home / 'profiles'
    if directory.is_dir() and not directory.is_symlink():
        available = sorted(p.name for p in directory.iterdir() if p.is_dir() and not p.is_symlink())
    skill_directories = []
    for selected, who, label in homes:
        root = selected / 'skills'
        names, truncated = [], False
        if root.is_dir() and not root.is_symlink():
            with os.scandir(root) as entries:
                for index, entry in enumerate(entries):
                    if index >= 1000:
                        truncated = True
                        break
                    if not entry.name.startswith('.') and not SENSITIVE_NAME.search(entry.name) and entry.is_dir(follow_symlinks=False):
                        names.append(entry.name)
        skill_directories.append({'agent': who, 'home': label, 'directories': sorted(names), 'truncated': truncated})
    bundles = []
    source = {'system': 'hermes', 'reference': 'Owner-run document export; original per-record home retained'}
    current = {'version': 1, 'source': source, 'records': []}
    for record in records:
        proposed = {**current, 'records': [*current['records'], record]}
        if current['records'] and (len(proposed['records']) > MAX_RECORDS or len(encode(proposed)) > MAX_BUNDLE):
            bundles.append(current)
            current = {'version': 1, 'source': source, 'records': []}
        current['records'].append(record)
    if current['records']:
        bundles.append(current)
    report = {'version': 1, 'createdAt': datetime.now(timezone.utc).isoformat(), 'records': len(records),
              'files': files, 'availableProfiles': available, 'selectedProfiles': sorted(mapped),
              'selectionLimits': selection_limits, 'partial': bool(selection_limits),
              'skillDirectory': skill_dir, 'skillsSelected': not skip_skills,
              'availableSkillDirectories': skill_directories,
              'omittedScope': ['credentials/config/environment', 'conversation history and databases', 'pending approvals and lesson approval state', 'skill scripts, binaries and other non-Markdown assets', 'external/symlinked skill directories', 'unmapped profiles'],
              'sourceApproval': 'unknown for every record; export does not activate anything',
              'secretScreening': 'Known filenames and common credential patterns excluded. Not a guarantee; owner must privately review before import.',
              'snapshot': 'Per-file stable reads, not an atomic live-home backup. For a consistent snapshot, stop writes through your normal owner controls first.',
              'bundles': []}
    output.mkdir(mode=0o700)
    os.chmod(output, 0o700)
    def write(name, value):
        raw = encode(value)
        path = output / name
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw)
        if target_owner:
            os.chown(path, target_owner.pw_uid, target_owner.pw_gid)
        return raw
    for index, bundle in enumerate(bundles):
        name = f'bundle-{index + 1:03d}.json'
        raw = write(name, bundle)
        report['bundles'].append({'file': name, 'records': len(bundle['records']), 'sha256': hashlib.sha256(raw).hexdigest()})
    write('report.json', report)
    if target_owner:
        os.chown(output, target_owner.pw_uid, target_owner.pw_gid)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--home', required=True, help='Owner-selected Hermes home (read-only)')
    parser.add_argument('--agent', required=True, help='Agent owning the default home, e.g. ted')
    parser.add_argument('--output', required=True, help='New private directory outside the source')
    parser.add_argument('--profile', action='append', default=[], help='Explicit profile-directory=agent-id; repeat for team members')
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument('--skip-skills', action='store_true', help='Export roles and memory first; do not scan skills')
    selection.add_argument('--skill-dir', help='Select one relative subdirectory under skills for a smaller batch')
    parser.add_argument('--owner', help='Return output ownership to this account when running with sudo')
    args = parser.parse_args()
    try:
        report = export(args.home, args.agent, args.output, args.profile, args.owner, args.skip_skills, args.skill_dir)
        print(f"Exported {report['records']} records in {len(report['bundles'])} bundle(s). Review report.json privately; no source content was printed.")
        if report['partial']:
            print('PARTIAL SELECTION: see selectionLimits in report.json. Export remaining skills in smaller --skill-dir batches using new output directories.')
        print('No model calls, source writes, activation or service changes were performed.')
        return 0 if report['records'] else 2
    except ExportError as error:
        print(f'Export stopped: {error} No source content was printed.', file=sys.stderr)
        return 1
    except OSError as error:
        code = errno.errorcode.get(error.errno, 'UNKNOWN')
        hint = {errno.ENOENT: 'A required directory is missing; check the source and output parent.',
                errno.EACCES: 'Permission denied; check the owner-run command and directory access.',
                errno.EPERM: 'Operation not permitted; check output ownership permissions.',
                errno.ENOSPC: 'The filesystem has no space left.',
                errno.EROFS: 'The output filesystem is read-only.'}.get(error.errno, 'Check filesystem access and available resources.')
        print(f'Export stopped: filesystem error {code}. {hint} No source content was printed.', file=sys.stderr)
        return 1
    except KeyError:
        print('Export stopped: the requested output owner account was not found. No source content was printed.', file=sys.stderr)
        return 1
    except ValueError:
        print('Export stopped: invalid text encoding or export value. No source content was printed.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
