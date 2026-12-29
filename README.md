# Gabinete de Análises

Site pessoal onde publico ensaios sobre livros, filmes, jogos e personagens. É um site estático, sem back-end e sem framework: o acervo fica em arquivos JSON e cada ensaio é um arquivo HTML.

**Acesse:** https://muriloquevedo.netlify.app

| Celular | Computador |
| --- | --- |
| ![Página inicial no celular](docs/inicio-celular.jpg) | ![Página inicial no computador](docs/inicio-computador.jpg) |
| ![Página de um texto no celular](docs/texto-celular.jpg) | ![Página de um texto no computador](docs/texto-computador.jpg) |

## Por que fiz

Eu queria um lugar meu para guardar o que escrevo depois de terminar uma obra, e queria que acrescentar um texto novo fosse simples: escrever o HTML, registrar uma linha no JSON e pronto. O projeto também foi a forma de praticar JavaScript sem framework, lidando direto com o DOM, com rotas e com carregamento de dados.

## O que o site faz

- **Quatro seções** (Livros, Audiovisual, Jogos e Personagens), cada uma com listagem, busca e ordenação.
- **Página inicial** com o ensaio mais recente em destaque e os seguintes logo abaixo. Cada texto recebe um número de acervo (Nº 01, Nº 02...) pela ordem de publicação.
- **Busca** na página inicial e em cada seção, por título, autor ou tag, sem diferenciar maiúsculas nem acentos. A busca fica na URL (`?q=`), então dá para compartilhar o resultado, e tocar numa tag filtra a seção por ela.
- **Página de leitura** em uma coluna de cerca de 68 caracteres, com sumário gerado a partir dos subtítulos, tempo estimado de leitura, barra de progresso, modo foco e sugestões de "Leia também".
- **Retomar leitura:** o progresso de cada ensaio fica salvo no `localStorage`, e o site oferece voltar de onde você parou.
- **Compartilhar:** botão que abre a folha de compartilhamento do celular, link direto para cada subtítulo e compartilhamento de trechos selecionados. Cada texto tem uma prévia própria (título, descrição e imagem) no WhatsApp e no Instagram.
- **Buscadores e feed:** cada texto tem uma página com o ensaio inteiro no HTML, listada no `sitemap.xml`, para o Google encontrar. O `feed.xml` (RSS) avisa quem usa leitor de feed quando sai um texto novo.
- **Acessibilidade:** link para pular a navegação, navegação por teclado, foco levado ao título a cada troca de página, `aria-current` na navegação e respeito a `prefers-reduced-motion`.

## Como funciona

```text
index.html  ──>  app.js
                  │
                  ├─ loadData()   busca os 4 JSON em data/ em paralelo e junta tudo em um índice
                  ├─ router()     lê location.hash (#/livros, #/analise/o-alienista...)
                  │                e decide qual tela renderizar
                  ├─ renderHome() / renderList() / renderDetail()
                  │                montam o HTML a partir dos dados
                  └─ renderDetail() busca {pasta}/{slug}.html e injeta o conteúdo
```

- **Roteamento por hash.** Como o site é hospedado só com arquivos estáticos, usei rotas no formato `#/secao/slug`. Assim o servidor sempre entrega o mesmo `index.html` e o JavaScript decide o que mostrar, sem precisar de configuração no servidor.
- **Uma tabela de seções.** No começo do `app.js`, cada seção tem rota, pasta, chave do JSON e rótulos. Para criar uma seção nova basta acrescentar uma entrada ali, o JSON e a pasta.
- **Dados separados da apresentação.** Cada seção tem um JSON com os metadados (`title`, `author`, `date`, `cover`, `tags`, `slug`). O texto do ensaio fica em um HTML à parte, carregado só quando a página é aberta.
- **Segurança básica.** Todo dado vindo do JSON passa pela função `esc()` antes de entrar no HTML, para evitar que um título com `<` ou aspas quebre a página.

### Visual

O layout é desenhado primeiro para o celular (375 px de largura), já que a maioria das visitas chega pelo link do Instagram, e se adapta a telas maiores: a grade de capas tem 2 colunas no celular, 3 no tablet e 4 no computador. Cores, fontes e medidas ficam nas variáveis do `:root` em `style.css`. A paleta é "grafite e âmbar", a mesma do meu perfil do GitHub:

| Variável | Cor | Uso |
| --- | --- | --- |
| `--bg` | `#0d1117` | fundo |
| `--surface` | `#161b22` | campos, caixas e sumário |
| `--border` | `#30363d` | bordas e divisórias |
| `--text` | `#e6edf3` | texto principal |
| `--text-dim` | `#8b949e` | texto secundário |
| `--text-faint` | `#6e7681` | legendas, datas e rótulos |
| `--accent` | `#e3b341` | destaque âmbar, usado pouco: links, palavra em destaque, barra de progresso |

Fontes (Google Fonts): **Fraunces** nos títulos, **Newsreader** no texto dos ensaios e **JetBrains Mono** em rótulos, datas e tags.

### Páginas de cada texto, sitemap e feed

Buscadores e robôs de prévia (Google, WhatsApp, Instagram) ignoram tudo depois do `#` e não esperam o JavaScript carregar o texto. Sem ajuda, todo link mostraria a prévia da página inicial e o Google não leria nenhum ensaio. Por isso existe a pasta `ler/`: uma página por texto, com título, descrição, imagem de prévia e o ensaio inteiro já no HTML.

