"""Create a source-only installation kit; never include credentials or runtime data."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
import json
import shutil
import argparse

root = Path(__file__).resolve().parents[1]
version = json.loads((root / 'package.json').read_text())['version']
parser = argparse.ArgumentParser()
parser.add_argument('--patch', action='store_true', help='Aggiornamento senza sostituire Compose, .env o dati')
args = parser.parse_args()
destination = root / 'dist' / 'downloads' / (f'centralino-aggiornamento-{version}.zip' if args.patch else f'centralino-completo-{version}.zip')
destination.parent.mkdir(parents=True, exist_ok=True)
allowed = ['package.json', 'package-lock.json', '.gitignore', '.dockerignore', '.env.example', '.env.internet.example', '.env.proxy.example', 'Dockerfile', 'compose.yaml', 'compose.internet.yaml', 'compose.proxy.yaml', 'README.md', 'INSTALLAZIONE.md', 'server', 'tests', 'docs', 'pbx', 'docker', 'tools', 'dist']
if args.patch:
    allowed = ['package.json', 'package-lock.json', 'Dockerfile', 'README.md', 'INSTALLAZIONE.md', 'server', 'tests', 'docs', 'docker', 'tools', 'dist']
with ZipFile(destination, 'w', ZIP_DEFLATED) as archive:
    for selected in allowed:
        path = root / selected
        for file in sorted(path.rglob('*')) if path.is_dir() else [path]:
            relative = file.relative_to(root)
            if not file.is_file() or 'downloads' in relative.parts or '__pycache__' in relative.parts:
                continue
            if file.is_symlink() or file.suffix in {'.zip', '.gz', '.db', '.sqlite'}:
                raise RuntimeError('Unexpected non-source file: ' + str(relative))
            if relative.parts[0] not in allowed:
                raise RuntimeError('Unexpected source path')
            archive.write(file, ('' if args.patch else 'centralino/') + relative.as_posix())
print(f'{destination} ({destination.stat().st_size} bytes)')
outputs = [destination]
if not args.patch:
    alias = destination.parent / 'centralino-kit.zip'
    shutil.copyfile(destination, alias)
    outputs.append(alias)
checksums = destination.parent / 'SHA256SUMS.txt'
outputs = [p for p in [destination.parent / f'centralino-completo-{version}.zip', destination.parent / 'centralino-kit.zip', destination.parent / f'centralino-aggiornamento-{version}.zip'] if p.exists()]
checksums.write_text(''.join(f'{sha256(p.read_bytes()).hexdigest()}  {p.name}\n' for p in outputs))
with ZipFile(destination) as archive:
    assert archive.testzip() is None
    print(f'{len(archive.namelist())} file; integrità ZIP verificata.')
