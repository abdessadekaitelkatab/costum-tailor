"""Downloads the model photos listed in scripts/model-images.json (the owner's own Higgsfield images)
and writes web-sized WebP copies to apps/web/public/models/. Run in CI (see fetch-model-images.yml)."""
import io, json, pathlib, sys, urllib.request
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'apps/web/public/models'
out.mkdir(parents=True, exist_ok=True)
items = json.loads((root / 'scripts/model-images.json').read_text())
for name, url in items.items():
    dest = out / f'{name}.webp'
    if dest.exists():
        continue
    if not url.startswith('https://d8j0ntlcm91z4.cloudfront.net/'):
        sys.exit(f'unexpected host for {name}')
    data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'costum-tailor-ci'}), timeout=120).read()
    im = Image.open(io.BytesIO(data)).convert('RGB')
    im.thumbnail((1400, 1400) if not name.startswith('fabric-') else (800, 800))
    im.save(dest, 'WEBP', quality=82, method=6)
    print(name, im.size, dest.stat().st_size)