- A página é montada a partir do `index.html` (mesmo cabeçalho, fontes e estilos) e tem `<base href="../">`, então os caminhos funcionam como se ela estivesse na raiz.
- Quando o JavaScript roda, um script curto coloca a rota do texto no endereço (`ler/<slug>.html#/jogo/<slug>`) sem recarregar, e o `app.js` assume a página como em qualquer outro texto: sumário, progresso, modo foco e "Leia também". Sem JavaScript, o texto continua legível.
- O botão "Compartilhar" usa esses endereços (`/ler/<slug>.html`).
- `sitemap.xml` lista a página inicial, o Sobre e todas as páginas de `ler/`; o `robots.txt` aponta para ele. Para o Google começar a ler, cadastre o site no [Search Console](https://search.google.com/search-console) e envie o endereço do sitemap.
- `feed.xml` é um feed RSS com todos os textos completos, do mais novo para o mais antigo.

`scripts/gerar-paginas.py` cria tudo isso usando só a biblioteca padrão do Python. O `netlify.toml` roda o script a cada publicação com o endereço do site (variável `URL` do Netlify), porque prévias, sitemap e feed exigem endereços completos.
- As imagens de prévia têm 1200×630 px: `imagens/og/<slug>.jpg` para cada texto e `imagens/og-default.jpg` para o site. São geradas por `scripts/gerar-imagens.py`.

Para conferir depois de publicar, cole o link numa conversa do WhatsApp ou use o [depurador de compartilhamento da Meta](https://developers.facebook.com/tools/debug/), que também atualiza o cache do Instagram e do Facebook.

### Estrutura de pastas

```text
.
├── index.html          página única que recebe todas as rotas
├── sobre.html          página "Sobre"
├── app.js              roteador, carregamento de dados e renderização
├── style.css           estilos e variáveis de design
├── data/               catálogo de cada seção (JSON)
├── analises/           ensaios de livros (um HTML por obra)
├── audiovisual/        ensaios de filmes e séries
├── jogos/              ensaios de jogos
├── personagens/        ensaios de personagens
├── imagens/            capas em WebP
│   ├── min/            capas reduzidas para a grade (geradas)
│   └── og/             imagens de prévia de cada texto (geradas)
├── ler/                página de cada texto, com o ensaio no HTML (geradas)
├── scripts/            geradores de imagens e de páginas
├── sitemap.xml         lista de páginas para buscadores (gerado)
├── robots.txt          aponta para o sitemap (gerado)
├── feed.xml            feed RSS (gerado)
├── netlify.toml        configuração de publicação
└── docs/               capturas de tela deste README
```

## Como executar localmente

O site usa `fetch()` para ler os JSON, então precisa ser servido por HTTP (abrir o `index.html` direto pelo explorador de arquivos não funciona).

```bash
git clone https://github.com/MuriloQuevedo/projeto-pessoal.git
cd projeto-pessoal
python3 -m http.server 8000
# abra http://localhost:8000
```

Também funciona com a extensão Live Server do VS Code.

## Como adicionar um ensaio

1. Copie `analises/_template.html` para a pasta da seção, com o nome do slug (por exemplo, `analises/dom-casmurro.html`), e escreva o texto. Todo ensaio abre com uma frase entre aspas em `<blockquote>`, dita por alguém na própria obra ou por um filósofo, com o nome de quem disse; o gerador de páginas avisa se ela faltar. Apague o `<h1>` do modelo, porque a página já mostra o título, e use `<h2>` para os subtítulos: eles formam o sumário.
2. Coloque a capa em `imagens/` (de preferência em WebP, em pé, na proporção 3:4).
3. Registre a obra no JSON da seção:

```json
{
  "slug": "dom-casmurro",
  "title": "Dom Casmurro",
  "author": "Machado de Assis",
  "date": "2025-12-01",
  "cover": "imagens/dom-casmurro.webp",
  "tags": ["ciúme", "memória"]
}
```

4. Gere a capa reduzida e a imagem de prévia. Precisa do Pillow só na sua máquina, não no site:

```bash
pip install pillow
python3 scripts/gerar-imagens.py
```

O script só cria o que falta ou mudou (título, autor ou capa); para refazer tudo, use `--tudo`. Se pular este passo, o site usa a capa original e a prévia geral do site. As páginas de `ler/`, o sitemap e o feed são gerados pelo Netlify na publicação; para vê-los localmente, rode `python3 scripts/gerar-paginas.py`.

## Publicação

O site é publicado pelo Netlify a partir do branch `principal`. Cada push atualiza o site em poucos minutos, e cada pull request ganha uma prévia própria. O único passo de build é o `scripts/gerar-paginas.py` (veja `netlify.toml`).

## Limitações e próximos passos

- As imagens de `imagens/min/` e `imagens/og/` precisam ser geradas na máquina, porque o Netlify não tem o Pillow instalado por padrão.
- Não há testes automatizados no repositório. Um primeiro passo seria testar o roteador e a busca.

## Como foi feito

A ideia do site e todos os textos são meus. No desenvolvimento, usei ferramentas de IA como apoio para escrever e ajustar o código, e as decisões sobre o que o site faz e como ele se parece foram minhas. Mantenho o projeto e publico cada novo ensaio por aqui.

## Créditos

Código sob [licença MIT](LICENSE). Os textos são meus. As imagens de capa pertencem aos respectivos autores e estúdios e são usadas apenas para identificar as obras analisadas.
