# Gabinete de Análises

Site pessoal onde publico ensaios sobre livros, filmes, jogos e personagens. É um site estático, sem back-end e sem framework: o acervo fica em arquivos JSON e cada ensaio é um arquivo HTML.

**Acesse:** https://muriloquevedo.netlify.app

![Página inicial do Gabinete de Análises](docs/inicio.webp)

## Por que fiz

Eu queria um lugar meu para guardar o que escrevo depois de terminar uma obra, e queria que acrescentar um texto novo fosse simples: escrever o HTML, registrar uma linha no JSON e pronto. O projeto também foi a forma de praticar JavaScript sem framework, lidando direto com o DOM, com rotas e com carregamento de dados.

## O que o site faz

- **Quatro seções** (livros, audiovisual, jogos e personagens), cada uma com listagem, busca e ordenação.
- **Busca global** na página inicial, por título, autor ou tag. A busca fica na URL (`?q=`), então dá para compartilhar o resultado.
- **Página de leitura** com sumário gerado a partir dos subtítulos, tempo estimado de leitura, barra de progresso e modo foco.
- **Retomar leitura:** o progresso de cada ensaio fica salvo no `localStorage`, e o site oferece voltar de onde você parou.
- **Compartilhar:** link direto para uma seção do texto e cópia de trechos selecionados.
- **Acessibilidade:** link para pular a navegação, navegação por teclado, `aria-live` na área principal e respeito a `prefers-reduced-motion`.

| Listagem | Leitura |
| --- | --- |
| ![Listagem de personagens com busca e ordenação](docs/personagens.webp) | ![Página de leitura de uma análise](docs/analise.webp) |

## Como funciona

```text
index.html  ──>  app.js
                  │
                  ├─ loadData()   busca os 4 JSON em data/ e junta tudo em um índice
                  ├─ router()     lê location.hash (#/livros, #/analise/o-alienista...)
                  │                e decide qual tela renderizar
                  ├─ renderHome() / renderList() / renderDetail()
                  │                montam o HTML a partir dos dados
                  └─ renderDetail() busca {pasta}/{slug}.html e injeta o conteúdo
```

- **Roteamento por hash.** Como o site é hospedado só com arquivos estáticos, usei rotas no formato `#/secao/slug`. Assim o servidor sempre entrega o mesmo `index.html` e o JavaScript decide o que mostrar, sem precisar de configuração no servidor.
- **Dados separados da apresentação.** Cada seção tem um JSON com os metadados (`title`, `author`, `date`, `cover`, `tags`, `slug`). O texto do ensaio fica em um HTML à parte, carregado só quando a página é aberta.
- **Segurança básica.** Todo dado vindo do JSON passa pela função `esc()` antes de entrar no HTML, para evitar que um título com `<` ou aspas quebre a página.
- **Visual.** CSS puro com variáveis (`:root`) para cores, tipografia e espaçamento. A paleta atual é tinta (`#14120e`), papel (`#ece3d0`) e latão (`#b08d46`).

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

1. Copie `analises/_template.html` para a pasta da seção, com o nome do slug (por exemplo, `analises/dom-casmurro.html`), e escreva o texto.
2. Coloque a capa em `imagens/` (de preferência em WebP, com até 1200 px de largura).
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

## Publicação

O site é publicado pelo Netlify a partir do branch `principal`. Cada push atualiza o site em poucos minutos, e cada pull request ganha uma prévia própria.

## Limitações e próximos passos

- Os quatro JSON são carregados um depois do outro. Dá para carregar em paralelo com `Promise.all`.
- O `fetch` adiciona `?ts=` com o horário para evitar cache. Isso garante dados novos, mas faz o navegador baixar tudo de novo a cada visita.
- As capas passaram de 38 MB em PNG para cerca de 2 MB em WebP. O próximo passo é carregar as imagens sob demanda (`loading="lazy"`) e gerar tamanhos diferentes para celular.
- Como o conteúdo é montado por JavaScript, os mecanismos de busca enxergam pouco do texto. Gerar páginas estáticas no momento da publicação resolveria isso.
- Não há testes automatizados. Um primeiro passo seria testar o roteador e a busca.

## Como foi feito

A ideia do site e todos os textos são meus. No desenvolvimento, usei ferramentas de IA como apoio para escrever e ajustar o código, e as decisões sobre o que o site faz e como ele se parece foram minhas. Mantenho o projeto e publico cada novo ensaio por aqui.

## Créditos

Código sob [licença MIT](LICENSE). Os textos são meus. As imagens de capa pertencem aos respectivos autores e estúdios e são usadas apenas para identificar as obras analisadas.
