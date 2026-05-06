/**
 * GitHub Favorites – shared helpers
 *
 * Content scripts in MV3 don't share an ES-module scope, so we attach a single
 * global namespace (`window.GHF`) that every other script can use.
 */
(() => {
  if (window.GHF) {
    return;
  }

  const ICONS = {
    star: '<svg aria-hidden="true" height="16" viewBox="0 0 16 16" version="1.1" width="16" class="octicon octicon-star"><path d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"/></svg>',
    starFilled: '<svg aria-hidden="true" height="16" viewBox="0 0 16 16" version="1.1" width="16" class="octicon octicon-star-fill" fill="currentColor"><path d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"/></svg>',
    grip: '<svg aria-hidden="true" height="16" viewBox="0 0 16 16" version="1.1" width="16" class="octicon octicon-grabber" fill="currentColor"><path d="M10 13a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm0-5a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm0-5a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM6 13a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm0-5a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm0-5a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z"/></svg>',
    trash: '<svg aria-hidden="true" height="16" viewBox="0 0 16 16" version="1.1" width="16" class="octicon octicon-trash" fill="currentColor"><path d="M11 1.75V3h2.25a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1 0-1.5H5V1.75C5 .784 5.784 0 6.75 0h2.5C10.216 0 11 .784 11 1.75ZM4.496 6.675l.66 6.6a.25.25 0 0 0 .249.225h5.19a.25.25 0 0 0 .249-.225l.66-6.6a.75.75 0 0 1 1.492.149l-.66 6.6A1.748 1.748 0 0 1 10.595 15h-5.19a1.75 1.75 0 0 1-1.741-1.575l-.66-6.6a.75.75 0 1 1 1.492-.15ZM6.5 1.75V3h3V1.75a.25.25 0 0 0-.25-.25h-2.5a.25.25 0 0 0-.25.25Z"/></svg>',
    plus: '<svg aria-hidden="true" height="16" viewBox="0 0 16 16" version="1.1" width="16" class="octicon octicon-plus" fill="currentColor"><path d="M7.75 2a.75.75 0 0 1 .75.75V7h4.25a.75.75 0 0 1 0 1.5H8.5v4.25a.75.75 0 0 1-1.5 0V8.5H2.75a.75.75 0 0 1 0-1.5H7V2.75A.75.75 0 0 1 7.75 2Z"/></svg>',
    check: '<svg aria-hidden="true" height="16" viewBox="0 0 16 16" version="1.1" width="16" class="octicon octicon-check" fill="currentColor"><path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"/></svg>',
  };

  const STORAGE_DEFAULTS = {
    favorites: [],
  };

  /**
   * Build a DOM element from an HTML string. Returns the first child node.
   *
   * @param {string} htmlString
   * @returns {Element}
   */
  const createElementFromHTML = (htmlString) => {
    const template = document.createElement("template");
    template.innerHTML = htmlString.trim();
    return template.content.firstChild;
  };

  /**
   * Create an element with attributes and children in one call.
   *
   * @param {string} tag
   * @param {object} [attrs]
   * @param {Array<Node|string>} [children]
   * @returns {HTMLElement}
   */
  const el = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (value === undefined || value === null || value === false) return;
      if (key === "class") {
        node.className = value;
      } else if (key === "dataset" && typeof value === "object") {
        Object.assign(node.dataset, value);
      } else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else {
        node.setAttribute(key, value === true ? "" : value);
      }
    });
    children.forEach((child) => {
      if (child === null || child === undefined) return;
      node.appendChild(
        typeof child === "string" ? document.createTextNode(child) : child
      );
    });
    return node;
  };

  /**
   * Promise-based wrapper around `chrome.storage.local.get`.
   *
   * @param {string|string[]|object} keys
   * @returns {Promise<object>}
   */
  const storageGet = (keys) =>
    new Promise((resolve) => chrome.storage.local.get(keys, resolve));

  /**
   * Promise-based wrapper around `chrome.storage.local.set`.
   *
   * @param {object} data
   * @returns {Promise<void>}
   */
  const storageSet = (data) =>
    new Promise((resolve) => chrome.storage.local.set(data, resolve));

  /**
   * Read favourites, applying sane defaults if storage is empty.
   *
   * @returns {Promise<{favorites: Array}>}
   */
  const readState = async () => {
    const stored = await storageGet(["favorites"]);
    return {
      favorites: Array.isArray(stored.favorites)
        ? stored.favorites
        : STORAGE_DEFAULTS.favorites.slice(),
    };
  };

  /**
   * Wait until a DOM node matching `selector` appears, or `timeout` ms pass.
   *
   * @param {string} selector
   * @param {{timeout?: number, root?: ParentNode}} [options]
   * @returns {Promise<Element|null>}
   */
  const waitForElement = (selector, { timeout = 8000, root = document } = {}) =>
    new Promise((resolve) => {
      const existing = root.querySelector(selector);
      if (existing) {
        resolve(existing);
        return;
      }
      const observer = new MutationObserver(() => {
        const found = root.querySelector(selector);
        if (found) {
          observer.disconnect();
          resolve(found);
        }
      });
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
      setTimeout(() => {
        observer.disconnect();
        resolve(root.querySelector(selector));
      }, timeout);
    });

  /**
   * Watch for SPA URL changes (GitHub navigates without full page reloads).
   * Calls `callback(newUrl, oldUrl)` whenever the URL changes.
   *
   * @param {(newUrl: string, oldUrl: string) => void} callback
   */
  const onUrlChange = (callback) => {
    let lastUrl = window.location.href;
    const fire = () => {
      const current = window.location.href;
      if (current !== lastUrl) {
        const previous = lastUrl;
        lastUrl = current;
        callback(current, previous);
      }
    };
    const observer = new MutationObserver(fire);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("popstate", fire);
    window.addEventListener("pushstate", fire);
    window.addEventListener("replacestate", fire);
  };

  window.GHF = {
    ICONS,
    STORAGE_DEFAULTS,
    createElementFromHTML,
    el,
    storageGet,
    storageSet,
    readState,
    waitForElement,
    onUrlChange,
  };
})();
