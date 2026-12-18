"""Restore the original project data, verify hashes and prepare the static site.

Only Python's standard library is needed. No package installation or server.
Run with --restore-only after cloning to reconstruct the editable local project.
"""
from pathlib import Path, PurePosixPath
import hashlib
import io
import json
import re
import shutil
import sys
import tarfile

ROOT = Path(__file__).resolve().parent.parent


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def target(name):
    relative = PurePosixPath(name)
    if relative.is_absolute() or '..' in relative.parts or '\\' in name:
        raise ValueError(f'Unsafe archive path: {name}')
    path = (ROOT / str(relative)).resolve()
    if not path.is_relative_to(ROOT) or path == ROOT:
        raise ValueError(f'Archive escapes the project: {name}')
    return path


class PartsReader(io.RawIOBase):
    def __init__(self, names):
        self.names = iter(names)
        self.current = None

    def readable(self):
        return True

    def readinto(self, buffer):
        while True:
            if self.current is None:
                try:
                    self.current = target(next(self.names)).open('rb')
                except StopIteration:
                    return 0
            count = self.current.readinto(buffer)
            if count:
                return count
            self.current.close()
            self.current = None

    def close(self):
        if self.current:
            self.current.close()
        super().close()


def restore(manifest):
    for part in manifest['parts']:
        path = target(part['path'])
        if path.stat().st_size != part['bytes'] or sha256(path) != part['sha256']:
            raise ValueError(f'Damaged or missing data part: {part["path"]}')
    packed = {entry['path']: entry for entry in manifest['files'] if entry['packed']}
    restored = set()
    with io.BufferedReader(PartsReader(p['path'] for p in manifest['parts'])) as stream:
        with tarfile.open(fileobj=stream, mode='r|gz') as archive:
            for member in archive:
                entry = packed.get(member.name)
                if not member.isfile() or not entry or member.name in restored:
                    raise ValueError(f'Unexpected archive member: {member.name}')
                if member.size != entry['bytes']:
                    raise ValueError(f'Wrong source size: {member.name}')
                path = target(member.name)
                if path.exists() and sha256(path) != entry['sha256']:
                    raise ValueError(f'Local edits would be overwritten: {member.name}')
                path.parent.mkdir(parents=True, exist_ok=True)
                temporary = path.with_name(path.name + '.restore-tmp')
                digest = hashlib.sha256()
                with archive.extractfile(member) as source, temporary.open('wb') as output:
                    for block in iter(lambda: source.read(1024 * 1024), b''):
                        digest.update(block)
                        output.write(block)
                if digest.hexdigest() != entry['sha256']:
                    temporary.unlink(missing_ok=True)
                    raise ValueError(f'Wrong source checksum: {member.name}')
                temporary.replace(path)
                restored.add(member.name)
    if restored != set(packed):
        raise ValueError('The source archive is incomplete')
    for entry in manifest['files']:
        path = target(entry['path'])
        if not path.is_file():
            raise ValueError(f'Missing project file: {entry["path"]}')
        if entry['packed'] and (path.stat().st_size != entry['bytes'] or sha256(path) != entry['sha256']):
            raise ValueError(f'Wrong project file: {entry["path"]}')
    print(f'Restored and verified {len(packed)} archived data files.', flush=True)


def publish(manifest):
    output = (ROOT / 'dist').resolve()
    # Check the final absolute target before recursively replacing generated output.
    if output.parent != ROOT or output.name != 'dist':
        raise ValueError('Invalid generated output directory')
    if output.exists():
        print(f'Replacing generated output only: {output}', flush=True)
        shutil.rmtree(output)
    output.mkdir()
    names = {'index.html', 'edgarville.html', 'exandria.html'}
    names.update(path.relative_to(ROOT).as_posix() for path in (ROOT / 'app').rglob('*') if path.is_file())
    for folder in ['communes', 'communes_exandria']:
        names.update(path.relative_to(ROOT).as_posix() for path in (ROOT / folder).rglob('*.js'))
    for name in sorted(names):
        destination = output / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(target(name), destination)
    for name in ['index.html', 'edgarville.html', 'exandria.html']:
        text = (output / name).read_text(encoding='utf-8')
        for ref in re.findall(r'(?:src|href)=["\x27]([^"\x27]+)', text):
            if ref.startswith(('http:', 'https:', '#', 'data:')):
                continue
            if ref.split('?', 1)[0].split('#', 1)[0] not in names:
                raise ValueError(f'Missing static dependency in {name}: {ref}')
    for name in ['app/edgarville-data.js', 'app/exandria-data.js']:
        text = (output / name).read_text(encoding='utf-8')
        for match in re.finditer(r'"((?:communes|communes_exandria)/[^"\r\n]+\.js)"', text):
            if match[1] not in names:
                raise ValueError(f'Missing lazy data dependency: {match[1]}')
    total = sum((output / name).stat().st_size for name in names)
    print(f'Static site ready: {len(names)} files, {total / 1024**2:.1f} MiB in dist/.', flush=True)


if __name__ == '__main__':
    manifest = json.loads((ROOT / 'project-data/manifest.json').read_text(encoding='utf-8'))
    if manifest.get('version') != 1:
        raise ValueError('Unsupported data archive version')
    restore(manifest)
    if '--restore-only' not in sys.argv:
        publish(manifest)
