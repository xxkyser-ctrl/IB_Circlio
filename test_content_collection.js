const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "content.js"), "utf8");

class FakeEvent {
  constructor(_type, options = {}) {
    Object.assign(this, options);
  }
}

class FakeLink {
  constructor(username, row, image = null) {
    this.href = `https://www.instagram.com/${username}/`;
    this.row = row;
    this.image = image;
    this.offsetParent = {};
    this.parentElement = { parentElement: row };
  }

  getAttribute(name) {
    if (name === "href") return `/${this.href.split("/").filter(Boolean).at(-1)}/`;
    return null;
  }

  querySelectorAll(selector) {
    return selector === "img[src]" && this.image ? [this.image] : [];
  }

  closest() {
    return this.row;
  }

  scrollIntoView() {}

  dispatchEvent(event) {
    this.row.parentElement.dispatchEvent(event);
  }
}

class FakeCloseButton {
  constructor(closeDialog) {
    this.closeDialog = closeDialog;
  }

  getAttribute(name) {
    return name === "aria-label" ? "Close" : null;
  }

  getBoundingClientRect() {
    return { width: 20, height: 20, top: 110, right: 490 };
  }

  closest() {
    return this;
  }

  click() {
    this.closeDialog();
  }

  dispatchEvent() {}
}

class FakeList {
  constructor(total, pageSize, delayedPageMs) {
    this.users = Array.from(
      { length: total },
      (_value, index) => `fixture_${String(index).padStart(4, "0")}`
    );
    this.pageSize = pageSize;
    this.loaded = Math.min(total, pageSize);
    this.visibleStart = 0;
    this.delayedPageMs = delayedPageMs;
    this.loading = false;
  }

  get hasMore() {
    return this.loaded < this.users.length;
  }

  maybeLoadMore(schedule) {
    if (!this.hasMore || this.loading) return;
    this.loading = true;
    schedule(() => {
      this.loaded = Math.min(this.users.length, this.loaded + this.pageSize);
      this.loading = false;
    }, this.delayedPageMs);
  }
}

