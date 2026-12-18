"""Export the complete current project to .work/github-export for GitHub.

Source backups, temporary work, secrets and deployment output are excluded.
Heavy data are archived losslessly; normal application code stays editable.
"""
from pathlib import Path
import gzip
import hashlib
import json
import shutil
import sys
import tarfile

ROOT = Path(__file__).resolve().parent.parent
EXPORT = (ROOT / '.work/github-export').resolve()
SKIP = {'.work', '.git', '.netlify', 'dist', '__pycache__', 'project-data', 'node_modules'}
PART_BYTES = 4 * 1024 * 1024


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def is_public(name):
    return (name in {'index.html', 'edgarville.html', 'exandria.html'}
            or name.startswith('app/')
            or (name.startswith(('communes/', 'communes_exandria/')) and name.endswith('.js')))


def is_plain(path, relative):
    if relative.startswith(('communes/', 'communes_exandria/', 'railways/', 'Photos/', 'app/images/')):
        return False
    return (path.suffix in {'.html', '.css', '.mjs', '.sql', '.cjs', '.py', '.md', '.toml'}
            or path.suffix == '.js' and path.stat().st_size < 1024 * 1024
            or path.suffix == '.json' and path.stat().st_size < 256 * 1024
            or relative == '.gitignore')


def main():
    if EXPORT.parent != (ROOT / '.work').resolve() or EXPORT.name != 'github-export':
        raise ValueError('Invalid export directory')
    if EXPORT.exists():
        raise ValueError(f'Export already exists; preserve it or rename it before rebuilding: {EXPORT}')
    EXPORT.mkdir(parents=True)
    data = EXPORT / 'project-data'
    data.mkdir()
    files = []
    for path in sorted(ROOT.rglob('*')):
        relative = path.relative_to(ROOT)
        if any(part in SKIP for part in relative.parts) or not path.is_file():
            continue
        if path.is_symlink() or path.suffix in {'.zip', '.log', '.pyc', '.pem', '.key'} or path.name.startswith('.env'):
            continue
        name = relative.as_posix()
        packed = not is_plain(path, name)
        files.append({'path': name, 'bytes': path.stat().st_size, 'sha256': sha256(path),
                      'packed': packed, 'publish': is_public(name)})
        if not packed:
            destination = EXPORT / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, destination)
    archive_path = ROOT / '.work/github-source.tar.gz'
    with archive_path.open('wb') as raw:
        with gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0, compresslevel=6) as compressed:
            with tarfile.open(fileobj=compressed, mode='w|', format=tarfile.USTAR_FORMAT) as archive:
                packed = [entry for entry in files if entry['packed']]
                for index, entry in enumerate(packed):
                    path = ROOT / entry['path']
                    info = archive.gettarinfo(str(path), arcname=entry['path'])
                    info.uid = info.gid = 0
                    info.uname = info.gname = ''
                    info.mtime = 0
                    with path.open('rb') as stream:
                        archive.addfile(info, stream)
                    if index % 500 == 0:
                        print(f'Packed {index}/{len(packed)} data files.', flush=True)
    parts = []
    with archive_path.open('rb') as stream:
        for number in range(1, 100000):
            block = stream.read(PART_BYTES)
            if not block:
                break
            path = data / f'part-{number:04d}.bin'
            path.write_bytes(block)
            parts.append({'path': path.relative_to(EXPORT).as_posix(), 'bytes': len(block),
                          'sha256': hashlib.sha256(block).hexdigest()})
    manifest = {'version': 1, 'format': 'concatenated-gzip-ustar', 'files': files, 'parts': parts,
                'excluded': ['.work/', 'old ZIP backups', 'secrets', 'generated deployment output']}
    (data / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    upload = []
    for path in sorted(EXPORT.rglob('*')):
        if path.is_file():
            raw = path.read_bytes()
            upload.append({'path': path.relative_to(EXPORT).as_posix(), 'bytes': len(raw),
                           'gitSha': hashlib.sha1(f'blob {len(raw)}\0'.encode() + raw).hexdigest()})
    (ROOT / '.work/github-upload-manifest.json').write_text(json.dumps(upload, indent=2), encoding='utf-8')
    print(json.dumps({'projectFiles': len(files), 'githubFiles': len(upload),
                      'sourceBytes': sum(f['bytes'] for f in files), 'archiveBytes': archive_path.stat().st_size,
                      'publishBytes': sum(f['bytes'] for f in files if f['publish']),
                      'export': str(EXPORT)}, indent=2), flush=True)


if __name__ == '__main__':
    main()
