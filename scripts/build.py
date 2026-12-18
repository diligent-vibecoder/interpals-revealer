"""Validate the two manifests and copy only audited runtime resources."""
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
shared = None
for target in ('firefox', 'chrome'):
    manifest = (root / 'manifests' / f'{target}.json').read_bytes()
    m = json.loads(manifest)
    background = m.pop('background')
    if target == 'firefox':
        assert background == {'scripts': ['background.js']}
        gecko = m.pop('browser_specific_settings')['gecko']
        assert gecko['strict_min_version'] == '140.0'
        assert gecko['data_collection_permissions'] == {'required': ['websiteContent','personallyIdentifyingInfo','authenticationInfo','browsingActivity']}
    else:
        assert background == {'service_worker': 'background.js'}
        assert m.pop('minimum_chrome_version') == '120'
        assert 'browser_specific_settings' not in m
    assert shared is None or shared == m
    shared = m
    assert m['manifest_version'] == 3 and m['permissions'] == ['storage', 'downloads']
    assert m['action'] == {'default_popup': 'popup.html'}
    assert m['content_scripts'] == [dict(
        js=['content.js'], css=['style.css'], run_at='document_idle',
        matches=['https://www.interpals.net/*', 'https://interpals.net/*'])]
    assert m['icons'] == {str(n): f'icons/{n}.png' for n in (16, 32, 48, 128)}
    files = {'manifest.json': manifest}
    for path in ['content.js', 'background.js', 'style.css', 'popup.html', 'popup.js', *m['icons'].values()]:
        files[path] = (root / 'src' / path).read_bytes()
    folder = dist / target
    folder.mkdir(parents=True, exist_ok=True)
    assert not any(p.is_symlink() or (p.is_file() and p.relative_to(folder).as_posix() not in files)
                   for p in folder.rglob('*')), 'Unexpected file in unpacked build'
    archive = dist / f"interpals-revealer-automatic-{m['version']}-{target}.zip"
    with ZipFile(archive, 'w') as package:
        for path, data in sorted(files.items()):
            dest = folder / path
            dest.parent.mkdir(exist_ok=True)
            dest.write_bytes(data)
            package.writestr(ZipInfo(path), data)
    with ZipFile(archive) as package:
        assert package.testzip() is None and package.namelist() == sorted(files)
    print(archive)
