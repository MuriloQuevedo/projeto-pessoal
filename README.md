# Murilo Quevedo — Gabinete de Análises

Site pessoal de ensaios sobre livros, filmes, jogos e personagens. HTML, CSS e
JavaScript puros, sem framework nem dependências, publicado no Netlify a partir
do branch `principal`.

| Celular | Computador |
| --- | --- |
| ![Página inicial no celular](docs/inicio-celular.jpg) | ![Página inicial no computador](docs/inicio-computador.jpg) |
| ![Página de um texto no celular](docs/texto-celular.jpg) | ![Página de um texto no computador](docs/texto-computador.jpg) |

## Como funciona

- `index.html` é uma página única. O `app.js` lê os catálogos em `data/` e
  monta as páginas pela rota depois do `#`:
  - `#/` página inicial: busca, textos mais recentes e as seções;
  - `#/livros`, `#/audiovisual`, `#/jogos`, `#/personagens`: lista da seção,
    com busca (`?q=`) e ordenação;
  - `#/analise/<slug>`, `#/audiovisual/<slug>`, `#/jogo/<slug>`,
    `#/personagem/<slug>`: o texto, carregado de `<pasta>/<slug>.html`.
- `sobre.html` é uma página estática com o mesmo visual.
- Na página do texto: sumário, barra de progresso, aviso para retomar a
  leitura de onde parou, modo foco, link direto para cada intertítulo,
  compartilhar o texto ou um trecho selecionado e sugestões de "Leia também".
- A busca ignora maiúsculas e acentos e procura no título, no autor/obra e
  nas tags. Tocar numa tag filtra a seção do texto por ela.

### Visual

O layout é desenhado primeiro para o celular (375 px de largura) e se adapta a
telas maiores. Todas as cores, fontes e medidas ficam nas variáveis do `:root`
em `style.css`.

| Variável | Cor | Uso |
| --- | --- | --- |
| `--bg` | `#0d1117` | fundo |
| `--surface` | `#161b22` | campos, caixas e sumário |
| `--border` | `#30363d` | bordas e divisórias |
| `--text` | `#e6edf3` | texto principal |
| `--text-dim` | `#8b949e` | texto secundário |
| `--text-faint` | `#6e7681` | legendas, datas e rótulos |
| `--accent` | `#e3b341` | destaque âmbar, usado pouco: links, palavra em destaque, barra de progresso |

Fontes (Google Fonts): **Fraunces** nos títulos, **Newsreader** no texto dos
ensaios e **JetBrains Mono** em rótulos, datas e tags.

## Como publicar um texto novo

1. Escreva o texto em HTML na pasta da seção, por exemplo
   `analises/meu-livro.html`. Copie `analises/_template.html` como ponto de
   partida. Use `<h2>` para os intertítulos: eles formam o sumário.
2. Salve a capa em `imagens/` (PNG ou JPG, de preferência em pé, 3:4).
3. Adicione o texto ao catálogo da seção em `data/`, por exemplo em
   `data/analises.json`:

   ```json
   {
     "slug": "meu-livro",
     "title": "Meu Livro",
     "author": "Nome do Autor",
     "date": "2026-12-08",
     "cover": "imagens/meu-livro.png",
     "tags": ["tema1", "tema2"]
   }
   ```

   O `slug` precisa ser igual ao nome do arquivo HTML. Para `author`, use o
   autor do livro, o diretor ou estúdio, ou a obra de onde vem o personagem.
   Se `cover` ficar vazio, o site gera uma capa com a inicial do título.
4. Gere as imagens derivadas (capa leve e prévia de compartilhamento):

   ```bash
   pip install pillow
   ```

   ```bash
   python3 scripts/gerar-imagens.py
   ```

   O Pillow só é necessário na sua máquina, não no site. Se pular este passo,
   o site usa a capa original (mais pesada) e a prévia geral do site.
5. Faça commit e push. O Netlify gera as páginas de prévia sozinho (veja abaixo).

## Prévia dos links (Instagram, WhatsApp)

Os robôs que montam a prévia de um link ignoram tudo depois do `#`, então
sem ajuda todo link mostraria a prévia da página inicial. Por isso existem as
páginas em `ler/`: uma por texto, com título, descrição e imagem próprios, que
redirecionam o leitor para o texto. O botão "Compartilhar" usa esses links
(`https://seu-site/ler/<slug>.html`).

- `scripts/gerar-previas.py` cria `ler/<slug>.html`. Só usa a biblioteca
  padrão do Python.
- O `netlify.toml` roda esse script a cada publicação com o endereço do site
  (variável `URL` do Netlify), porque o WhatsApp exige endereços completos
  para a imagem. O script também ajusta `og:image` e `og:url` de `index.html`
  e `sobre.html`.
- Localmente, rodar `python3 scripts/gerar-previas.py` gera as mesmas páginas
  com caminhos relativos. Também dá para passar o endereço:
  `python3 scripts/gerar-previas.py --url https://seu-site.netlify.app`.
- As imagens de prévia ficam em `imagens/og/<slug>.jpg`, e a do site em
  `imagens/og-default.jpg`, todas com 1200×630 px. São geradas por
  `scripts/gerar-imagens.py`.

Para conferir a prévia depois de publicar, cole o link em uma conversa do
WhatsApp ou use o [depurador de compartilhamento da Meta](https://developers.facebook.com/tools/debug/),
que também força a atualização do cache do Instagram e do Facebook.

## Rodar localmente

```bash
python3 -m http.server 8000
```

Depois abra <http://localhost:8000>. Abrir o `index.html` direto do disco não
funciona, porque o navegador bloqueia o carregamento dos JSON.

## Estrutura de pastas

```
index.html             página única (inicial, seções e textos)
sobre.html             página Sobre
style.css              estilos
app.js                 rotas, busca, cartões e página do texto
data/*.json            catálogo de cada seção
analises/              textos de Livros
audiovisual/           textos de Audiovisual
jogos/                 textos de Jogos
personagens/           textos de Personagens
imagens/               capas originais
imagens/min/           capas reduzidas (geradas)
imagens/og/            prévias de compartilhamento por texto (geradas)
ler/                   páginas de prévia por texto (geradas)
scripts/               geradores de imagens e de prévias
docs/                  capturas de tela deste README
netlify.toml           configuração de publicação no Netlify
```

## Licença

Código sob licença MIT. Os textos e as imagens dos ensaios são do autor.
