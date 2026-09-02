/**
 * GitHub Favorites – repository header button
 *
 * Adds a small toggle button next to GitHub's Watch / Star / Fork actions on
 * a repository's landing page only (`/owner/repo`) – not on sub pages such as
 * pull requests, issues, actions or settings. Handles SPA navigation so it
 * stays correct when the user moves between repositories.
 */
(() => {
  const { ICONS, readState, storageSet, el, waitForElement, onUrlChange } =
    window.GHF;

  const BUTTON_ID = "ghf-toggle-button";
  const WRAPPER_CLASS = "ghf-toggle-item";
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

  /**
   * Try to figure out `owner/repo` from the URL.
   *
   * Only the repository landing page counts: exactly two path segments, so
   * `/owner/repo` matches while `/owner/repo/pull/3`, `/owner/repo/issues` or
   * `/owner/repo/tree/main` do not.
   *
   * @returns {{name: string, url: string}|null}
   */
  const parseRepoFromUrl = () => {
    const segments = window.location.pathname.split("/").filter(Boolean);
    if (segments.length !== 2) return null;
    const [owner, repo] = segments;
    if (NON_REPO_TOP_LEVEL.has(owner.toLowerCase())) return null;
    if (owner.startsWith(".") || repo.startsWith(".")) return null;
    return {
      name: `${owner}/${repo}`,
      url: `${window.location.origin}/${owner}/${repo}`,
    };
  };

  /** Containers of the classic (logged-out) repo header. */
  const CONTAINER_SELECTORS = [
    "#repository-details-container",
    "ul.pagehead-actions",
    "[data-component='PH_Title'] + *",
  ];

  /**
   * The Watch / Fork / Star controls themselves, leftmost first.
   *
   * The logged-in header uses different markup than the logged-out one, and
   * GitHub renames its containers regularly. These hooks belong to the
   * controls themselves and survive layout changes, so we can sit next to them
   * without knowing the surrounding structure.
   */
  const ACTION_SELECTORS = [
    "#repository-details-watch-button",
    "[data-testid='watch-button']",
    "notifications-subscriptions-menu",
    "#fork-button",
    "[data-testid='fork-button']",
    ".starring-container",
    ".js-social-form",
    "#repo-stars-counter-star",
    ".js-social-count",
  ];

  const ALL_SELECTORS = [...CONTAINER_SELECTORS, ...ACTION_SELECTORS];

  /**
   * Locate where the button should go.
   *
   * All selectors are tried in one pass against a single timeout. Waiting on
   * them one after another would stack up several timeouts, long enough for a
   * URL change to cancel the mount before it ever inserted anything.
   *
   * @returns {Promise<{node: Element, selector: string}|null>}
   */
  const findHeaderTarget = async () => {
    const match = () => {
      for (const selector of ALL_SELECTORS) {
        const node = document.querySelector(selector);
        if (node) return { node, selector };
      }
      return null;
    };
    const immediate = match();
    if (immediate) return immediate;
    await waitForElement(ALL_SELECTORS.join(", "), { timeout: 5000 });
    return match();
  };

  /**
   * Walk left from `control` while the previous sibling is another button-ish
   * control, so we land in front of the whole Watch / Fork / Star run.
   *
   * Only siblings containing a `button` or `summary` count: GitHub's action
   * controls each carry a dropdown caret, while neighbouring things like the
   * repository title are plain links. The walk is capped so an unexpected
   * layout cannot drag the button across the header.
   */
  const firstOfControlRun = (control) => {
    let anchor = control;
    for (let steps = 0; steps < 4; steps += 1) {
      const previous = anchor.previousElementSibling;
      if (!previous || !previous.querySelector("button, summary")) break;
      // Never walk past the repository title block.
      if (previous.querySelector("h1, h2, h3")) break;
      anchor = previous;
    }
    return anchor;
  };

  /**
   * Insert `button` at `target`, which is either a known header container or
   * one of GitHub's own action controls (then we become its left neighbour).
   */
  const insertButton = ({ node, selector }, button) => {
    const asListItem = () =>
      el("li", { class: `d-flex ${WRAPPER_CLASS}` }, [button]);

    if (CONTAINER_SELECTORS.includes(selector)) {
      if (node.tagName === "UL") {
        node.prepend(asListItem());
      } else if (node.tagName === "LI") {
        node.parentNode.insertBefore(asListItem(), node);
      } else {
        node.parentNode.insertBefore(button, node);
      }
      return;
    }

    // An action control: climb to the whole control (a counter sits inside the
    // Star link, for instance), then walk to the front of the Watch/Fork/Star
    // run so we end up left of Watch even when only Fork or Star was matched.
    const control =
      node.closest("li") || node.closest("form, a, button") || node;
    if (!control.parentNode) return;
    const anchor = firstOfControlRun(control);
    anchor.parentNode.insertBefore(
      anchor.tagName === "LI" ? asListItem() : button,
      anchor
    );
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

  /** Remove every button (and wrapper) this script may have inserted. */
  const unmount = () => {
    document
      .querySelectorAll(`#${BUTTON_ID}, .${WRAPPER_CLASS}`)
      .forEach((node) => node.remove());
  };

  /**
   * Add or refresh the toggle button on the current repo landing page.
   *
   * `mount` awaits the header lookup and storage, so calls can overlap (SPA
   * navigation, storage changes, GitHub re-rendering the header). The guard is
   * the pathname: a mount started for another page is dropped, while a mount
   * for the current page stays valid even when GitHub only appends a query
   * string such as `?tab=readme-ov-file`.
   */
  const mount = async () => {
    const path = window.location.pathname;
    const repo = parseRepoFromUrl();
    if (!repo) {
      unmount();
      return;
    }

    const target = await findHeaderTarget();
    if (!target || window.location.pathname !== path) return;

    const { favorites } = await readState();
    if (window.location.pathname !== path) return;

    const isFavorite = favorites.some((entry) => entry.name === repo.name);

    // Drop any earlier button so overlapping mounts cannot pile up.
    unmount();

    insertButton(target, buildButton(repo, isFavorite));
  };

  /** Re-render the button when storage changes (e.g. from other tabs). */
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !("favorites" in changes)) return;
    mount();
  });

  /** Re-mount on SPA navigation. */
  onUrlChange(() => mount());

  /**
   * GitHub replaces parts of the header while rendering (the container is
   * marked `data-turbo-replace`), which can drop our button without a URL
   * change. Watch for that and restore it, debounced so the observer does not
   * react to its own insertion.
   */
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    if (!parseRepoFromUrl() || document.getElementById(BUTTON_ID)) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      if (!document.getElementById(BUTTON_ID)) mount();
    }, 300);
  }).observe(document.body, { childList: true, subtree: true });

  mount();
})();
