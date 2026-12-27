"""Make the Android app's launcher icons and splash from the web icons (run from the repo root: python3 tools/android-icons.py).
   Launcher: the maskable icon (emblem on the navy gradient), as legacy square/round icons and as the adaptive icon foreground.
   Splash: the transparent emblem in the middle of Hivora navy."""
from PIL import Image, ImageDraw
import os
RES = 'android/app/src/main/res'
NAVY = (11, 21, 48)                       # #0b1530, also capacitor.config.json backgroundColor
mask = Image.open('app/icons/icon-maskable-512.png').convert('RGBA')
emblem = Image.open('app/icons/icon-512.png').convert('RGBA')
LEG = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for d, px in LEG.items():
    folder = f'{RES}/mipmap-{d}'
    sq = mask.resize((px, px), Image.LANCZOS)
    sq.save(f'{folder}/ic_launcher.png')
    m = Image.new('L', (px * 4, px * 4), 0); ImageDraw.Draw(m).ellipse((0, 0, px * 4 - 1, px * 4 - 1), fill=255)
    rnd = Image.new('RGBA', (px, px), (0, 0, 0, 0)); rnd.paste(sq, (0, 0), m.resize((px, px), Image.LANCZOS)); rnd.save(f'{folder}/ic_launcher_round.png')
    fg = px * 108 // 48                    # adaptive foreground is 108dp; the maskable art already keeps the emblem in the safe zone
    mask.resize((fg, fg), Image.LANCZOS).save(f'{folder}/ic_launcher_foreground.png')
for root, _, files in os.walk(RES):
    if 'splash.png' in files:
        p = os.path.join(root, 'splash.png'); w, h = Image.open(p).size
        s = Image.new('RGBA', (w, h), NAVY + (255,)); e = int(min(w, h) * 0.28)
        s.alpha_composite(emblem.resize((e, e), Image.LANCZOS), ((w - e) // 2, (h - e) // 2)); s.convert('RGB').save(p)
with open(f'{RES}/values/ic_launcher_background.xml', 'w') as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D1A4A</color>\n</resources>\n')
print('icons + splash done')
