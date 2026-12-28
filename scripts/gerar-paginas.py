#!/usr/bin/env python3
"""Gera os arquivos estáticos que dependem do catálogo:

- ler/<slug>.html: uma página por texto, com o ensaio inteiro no HTML.
- sitemap.xml e robots.txt: a lista de páginas para os buscadores.
- feed.xml: feed RSS com os textos, do mais novo para o mais antigo.

Por que existe: o site usa rotas com # (index.html#/jogo/dark-souls-1).
Buscadores e robôs de prévia (WhatsApp, Instagram) ignoram tudo depois do #
e não veem o texto, que o JavaScript carrega depois. As páginas de ler/
trazem título, descrição, imagem de prévia e o texto completo já no HTML.
Quando o JavaScript roda, o app.js assume a página e ela funciona igual ao
resto do site (sumário, progresso, modo foco). O botão "Compartilhar" usa
esses endereços.

Cada página de ler/ é montada a partir do index.html (cabeçalho, rodapé,
fontes), então mudanças no index.html chegam nelas na próxima geração.

Uso (só biblioteca padrão do Python, sem instalar nada):

    python3 scripts/gerar-paginas.py
    python3 scripts/gerar-paginas.py --url https://seu-site.netlify.app

No Netlify roda sozinho a cada publicação (veja netlify.toml) com o endereço
que vem na variável URL (ou DEPLOY_PRIME_URL nas prévias de deploy). Sem
--url nem variável, usa SITE_URL abaixo. Prévias, sitemap e feed exigem
endereços completos (https://...).

Também atualiza og:image e og:url de index.html e sobre.html.
"""

import html
import json
import os
import re
import sys
from datetime import date, datetime, timezone
from email.utils import format_datetime
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ler"
SITE_URL = "https://muriloquevedo.netlify.app"
SITE_NAME = "Murilo Quevedo"
AUTHOR = "Murilo Prestes de Quevedo"

SECTIONS = [
    # (arquivo JSON e pasta dos textos, chave no JSON, rota da lista, rota do texto, rótulo)
    # Mesma ordem do SECTIONS do app.js: a numeração (Nº) depende dela.
    ("analises", "analises", "livros", "analise", "Livro"),
    ("audiovisual", "audiovisual", "audiovisual", "audiovisual", "Audiovisual"),
    ("jogos", "jogos", "jogos", "jogo", "Jogo"),
    ("personagens", "personagens", "personagens", "personagem", "Personagem"),
]

MONTHS = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."]

esc = lambda s: html.escape(str(s or ""), quote=True)


def site_url():
    for i, arg in enumerate(sys.argv):
        if arg == "--url" and i + 1 < len(sys.argv):
            return sys.argv[i + 1].rstrip("/")
        if arg.startswith("--url="):
            return arg.split("=", 1)[1].rstrip("/")
    # No Netlify: URL é o endereço principal; DEPLOY_PRIME_URL, o da prévia de deploy.
    if os.environ.get("CONTEXT") not in (None, "production"):
        return os.environ.get("DEPLOY_PRIME_URL", SITE_URL).rstrip("/")
    return os.environ.get("URL", SITE_URL).rstrip("/")


# ---- Texto -----------------------------------------------------------------


class TextParser(HTMLParser):
    """Junta o texto do ensaio e guarda os parágrafos, para a descrição."""

    def __init__(self):
        super().__init__()
        self.parts = []
        self.paragraphs = []
        self.in_p = 0
        self.buf = []

    def handle_starttag(self, tag, attrs):
        if tag == "p":
            self.in_p += 1
            self.buf = []

    def handle_endtag(self, tag):
        if tag == "p" and self.in_p:
            self.in_p -= 1
            self.paragraphs.append(" ".join("".join(self.buf).split()))

    def handle_data(self, data):
        self.parts.append(data)
        if self.in_p:
            self.buf.append(data)


def read_essay(folder, slug):
    path = ROOT / folder / f"{slug}.html"
    return path.read_text("utf-8") if path.exists() else ""


def description(item, parser):
    """Primeiro parágrafo com pelo menos 60 caracteres. Se ele terminar em
    dois-pontos, junta o parágrafo seguinte. Corta em 160 caracteres."""
    paras = parser.paragraphs
    for i, p in enumerate(paras):
        if len(p) >= 60:
            text = p
            if p.endswith(":") and i + 1 < len(paras):
                text = f"{p} {paras[i + 1]}"
            break
    else:
        by = f", {item['author']}" if item.get("author") else ""
        return f"Ensaio de {SITE_NAME} sobre {item['title']}{by}."
    if len(text) > 160:
        text = text[:157].rsplit(" ", 1)[0].rstrip(",;:—-") + "…"
    return text


def read_time(parser):
    # Mesma conta do app.js: 200 palavras por minuto, mínimo de 1.
    words = len("".join(parser.parts).split())
    return max(1, round(words / 200))


def format_date(iso):
    if not iso:
        return ""
    d = date.fromisoformat(iso)
    return f"{MONTHS[d.month - 1]} de {d.year}"


