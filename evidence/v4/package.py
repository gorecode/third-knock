"""Run from the root after npm run build and node scripts/check-pages.mjs."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

paths = sorted(Path('dist').iterdir())
expected = ['THREE-LICENSE.txt', 'cast.glb', 'game.js', 'index.html']
if [p.name for p in paths] != expected or any(p.is_symlink() for p in paths):
    raise SystemExit('Unexpected dist contents')

instructions = """Третий стук · D
Откройте терминал в распакованной папке и выполните
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist

Откройте http://127.0.0.1:4173/ в Chromium с WebGL 2 и нажмите «Играть».
Интернет не требуется. Для остановки сервера нажмите Ctrl+C.

WASD и мышь — шаг и обзор. Shift — бег. E — действие или удержание.
Esc — пауза. H — смена режима подсказок.
"""
with ZipFile('evidence/v4/third-knock-d.zip', 'w') as archive:
    for name, content in [('README.txt', instructions.encode()), *[(p.as_posix(), p.read_bytes()) for p in paths]]:
        item = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        item.external_attr = 0o100644 << 16
        archive.writestr(item, content, compress_type=ZIP_DEFLATED, compresslevel=9)