function makeHarness(family, {
  followerCount,
  followingCount,
  followerHeader,
  followingHeader,
  delayedPageMs = 0,
  stuckScroll = false,
  scrollableDecoy = false,
  scrollableRows = false,
  ignoredBottomScrolls = 0,
  confirmMismatchChoice = false,
  visibleLinkCount = 10,
  avatarSrcsets = {}
}) {
  const lists = {
    followers: new FakeList(followerCount, 40, delayedPageMs),
    following: new FakeList(followingCount, 40, delayedPageMs)
  };
  let currentList = null;
  let dialog = null;
  let savedCollection = null;
  const collectionStates = [];
  let clock = 0;
  const listeners = [];
  let mismatchConfirmationCount = 0;
  let schedule;
  const profileLinks = {
    followers: makeProfileLink("followers", followerCount, followerHeader),
    following: makeProfileLink("following", followingCount, followingHeader)
  };

  function makeProfileLink(listType, total, labelOverride) {
    return {
      href: `https://www.instagram.com/example/${listType}/`,
      offsetParent: {},
      textContent: labelOverride ||
        `${total >= 200 ? "200+" : total} ${listType}`,
      getAttribute(name) {
        return name === "href" ? `/example/${listType}/` : null;
      },
      click() {
        currentList = listType;
        const list = lists[listType];
        let scrollTop = 0;
        let bottomScrollAttempts = 0;
        const container = {
          clientHeight: 100,
          parentElement: null,
          get scrollHeight() {
            return Math.max(100, list.loaded * 40);
          },
          get scrollTop() {
            return scrollTop;
          },
          set scrollTop(value) {
            if (stuckScroll) return;
            scrollTop = Math.min(value, Math.max(0, this.scrollHeight - this.clientHeight));
            list.visibleStart = Math.floor(scrollTop / 40);
          },
          dispatchEvent() {
            if (this.scrollTop + this.clientHeight >= this.scrollHeight - 10) {
              bottomScrollAttempts += 1;
              if (bottomScrollAttempts > ignoredBottomScrolls) {
                list.maybeLoadMore(schedule);
              }
            }
          }
        };
        const decoyContainer = scrollableDecoy ? {
          clientHeight: 100,
          scrollHeight: 100000,
          scrollTop: 0,
          parentElement: null,
          dispatchEvent() {}
        } : null;
        container.parentElement = decoyContainer;
        const closeButton = new FakeCloseButton(() => {
          dialog = null;
          currentList = null;
        });
        const visibleLinks = () =>
          list.users.slice(
            list.visibleStart, list.visibleStart + visibleLinkCount
          ).map((username) => {
            const row = {
              parentElement: container,
              clientHeight: scrollableRows ? 30 : 0,
              scrollHeight: scrollableRows ? 10000 : 0,
              scrollTop: 0,
              querySelectorAll: () => []
            };
            const image = avatarSrcsets[username]
              ? {
                  src: avatarSrcsets[username].fallback,
                  srcset: avatarSrcsets[username].srcset,
                  alt: username
                }
              : null;
            const link = new FakeLink(username, row, image);
            row.querySelectorAll = (selector) => {
              if (selector === "a[href]") return [link];
              return selector === "img[src]" && image ? [image] : [];
            };
            return link;
          });
        container.querySelectorAll = (selector) =>
          selector === "a[href]" ? visibleLinks() : [];
        if (decoyContainer) {
          decoyContainer.querySelectorAll = (selector) =>
            selector === "a[href]" ? visibleLinks() : [];
        }
        dialog = {
          get scrollHeight() {
            return container.scrollHeight;
          },
          get textContent() {
            return list.users.slice(0, list.loaded).join(" ");
          },
          parentElement: null,
          getBoundingClientRect() {
            return { top: 100, right: 500 };
          },
          dispatchEvent() {},
          querySelectorAll(selector) {
            if (selector === "div") {
              return [
                ...(decoyContainer ? [decoyContainer] : []),
                container,
                ...visibleLinks().map((link) => link.row)
              ];
            }
            if (selector === "a[href]") return visibleLinks();
            if (selector.startsWith("button")) return [closeButton];
            return [];
          }
        };
        if (decoyContainer) decoyContainer.parentElement = dialog;
        container.parentElement = decoyContainer || dialog;
      }
    };
  }

  const runtime = {
    lastError: null,
    onMessage: {
      addListener(listener) {
        listeners.push(listener);
      }
    },
    sendMessage(message, callback) {
      let response = { ok: true };
      if (message.action === "collectionState") {
        collectionStates.push(message.state);
      }
      if (message.action === "saveCollection") {
        savedCollection = message.collection;
        response = {
          ok: true,
          collection: {
            ...message.collection,
            id: 1
          }
        };
      }
      if (family === "firefox") return Promise.resolve(response);
      if (callback) callback(response);
      return undefined;
    }
  };
  const api = { runtime };
  const context = vm.createContext({
    chrome: family === "chrome" ? api : undefined,
    browser: family === "firefox" ? api : undefined,
    document: {
      querySelector(selector) {
        return selector === 'div[role="dialog"]' ? dialog : null;
      },
      querySelectorAll(selector) {
        return selector === "a[href]" ? Object.values(profileLinks) : [];
      },
      dispatchEvent() {}
    },
    location: {
      origin: "https://www.instagram.com",
      pathname: "/example/"
    },
    URL,
    Event: FakeEvent,
    confirm() {
      mismatchConfirmationCount += 1;
      return confirmMismatchChoice;
    },
    HTMLElement: FakeCloseButton,
    WheelEvent: FakeEvent,
    MouseEvent: FakeEvent,
    KeyboardEvent: FakeEvent,
    getComputedStyle: () => ({ overflowY: "auto" }),
    Date: {
      now() {
        return clock;
      }
    },
    setTimeout(callback, milliseconds = 0) {
      clock += milliseconds;
      queueMicrotask(callback);
      return 1;
    },
    clearTimeout() {}
  });
  schedule = context.setTimeout;
  vm.runInContext(source, context, { filename: "content.js" });

  return {
    lists,
    get savedCollection() {
      return savedCollection;
    },
    get collectionStates() {
      return collectionStates;
    },
    get mismatchConfirmationCount() {
      return mismatchConfirmationCount;
    },
    get elapsed() {
      return clock;
    },
    async startCollection() {
      return new Promise((resolve) => {
        const listener = listeners[0];
        const returned = listener(
          { action: "startCollection" },
          {},
          resolve
        );
        assert.equal(returned, true);
      });
    }
  };
}

