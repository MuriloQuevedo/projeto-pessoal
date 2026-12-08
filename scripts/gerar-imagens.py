#!/usr/bin/env python3
"""Gera as imagens derivadas das capas.

Rode na raiz do site sempre que adicionar ou trocar uma capa:

    pip install pillow      # só na primeira vez
    python3 scripts/gerar-imagens.py

O que é gerado:
  imagens/min/<nome>.webp   capa reduzida usada na grade e na página do texto
                            (o site volta para a original se ela não existir)
  imagens/og/<slug>.jpg     imagem de prévia 1200x630 de cada texto, usada
                            quando o link é compartilhado
  imagens/og-default.jpg    prévia do site (página inicial e Sobre)

Só gera o que falta ou mudou: capas reduzidas que ainda não existem e
prévias cujo título, autor, seção ou capa mudaram (o registro fica em
imagens/og/manifest.json). Se trocar uma capa mantendo o mesmo nome de
arquivo, ou quiser refazer tudo, use --tudo.
As fontes são baixadas do Google Fonts na primeira execução e ficam em
scripts/.fontes/ (ignorada pelo git).
"""

import hashlib
import json
import re
import sys
import textwrap
import urllib.request
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
except ImportError:
    sys.exit("Este script precisa do Pillow: pip install pillow")

ROOT = Path(__file__).resolve().parent.parent
FONT_DIR = Path(__file__).resolve().parent / ".fontes"

# Mesma paleta do style.css
BG = (13, 17, 23)
TEXT = (230, 237, 243)
TEXT_DIM = (139, 148, 158)
TEXT_FAINT = (110, 118, 129)
BORDER = (48, 54, 61)
ACCENT = (227, 179, 65)

SECTIONS = [
    # (arquivo JSON, chave, rótulo)
    ("analises", "analises", "Livro"),
    ("audiovisual", "audiovisual", "Audiovisual"),
    ("jogos", "jogos", "Jogo"),
    ("personagens", "personagens", "Personagem"),
]

THUMB_BOX = (600, 900)  # cabe num cartão de 300px em tela 2x
OG_SIZE = (1200, 630)

FONTS = {
    "title": "family=Fraunces:opsz,wght@144,500",
    "italic": "family=Newsreader:ital,opsz,wght@1,72,400",
    "mono": "family=JetBrains+Mono:wght@500",
}


def font_path(name):
    """Baixa (uma vez) o TTF estático da fonte pela API do Google Fonts."""
    FONT_DIR.mkdir(exist_ok=True)
    dest = FONT_DIR / f"{name}.ttf"
    if dest.exists():
        return dest
    css_url = f"https://fonts.googleapis.com/css2?{FONTS[name]}"
    # Com um user-agent antigo a API devolve TTF em vez de WOFF2.
    req = urllib.request.Request(css_url, headers={"User-Agent": "Mozilla/4.0"})
    css = urllib.request.urlopen(req, timeout=30).read().decode()
    ttf_url = re.search(r"url\((https://[^)]+\.ttf)\)", css).group(1)
    dest.write_bytes(urllib.request.urlopen(ttf_url, timeout=30).read())
    return dest


def font(name, size):
    return ImageFont.truetype(str(font_path(name)), size)


def load_items():
    items = []
    for file, key, label in SECTIONS:
        data = json.loads((ROOT / "data" / f"{file}.json").read_text("utf-8"))
        for it in data.get(key, []):
            items.append({**it, "label": label})
    return items


def open_rgb(path):
    im = Image.open(path)
    im = ImageOps.exif_transpose(im)
    return im.convert("RGB")


def make_thumb(cover):
    src = ROOT / cover
    dest = ROOT / "imagens" / "min" / (src.stem + ".webp")
    # Data de modificação não serve aqui: o git a muda a cada clone.
    if not src.exists() or (dest.exists() and not FORCE):
        return False
    dest.parent.mkdir(exist_ok=True)
    im = open_rgb(src)
    im.thumbnail(THUMB_BOX, Image.LANCZOS)
    im.save(dest, "WEBP", quality=80, method=6)
    return True


def cover_fill(im, size):
    """Recorta a imagem para preencher `size`, centrada (como object-fit: cover)."""
    return ImageOps.fit(im, size, Image.LANCZOS, centering=(0.5, 0.35))


def wrap_to_width(draw, text, fnt, max_w):
    words, lines, line = text.split(), [], ""
    for w in words:
        test = f"{line} {w}".strip()
        if draw.textlength(test, font=fnt) <= max_w:
            line = test
        else:
            if line:
                lines.append(line)
            line = w
    if line:
        lines.append(line)
    return lines


def fit_title(draw, text, max_w, max_h, sizes=(76, 68, 60, 54, 48, 42)):
    for size in sizes:
        fnt = font("title", size)
        lines = wrap_to_width(draw, text, fnt, max_w)
        line_h = int(size * 1.12)
        if len(lines) * line_h <= max_h:
            return fnt, lines, line_h
    fnt = font("title", sizes[-1])
    lines = wrap_to_width(draw, text, fnt, max_w)
    line_h = int(sizes[-1] * 1.12)
    keep = max_h // line_h
    lines = lines[:keep]
    lines[-1] = textwrap.shorten(lines[-1] + " …", width=len(lines[-1]), placeholder="…")
    return fnt, lines, line_h


