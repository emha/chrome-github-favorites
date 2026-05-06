/**
 * GitHub Favorites – dashboard list
 *
 * Renders the favourites box on the GitHub dashboard (https://github.com/).
 * Important rules:
 *   1. We never touch the left sidebar. Injection only happens inside the
 *      `<main>` element of the dashboard.
 *   2. The list is drag-and-drop sortable.
 *   3. Each row has its own delete button.
 *   4. We re-sync with `chrome.storage.onChanged` so external updates appear.
 */
(() => {
  const { ICONS, readState, storageSet, el, waitForElement, onUrlChange } =
    window.GHF;

  const ROOT_ID = "ghf-dashboard-root";
  const DASHBOARD_PATHS = new Set(["/", "/dashboard"]);

  /**
   * Pick the node we want to render *before*. We always stay inside `<main>`
   * (never the sidebar). The card is injected as a sibling right above the
   * `#dashboard` wrapper so it spans the full main column width.
   */
  const findInjectionTarget = async () => {
    const main = await waitForElement("main");
    if (!main) return null;

    const dashboard = main.querySelector("#dashboard");
    if (dashboard) return dashboard;

    const fallbackSelectors = [
      'main [data-testid="dashboard-feed"]',
      "main feed-container",
      'main [data-target="feed-container.feedContainer"]',
      "main .news",
    ];
    for (const sel of fallbackSelectors) {
      const node = document.querySelector(sel);
      if (node) return node;
    }

    return main.firstElementChild || main;
  };

  /** Save the current DOM order back to storage. */
  const saveOrder = async (listEl) => {
    const order = [...listEl.querySelectorAll("[data-name]")].map((node) => ({
      name: node.dataset.name,
      url: node.dataset.url,
    }));
    await storageSet({ favorites: order });
  };

  /** Remove a single repository from storage. */
  const removeFavorite = async (name) => {
    const stored = await readState();
    const next = stored.favorites.filter((repo) => repo.name !== name);
    await storageSet({ favorites: next });
    return next;
  };

  /** Build a list row with handle, avatar, link and delete button. */
  const buildItem = (repo, listEl) => {
    const handle = el("span", {
      class: "ghf-handle",
      title: "Drag to reorder",
      "aria-hidden": "true",
    });
    handle.innerHTML = ICONS.grip;

    const owner = (repo.name || "").split("/")[0];
    const avatar = el("img", {
      class: "ghf-avatar",
      src: `https://github.com/${owner}.png?size=40`,
      alt: "",
      "aria-hidden": "true",
      loading: "lazy",
      width: "20",
      height: "20",
    });
    avatar.addEventListener("error", () => avatar.remove());

    const link = el(
      "a",
      {
        class: "ghf-link",
        href: repo.url,
        title: repo.name,
      },
      [repo.name]
    );

    const deleteButton = el("button", {
      class: "ghf-delete",
      type: "button",
      title: `Remove ${repo.name} from favorites`,
      "aria-label": `Remove ${repo.name} from favorites`,
    });
    deleteButton.innerHTML = ICONS.trash;
    deleteButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await removeFavorite(repo.name);
    });

    const item = el(
      "li",
      {
        class: "ghf-list__item",
        draggable: "true",
        dataset: { name: repo.name, url: repo.url },
      },
      [handle, avatar, link, deleteButton]
    );

    attachDragHandlers(item, listEl);
    return item;
  };

  /** Native HTML5 drag & drop wiring for a single row. */
  const attachDragHandlers = (item, listEl) => {
    item.addEventListener("dragstart", (event) => {
      listEl.dataset.dragging = "true";
      item.classList.add("ghf-is-dragging");
      event.dataTransfer.effectAllowed = "move";
      try {
        event.dataTransfer.setData("text/plain", item.dataset.name || "");
      } catch (_) {
        /* Safari etc. */
      }
    });

    item.addEventListener("dragend", async () => {
      delete listEl.dataset.dragging;
      item.classList.remove("ghf-is-dragging");
      listEl
        .querySelectorAll(".ghf-is-drop-target")
        .forEach((node) => node.classList.remove("ghf-is-drop-target"));
      await saveOrder(listEl);
    });

    item.addEventListener("dragover", (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const dragging = listEl.querySelector(".ghf-is-dragging");
      if (!dragging || dragging === item) return;

      const rect = item.getBoundingClientRect();
      const insertAfter = event.clientY - rect.top > rect.height / 2;
      if (insertAfter) {
        item.parentNode.insertBefore(dragging, item.nextSibling);
      } else {
        item.parentNode.insertBefore(dragging, item);
      }
    });
  };

  /** Empty state when there are no favourites yet. */
  const buildEmptyState = () => {
    const hint = el("span", { class: "ghf-empty__hint" });
    hint.innerHTML = `${ICONS.plus}<span>Add to favorites</span>`;

    return el("li", { class: "ghf-empty" }, [
      el("span", {}, [
        "You haven't added any repositories yet. Open one and click ",
      ]),
      hint,
      el("span", {}, [" in the repository header."]),
    ]);
  };

  /** Render the full card for a fresh state. */
  const renderCard = (favorites) => {
    const card = el("section", {
      class: "ghf-card",
      id: ROOT_ID,
      "aria-label": "GitHub Favorites",
    });

    const titleIcon = el("span", { class: "ghf-card__title-icon" });
    titleIcon.innerHTML = ICONS.starFilled;

    const title = el("h2", { class: "ghf-card__title" }, [
      titleIcon,
      "Favorites",
      el("span", { class: "ghf-card__count" }, [String(favorites.length)]),
    ]);

    const header = el("header", { class: "ghf-card__header" }, [title]);

    const list = el("ul", { class: "ghf-list", role: "list" });

    if (favorites.length === 0) {
      list.appendChild(buildEmptyState());
    } else {
      favorites.forEach((repo) => list.appendChild(buildItem(repo, list)));
    }

    card.appendChild(header);
    card.appendChild(list);
    return card;
  };

  /** Mount or refresh the card on the dashboard. */
  const mount = async () => {
    if (!DASHBOARD_PATHS.has(window.location.pathname)) {
      const stale = document.getElementById(ROOT_ID);
      if (stale) stale.remove();
      return;
    }

    const { favorites } = await readState();

    const target = await findInjectionTarget();
    if (!target) return;

    const card = renderCard(favorites);
    const existing = document.getElementById(ROOT_ID);
    if (existing) {
      existing.replaceWith(card);
      return;
    }

    if (target.tagName === "MAIN") {
      target.prepend(card);
    } else if (target.parentNode) {
      target.parentNode.insertBefore(card, target);
    }
  };

  /** Re-render when storage changes from anywhere (e.g. other tabs). */
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !("favorites" in changes)) return;
    const root = document.getElementById(ROOT_ID);
    if (root && root.dataset.dragging === "true") return;
    mount();
  });

  /** GitHub uses pushState navigation – re-render when URL changes. */
  onUrlChange(() => mount());

  mount();
})();
