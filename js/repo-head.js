/**
 * GitHub Favorites – repository header button
 *
 * Adds a small toggle button next to GitHub's Watch / Star / Fork actions on
 * a repository's main page. Handles SPA navigation so it stays correct when
 * the user moves between repositories.
 */
(() => {
  const { ICONS, readState, storageSet, el, waitForElement, onUrlChange } =
    window.GHF;

  const BUTTON_ID = "ghf-toggle-button";
  const NON_REPO_TOP_LEVEL = new Set([
    "settings",
    "marketplace",
    "notifications",
    "explore",
    "topics",
    "trending",
    "pulls",
    "issues",
    "search",
    "new",
    "organizations",
    "orgs",
    "account",
    "login",
    "signup",
    "sponsors",
    "codespaces",
    "discussions",
  ]);

  /** Try to figure out `owner/repo` from the URL. Returns null if not a repo. */
  const parseRepoFromUrl = () => {
    const segments = window.location.pathname.split("/").filter(Boolean);
    if (segments.length < 2) return null;
    const [owner, repo] = segments;
    if (NON_REPO_TOP_LEVEL.has(owner.toLowerCase())) return null;
    if (owner.startsWith(".") || repo.startsWith(".")) return null;
    return {
      name: `${owner}/${repo}`,
      url: `${window.location.origin}/${owner}/${repo}`,
    };
  };

  /** Locate the GitHub repo header so we can sit next to Watch/Star/Fork. */
  const findHeaderTarget = async () => {
    const selectors = [
      "#repository-details-container",
      "ul.pagehead-actions",
      "[data-component='PH_Title'] + *",
      "header [data-testid='watch-button']",
    ];
    for (const sel of selectors) {
      const node = await waitForElement(sel, { timeout: 4000 });
      if (node) return node;
    }
    return null;
  };

  /** Build the toggle button element. */
  const buildButton = (repo, isFavorite) => {
    const button = el("button", {
      id: BUTTON_ID,
      type: "button",
      class: `ghf-toggle-button${isFavorite ? " ghf-is-favorite" : ""}`,
      "aria-pressed": isFavorite ? "true" : "false",
      title: isFavorite ? "Remove from favorites" : "Add to favorites",
    });

    const icon = el("span", {
      class: "ghf-toggle-button__icon",
      "aria-hidden": "true",
    });
    icon.innerHTML = isFavorite ? ICONS.starFilled : ICONS.star;

    const label = el("span", {}, [
      isFavorite ? "Remove from favorites" : "Add to favorites",
    ]);

    button.appendChild(icon);
    button.appendChild(label);

    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await toggleFavorite(repo);
    });

    return button;
  };

  /** Toggle storage state for a single repository. */
  const toggleFavorite = async (repo) => {
    const { favorites } = await readState();
    const exists = favorites.findIndex((entry) => entry.name === repo.name);
    let next;
    if (exists >= 0) {
      next = favorites.slice();
      next.splice(exists, 1);
    } else {
      next = [...favorites, repo];
    }
    await storageSet({ favorites: next });
  };

  /** Add or refresh the toggle button on the current repo page. */
  const mount = async () => {
    document.getElementById(BUTTON_ID)?.remove();

    const repo = parseRepoFromUrl();
    if (!repo) return;

    const target = await findHeaderTarget();
    if (!target) return;

    const { favorites } = await readState();
    const isFavorite = favorites.some((entry) => entry.name === repo.name);

    const button = buildButton(repo, isFavorite);

    if (target.tagName === "UL" || target.tagName === "LI") {
      const wrapper = el("li", { class: "d-flex" }, [button]);
      target.tagName === "UL"
        ? target.prepend(wrapper)
        : target.parentNode.insertBefore(wrapper, target);
    } else {
      target.parentNode.insertBefore(button, target);
    }
  };

  /** Re-render the button when storage changes (e.g. from other tabs). */
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !("favorites" in changes)) return;
    mount();
  });

  /** Re-mount on SPA navigation. */
  onUrlChange(() => mount());

  mount();
})();