def thumb_for(src):
    m = re.match(r"^imagens/([^/]+)\.(png|jpe?g|webp)$", src or "", re.I)
    return f"imagens/min/{m[1]}.webp" if m else src


# ---- Catálogo --------------------------------------------------------------


def load_items():
    items = []
    for folder, key, list_route, detail_route, label in SECTIONS:
        data = json.loads((ROOT / "data" / f"{folder}.json").read_text("utf-8"))
        for item in data.get(key, []):
            items.append({**item, "folder": folder, "list": list_route, "route": detail_route, "label": label})
    # Número de catálogo pela ordem de publicação, como no app.js.
    for i, item in enumerate(sorted(items, key=lambda it: it.get("date") or "")):
        item["num"] = f"{i + 1:02d}"
    for item in items:
        item["html"] = read_essay(item["folder"], item["slug"])
        parser = TextParser()
        parser.feed(item["html"])
        item["desc"] = description(item, parser)
        item["minutes"] = read_time(parser)
    return items


# ---- Páginas de ler/ -------------------------------------------------------


def og_image(item, base):
    og = ROOT / "imagens" / "og" / f"{item['slug']}.jpg"
    path = f"imagens/og/{item['slug']}.jpg" if og.exists() else "imagens/og-default.jpg"
    return f"{base}/{path}"


def head_for(item, base):
    page_url = f"{base}/ler/{item['slug']}.html"
    image = og_image(item, base)
    title = esc(item["title"])
    desc = esc(item["desc"])
    data = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": item["title"],
        "description": item["desc"],
        "image": image,
        "datePublished": item.get("date", ""),
        "author": {"@type": "Person", "name": AUTHOR, "url": f"{base}/sobre.html"},
        "inLanguage": "pt-BR",
        "mainEntityOfPage": page_url,
    }
    ld = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    return f"""<title>{title} — {SITE_NAME}</title>
    <meta name="description" content="{desc}" />
    <meta name="author" content="{esc(AUTHOR)}" />
    <meta name="theme-color" content="#0d1117" />
    <meta name="color-scheme" content="dark" />
    <link rel="canonical" href="{esc(page_url)}" />
    <link rel="alternate" type="application/rss+xml" title="{SITE_NAME}" href="feed.xml" />

    <meta property="og:site_name" content="{SITE_NAME}" />
    <meta property="og:locale" content="pt_BR" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="{title}" />
    <meta property="og:description" content="{desc}" />
    <meta property="og:url" content="{esc(page_url)}" />
    <meta property="og:image" content="{esc(image)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="{title}" />
    <meta property="article:published_time" content="{esc(item.get('date', ''))}" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">{ld}</script>
"""


def body_for(item):
    """Mesma marcação que o app.js monta em renderDetail, sem os botões que
    dependem de JavaScript. O app.js substitui este conteúdo ao carregar."""
    cover = ""
    if item.get("cover"):
        thumb = thumb_for(item["cover"])
        fallback = f" onerror=\"this.onerror=null;this.src='{esc(item['cover'])}'\"" if thumb != item["cover"] else ""
        cover = f'<figure class="essay-cover"><img src="{esc(thumb)}" alt="" decoding="async"{fallback}></figure>'
    author = f'<p class="essay-author">{esc(item["author"])}</p>' if item.get("author") else ""
    meta = " · ".join(x for x in [format_date(item.get("date")), f"{item['minutes']} min de leitura"] if x)
    return f"""
      <article class="essay">
        <div class="essay-toolbar">
          <a class="btn-quiet" href="index.html#/">← Todos os textos</a>
        </div>
        <header class="essay-header">
          {cover}
          <p class="essay-kicker">Nº {item['num']} · <a href="index.html#/{item['list']}">{esc(item['label'])}</a></p>
          <h1 class="essay-title">{esc(item['title'])}</h1>
          {author}
          <p class="essay-meta">{meta}</p>
        </header>
        <div class="essay-layout">
          <aside id="toc-container"></aside>
          <div class="content" id="article-content">
{item['html'].strip()}
            <p class="end-mark" aria-hidden="true">M</p>
          </div>
        </div>
      </article>
    """


def build_page(shell, item, base):
    route = f"#/{item['route']}/{item['slug']}"
    s = shell
    # <base>: todos os caminhos relativos (style.css, data/, imagens/,
    # index.html#/...) passam a valer a partir da raiz do site.
    s = s.replace("<head>", '<head>\n    <base href="../" />', 1)
    s = re.sub(r"<title>.*?(?=\s*<link\s+rel=\"icon\")", lambda m: head_for(item, base).rstrip(), s, count=1, flags=re.S)
    s = re.sub(r'(<main class="wrap" id="app">).*?(</main>)', lambda m: m[1] + body_for(item) + m[2], s, count=1, flags=re.S)
    s = re.sub(r"\s*<noscript>.*?</noscript>", "", s, count=1, flags=re.S)
    s = s.replace('<span id="year"></span>', f'<span id="year">{datetime.now().year}</span>', 1)
    # Põe a rota do texto no endereço (sem recarregar) para o app.js abrir
    # este texto. Parâmetros como ?section= vão junto para a rota.
    script = (
        "<script>\n"
        "      if (!location.hash) {\n"
        f'        history.replaceState(null, "", location.href.split(/[?#]/)[0] + "{route}" + location.search);\n'
        "      }\n"
        "    </script>\n    "
    )
    s = s.replace('<script src="app.js"', script + '<script src="app.js"', 1)
    return s