for (const family of ["chrome", "firefox"]) {
  test(`${family}: saves the highest-resolution profile image from srcset`, async () => {
    const extension = makeHarness(family, {
      followerCount: 3,
      followingCount: 2,
      avatarSrcsets: {
        fixture_0000: {
          fallback: "https://cdn.instagram.com/avatar-150.jpg",
          srcset: "https://cdn.instagram.com/avatar-150.jpg 150w, https://cdn.instagram.com/avatar-640.jpg 640w"
        }
      }
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(
      extension.savedCollection.avatars.fixture_0000,
      "https://cdn.instagram.com/avatar-640.jpg"
    );
  });

  test(`${family}: waits for delayed pages after one scroll before saving a complete snapshot`, async () => {
    const extension = makeHarness(family, {
      followerCount: 30,
      followingCount: 230,
      delayedPageMs: 1100
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(response.collection.complete, true, response.error || "snapshot was incomplete");
    assert.equal(extension.savedCollection.followers.length, 30);
    assert.equal(extension.savedCollection.following.length, 230);
    assert.ok(extension.collectionStates.some((state) =>
      state.active && state.phase === "saving"
    ));
    assert.equal(extension.collectionStates.at(-1).active, false);
    assert.match(extension.collectionStates.at(-1).status, /^Saved 30 followers and 230 following/);
    assert.deepEqual(
      Array.from(extension.savedCollection.followers).sort(),
      extension.lists.followers.users
    );
    assert.deepEqual(
      Array.from(extension.savedCollection.following).sort(),
      extension.lists.following.users
    );
  });

  test(`${family}: reports and saves a header-count mismatch as partial`, async () => {
    const extension = makeHarness(family, {
      followerCount: 30,
      followingCount: 122,
      followingHeader: "200+ following"
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(response.stopped, true);
    assert.match(
      response.error,
      /only 122 following were collected.*at least 200/i,
      response.error || "expected a header-count mismatch"
    );
    assert.equal(response.collection.complete, false);
    assert.equal(response.collection.error, response.error);
    assert.equal(extension.savedCollection.error, response.error);
    assert.equal(extension.savedCollection.following.length, 122);
    assert.equal(extension.mismatchConfirmationCount, 1);
    assert.equal(extension.collectionStates.at(-1).active, false);
  });

  test(`${family}: stops at an exact profile total instead of collecting trailing rows`, async () => {
    const extension = makeHarness(family, {
      followerCount: 435,
      followingCount: 3,
      followerHeader: "434 followers"
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(response.collection.complete, true, response.error || "snapshot was incomplete");
    assert.equal(extension.savedCollection.followers.length, 434);
    assert.equal(extension.savedCollection.followers.includes("fixture_0434"), false);
  });

  test(`${family}: saves 433 of 434 followers as partial instead of claiming completion`, async () => {
    const extension = makeHarness(family, {
      followerCount: 433,
      followingCount: 3,
      followerHeader: "434 followers"
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(response.collection.complete, false);
    assert.equal(extension.savedCollection.followers.length, 433);
    assert.equal(extension.collectionStates.at(-1).active, false);
    assert.match(extension.collectionStates.at(-1).status, /^Partial snapshot saved:/);
    assert.match(
      response.error,
      /Only 433 followers were collected; Instagram shows 434/i
    );
  });

  test(`${family}: explicitly lets the user accept a count mismatch as complete`, async () => {
    const extension = makeHarness(family, {
      followerCount: 30,
      followingCount: 122,
      followingHeader: "200+ following",
      confirmMismatchChoice: true
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(extension.mismatchConfirmationCount, 1);
    assert.equal(response.collection.complete, true);
    assert.equal(extension.savedCollection.following.length, 122);
    assert.equal(extension.savedCollection.error, null);
    assert.equal(extension.collectionStates.at(-1).active, false);
    assert.match(extension.collectionStates.at(-1).status, /^Saved 30 followers and 122 following/);
  });

  test(`${family}: collects 434 accounts when only 14 are initially visible`, async () => {
    const extension = makeHarness(family, {
      followerCount: 434,
      followingCount: 230,
      followerHeader: "434 followers",
      delayedPageMs: 1100,
      scrollableDecoy: true,
      scrollableRows: true,
      visibleLinkCount: 14
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(response.collection.complete, true, response.error || "snapshot was incomplete");
    assert.equal(extension.savedCollection.followers.length, 434);
    assert.equal(extension.savedCollection.following.length, 230);
  });

  test(`${family}: retries bottom scrolling until the exact Instagram total is collected`, async () => {
    const extension = makeHarness(family, {
      followerCount: 3,
      followingCount: 87,
      followingHeader: "87 following",
      ignoredBottomScrolls: 15,
      visibleLinkCount: 14
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(response.collection.complete, true, response.error || "snapshot was incomplete");
    assert.equal(extension.savedCollection.following.length, 87);
    assert.deepEqual(
      Array.from(extension.savedCollection.following).sort(),
      extension.lists.following.users
    );
  });

  test(`${family}: saves a partial snapshot promptly when scrolling stalls before the end`, async () => {
    const extension = makeHarness(family, {
      followerCount: 100,
      followingCount: 3,
      stuckScroll: true
    });

    const response = await extension.startCollection();

    assert.equal(response.ok, true);
    assert.equal(response.collection.complete, false);
    assert.match(response.error, /no new usernames after scrolling/i);
    assert.ok(extension.elapsed < 40000, `scan took ${extension.elapsed}ms`);
  });
}