MANIFEST = ROOT / "imagens" / "og" / "manifest.json"


def og_signature(item):
    """Resumo do que aparece na prévia; se mudar, a imagem é refeita."""
    src = ROOT / item["cover"] if item.get("cover") else None
    cover_size = src.stat().st_size if src and src.exists() else 0
    parts = [item["title"], item.get("author", ""), item["label"], item.get("cover", ""), cover_size]
    return hashlib.sha1(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()[:12]


def make_og(item, manifest):
    src = ROOT / item["cover"] if item.get("cover") else None
    dest = ROOT / "imagens" / "og" / f"{item['slug']}.jpg"
    sig = og_signature(item)
    # Imagem que já existe sem registro (gerada antes do manifesto) é aceita como está.
    if dest.exists() and not FORCE and manifest.setdefault(item["slug"], sig) == sig:
        return False
    manifest[item["slug"]] = sig
    dest.parent.mkdir(exist_ok=True)

    W, H = OG_SIZE
    canvas = Image.new("RGB", OG_SIZE, BG)
    text_right = W - 72

    if src and src.exists():
        cover = open_rgb(src)
        panel_w = 450
        canvas.paste(cover_fill(cover, (panel_w, H)), (W - panel_w, 0))
        # Faixa escura entre o texto e a capa para a transição não ficar seca.
        fade = Image.new("L", (120, H))
        for x in range(120):
            fade.paste(int(255 * (1 - x / 119)), (x, 0, x + 1, H))
        canvas.paste(Image.new("RGB", (120, H), BG), (W - panel_w, 0), fade)
        text_right = W - panel_w - 24

    d = ImageDraw.Draw(canvas)
    x = 72
    max_w = text_right - x

    d.text((x, 64), "MURILO QUEVEDO", font=font("mono", 24), fill=ACCENT)

    title_top, title_bottom = 140, 470
    fnt, lines, line_h = fit_title(d, item["title"], max_w, title_bottom - title_top)
    y = title_top
    for line in lines:
        d.text((x, y), line, font=fnt, fill=TEXT)
        y += line_h

    if item.get("author"):
        author = textwrap.shorten(item["author"], width=48, placeholder="…")
        d.text((x, y + 24), author, font=font("italic", 36), fill=TEXT_DIM)

    d.text((x, H - 88), f"{item['label'].upper()}  ·  ENSAIO", font=font("mono", 22), fill=TEXT_FAINT)
    canvas.save(dest, "JPEG", quality=84, optimize=True, progressive=True)
    return True


def make_og_default(items):
    dest = ROOT / "imagens" / "og-default.jpg"
    if dest.exists() and not FORCE:
        return False
    W, H = OG_SIZE
    canvas = Image.new("RGB", OG_SIZE, BG)

    # Mosaico com as capas mais recentes à direita.
    covers = [
        ROOT / it["cover"]
        for it in sorted(items, key=lambda i: i.get("date", ""), reverse=True)
        if it.get("cover") and (ROOT / it["cover"]).exists()
    ][:6]
    cw, ch, gap = 172, 245, 12
    left0 = W - (cw * 3 + gap * 2) - 40
    top0 = (H - (ch * 2 + gap)) // 2
    for i, path in enumerate(covers):
        tile = cover_fill(open_rgb(path), (cw, ch))
        canvas.paste(tile, (left0 + (i % 3) * (cw + gap), top0 + (i // 3) * (ch + gap)))
    # Escurece levemente a primeira coluna do mosaico, em direção ao texto.
    fade_w = 140
    fade = Image.new("L", (fade_w, H))
    for x in range(fade_w):
        fade.paste(int(170 * (1 - x / (fade_w - 1)) ** 2), (x, 0, x + 1, H))
    canvas.paste(Image.new("RGB", (fade_w, H), BG), (left0, 0), fade)

    d = ImageDraw.Draw(canvas)
    x = 72
    d.text((x, 150), "Murilo", font=font("title", 96), fill=TEXT)
    d.text((x, 252), "Quevedo", font=font("title", 96), fill=ACCENT)
    lede = ["Ensaios sobre livros, filmes,", "jogos e personagens."]
    y = 392
    for line in lede:
        d.text((x, y), line, font=font("italic", 38), fill=TEXT_DIM)
        y += 48
    d.text((x, H - 88), "GABINETE DE ANÁLISES", font=font("mono", 22), fill=TEXT_FAINT)
    # JPEG: o WhatsApp não mostra a prévia grande com imagens muito pesadas.
    canvas.save(dest, "JPEG", quality=85, optimize=True, progressive=True)
    return True


FORCE = "--tudo" in sys.argv


def main():
    items = load_items()
    thumbs = sum(make_thumb(it["cover"]) for it in items if it.get("cover"))
    manifest = json.loads(MANIFEST.read_text("utf-8")) if MANIFEST.exists() else {}
    ogs = sum(make_og(it, manifest) for it in items)
    MANIFEST.write_text(json.dumps(dict(sorted(manifest.items())), indent=2, ensure_ascii=False) + "\n", "utf-8")
    default = make_og_default(items)
    print(f"Capas reduzidas: {thumbs} | Prévias de texto: {ogs} | Prévia do site: {'sim' if default else 'já existia'}")


if __name__ == "__main__":
    main()
