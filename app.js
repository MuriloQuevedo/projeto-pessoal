"use strict";

/* =========================================================================
   MURILO QUEVEDO — GABINETE DE ANÁLISES
   Roteador de hash + renderização das salas e peças do acervo.

   Contrato de dados preservado de propósito (para não exigir migração):
     data/analises.json      → { "analises": [...] }
     data/audiovisual.json   → { "audiovisual": [...] }
     data/jogos.json         → { "jogos": [...] }
     data/personagens.json   → { "personagens": [...] }
     cada item: { title, cover, author, date, tags[], slug }
     conteúdo:  {analises|audiovisual|jogos|personagens}/{slug}.html
   ========================================================================= */

const App = (function () {
  let BOOKS = [];
  let AV = [];
  let GAMES = [];
  let CHARS = [];
  let ALL_ITEMS = [];
  let activeTocCleanup = null;
  let quoteCleanup = null;
  let quoteTooltipEl = null;
  let internalNavCount = 0;
  const scrollMemory = {};

  const el = (sel) => document.querySelector(sel);
  const app = el("#app");

  // ==========================================
  // UTILITÁRIOS GERAIS
  // ==========================================

  function esc(str) {
    return String(str ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  }

  // Rota atual sem os parâmetros (?q=, ?section=), usada como chave da rolagem.
  function routeKey() {
    return location.hash.split("?")[0] || "#/";
  }

  // Leva o foco ao título da nova página, para leitores de tela anunciarem a troca.
  function focusPageTitle() {
    const h1 = app.querySelector("h1");
    if (!h1) return;
    h1.setAttribute("tabindex", "-1");
    h1.focus({ preventScroll: true });
  }

  function scrollTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function initTopButton() {
    const b = document.getElementById("btn-topo");
    if (!b) return;
    b.addEventListener("click", scrollTop);
    const toggle = () => b.classList.toggle("visible", window.scrollY > 400);
    window.addEventListener("scroll", toggle, { passive: true });
    toggle();
  }

  function clearResumeBanner() {
    document.querySelector(".resume-banner")?.remove();
  }

  function clearOverlays() {
    clearResumeBanner();
    document.querySelector(".lightbox-overlay")?.remove();
    if (quoteTooltipEl)
      quoteTooltipEl.classList.remove("quote-tooltip--visible");
    if (quoteCleanup) {
      quoteCleanup();
      quoteCleanup = null;
    }
  }

  function showResumeBanner(slug, savedPct) {
    clearResumeBanner();
    const banner = document.createElement("div");
    banner.className = "resume-banner";
    banner.setAttribute("role", "status");
    banner.innerHTML = `
      <span class="resume-text">Você parou em ${Math.round(savedPct)}% desta peça</span>
      <button class="resume-btn" id="resumeBtn">Continuar lendo</button>
      <button class="resume-close" id="resumeClose" aria-label="Fechar aviso">✕</button>
    `;
    document.body.appendChild(banner);
    document.getElementById("resumeBtn").addEventListener("click", () => {
      const cont = document.getElementById("article-content");
      if (cont) {
        const contTop = cont.getBoundingClientRect().top + window.scrollY;
        const total = Math.max(0, cont.scrollHeight - window.innerHeight);
        window.scrollTo({
          top: contTop + (savedPct / 100) * total,
          behavior: "smooth",
        });
      }
      clearResumeBanner();
    });
    document
      .getElementById("resumeClose")
      .addEventListener("click", clearResumeBanner);
    setTimeout(clearResumeBanner, 8000);
  }

  // ── Lightbox ────────────────────────────────────────────────────────────
  function openLightbox(src, alt) {
    document.querySelector(".lightbox-overlay")?.remove();
    const overlay = document.createElement("div");
    overlay.className = "lightbox-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", alt || "Imagem ampliada");
    overlay.innerHTML = `
      <button class="lightbox-close" aria-label="Fechar">&#x2715;</button>
      <img class="lightbox-img" src="${src}" alt="${esc(alt || "")}">
    `;
    document.body.appendChild(overlay);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => overlay.classList.add("lightbox-open")),
    );
    const close = () => {
      overlay.classList.remove("lightbox-open");
      setTimeout(() => overlay.remove(), 260);
      window.removeEventListener("keydown", onKey);
    };
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelector(".lightbox-close").addEventListener("click", close);
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
  }

  function initLightbox(contentEl) {
    contentEl.querySelectorAll("img").forEach((img) => {
      img.classList.add("zoomable");
      img.addEventListener("click", () => openLightbox(img.src, img.alt));
    });
  }

  // Ao selecionar um trecho do texto, mostra um botão para compartilhá-lo.
  // No celular abre a folha de compartilhamento do sistema; no computador, o X.
  function initQuoteShare(item) {
    const content = el("#article-content");
    if (!content) return () => {};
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
      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : "";
        if (text.length < 10 || !sel.rangeCount || !content.contains(sel.anchorNode)) {
          hide();
          return;
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        tooltip.onclick = async () => {
          const q = text.length > 240 ? text.slice(0, 237) + "…" : text;
          const body = `“${q}” — ${item.title}`;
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
        const width = 180;
        const left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8));
        // No toque, fica abaixo da seleção para não brigar com o menu nativo.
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

  function setGrid(gridEl, html) {
    gridEl.innerHTML = html;
  }

  // ── Pequenos ajudantes de conteúdo ──────────────────────────────────────
  function hashCode(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = str.charCodeAt(i) + ((h << 5) - h);
    return h;
  }

  const PLATE_GRADIENTS = [
    "linear-gradient(160deg,#1c2128,#0d1117)",
    "linear-gradient(160deg,#21262d,#0d1117)",
    "linear-gradient(160deg,#1a2230,#0d1117)",
    "linear-gradient(160deg,#262119,#0d1117)",
    "linear-gradient(160deg,#1f1d26,#0d1117)",
  ];

  // Usa a versão reduzida da capa (imagens/min/<nome>.webp, gerada por
  // scripts/gerar-imagens.py). Se ela não existir, volta para a original.
  function thumbFor(src) {
    const m = /^imagens\/([^/]+)\.(png|jpe?g|webp)$/i.exec(src);
    return m ? `imagens/min/${m[1]}.webp` : src;
  }

  function coverImg(src, alt = "", loading = "lazy") {
    const thumb = thumbFor(src);
    const fallback =
      thumb !== src ? ` onerror="this.onerror=null;this.src='${esc(src)}'"` : "";
    return `<img src="${esc(thumb)}" alt="${esc(alt)}" loading="${loading}" decoding="async"${fallback}>`;
  }

  // Capa do cartão. Sem imagem, usa um degradê com a inicial do título.
  function plateContent(item) {
    const src = (item.cover || "").trim();
    if (src) return { bg: "", html: coverImg(src) };
    const idx = Math.abs(hashCode(item.title || "A")) % PLATE_GRADIENTS.length;
    const letter = ((item.title || "?").trim()[0] || "?").toUpperCase();
    return {
      bg: PLATE_GRADIENTS[idx],
      html: `<span class="card-fallback" aria-hidden="true">${esc(letter)}</span>`,
    };
  }

  function formatDate(iso) {
    if (!iso) return "";
    return new Date(iso + "T00:00:00").toLocaleDateString("pt-BR", {
      year: "numeric",
      month: "short",
    });
  }

  function sortItems(list, method) {
    const arr = list.slice();
    if (method === "az")
      return arr.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    if (method === "za")
      return arr.sort((a, b) => (b.title || "").localeCompare(a.title || ""));
    if (method === "new")
      return arr.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    if (method === "old")
      return arr.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
    return arr;
  }

  // Busca sem diferenciar maiúsculas nem acentos ("alienacao" encontra "alienação").
  function normalize(str) {
    return String(str ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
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

  function getCategoryLabel(prefix) {
    return (
      {
        analise: "Livro",
        audiovisual: "Audiovisual",
        jogo: "Jogo",
        personagem: "Personagem",
      }[prefix] || prefix
    );
  }

  function tagButtons(tags, prefix) {
    return (tags || [])
      .map(
        (t) =>
          `<button class="tag" type="button" data-tag="${esc(t)}" data-prefix="${esc(prefix)}">#${esc(t)}</button>`,
      )
      .join("");
  }

  // ==========================================
  // CABEÇALHO / RODAPÉ / NAVEGAÇÃO
  // ==========================================

  function updateNavActive() {
    const links = document.querySelectorAll(".nav a");
    if (location.pathname.endsWith("sobre.html")) {
      links.forEach((a) =>
        a.classList.toggle(
          "nav-active",
          (a.getAttribute("href") || "") === "sobre.html",
        ),
      );
      return;
    }
    const route = location.hash.split("?")[0].split("/")[1] || "";
    const map = {
      livros: "livros",
      analise: "livros",
      audiovisual: "audiovisual",
      jogos: "jogos",
      jogo: "jogos",
      personagens: "personagens",
      personagem: "personagens",
    };
    const active = map[route] || "";
    links.forEach((a) => {
      const navRoute =
        ((a.getAttribute("href") || "").split("#")[1] || "").split("/")[1] ||
        "";
      a.classList.toggle("nav-active", !!(navRoute && navRoute === active));
    });
  }

  function initYear() {
    const y = document.getElementById("year");
    if (y) y.textContent = new Date().getFullYear();
  }

  // ==========================================
  // DADOS
  // ==========================================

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
    [BOOKS, AV, GAMES, CHARS] = await Promise.all([
      fetchJSON("data/analises.json", "analises"),
      fetchJSON("data/audiovisual.json", "audiovisual"),
      fetchJSON("data/jogos.json", "jogos"),
      fetchJSON("data/personagens.json", "personagens"),
    ]);
    const withPrefix = (arr, p) => arr.map((i) => ({ ...i, routePrefix: p }));
    ALL_ITEMS = [
      ...withPrefix(BOOKS, "analise"),
      ...withPrefix(AV, "audiovisual"),
      ...withPrefix(GAMES, "jogo"),
      ...withPrefix(CHARS, "personagem"),
    ];
  }

  // ==========================================
  // ESPÉCIME (cartão)
  // ==========================================

  // Cartão da grade. Na página inicial (lista mista) mostra a seção; dentro
  // de uma seção mostra só o ano. As tags ficam fora do link do cartão.
  function cardTemplate(item, sectionPrefix) {
    const prefix = sectionPrefix || item.routePrefix;
    const plate = plateContent(item);
    const year = item.date ? new Date(item.date + "T00:00:00").getFullYear() : "";
    const kicker = sectionPrefix
      ? formatDate(item.date)
      : [getCategoryLabel(prefix), year].filter(Boolean).join(" · ");
    return `
      <article class="card">
        <a class="card-link" href="#/${prefix}/${encodeURIComponent(item.slug)}">
          <div class="card-cover"${plate.bg ? ` style="background:${plate.bg}"` : ""}>${plate.html}</div>
          <div>
            ${kicker ? `<p class="card-kicker">${kicker}</p>` : ""}
            <h3 class="card-title">${esc(item.title)}</h3>
            ${item.author ? `<p class="card-meta">${esc(item.author)}</p>` : ""}
          </div>
        </a>
        ${(item.tags || []).length ? `<div class="card-tags">${tagButtons(item.tags, prefix)}</div>` : ""}
      </article>`;
  }

  // ==========================================
  // PÁGINAS
  // ==========================================

  const SECTIONS = [
    { route: "livros", label: "Livros", list: () => BOOKS },
    { route: "audiovisual", label: "Audiovisual", list: () => AV },
    { route: "jogos", label: "Jogos", list: () => GAMES },
    { route: "personagens", label: "Personagens", list: () => CHARS },
  ];

  function plural(n, one, many) {
    return `${n} ${n === 1 ? one : many}`;
  }

  function renderHome() {
    clearOverlays();
    document.title = "Murilo Quevedo — Gabinete de Análises";

    const sectionsHTML = SECTIONS.map(
      (sec) => `
        <a href="#/${sec.route}">
          <span class="sections-name">${sec.label}</span>
          <span class="sections-count">${plural(sec.list().length, "texto", "textos")}</span>
          <span class="sections-arrow" aria-hidden="true">→</span>
        </a>`,
    ).join("");

    app.innerHTML = `
      <section class="intro">
        <h1 class="intro-title">Ensaios sobre livros, filmes, jogos e <em>personagens.</em></h1>
        <p class="intro-lede">Escritos por Murilo Quevedo, sobre as obras que continuam comigo depois do fim.</p>
      </section>
      <div class="toolbar">
        <div class="search-wrap">
          <label class="sr-only" for="qGlobal">Buscar em todos os textos</label>
          <input id="qGlobal" type="search" placeholder="Buscar por título ou tema" autocomplete="off">
          <kbd class="search-key-hint" aria-hidden="true">/</kbd>
        </div>
      </div>
      <section aria-labelledby="recentLbl">
        <div class="section-head">
          <h2 class="section-label" id="recentLbl">Mais recentes</h2>
          <p class="result-count" id="globalCount" aria-live="polite"></p>
        </div>
        <div id="gridGlobal" class="grid"></div>
        <div id="vazioGlobal" class="empty hidden"></div>
      </section>
      <nav aria-labelledby="sectionsLbl">
        <h2 class="section-label" id="sectionsLbl">Seções</h2>
        <div class="sections">${sectionsHTML}</div>
      </nav>
    `;

    const input = el("#qGlobal");
    const grid = el("#gridGlobal");
    const vazio = el("#vazioGlobal");
    const lbl = el("#recentLbl");
    const count = el("#globalCount");
    const recents = sortItems(ALL_ITEMS, "new").slice(0, 8);
    const cards = (list) => list.map((item) => cardTemplate(item)).join("");
    grid.innerHTML = cards(recents);

    function doGlobalSearch() {
      const q = input.value.trim();
      vazio.classList.add("hidden");
      if (!q) {
        setGrid(grid, cards(recents));
        lbl.textContent = "Mais recentes";
        count.textContent = "";
        return;
      }
      const filtered = sortItems(ALL_ITEMS.filter((a) => matches(a, q)), "new");
      lbl.textContent = "Resultados";
      count.textContent = plural(filtered.length, "texto", "textos");
      setGrid(grid, cards(filtered));
      if (!filtered.length) {
        vazio.innerHTML = `Nenhum texto encontrado para “<strong>${esc(q)}</strong>”.`;
        vazio.classList.remove("hidden");
      }
    }

    let debounceTmr;
    input.addEventListener("input", () => {
      clearTimeout(debounceTmr);
      debounceTmr = setTimeout(doGlobalSearch, 200);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        clearTimeout(debounceTmr);
        doGlobalSearch();
      }
    });
  }

  function renderList(list, options) {
    clearOverlays();
    const { title, subtitle, routePrefix, notice } = options;
    document.title = `${title} — Murilo Quevedo`;
    const searchParam =
      new URLSearchParams(location.hash.split("?")[1] || "").get("q") || "";

    app.innerHTML = `
      <header class="list-header">
        <h1 class="list-title">${title}</h1>
        <p class="list-lede">${subtitle}</p>
      </header>
      ${notice ? `<p class="note">${notice}</p>` : ""}
      <div class="toolbar">
        <div class="search-wrap">
          <label class="sr-only" for="q">Buscar em ${title}</label>
          <input id="q" type="search" placeholder="Buscar por título ou tema" value="${esc(searchParam)}" autocomplete="off">
          <kbd class="search-key-hint" aria-hidden="true">/</kbd>
        </div>
        <label class="sr-only" for="sortOrder">Ordenar</label>
        <select id="sortOrder">
          <option value="new" selected>Mais recentes</option>
          <option value="old">Mais antigos</option>
          <option value="az">A–Z</option>
          <option value="za">Z–A</option>
        </select>
      </div>
      <p class="result-count" id="item-count" aria-live="polite"></p>
      <div id="grid" class="grid"></div>
      <div id="vazio" class="empty hidden"></div>
    `;

    const input = el("#q");
    const sortSel = el("#sortOrder");
    const grid = el("#grid");
    const vazio = el("#vazio");
    const countEl = el("#item-count");

    function applyFilter() {
      const q = (input.value || "").trim();
      const filtered = sortItems(
        list.filter((a) => matches(a, q)),
        sortSel.value,
      );
      countEl.textContent = q
        ? `${filtered.length} de ${plural(list.length, "texto", "textos")}`
        : plural(list.length, "texto", "textos");
      setGrid(
        grid,
        filtered.map((item) => cardTemplate(item, routePrefix)).join(""),
      );
      if (filtered.length) {
        vazio.classList.add("hidden");
      } else {
        vazio.innerHTML = `Nenhum texto encontrado para “<strong>${esc(q)}</strong>”.`;
        vazio.classList.remove("hidden");
      }
      // Mantém a busca na URL para que o link possa ser compartilhado.
      const base = location.hash.split("?")[0];
      const next = q ? `${base}?q=${encodeURIComponent(q)}` : base;
      if (location.hash !== next) history.replaceState(null, "", next);
    }

    input.addEventListener("input", applyFilter);
    sortSel.addEventListener("change", applyFilter);
    applyFilter();
  }

  const ICON_LINK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
  const ICON_CHECK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

  // Copia texto para a área de transferência, com alternativa para
  // navegadores sem a API Clipboard (ou fora de HTTPS).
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

  // Link compartilhável do texto. Aponta para a página de prévia em ler/,
  // que tem as meta tags próprias do texto e redireciona para cá.
  function shareUrl(slug) {
    const base = location.href.split("#")[0].replace(/index\.html$/, "");
    return `${base}ler/${encodeURIComponent(slug)}.html`;
  }

  // Sumário a partir dos <h2> do texto. No celular fica recolhido; em telas
  // largas vira uma coluna fixa ao lado do texto.
  function buildToc(contentEl) {
    const container = el("#toc-container");
    const headings = Array.from(contentEl.querySelectorAll("h2")).filter(
      (h) => h.textContent.trim(),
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
    const syncOpen = () => {
      if (wide.matches) details.open = true;
    };
    syncOpen();
    wide.addEventListener("change", syncOpen);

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

    // Destaca a seção visível no momento.
    function updateActive() {
      const y = window.scrollY + 140;
      let activeId = null;
      for (const h of headings) {
        if (h.getBoundingClientRect().top + window.scrollY <= y) activeId = h.id;
      }
      tocLinks.forEach((link) =>
        link.classList.toggle("is-active", link.dataset.target === activeId),
      );
    }
    window.addEventListener("scroll", updateActive, { passive: true });
    updateActive();
    activeTocCleanup = () => {
      window.removeEventListener("scroll", updateActive);
      wide.removeEventListener("change", syncOpen);
    };
  }

  // Botão em cada <h2> que copia o link direto para a seção.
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
        if (await copyText(url)) {
          a.innerHTML = ICON_CHECK;
          a.classList.add("copied");
          setTimeout(() => {
            a.innerHTML = ICON_LINK;
            a.classList.remove("copied");
          }, 1500);
        } else {
          prompt("Copie o link:", url);
        }
      });
      h.appendChild(a);
    });
  }

  function relatedTo(item, routePrefix) {
    const tags = item.tags || [];
    const others = ALL_ITEMS.filter((a) => a.slug !== item.slug);
    const byTag = others.filter((a) => (a.tags || []).some((t) => tags.includes(t)));
    // Primeiro os que dividem tags; depois os da mesma seção.
    const sameSection = others.filter(
      (a) => a.routePrefix === routePrefix && !byTag.includes(a),
    );
    // Se ainda faltar, completa com os mais recentes do site.
    const picked = [...byTag, ...sortItems(sameSection, "new")];
    const rest = sortItems(others, "new").filter((a) => !picked.includes(a));
    return [...picked, ...rest].slice(0, 4);
  }

  async function renderDetail(slug, dataset, folder, label, routePrefix) {
    clearOverlays();
    if (activeTocCleanup) {
      activeTocCleanup();
      activeTocCleanup = null;
    }
    document.body.classList.remove("reading-mode");

    const item = (dataset || []).find((a) => a.slug === slug);
    if (!item) {
      document.title = "Texto não encontrado — Murilo Quevedo";
      app.innerHTML = `
        <div class="empty" style="margin-top:48px">
          <h1 class="empty-title">Texto não encontrado</h1>
          <p>O link pode estar errado ou o texto foi removido. <a href="#/">Ver todos os textos</a></p>
        </div>`;
      return;
    }
    document.title = `${item.title} — Murilo Quevedo`;

    let html;
    try {
      const res = await fetch(`${folder}/${encodeURIComponent(slug)}.html`);
      if (!res.ok) throw new Error(res.status);
      html = await res.text();
    } catch {
      html = "<p>Não foi possível carregar este texto. Verifique a conexão e tente de novo.</p>";
    }
    // Se o usuário trocou de página enquanto o texto carregava, não sobrescreve.
    if (location.hash.split("?")[0] !== `#/${routePrefix}/${encodeURIComponent(slug)}`) return;

    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const words = (tmp.textContent || "").split(/\s+/).filter(Boolean).length;
    const readTime = Math.max(1, Math.round(words / 200));

    const related = relatedTo(item, routePrefix);
    const meta = [formatDate(item.date), `${readTime} min de leitura`]
      .filter(Boolean)
      .join(" · ");

    app.innerHTML = `
      <article class="essay">
        <div class="essay-toolbar">
          <button class="btn-quiet" id="backBtn" type="button">← Voltar</button>
          <div class="essay-actions">
            <button id="toggleReadingMode" class="btn-quiet" type="button" aria-pressed="false">Modo foco</button>
            <button id="shareBtn" class="btn-quiet" type="button">Compartilhar</button>
          </div>
        </div>
        <header class="essay-header">
          ${item.cover ? `<figure class="essay-cover">${coverImg(item.cover, "", "eager")}</figure>` : ""}
          <p class="essay-kicker"><a href="#/${LIST_ROUTE[routePrefix]}">${label}</a></p>
          <h1 class="essay-title">${esc(item.title)}</h1>
          ${item.author ? `<p class="essay-author">${esc(item.author)}</p>` : ""}
          <p class="essay-meta">${meta}</p>
        </header>
        <div class="essay-layout">
          <aside id="toc-container"></aside>
          <div class="content" id="article-content"></div>
        </div>
        ${(item.tags || []).length ? `<footer class="essay-footer"><p class="section-label">Temas</p><div class="tags-line">${tagButtons(item.tags, routePrefix)}</div></footer>` : ""}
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

    initLightbox(contentEl);
    quoteCleanup = initQuoteShare(item);
    buildToc(contentEl);
    addHeadingAnchors(contentEl);

    // Voltar usa o histórico só quando a navegação começou dentro do site;
    // quem chegou direto pelo link vai para a página inicial.
    el("#backBtn").addEventListener("click", () => {
      if (internalNavCount > 0) history.back();
      else location.hash = "#/";
    });

    const focusBtn = el("#toggleReadingMode");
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

    el("#readProgress")?.style.setProperty("width", "0%");

    if (internalNavCount > 0) focusPageTitle();

    const sectionParam = new URLSearchParams(location.hash.split("?")[1] || "").get("section");
    if (sectionParam) {
      setTimeout(
        () => document.getElementById(sectionParam)?.scrollIntoView({ block: "start" }),
        100,
      );
    } else {
      window.scrollTo(0, 0);
      try {
        const pct = parseFloat(localStorage.getItem(`progress:${slug}`) || "0");
        if (pct > 5) setTimeout(() => showResumeBanner(slug, pct), 400);
      } catch {}
    }
  }

  // ==========================================
  // ROTEADOR
  // ==========================================

  const LISTS = {
    livros: {
      title: "Livros",
      subtitle: "Ensaios sobre romances, novelas e contos.",
      routePrefix: "analise",
      data: () => BOOKS,
    },
    audiovisual: {
      title: "Audiovisual",
      subtitle: "Ensaios sobre filmes, séries e animações.",
      routePrefix: "audiovisual",
      data: () => AV,
    },
    jogos: {
      title: "Jogos",
      subtitle: "Ensaios sobre jogos e o que cada mecânica quer dizer.",
      routePrefix: "jogo",
      data: () => GAMES,
    },
    personagens: {
      title: "Personagens",
      subtitle: "Retratos de personagens de livros, séries, animes e jogos.",
      routePrefix: "personagem",
      data: () => CHARS,
      notice:
        "Alguns destes textos usam referências externas sobre as obras originais.",
    },
  };

  // Rota de detalhe → [lista de dados, pasta do HTML, rótulo da página]
  const DETAILS = {
    analise: [() => BOOKS, "analises", "Livro"],
    audiovisual: [() => AV, "audiovisual", "Audiovisual"],
    jogo: [() => GAMES, "jogos", "Jogo"],
    personagem: [() => CHARS, "personagens", "Personagem"],
  };

  // Para filtrar por tag a partir de qualquer cartão: prefixo do item → rota da lista.
  const LIST_ROUTE = {
    analise: "livros",
    audiovisual: "audiovisual",
    jogo: "jogos",
    personagem: "personagens",
  };

  function router() {
    const h = location.hash.split("?")[0] || "#/";
    const [, route = "", slug] = h.split("/");
    if (!slug && LISTS[route]) {
      const cfg = LISTS[route];
      return renderList(cfg.data(), cfg);
    }
    if (slug && DETAILS[route]) {
      const [data, folder, label] = DETAILS[route];
      return renderDetail(decodeURIComponent(slug), data(), folder, label, route);
    }
    renderHome();
  }

  // ==========================================
  // LINHA DE BRASA (progresso de leitura)
  // ==========================================

  // Barra de progresso no topo e posição salva para "retomar leitura".
  // Só aparece na página de um texto; o progresso é guardado por slug.
  function initReadProgress() {
    const bar = document.getElementById("readProgress");
    if (!bar) return;
    let lastSave = 0;
    const onScroll = () => {
      const cont = document.getElementById("article-content");
      if (!cont) {
        bar.style.width = "0%";
        return;
      }
      const top = Math.max(0, -cont.getBoundingClientRect().top);
      const total = Math.max(1, cont.scrollHeight - window.innerHeight);
      const pct = Math.min(100, (top / total) * 100);
      bar.style.width = pct + "%";

      const now = Date.now();
      if (now - lastSave < 800) return;
      lastSave = now;
      const slug = location.hash.split("?")[0].split("/")[2];
      if (!slug) return;
      try {
        if (pct >= 95) localStorage.removeItem(`progress:${slug}`);
        else if (pct > 2) localStorage.setItem(`progress:${slug}`, pct.toFixed(1));
      } catch {}
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("hashchange", () => {
      bar.style.width = "0%";
      setTimeout(onScroll, 50);
    });
    setTimeout(onScroll, 100);
  }

  // Atalho "/" para focar a busca, em qualquer página
  window.addEventListener("keydown", (e) => {
    if (
      e.key === "/" &&
      document.activeElement.tagName !== "INPUT" &&
      document.activeElement.tagName !== "TEXTAREA"
    ) {
      e.preventDefault();
      const b = document.querySelector('input[type="search"]');
      if (b) {
        b.focus();
        b.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  });

  // ==========================================
  // INICIALIZAÇÃO
  // ==========================================

  async function start() {
    initTopButton();
    initYear();

    // Filtro por tag, delegado — funciona em qualquer cartão, em qualquer página
    document.body.addEventListener("click", (e) => {
      const t = e.target.closest(".tag[data-tag]");
      if (t) {
        const route = LIST_ROUTE[t.dataset.prefix] || t.dataset.prefix;
        location.hash = `#/${route}?q=${encodeURIComponent(t.dataset.tag)}`;
      }
    });

    if (app) {
      // index.html: aplicativo completo, roteado por hash
      await loadData();
      if ("scrollRestoration" in history) history.scrollRestoration = "manual";
      let currentRoute = routeKey();
      window.addEventListener("hashchange", () => {
        internalNavCount++;
        // Guarda a rolagem da página que está saindo para restaurar ao voltar.
        scrollMemory[currentRoute] = window.scrollY;
        currentRoute = routeKey();
        const isDetail = currentRoute.split("/").length > 2;
        window.scrollTo(0, isDetail ? 0 : scrollMemory[currentRoute] || 0);
        router();
        updateNavActive();
        if (!isDetail) focusPageTitle();
        if (!isDetail && scrollMemory[currentRoute])
          window.scrollTo(0, scrollMemory[currentRoute]);
      });
      router();
      updateNavActive();
    } else {
      // páginas estáticas (ex.: sobre.html) só recebem o cromo comum
      updateNavActive();
    }
    initReadProgress();
  }

  return { start };
})();

App.start();
