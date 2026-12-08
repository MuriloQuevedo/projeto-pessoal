#!/usr/bin/env python3
"""Gera ler/<slug>.html: uma página leve por texto, só para a prévia do link.

Por que existe: o site usa rotas com # (index.html#/jogo/dark-souls-1) e o
WhatsApp, o Instagram e outros robôs de prévia ignoram tudo depois do #.
Assim, todo link compartilhado mostraria a prévia da página inicial. Cada
página em ler/ tem título, descrição e imagem do próprio texto e redireciona
o leitor para o ensaio no site. O botão "Compartilhar" usa esses links.

Uso (só biblioteca padrão do Python, sem instalar nada):

    python3 scripts/gerar-previas.py
    python3 scripts/gerar-previas.py --url https://seu-site.netlify.app

No Netlify roda sozinho a cada publicação (veja netlify.toml) e usa o
endereço do site, que vem na variável de ambiente URL. As prévias precisam
de endereços completos (https://...) para a imagem aparecer; sem --url nem
URL, o script usa caminhos relativos, bons para testar localmente.

Também atualiza og:image e og:url de index.html e sobre.html.
"""

import html
import json
import os
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ler"

SECTIONS = [
    # (arquivo JSON e pasta dos textos, chave no JSON, rota no site, rótulo)
    ("analises", "analises", "analise", "Livro"),
    ("audiovisual", "audiovisual", "audiovisual", "Audiovisual"),
    ("jogos", "jogos", "jogo", "Jogo"),
    ("personagens", "personagens", "personagem", "Personagem"),
]


def site_url():
    for i, arg in enumerate(sys.argv):
        if arg == "--url" and i + 1 < len(sys.argv):
            return sys.argv[i + 1].rstrip("/")
        if arg.startswith("--url="):
            return arg.split("=", 1)[1].rstrip("/")
    # No Netlify: URL é o endereço principal; DEPLOY_PRIME_URL, o da prévia de deploy.
    if os.environ.get("CONTEXT") not in (None, "production"):
        return os.environ.get("DEPLOY_PRIME_URL", "").rstrip("/")
    return os.environ.get("URL", "").rstrip("/")


class FirstParagraph(HTMLParser):
    """Pega o texto do primeiro <p> com conteúdo suficiente para uma descrição.
    Se ele terminar em dois-pontos, junta o parágrafo seguinte."""

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.buf = []
        self.found = ""
        self.pending = False

    def handle_starttag(self, tag, attrs):
        if tag == "p" and (not self.found or self.pending):
            self.depth += 1
            self.buf = []

    def handle_endtag(self, tag):
        if tag == "p" and self.depth:
            self.depth -= 1
            text = " ".join("".join(self.buf).split())
            if self.pending:
                self.found = f"{self.found} {text}"
                self.pending = False
            elif len(text) >= 60 and not self.found:
                self.found = text
                self.pending = text.endswith(":")

    def handle_data(self, data):
        if self.depth:
            self.buf.append(data)


def description(item, folder, label):
    path = ROOT / folder / f"{item['slug']}.html"
    text = ""
    if path.exists():
        parser = FirstParagraph()
        parser.feed(path.read_text("utf-8"))
        text = parser.found
    if not text:
        by = f", {item['author']}" if item.get("author") else ""
        return f"Ensaio de Murilo Quevedo sobre {item['title']}{by}."
    if len(text) > 160:
        text = text[:157].rsplit(" ", 1)[0].rstrip(",;:—-") + "…"
    return text


def absolute(base, path):
    return f"{base}/{path}" if base else path


PAGE = """<!doctype html>
<html lang="pt-br">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{title} — Murilo Quevedo</title>
    <meta name="description" content="{desc}" />
    <meta name="theme-color" content="#0d1117" />
    <link rel="canonical" href="{page_url}" />

    <meta property="og:site_name" content="Murilo Quevedo" />
    <meta property="og:locale" content="pt_BR" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="{title}" />
    <meta property="og:description" content="{desc}" />
    <meta property="og:url" content="{page_url}" />
    <meta property="og:image" content="{image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="{title}" />
    <meta property="article:published_time" content="{date}" />
    <meta name="twitter:card" content="summary_large_image" />

    <script>
      location.replace("{target}" + location.search);
    </script>
    <style>
      body {{
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: #0d1117;
        color: #8b949e;
        font: 16px/1.5 ui-monospace, Menlo, monospace;
      }}
      a {{ color: #e3b341; }}
    </style>
  </head>
  <body>
    <p>Abrindo <a href="{target}">{title}</a>…</p>
  </body>
</html>
"""


def build_page(item, folder, route, label, base):
    slug = item["slug"]
    og_file = ROOT / "imagens" / "og" / f"{slug}.jpg"
    image_path = f"imagens/og/{slug}.jpg" if og_file.exists() else "imagens/og-default.jpg"
    # Com endereço do site, tudo absoluto; sem ele, relativo a ler/.
    image = absolute(base, image_path) if base else f"../{image_path}"
    page_url = absolute(base, f"ler/{slug}.html") if base else f"{slug}.html"
    target = f"../index.html#/{route}/{slug}"
    esc = lambda s: html.escape(str(s or ""), quote=True)
    return PAGE.format(
        title=esc(item["title"]),
        desc=esc(description(item, folder, label)),
        page_url=esc(page_url),
        image=esc(image),
        date=esc(item.get("date", "")),
        target=esc(target),
    )


def update_static_pages(base):
    """Ajusta og:image e og:url das páginas fixas para o endereço do site."""
    pages = {"index.html": "", "sobre.html": "sobre.html"}
    for name, path in pages.items():
        file = ROOT / name
        s = file.read_text("utf-8")
        image = absolute(base, "imagens/og-default.jpg")
        url = absolute(base, path) if base else (path or "./")
        s = re.sub(r'(<meta property="og:image" content=")[^"]*(")', rf"\g<1>{image}\g<2>", s)
        s = re.sub(r'(<meta property="og:url" content=")[^"]*(")', rf"\g<1>{url}\g<2>", s)
        file.write_text(s, "utf-8")


def main():
    base = site_url()
    OUT.mkdir(exist_ok=True)
    expected = set()
    for folder, key, route, label in SECTIONS:
        data = json.loads((ROOT / "data" / f"{folder}.json").read_text("utf-8"))
        for item in data.get(key, []):
            name = f"{item['slug']}.html"
            if name in expected:
                print(f"Aviso: slug repetido '{item['slug']}'; a prévia fica com o último.")
            expected.add(name)
            (OUT / name).write_text(build_page(item, folder, route, label, base), "utf-8")
    # Remove prévias de textos que saíram dos JSON.
    for old in OUT.glob("*.html"):
        if old.name not in expected:
            old.unlink()
    update_static_pages(base)
    print(f"{len(expected)} prévias em ler/ ({base or 'caminhos relativos'})")


if __name__ == "__main__":
    main()
