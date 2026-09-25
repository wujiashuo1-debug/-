"""Run as ubuntu on the Tencent server; produces a private recovery archive."""
from pathlib import Path
from datetime import datetime, timezone
import os
import sqlite3
import tarfile
import tempfile

os.umask(0o077)
home = Path.home()
data = home / 'jia-data'
destination = home / 'jia-backups'
destination.mkdir(mode=0o700, exist_ok=True)
stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
archive = destination / f'jia-{stamp}.tar.gz'
with tempfile.TemporaryDirectory(prefix='jia-backup-') as temporary:
    snapshot = Path(temporary) / 'auth.sqlite'
    with sqlite3.connect(f'file:{data / "auth.sqlite"}?mode=ro', uri=True) as source:
        with sqlite3.connect(snapshot) as target:
            source.backup(target)
    with tarfile.open(archive, 'w:gz') as package:
        package.add(snapshot, arcname='jia-data/auth.sqlite')
        for relative in ['uploads', 'harness-credentials.yaml']:
            path = data / relative
            if path.exists():
                package.add(path, arcname=f'jia-data/{relative}')
        package.add(home / 'jia-recruitment/.env.local', arcname='jia-recruitment/.env.local')
os.chmod(archive, 0o600)
print(f'Backup saved: {archive}')