# ---- Sitemap, robots e feed ------------------------------------------------


def write_sitemap(items, base):
    # A página inicial muda quando entra um texto novo.
    newest = max((it.get("date") or "" for it in items), default="") or None
    urls = [(f"{base}/", newest), (f"{base}/sobre.html", None)]
    urls += [(f"{base}/ler/{it['slug']}.html", it.get("date")) for it in items]
    rows = []
    for loc, lastmod in urls:
        mod = f"<lastmod>{lastmod}</lastmod>" if lastmod else ""
        rows.append(f"  <url><loc>{esc(loc)}</loc>{mod}</url>")
    xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
    xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    xml += "\n".join(rows) + "\n</urlset>\n"
    (ROOT / "sitemap.xml").write_text(xml, "utf-8")
    (ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {base}/sitemap.xml\n", "utf-8")


def rfc822(iso):
    d = date.fromisoformat(iso) if iso else date.today()
    return format_datetime(datetime(d.year, d.month, d.day, 12, tzinfo=timezone.utc))


def write_feed(items, base):
    recent = sorted(items, key=lambda it: it.get("date") or "", reverse=True)
    entries = []
    for it in recent:
        url = f"{base}/ler/{it['slug']}.html"
        cover = f'<p><img src="{esc(base)}/{esc(it["cover"])}" alt=""></p>' if it.get("cover") else ""
        # Links entre textos (#/jogo/...) só funcionam no site; no feed vão completos.
        body = it["html"].strip().replace('href="#/', f'href="{esc(base)}/index.html#/')
        content = (cover + body).replace("]]>", "]]]]><![CDATA[>")
        cats = "".join(f"\n      <category>{esc(t)}</category>" for t in it.get("tags", []))
        by = f" — {esc(it['author'])}" if it.get("author") else ""
        entries.append(f"""    <item>
      <title>{esc(it['title'])}{by}</title>
      <link>{esc(url)}</link>
      <guid isPermaLink="true">{esc(url)}</guid>
      <pubDate>{rfc822(it.get('date'))}</pubDate>
      <category>{esc(it['label'])}</category>{cats}
      <description>{esc(it['desc'])}</description>
      <content:encoded><![CDATA[{content}]]></content:encoded>
    </item>""")
    built = rfc822(recent[0].get("date")) if recent else rfc822("")
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>{SITE_NAME} — Gabinete de Análises</title>
    <link>{esc(base)}/</link>
    <description>Ensaios sobre livros, filmes, jogos e personagens.</description>
    <language>pt-BR</language>
    <lastBuildDate>{built}</lastBuildDate>
    <atom:link href="{esc(base)}/feed.xml" rel="self" type="application/rss+xml" />
{chr(10).join(entries)}
  </channel>
</rss>
"""
    (ROOT / "feed.xml").write_text(xml, "utf-8")


# ---- Páginas fixas ---------------------------------------------------------


def update_static_pages(base):
    """Ajusta og:image e og:url das páginas fixas para o endereço do site."""
    for name, path in {"index.html": "", "sobre.html": "sobre.html"}.items():
        file = ROOT / name
        s = file.read_text("utf-8")
        s = re.sub(r'(<meta property="og:image" content=")[^"]*(")', rf"\g<1>{base}/imagens/og-default.jpg\g<2>", s)
        s = re.sub(r'(<meta property="og:url" content=")[^"]*(")', rf"\g<1>{base}/{path}\g<2>", s)
        file.write_text(s, "utf-8")


def main():
    base = site_url()
    items = load_items()
    shell = (ROOT / "index.html").read_text("utf-8")
    OUT.mkdir(exist_ok=True)
    expected = set()
    for item in items:
        name = f"{item['slug']}.html"
        if name in expected:
            print(f"Aviso: slug repetido '{item['slug']}'; a página fica com o último.")
        if not item["html"]:
            print(f"Aviso: {item['folder']}/{name} não existe; a página sai sem texto.")
        # Padrão do site: todo ensaio abre com uma citação, antes do primeiro parágrafo.
        elif not re.search(r"<blockquote[^>]*>\s*[^<\s]", re.split(r'<p(?! class="small")[ >]', item["html"])[0]):
            print(f"Aviso: {item['folder']}/{name} não abre com uma citação.")
        expected.add(name)
        (OUT / name).write_text(build_page(shell, item, base), "utf-8")
    # Remove páginas de textos que saíram dos JSON.
    for old in OUT.glob("*.html"):
        if old.name not in expected:
            old.unlink()
    write_sitemap(items, base)
    write_feed(items, base)
    update_static_pages(base)
    print(f"{len(expected)} páginas em ler/, sitemap.xml e feed.xml ({base})")


if __name__ == "__main__":
    main()
