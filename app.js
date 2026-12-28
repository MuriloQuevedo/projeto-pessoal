"use strict";

/* Site de ensaios de Murilo Quevedo.
 *
 * index.html é uma página única com rotas por hash:
 *   #/                      página inicial
 *   #/livros                lista de uma seção (?q= filtra)
 *   #/analise/<slug>        um texto (?section= rola até um intertítulo)
 *
 * Os textos vêm de data/<seção>.json, no formato
 *   { "<chave>": [{ title, author, date, cover, tags, slug }] },
 * e o conteúdo de cada um fica em <pasta>/<slug>.html.
 * sobre.html é estática e usa só o cabeçalho, o rodapé e a navegação daqui.
 */

const App = (function () {
  // Uma entrada por seção. `list` é a rota da lista, `detail` a rota de cada
  // texto, `folder` a pasta dos HTML e `key` a chave do array no JSON.
  const SECTIONS = [
    {
      list: "livros",
      detail: "analise",
      folder: "analises",
      key: "analises",
      label: "Livros",
      singular: "Livro",
      subtitle: "Ensaios sobre romances, novelas e contos.",
    },
    {
      list: "audiovisual",
      detail: "audiovisual",
      folder: "audiovisual",
      key: "audiovisual",
      label: "Audiovisual",
      singular: "Audiovisual",
      subtitle: "Ensaios sobre filmes, séries e animações.",
    },
    {
      list: "jogos",
      detail: "jogo",
      folder: "jogos",
      key: "jogos",
      label: "Jogos",
      singular: "Jogo",
      subtitle: "Ensaios sobre jogos e o que cada mecânica quer dizer.",
    },
    {
      list: "personagens",
      detail: "personagem",
      folder: "personagens",
      key: "personagens",
      label: "Personagens",
      singular: "Personagem",
      subtitle: "Retratos de personagens de livros, séries, animes e jogos.",
      notice:
        "Alguns destes textos usam referências externas sobre as obras originais.",
    },
  ];
  const byList = (route) => SECTIONS.find((s) => s.list === route);
  const byDetail = (route) => SECTIONS.find((s) => s.detail === route);

  let ALL_ITEMS = []; // todos os textos, cada um com `section` apontando para SECTIONS
  let tocCleanup = null;
  let quoteCleanup = null;
  let quoteTooltipEl = null;
  let internalNavCount = 0; // trocas de rota desde que a página abriu
  const scrollMemory = {}; // rolagem salva por rota, para restaurar ao voltar

  const el = (sel) => document.querySelector(sel);
  const app = el("#app");

  const ICON_LINK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
  const ICON_CHECK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

  // Fundo das capas sem imagem; escolhido pelo título para ser estável.
  const FALLBACK_GRADIENTS = [
    "linear-gradient(160deg,#1c2128,#0d1117)",
    "linear-gradient(160deg,#21262d,#0d1117)",
    "linear-gradient(160deg,#1a2230,#0d1117)",
    "linear-gradient(160deg,#262119,#0d1117)",
    "linear-gradient(160deg,#1f1d26,#0d1117)",
  ];

  // ==========================================================================
  // Utilitários
  // ==========================================================================

  function esc(str) {
    return String(str ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  }

  function plural(n, one, many) {
    return `${n} ${n === 1 ? one : many}`;
  }

  function hashCode(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h);
    return h;
  }

  function formatDate(iso) {
    if (!iso) return "";
    return new Date(iso + "T00:00:00").toLocaleDateString("pt-BR", {
      year: "numeric",
      month: "short",
    });
  }

  function yearOf(iso) {
    return iso ? new Date(iso + "T00:00:00").getFullYear() : "";
  }

  function sortItems(list, method) {
    const arr = list.slice();
    const byTitle = (a, b) => (a.title || "").localeCompare(b.title || "", "pt-BR");
    const byDate = (a, b) => new Date(a.date || 0) - new Date(b.date || 0);
    if (method === "az") return arr.sort(byTitle);
    if (method === "za") return arr.sort((a, b) => byTitle(b, a));
    if (method === "old") return arr.sort(byDate);
    if (method === "new") return arr.sort((a, b) => byDate(b, a));
    return arr;
  }

  // Busca sem diferenciar maiúsculas nem acentos ("alienacao" encontra
  // "alienação"). Com várias palavras, o texto precisa conter todas.
  function normalize(str) {
    return String(str ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  }

  function matches(item, query) {
    const haystack = normalize(
      `${item.title} ${item.author || ""} ${(item.tags || []).join(" ")}`,
    );
    return normalize(query)
      .split(/\s+/)
      .filter(Boolean)
      .every((word) => haystack.includes(word));
  }

  // Copia para a área de transferência, com alternativa para navegadores sem
  // a API Clipboard (ou fora de HTTPS).
  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
    }
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    Object.assign(ta.style, { position: "fixed", opacity: "0" });
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    ta.remove();
    return ok;
  }

  // Página de ler/<slug>.html: tem <base href="../"> e o texto já no HTML.
  // Gerada por scripts/gerar-paginas.py.
  const ON_ESSAY_PAGE = !!document.querySelector("base");

  // Link para compartilhar um texto. Aponta para ler/<slug>.html, que tem as
  // meta tags de prévia e o texto no HTML (robôs de prévia e buscadores
  // ignoram o que vem depois do #).
  function shareUrl(slug) {
    return new URL(`ler/${encodeURIComponent(slug)}.html`, document.baseURI).href;
  }

  // Troca de rota. Numa página de ler/, vai para o index.html.
  function goTo(hash) {
    if (ON_ESSAY_PAGE) location.href = `index.html${hash}`;
    else location.hash = hash;
  }

  // Rota atual sem parâmetros (?q=, ?section=).
  function currentRoute() {
    return location.hash.split("?")[0] || "#/";
  }

  function hashParam(name) {
    return new URLSearchParams(location.hash.split("?")[1] || "").get(name) || "";
  }

  // Leva o foco ao título da página nova para que leitores de tela anunciem
  // a troca (sem isso, o foco fica no link clicado, que já não existe).
  function focusPageTitle() {
    const h1 = app.querySelector("h1");
    if (!h1) return;
    h1.setAttribute("tabindex", "-1");
    h1.focus({ preventScroll: true });
  }

  // ==========================================================================
  // Dados
  // ==========================================================================

  async function fetchJSON(path, key) {
    try {
      const r = await fetch(path);
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return (await r.json())[key] || [];
    } catch (e) {
      console.error(e);
      return [];
    }
  }

  async function loadData() {
    const lists = await Promise.all(
      SECTIONS.map((s) => fetchJSON(`data/${s.key}.json`, s.key)),
    );
    SECTIONS.forEach((s, i) => {
      s.items = lists[i].map((item) => ({ ...item, section: s }));
    });
    ALL_ITEMS = SECTIONS.flatMap((s) => s.items);
    // Número de catálogo: ordem de publicação (Nº 01 é o texto mais antigo).
    sortItems(ALL_ITEMS, "old").forEach((item, i) => {
      item.num = String(i + 1).padStart(2, "0");
    });
  }

  // ==========================================================================
  // Capas e cartões
  // ==========================================================================

  // Usa a capa reduzida (imagens/min/<nome>.webp, gerada por
  // scripts/gerar-imagens.py) e volta para a original se ela não existir.
  function thumbFor(src) {
    const m = /^imagens\/([^/]+)\.(png|jpe?g|webp)$/i.exec(src);
    return m ? `imagens/min/${m[1]}.webp` : src;
  }

  function coverImg(src, loading = "lazy") {
    const thumb = thumbFor(src);
    const fallback =
      thumb !== src ? ` onerror="this.onerror=null;this.src='${esc(src)}'"` : "";
    // alt vazio: o título vem logo depois, no mesmo link.
    return `<img src="${esc(thumb)}" alt="" loading="${loading}" decoding="async"${fallback}>`;
  }

  function cardCover(item) {
    const src = (item.cover || "").trim();
    if (src) return `<div class="card-cover">${coverImg(src)}</div>`;
    const bg = FALLBACK_GRADIENTS[Math.abs(hashCode(item.title || "A")) % FALLBACK_GRADIENTS.length];
    const letter = ((item.title || "?").trim()[0] || "?").toUpperCase();
    return `<div class="card-cover" style="background:${bg}"><span class="card-fallback" aria-hidden="true">${esc(letter)}</span></div>`;
  }

  function tagButtons(item) {
    return (item.tags || [])
      .map(
        (t) =>
          `<button class="tag" type="button" data-tag="${esc(t)}" data-list="${item.section.list}">#${esc(t)}</button>`,
      )
      .join("");
  }

  // Na página inicial e em "Leia também" o cartão mostra a seção e o ano;
  // dentro de uma seção, só a data. As tags ficam fora do link.
  function cardTemplate(item, { showSection = true } = {}) {
    const s = item.section;
    const kicker = showSection
      ? [`Nº ${item.num}`, s.singular].join(" · ")
      : [`Nº ${item.num}`, formatDate(item.date)].join(" · ");
    return `
      <article class="card">
        <a class="card-link" href="#/${s.detail}/${encodeURIComponent(item.slug)}">
          ${cardCover(item)}
          <div>
            ${kicker ? `<p class="card-kicker">${kicker}</p>` : ""}
            <h3 class="card-title">${esc(item.title)}</h3>
            ${item.author ? `<p class="card-meta">${esc(item.author)}</p>` : ""}
          </div>
        </a>
        ${(item.tags || []).length ? `<div class="card-tags">${tagButtons(item)}</div>` : ""}
      </article>`;
  }

  function featureTemplate(item) {
    const s = item.section;
    return `
      <a class="feature" href="#/${s.detail}/${encodeURIComponent(item.slug)}">
        ${cardCover(item)}
        <div class="feature-body">
          <p class="card-kicker"><span class="feature-new">Novo</span> Nº ${item.num} · ${s.singular}</p>
          <h3 class="feature-title">${esc(item.title)}</h3>
          ${item.author ? `<p class="card-meta">${esc(item.author)}</p>` : ""}
          <span class="feature-cta">Ler o ensaio →</span>
        </div>
      </a>`;
  }

  function emptyMessage(query) {
    return `Nenhum texto encontrado para “<strong>${esc(query)}</strong>”.`;
  }

  function searchField(id, label, placeholder, value = "") {
    return `
      <div class="search-wrap">
        <label class="sr-only" for="${id}">${label}</label>
        <input id="${id}" type="search" placeholder="${placeholder}" value="${esc(value)}" autocomplete="off">
        <kbd class="search-key-hint" aria-hidden="true">/</kbd>
      </div>`;
  }

  // ==========================================================================
  // Página inicial
  // ==========================================================================

  function renderHome() {
    document.title = "Murilo Quevedo — Gabinete de Análises";

    const sectionLinks = SECTIONS.map(
      (s, i) => `
        <a href="#/${s.list}">
          <span class="sections-num">${["I", "II", "III", "IV"][i]}</span>
          <span class="sections-name">${s.label}</span>
          <span class="sections-count">${plural(s.items.length, "texto", "textos")}</span>
          <span class="sections-arrow" aria-hidden="true">→</span>
        </a>`,
    ).join("");

    app.innerHTML = `
      <section class="intro">
        <p class="intro-kicker">${plural(ALL_ITEMS.length, "ensaio", "ensaios")} · desde ${yearOf(sortItems(ALL_ITEMS, "old")[0].date)}</p>
        <h1 class="intro-title">Onde as obras continuam sendo lidas <em>depois de fechadas.</em></h1>
        <p class="intro-lede">Ensaios de Murilo Quevedo sobre livros, filmes, jogos e os personagens que insistem em ficar.</p>
      </section>
      <div class="toolbar">${searchField("qGlobal", "Buscar em todos os textos", "Buscar por título ou tema")}</div>
      <section aria-labelledby="recentLbl">
        <div class="section-head">
          <h2 class="section-label" id="recentLbl">Mais recentes</h2>
          <p class="result-count" id="globalCount" aria-live="polite"></p>
        </div>
        <div id="featureGlobal"></div>
        <div id="gridGlobal" class="grid"></div>
        <div id="emptyGlobal" class="empty hidden"></div>
      </section>
      <nav aria-labelledby="sectionsLbl">
        <h2 class="section-label" id="sectionsLbl">Seções</h2>
        <div class="sections">${sectionLinks}</div>
      </nav>
    `;

    const input = el("#qGlobal");
    const grid = el("#gridGlobal");
    const empty = el("#emptyGlobal");
    const label = el("#recentLbl");
    const count = el("#globalCount");
    const recents = sortItems(ALL_ITEMS, "new").slice(0, 7);
    const feature = el("#featureGlobal");
    const cards = (list) => list.map((item) => cardTemplate(item)).join("");

    function search() {
      const q = input.value.trim();
      const results = q ? sortItems(ALL_ITEMS.filter((a) => matches(a, q)), "new") : recents;
      // Sem busca, o texto mais recente ganha destaque.
      feature.innerHTML = q ? "" : featureTemplate(recents[0]);
      grid.innerHTML = cards(q ? results : results.slice(1));
      label.textContent = q ? "Resultados" : "Mais recentes";
      count.textContent = q ? plural(results.length, "texto", "textos") : "";
      empty.innerHTML = emptyMessage(q);
      empty.classList.toggle("hidden", !q || results.length > 0);
    }

    let timer;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(search, 200);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      clearTimeout(timer);
      search();
    });
    search();
  }

  // ==========================================================================
  // Lista de uma seção
  // ==========================================================================

  function renderList(section) {
    document.title = `${section.label} — Murilo Quevedo`;
    const list = section.items;

    app.innerHTML = `
      <header class="list-header">
        <p class="intro-kicker">Seção ${["I", "II", "III", "IV"][SECTIONS.indexOf(section)]} · ${plural(list.length, "ensaio", "ensaios")}</p>
        <h1 class="list-title">${section.label}</h1>
        <p class="list-lede">${section.subtitle}</p>
      </header>
      ${section.notice ? `<p class="note">${section.notice}</p>` : ""}
      <div class="toolbar">
        ${searchField("q", `Buscar em ${section.label}`, "Buscar…", hashParam("q"))}
        <label class="sr-only" for="sortOrder">Ordenar</label>
        <select id="sortOrder">
          <option value="new" selected>Recentes</option>
          <option value="old">Antigos</option>
          <option value="az">A–Z</option>
          <option value="za">Z–A</option>
        </select>
      </div>
      <p class="result-count" id="itemCount" aria-live="polite"></p>
      <div id="grid" class="grid"></div>
      <div id="empty" class="empty hidden"></div>
    `;

    const input = el("#q");
    const sortSel = el("#sortOrder");
    const grid = el("#grid");
    const empty = el("#empty");
    const count = el("#itemCount");

    function applyFilter() {
      const q = input.value.trim();
      const results = sortItems(list.filter((a) => matches(a, q)), sortSel.value);
      const total = plural(list.length, "texto", "textos");
      count.textContent = q ? `${results.length} de ${total}` : total;
      grid.innerHTML = results.map((item) => cardTemplate(item, { showSection: false })).join("");
      empty.innerHTML = emptyMessage(q);
      empty.classList.toggle("hidden", results.length > 0);

      // Mantém a busca na URL para o link poder ser compartilhado.
      const next = q ? `${currentRoute()}?q=${encodeURIComponent(q)}` : currentRoute();
      if (location.hash !== next) history.replaceState(null, "", next);
    }

    input.addEventListener("input", applyFilter);
    sortSel.addEventListener("change", applyFilter);
    applyFilter();
  }

  // ==========================================================================
  // Página de um texto
  // ==========================================================================

  // Sumário montado a partir dos <h2>. No celular fica recolhido; a partir de
  // 1100px vira uma coluna fixa ao lado do texto (o CSS cuida do layout).
  function buildToc(contentEl) {
    const container = el("#toc-container");
    const headings = Array.from(contentEl.querySelectorAll("h2")).filter((h) =>
      h.textContent.trim(),
    );
    if (headings.length < 2) return;

    const links = headings
      .map((h, i) => {
        h.id = h.id || `secao-${i + 1}`;
        return `<li><a href="#" data-target="${h.id}" class="toc-link">${esc(h.textContent.trim())}</a></li>`;
      })
      .join("");
    container.innerHTML = `
      <details class="toc">
        <summary>Neste texto</summary>
        <nav aria-label="Sumário"><ul>${links}</ul></nav>
      </details>`;

    const details = container.querySelector("details");
    const wide = window.matchMedia("(min-width: 1100px)");
    const keepOpenWhenWide = () => {
      if (wide.matches) details.open = true;
    };
    keepOpenWhenWide();
    wide.addEventListener("change", keepOpenWhenWide);

    const tocLinks = container.querySelectorAll(".toc-link");
    tocLinks.forEach((link) =>
      link.addEventListener("click", (e) => {
        e.preventDefault();
        document
          .getElementById(link.dataset.target)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
        if (!wide.matches) details.open = false;
      }),
    );

    // Marca no sumário a seção que está na tela.
    function markActive() {
      const y = window.scrollY + 140;
      let activeId = null;
      for (const h of headings) {
        if (h.getBoundingClientRect().top + window.scrollY <= y) activeId = h.id;
      }
      tocLinks.forEach((link) =>
        link.classList.toggle("is-active", link.dataset.target === activeId),
      );
    }
    window.addEventListener("scroll", markActive, { passive: true });
    markActive();
    tocCleanup = () => {
      window.removeEventListener("scroll", markActive);
      wide.removeEventListener("change", keepOpenWhenWide);
    };
  }

  // Botão ao lado de cada intertítulo que copia o link direto para ele.
  function addHeadingAnchors(contentEl) {
    contentEl.querySelectorAll("h2[id]").forEach((h) => {
      const a = document.createElement("a");
      a.className = "heading-anchor";
      a.href = "#";
      a.setAttribute("aria-label", "Copiar link desta seção");
      a.innerHTML = ICON_LINK;
      a.addEventListener("click", async (e) => {
        e.preventDefault();
        const url = `${location.href.split("?")[0]}?section=${h.id}`;
        if (!(await copyText(url))) {
          prompt("Copie o link:", url);
          return;
        }
        a.innerHTML = ICON_CHECK;
        a.classList.add("copied");
        setTimeout(() => {
          a.innerHTML = ICON_LINK;
          a.classList.remove("copied");
        }, 1500);
      });
      h.appendChild(a);
    });
  }

  // Imagens dentro do texto abrem ampliadas ao clicar.
  function openLightbox(src, alt) {
    document.querySelector(".lightbox-overlay")?.remove();
    const overlay = document.createElement("div");
    overlay.className = "lightbox-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", alt || "Imagem ampliada");
    overlay.innerHTML = `
      <button class="lightbox-close" type="button" aria-label="Fechar">✕</button>
      <img class="lightbox-img" src="${esc(src)}" alt="${esc(alt)}">`;
    document.body.appendChild(overlay);
    const closeBtn = overlay.querySelector(".lightbox-close");
    closeBtn.focus();
    requestAnimationFrame(() => overlay.classList.add("lightbox-open"));

    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    function close() {
      overlay.classList.remove("lightbox-open");
      setTimeout(() => overlay.remove(), 200);
      window.removeEventListener("keydown", onKey);
    }
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    closeBtn.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
  }

  function initLightbox(contentEl) {
    contentEl.querySelectorAll("img").forEach((img) => {
      img.classList.add("zoomable");
      img.addEventListener("click", () => openLightbox(img.src, img.alt));
    });
  }

  // Ao selecionar um trecho com 10+ caracteres, mostra um botão para
  // compartilhá-lo: no celular abre a folha de compartilhamento do sistema;
  // sem ela (computador), abre o X. Retorna a função que remove os eventos.
  function initQuoteShare(item) {
    const content = el("#article-content");
    if (!quoteTooltipEl) {
      quoteTooltipEl = document.createElement("button");
      quoteTooltipEl.type = "button";
      quoteTooltipEl.className = "quote-tooltip";
      quoteTooltipEl.textContent = "Compartilhar trecho";
      document.body.appendChild(quoteTooltipEl);
    }
    const tooltip = quoteTooltipEl;
    const hide = () => tooltip.classList.remove("quote-tooltip--visible");

    const onSelectEnd = () => {
      // Espera a seleção se estabilizar depois do mouseup/touchend.
      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : "";
        if (text.length < 10 || !sel.rangeCount || !content.contains(sel.anchorNode)) {
          hide();
          return;
        }
        tooltip.onclick = async () => {
          const quote = text.length > 240 ? text.slice(0, 237) + "…" : text;
          const body = `“${quote}” — ${item.title}`;
          const url = shareUrl(item.slug);
          hide();
          if (navigator.share) {
            try {
              await navigator.share({ text: body, url });
            } catch {}
          } else {
            window.open(
              `https://x.com/intent/tweet?text=${encodeURIComponent(body)}&url=${encodeURIComponent(url)}`,
              "_blank",
              "noopener,noreferrer",
            );
          }
        };
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        const width = 180; // igual ao width de .quote-tooltip no CSS
        const left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8));
        // No toque fica abaixo da seleção, para não cobrir o menu nativo do sistema.
        const touch = window.matchMedia("(hover: none)").matches;
        const top = touch ? rect.bottom + 14 : rect.top - 50;
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${window.scrollY + top}px`;
        tooltip.classList.add("quote-tooltip--visible");
      }, 20);
    };
    const onPointerDown = (e) => {
      if (e.target !== tooltip) hide();
    };

    content.addEventListener("mouseup", onSelectEnd);
    content.addEventListener("touchend", onSelectEnd);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      content.removeEventListener("mouseup", onSelectEnd);
      content.removeEventListener("touchend", onSelectEnd);
      document.removeEventListener("mousedown", onPointerDown);
      hide();
    };
  }

  function showResumeBanner(savedPct) {
    clearResumeBanner();
    const banner = document.createElement("div");
    banner.className = "resume-banner";
    banner.setAttribute("role", "status");
    banner.innerHTML = `
      <span class="resume-text">Você parou em ${Math.round(savedPct)}% deste texto</span>
      <button class="resume-btn" type="button">Continuar</button>
      <button class="resume-close" type="button" aria-label="Fechar aviso">✕</button>`;
    document.body.appendChild(banner);
    banner.querySelector(".resume-btn").addEventListener("click", () => {
      const cont = el("#article-content");
      if (cont) {
        // Mesmo cálculo de initReadProgress, ao contrário.
        const contTop = cont.getBoundingClientRect().top + window.scrollY;
        const total = Math.max(0, cont.scrollHeight - window.innerHeight);
        window.scrollTo({ top: contTop + (savedPct / 100) * total, behavior: "smooth" });
      }
      clearResumeBanner();
    });
    banner.querySelector(".resume-close").addEventListener("click", clearResumeBanner);
    setTimeout(clearResumeBanner, 8000);
  }

  function clearResumeBanner() {
    document.querySelector(".resume-banner")?.remove();
  }

  // "Leia também": primeiro os textos que dividem tags, depois os da mesma
  // seção e, se ainda faltar, os mais recentes. Sempre até 4.
  function relatedTo(item) {
    const tags = item.tags || [];
    const others = ALL_ITEMS.filter((a) => a !== item);
    const byTag = others.filter((a) => (a.tags || []).some((t) => tags.includes(t)));
    const sameSection = sortItems(
      others.filter((a) => a.section === item.section && !byTag.includes(a)),
      "new",
    );
    const picked = [...byTag, ...sameSection];
    const rest = sortItems(others, "new").filter((a) => !picked.includes(a));
    return [...picked, ...rest].slice(0, 4);
  }

  async function renderDetail(section, slug) {
    const item = section.items.find((a) => a.slug === slug);
    if (!item) {
      document.title = "Texto não encontrado — Murilo Quevedo";
      app.innerHTML = `
        <div class="empty not-found">
          <h1 class="empty-title">Texto não encontrado</h1>
          <p>O link pode estar errado ou o texto foi removido. <a href="#/">Ver todos os textos</a></p>
        </div>`;
      return;
    }
    document.title = `${item.title} — Murilo Quevedo`;
    const route = currentRoute();

    let html;
    try {
      const res = await fetch(`${section.folder}/${encodeURIComponent(slug)}.html`);
      if (!res.ok) throw new Error(res.status);
      html = await res.text();
    } catch {
      html = "<p>Não foi possível carregar este texto. Verifique a conexão e tente de novo.</p>";
    }
    // O leitor pode ter mudado de página enquanto o texto carregava.
    if (currentRoute() !== route) return;

    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const words = (tmp.textContent || "").split(/\s+/).filter(Boolean).length;
    const readTime = Math.max(1, Math.round(words / 200));
    const meta = [formatDate(item.date), `${readTime} min de leitura`].filter(Boolean).join(" · ");
    const related = relatedTo(item);

    app.innerHTML = `
      <article class="essay">
        <div class="essay-toolbar">
          <button class="btn-quiet" id="backBtn" type="button">← Voltar</button>
          <div class="essay-actions">
            <button id="focusBtn" class="btn-quiet" type="button" aria-pressed="false">Modo foco</button>
            <button id="shareBtn" class="btn-quiet" type="button">Compartilhar</button>
          </div>
        </div>
        <header class="essay-header">
          ${item.cover ? `<figure class="essay-cover">${coverImg(item.cover, "eager")}</figure>` : ""}
          <p class="essay-kicker">Nº ${item.num} · <a href="#/${section.list}">${section.singular}</a></p>
          <h1 class="essay-title">${esc(item.title)}</h1>
          ${item.author ? `<p class="essay-author">${esc(item.author)}</p>` : ""}
          <p class="essay-meta">${meta}</p>
        </header>
        <div class="essay-layout">
          <aside id="toc-container"></aside>
          <div class="content" id="article-content"></div>
        </div>
        ${
          (item.tags || []).length
            ? `<footer class="essay-footer">
                <p class="section-label">Temas</p>
                <div class="tags-line">${tagButtons(item)}</div>
              </footer>`
            : ""
        }
        ${
          related.length
            ? `<section class="related" aria-labelledby="relatedLbl">
                <h2 class="section-label" id="relatedLbl">Leia também</h2>
                <div class="grid">${related.map((it) => cardTemplate(it)).join("")}</div>
              </section>`
            : ""
        }
      </article>
    `;

    const contentEl = el("#article-content");
    contentEl.innerHTML = html;
    contentEl.insertAdjacentHTML("beforeend", `<p class="end-mark" aria-hidden="true">M</p>`);
    initLightbox(contentEl);
    buildToc(contentEl);
    addHeadingAnchors(contentEl);
    quoteCleanup = initQuoteShare(item);

    // Volta pelo histórico só se a navegação começou dentro do site; quem
    // chegou direto pelo link vai para a página inicial.
    el("#backBtn").addEventListener("click", () => {
      if (internalNavCount > 0) history.back();
      else goTo("#/");
    });

    const focusBtn = el("#focusBtn");
    focusBtn.addEventListener("click", () => {
      const on = document.body.classList.toggle("reading-mode");
      focusBtn.textContent = on ? "Sair do modo foco" : "Modo foco";
      focusBtn.setAttribute("aria-pressed", String(on));
    });

    const shareBtn = el("#shareBtn");
    shareBtn.addEventListener("click", async () => {
      const url = shareUrl(item.slug);
      if (navigator.share) {
        try {
          await navigator.share({ title: item.title, url });
        } catch {}
        return;
      }
      if (await copyText(url)) {
        shareBtn.textContent = "Link copiado";
        setTimeout(() => (shareBtn.textContent = "Compartilhar"), 2000);
      } else {
        prompt("Copie o link:", url);
      }
    });

    if (internalNavCount > 0) focusPageTitle();

    const sectionId = hashParam("section");
    if (sectionId) {
      // Pequena espera para as fontes carregarem e a posição não mudar depois.
      setTimeout(() => document.getElementById(sectionId)?.scrollIntoView({ block: "start" }), 100);
      return;
    }
    window.scrollTo(0, 0);
    try {
      const pct = parseFloat(localStorage.getItem(`progress:${slug}`) || "0");
      if (pct > 5) setTimeout(() => showResumeBanner(pct), 400);
    } catch {}
  }

  // ==========================================================================
  // Roteamento e navegação
  // ==========================================================================

  // Desfaz o que a página anterior deixou na tela ou em eventos globais.
  function cleanupPage() {
    clearResumeBanner();
    document.querySelector(".lightbox-overlay")?.remove();
    document.body.classList.remove("reading-mode");
    if (quoteCleanup) quoteCleanup();
    if (tocCleanup) tocCleanup();
    quoteCleanup = tocCleanup = null;
  }

  function router() {
    cleanupPage();
    const [, route = "", slug] = currentRoute().split("/");
    if (!slug && byList(route)) return renderList(byList(route));
    if (slug && byDetail(route)) return renderDetail(byDetail(route), decodeURIComponent(slug));
    renderHome();
  }

  function isDetailRoute(hash) {
    return hash.split("?")[0].split("/").length > 2;
  }

  // Ao trocar de rota: rola para o topo (ou para onde o leitor estava, se
  // está voltando a uma lista), renderiza e move o foco para o novo título.
  function onHashChange(e) {
    internalNavCount++;
    scrollMemory[new URL(e.oldURL).hash || "#/"] = window.scrollY;
    const saved = isDetailRoute(location.hash) ? 0 : scrollMemory[location.hash] || 0;
    router();
    updateNavActive();
    if (!isDetailRoute(location.hash)) focusPageTitle();
    window.scrollTo(0, saved);
  }

  // Destaca a seção atual na navegação do cabeçalho.
  function updateNavActive() {
    let active = "";
    if (location.pathname.endsWith("sobre.html")) {
      active = "sobre.html";
    } else {
      const route = currentRoute().split("/")[1] || "";
      const section = byList(route) || byDetail(route);
      if (section) active = `index.html#/${section.list}`;
    }
    document.querySelectorAll(".nav a").forEach((a) => {
      const on = a.getAttribute("href") === active;
      a.classList.toggle("nav-active", on);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  // Barra de progresso e posição salva para "retomar leitura", por slug.
  // Só funciona na página de um texto.
  function initReadProgress() {
    const bar = el("#readProgress");
    if (!bar) return;
    let lastSave = 0;
    const onScroll = () => {
      const cont = el("#article-content");
      if (!cont) {
        bar.style.width = "0%";
        return;
      }
      const top = Math.max(0, -cont.getBoundingClientRect().top);
      const total = Math.max(1, cont.scrollHeight - window.innerHeight);
      const pct = Math.min(100, (top / total) * 100);
      bar.style.width = pct + "%";

      // Grava no máximo a cada 800ms; ao chegar no fim, esquece a posição.
      const now = Date.now();
      if (now - lastSave < 800) return;
      lastSave = now;
      const slug = decodeURIComponent(currentRoute().split("/")[2] || "");
      if (!slug) return;
      try {
        if (pct >= 95) localStorage.removeItem(`progress:${slug}`);
        else if (pct > 2) localStorage.setItem(`progress:${slug}`, pct.toFixed(1));
      } catch {}
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("hashchange", () => setTimeout(onScroll, 50));
    onScroll();
  }

  function initTopButton() {
    const btn = el("#btn-topo");
    if (!btn) return;
    btn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    const toggle = () => btn.classList.toggle("visible", window.scrollY > 400);
    window.addEventListener("scroll", toggle, { passive: true });
    toggle();
  }

  // Atalho "/" foca a busca da página, como em muitos sites.
  function initSearchShortcut() {
    window.addEventListener("keydown", (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const input = el('input[type="search"]');
      if (!input) return;
      e.preventDefault();
      input.focus();
      input.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  // O link "Pular para o conteúdo" apontava para #app, o que trocava a rota
  // e levava para a página inicial. Aqui ele só move o foco.
  function initSkipLink() {
    const link = el(".skip-nav");
    const target = link && (el(link.getAttribute("href")) || el("main"));
    if (!link || !target) return;
    link.addEventListener("click", (e) => {
      e.preventDefault();
      target.setAttribute("tabindex", "-1");
      target.focus();
      target.scrollIntoView();
    });
  }

  async function start() {
    const year = el("#year");
    if (year) year.textContent = new Date().getFullYear();
    initTopButton();
    initSearchShortcut();
    initSkipLink();
    updateNavActive();

    if (!app) return; // sobre.html

    // Tag clicada em qualquer cartão filtra a lista da seção do texto.
    document.body.addEventListener("click", (e) => {
      const t = e.target.closest(".tag[data-tag]");
      if (t) goTo(`#/${t.dataset.list}?q=${encodeURIComponent(t.dataset.tag)}`);
    });

    await loadData();
    history.scrollRestoration = "manual";
    window.addEventListener("hashchange", onHashChange);
    router();
    updateNavActive();
    initReadProgress();
  }

  return { start };
})();

App.start();
