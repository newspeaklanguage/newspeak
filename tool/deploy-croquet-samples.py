#!/usr/bin/env python3
"""Stage Croquet samples in a newspeaklanguage.org checkout. Never commits or pushes."""
import argparse
import json
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EU = ROOT.parent / 'eurasia'
CLIENT = ROOT.parent / 'croquet/packages/croquet'
APPS = {
    'CroquetHopscotchWebIDE': 'ide',
    'CroquetAmpleforthViewer': 'viewer',
    'CroquetCounterApp': 'counter',
    'CroquetTodoMVCApp': 'todomvc',
    'CroquetHopscotchDemo': 'demo',
    'CroquetHopscotchFontDemo': 'font',
    'CroquetHopscotchGestureDemo': 'gesture',
}


def stage(site, build):
    samples = site / 'samples'
    target = samples / 'eurasia/croquet'
    if not samples.is_dir():
        raise SystemExit('Expected a website checkout containing samples/')
    if build is None:
        subprocess.run([EU / 'scripts/build.sh', *('croquet-' + app for app in APPS.values())],
                       check=True, cwd=ROOT)
        build = EU / 'target/build'
    for name, src in [('eurasia_web.wasm', EU / 'target/wasm32-unknown-unknown/release'),
                      ('eurasia.mjs', EU / 'web'), ('custom-post.js', EU / 'web')]:
        if (site / name).read_bytes() != (src / name).read_bytes():
            raise SystemExit(f'{name} differs from the site runtime. Review the runtime before staging.')
    for app in APPS.values():
        for icon in (build / f'croquet-{app}.images.txt').read_text().splitlines():
            if not (site / (icon + '.png')).is_file():
                raise SystemExit(f'Missing site icon {icon}.png')
    target.mkdir(exist_ok=True, parents=True)
    subprocess.run(['python3', ROOT / 'tool/mirror-croquet-glue.py', '--check',
                    '--emit', target / 'croquet-glue.js'], check=True)
    shutil.copyfile(CLIENT / 'pub/croquet.min.js', target / 'croquet.min.js')
    shutil.copyfile(CLIENT / 'LICENSE.txt', target / 'croquet-LICENSE.txt')
    for app in APPS.values():
        shutil.copyfile(build / f'croquet-{app}/base.eus', target / f'{app}.eus')

    # Share the site's VM, documents, libraries and icons, like samples/eurasia/counter.
    page = (EU / 'web/croquet.html').read_text()
    scripts = page[page.index('<script src="vendor/buffer-'):page.index('<style>')]
    boot = (EU / 'web/croquet-boot.js').read_text()
    boot = boot[boot.index('(async () =>'):]
    if '${app}/croquet.eus' not in boot or "import('./eurasia.mjs')" not in boot:
        raise SystemExit('Review the new Eurasia boot layout')
    boot = boot.replace("import('./eurasia.mjs')", "import('/eurasia.mjs')").replace(
        '${app}/croquet.eus', '/samples/eurasia/croquet/${app}.eus')
    (target / 'croquet-boot.js').write_text(boot)
    page = (ROOT / 'tool/croquet-samples.html').read_text()
    page = page.replace('<!-- shared libraries -->', scripts.rstrip())
    page = page.replace('/* applications */{}', json.dumps(APPS, indent=2))
    (samples / 'eurasia-croquet.html').write_text(page)
    redirect = '''<!doctype html>
<meta charset="utf-8">
<title>Newspeak on Croquet</title>
<script>location.replace('eurasia-croquet.html' + location.search + location.hash)</script>
'''
    for old in ['croquetpsoup', 'plasmapsoup']:
        (samples / (old + '.html')).write_text(redirect)
    print(f'Staged {len(APPS)} applications in {target}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site', type=Path)
    parser.add_argument('--build', type=Path, help='reuse a completed Eurasia build directory')
    args = parser.parse_args()
    stage(args.site.resolve(), args.build)
