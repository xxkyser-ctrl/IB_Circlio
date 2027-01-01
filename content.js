const ext = globalThis.browser ?? globalThis.chrome;

(() => {
  const state = {
    stopRequested: false,
    running: false,
    status: "Ready to collect the current profile."
  };
  const excludedPaths = new Set([
    "accounts", "direct", "explore", "reel", "reels", "stories", "p", "tv", "create"
  ]);
  const NO_NEW_USER_WAIT_MS = 5000;
  const MAX_EXACT_COUNT_STALLS = 12;
  const MAX_NEAR_TARGET_STALLS = 25;
  const END_OF_LIST_CONFIRMATION_STALLS = 3;
  const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  function sendRuntimeMessage(message) {
    if (globalThis.browser) return ext.runtime.sendMessage(message);
    return new Promise((resolve, reject) => {
      ext.runtime.sendMessage(message, (response) => {
        const error = ext.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve(response);
      });
    });
  }

  function usernameFromHref(href) {
    if (!href) return null;
    let path;
    try {
      path = new URL(href, location.origin).pathname;
    } catch {
      return null;
    }
    const match = path.match(/^\/([a-zA-Z0-9._]{1,30})\/?$/);
    if (!match || excludedPaths.has(match[1].toLowerCase())) return null;
    return match[1].toLowerCase();
  }

  function findDialog() {
    const dialog = document.querySelector('div[role="dialog"]');
    return dialog;
  }

  function highestResolutionImageUrl(image) {
    const candidates = (image.srcset || "")
      .split(",")
      .map((candidate) => {
        const match = candidate.trim().match(/^(\S+)(?:\s+([\d.]+)(w|x))?$/);
        return match
          ? { url: match[1], resolution: Number(match[2]) || 1 }
          : null;
      })
      .filter(Boolean);
    candidates.sort((left, right) => right.resolution - left.resolution);
    return candidates[0]?.url || image.src;
  }

  function findScrollContainer(dialog) {
    const scrollRange = (element) => element.scrollHeight - element.clientHeight;
    const isScrollable = (element) => {
      const style = getComputedStyle(element);
      return scrollRange(element) > 10 &&
        element.clientHeight > 0 &&
        (style.overflowY === "auto" || style.overflowY === "scroll" ||
          style.overflowY === "hidden");
    };
    const candidates = [...dialog.querySelectorAll("div")].filter(isScrollable);
    if (isScrollable(dialog)) candidates.push(dialog);
    const accountsPerContainer = (element) => {
      const accounts = new Set();
      for (const link of element.querySelectorAll("a[href]")) {
        const username = usernameFromHref(link.getAttribute("href"));
        if (username) accounts.add(username);
      }
      return accounts.size;
    };
    return candidates
      .map((element) => ({
        element,
        accounts: accountsPerContainer(element),
        range: scrollRange(element)
      }))
      .filter((candidate) => candidate.accounts > 0)
      .sort((left, right) =>
        right.accounts - left.accounts || left.range - right.range
      )[0]?.element || dialog;
  }

  function extractUsernames(dialog, users, avatars, targetCount = null) {
    let added = 0;
    for (const link of dialog.querySelectorAll("a[href]")) {
      if (targetCount !== null && users.size >= targetCount) break;
      const username = usernameFromHref(link.getAttribute("href"));
      if (username && !users.has(username)) {
        users.add(username);
        added += 1;
      }
      const row = link.closest('[role="listitem"], li') ||
        link.parentElement?.parentElement;
      const images = [
        ...link.querySelectorAll("img[src]"),
        ...(row ? row.querySelectorAll("img[src]") : [])
      ];
      const image = images.find((candidate) =>
        candidate.src &&
        (!candidate.alt || candidate.alt.toLowerCase().includes(username))
      ) || images.find((candidate) => candidate.src);
      const imageUrl = image && highestResolutionImageUrl(image);
      if (username && imageUrl && !avatars[username]) avatars[username] = imageUrl;
    }
    return added;
  }

  async function scanDialog(
    listType, avatars, targetCount = null, exactTarget = false
  ) {
    const dialog = findDialog();
    if (!dialog) throw new Error(`${listType} dialog not detected.`);
    if (targetCount === 0) return [];
    const users = new Set();
    let attempts = 0;
    let stalledScrolls = 0;
    let waitedForIdle = false;

    while (!state.stopRequested && attempts < 400) {
      const liveDialog = findDialog();
      if (!liveDialog) throw new Error(`${listType} dialog closed during scan.`);
      const container = findScrollContainer(liveDialog);
      const usersBeforeScroll = users.size;
      extractUsernames(
        liveDialog, users, avatars, exactTarget ? targetCount : null
      );
      if (exactTarget && targetCount !== null && users.size >= targetCount) break;
      const step = Math.max(240, Math.floor(Math.max(container.clientHeight, 300) * 0.85));
      const accountLinks = [...liveDialog.querySelectorAll("a[href]")]
        .filter((link) => usernameFromHref(link.getAttribute("href")));
      accountLinks[accountLinks.length - 1]?.scrollIntoView({ block: "end" });
      container.scrollTop = Math.min(container.scrollTop + step, container.scrollHeight);
      const scrollEvent = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: step
      });
      (accountLinks[accountLinks.length - 1] || container)
        .dispatchEvent(scrollEvent);
      await sleep(900);
      const refreshedDialog = findDialog();
      if (!refreshedDialog) throw new Error(`${listType} dialog closed during scan.`);
      const refreshedContainer = findScrollContainer(refreshedDialog);
      extractUsernames(
        refreshedDialog, users, avatars, exactTarget ? targetCount : null
      );
      let added = users.size - usersBeforeScroll;
      attempts += 1;
      sendCollectionState(true, `Scanning ${listType}: ${users.size} usernames found`, {
        listType, count: users.size, attempts
      });

      if (exactTarget && targetCount !== null && users.size >= targetCount) break;

      if (added === 0) {
        if (!waitedForIdle) {
          waitedForIdle = true;
          if (await waitForNewUsernames(
            listType, users, avatars, targetCount, exactTarget
          )) {
            added = users.size - usersBeforeScroll;
          }
        }

        if (exactTarget && targetCount !== null && users.size >= targetCount) break;
        if (added > 0) {
          stalledScrolls = 0;
          waitedForIdle = false;
          continue;
        }

        stalledScrolls += 1;
        const reachedMinimum = targetCount === null || users.size >= targetCount;
        const allowedStalls = exactTarget && targetCount !== null &&
          targetCount - users.size <= 2
          ? MAX_NEAR_TARGET_STALLS
          : exactTarget || !reachedMinimum
            ? MAX_EXACT_COUNT_STALLS
            : END_OF_LIST_CONFIRMATION_STALLS;
        if (stalledScrolls >= allowedStalls) {
          if (targetCount !== null && !reachedMinimum) {
            const expected = exactTarget
              ? `${targetCount}`
              : `at least ${targetCount}`;
            const error = new Error(
              `Only ${users.size} ${listType} were collected; Instagram shows ${expected}. ` +
              "No new usernames after scrolling and retrying. The snapshot is partial."
            );
            error.collectedUsernames = [...users].sort();
            error.countMismatch = {
              listType,
              collected: users.size,
              expected: targetCount,
              exact: exactTarget
            };
            throw error;
          }
          break;
        }

        if (exactTarget && targetCount !== null && targetCount - users.size <= 2) {
          sendCollectionState(
            true,
            `Waiting for Instagram to load ${listType}: ${users.size} of ${targetCount} collected (retry ${stalledScrolls}/${allowedStalls})`,
            { listType, count: users.size, attempts }
          );
        }

        const recoveryDialog = findDialog();
        if (!recoveryDialog) {
          throw new Error(`${listType} dialog closed during scan.`);
        }
        const recoveryContainer = findScrollContainer(recoveryDialog);
        const visibleLinks = [...recoveryDialog.querySelectorAll("a[href]")]
          .filter((link) => usernameFromHref(link.getAttribute("href")));
        const lastLink = visibleLinks[visibleLinks.length - 1];
        lastLink?.scrollIntoView({ block: "end" });
        const retreat = Math.max(
          40, Math.floor(Math.max(recoveryContainer.clientHeight, 100) * 0.75)
        );
        recoveryContainer.scrollTop = Math.max(
          0, recoveryContainer.scrollTop - retreat
        );
        recoveryContainer.dispatchEvent(new Event("scroll", { bubbles: true }));
        const recoveryStep = Math.max(
          240, Math.floor(Math.max(recoveryContainer.clientHeight, 300) * 0.85)
        );
        recoveryContainer.scrollTop = Math.min(
          recoveryContainer.scrollTop + recoveryStep,
          Math.max(0, recoveryContainer.scrollHeight - recoveryContainer.clientHeight)
        );
        (lastLink || recoveryContainer).dispatchEvent(new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaY: recoveryStep
        }));
        continue;
      } else {
        stalledScrolls = 0;
        waitedForIdle = false;
      }

      if (exactTarget && targetCount !== null && users.size >= targetCount) {
        break;
      }
    }
    if (attempts >= 400 && !state.stopRequested) {
      throw new Error(`${listType} scan reached the safety limit; this snapshot will be saved as partial.`);
    }
    return [...users].sort();
  }

  async function closeDialog() {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const dialog = findDialog();
      if (!dialog) return;
      const dialogRect = dialog.getBoundingClientRect();
      const candidates = [...dialog.querySelectorAll(
        'button, [role="button"], [aria-label], img[alt], svg'
      )].filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top <= dialogRect.top + 90 &&
          rect.right >= dialogRect.right - 90;
      });
      const closeTarget = [...candidates, ...dialog.querySelectorAll(
        'button, [role="button"], [aria-label], img[alt]'
      )].find((element) => {
        const label = `${element.getAttribute("aria-label") || ""} ${element.getAttribute("alt") || ""}`
          .toLowerCase();
        return label.includes("close") || label.includes("fermer") ||
          label.includes("cerrar") || label.includes("chiudi");
      });
      const closeButton = closeTarget?.closest("button, [role=\"button\"]") ||
        closeTarget || candidates[0];
      if (closeButton instanceof HTMLElement) {
        closeButton.click();
        closeButton.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        closeButton.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      }
      for (const target of [dialog, document]) {
        target.dispatchEvent(new KeyboardEvent("keydown", {
          key: "Escape", code: "Escape", keyCode: 27, which: 27,
          bubbles: true, cancelable: true
        }));
      }
      await sleep(400);
      if (!findDialog()) return;
    }
    throw new Error("The previous Instagram list dialog did not close.");
  }

  function profileLink(listType) {
    const suffix = listType === "followers" ? "/followers" : "/following";
    const link = [...document.querySelectorAll("a[href]")]
      .filter((link) => {
        try {
          return new URL(link.href).pathname.replace(/\/$/, "").endsWith(suffix);
        } catch {
          return false;
        }
      })
      .find((link) => link.offsetParent !== null);
    if (link) return link;

    const labels = listType === "followers"
      ? ["followers", "abonnés", "seguidores", "seguidores"]
      : ["following", "suivi", "abonnements", "seguidos", "seguidos"];
    const candidates = [...document.querySelectorAll('button, [role="button"], a, li')]
      .filter((element) => element.offsetParent !== null);
    const match = candidates.find((element) => {
      const text = (element.textContent || "").trim().toLowerCase();
      return labels.some((label) => text.includes(label)) &&
        /\d/.test(text);
    });
    return match?.querySelector("a, button, [role=\"button\"]") || match;
  }

  function headerTotal(listType) {
    const link = profileLink(listType);
    if (!link) return null;
    const text = [
      link.getAttribute("aria-label"),
      link.getAttribute("title"),
      link.textContent
    ].filter(Boolean).join(" ").replace(/\s+/g, " ").trim().toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const match = text.match(/(\d[\d.,\s]*[kmb]?\+?)\s*([a-z()]+)/i);
    if (!match) return null;
    const label = match[2];
    const isExpectedLabel = listType === "followers"
      ? label.includes("follower") || label.includes("abonn") || label.includes("seguidor")
      : label.includes("following") || label.includes("suivi") ||
        label.includes("abonn") || label.includes("seguid");
    if (!isExpectedLabel) return null;

    const raw = match[1].replace(/[+\s]/g, "");
    const suffix = raw.slice(-1).toLowerCase();
    const multiplier = suffix === "k" ? 1000 : suffix === "m" ? 1000000 :
      suffix === "b" ? 1000000000 : 1;
    let numeric = multiplier === 1 ? raw : raw.slice(0, -1);
    if (numeric.includes(",") && numeric.includes(".")) {
      numeric = numeric.lastIndexOf(",") > numeric.lastIndexOf(".")
        ? numeric.replace(/\./g, "").replace(",", ".")
        : numeric.replace(/,/g, "");
    } else if (multiplier !== 1) {
      numeric = numeric.replace(",", ".");
    } else {
      numeric = numeric.replace(/[.,]/g, "");
    }
    const parsed = Number(numeric);
    const total = Number.isFinite(parsed) ? Math.round(parsed * multiplier) : null;
    if (listType === "following" && total !== null && total > 7500) return null;
    return total;
  }

  function headerTotalLabel(listType) {
    const link = profileLink(listType);
    if (!link) return null;
    return [
      link.getAttribute("aria-label"),
      link.getAttribute("title"),
      link.textContent
    ].filter(Boolean).join(" | ").replace(/\s+/g, " ").trim().slice(0, 300);
  }

  function headerTotalIsExact(listType) {
    const label = headerTotalLabel(listType);
    if (!label) return false;
    const text = label.toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const match = text.match(/(\d[\d.,\s]*[kmb]?\+?)\s*([a-z()]+)/i);
    return Boolean(match && !/[kmb+]/i.test(match[1]));
  }

  async function waitForNewUsernames(
    listType, users, avatars, targetCount = null, exactTarget = false
  ) {
    const deadline = Date.now() + NO_NEW_USER_WAIT_MS;
    while (Date.now() < deadline) {
      await sleep(250);
      const dialog = findDialog();
      if (!dialog) throw new Error(`${listType} dialog closed during scan.`);
      if (extractUsernames(
        dialog, users, avatars, exactTarget ? targetCount : null
      ) > 0) return true;
    }
    return false;
  }

  async function openList(listType) {
    if (findDialog()) await closeDialog();
    const link = profileLink(listType);
    if (!link) throw new Error(`Could not find the ${listType} button on this profile.`);
    link.click();
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await sleep(250);
      if (findDialog()) {
        await waitForDialogToStabilize(listType);
        return;
      }
    }
    throw new Error(`The ${listType} dialog did not open. Click the profile's ${listType} count once, then try again.`);
  }

  async function waitForDialogToStabilize(listType) {
    const startedAt = Date.now();
    let previousSignature = null;
    let stablePolls = 0;
    sendCollectionState(true, `Waiting for ${listType} list to finish loading...`);
    while (Date.now() - startedAt < 5000) {
      const dialog = findDialog();
      if (!dialog) throw new Error(`${listType} dialog closed while loading.`);
      const signature = [
        dialog.querySelectorAll("a[href]").length,
        dialog.scrollHeight,
        dialog.textContent.length
      ].join(":");
      if (signature === previousSignature) stablePolls += 1;
      else stablePolls = 0;
      if (Date.now() - startedAt >= 1000 && stablePolls >= 2) return;
      previousSignature = signature;
      await sleep(250);
    }
  }

  async function collectProfile() {
    if (state.running) throw new Error("A collection is already in progress in this tab.");
    if (!/^\/[^/]+\/?$/.test(location.pathname)) {
      throw new Error("Open an Instagram profile before starting a collection.");
    }
    state.running = true;
    state.stopRequested = false;
    sendCollectionState(true, "Starting collection...");
    const result = {
      followers: [],
      following: [],
      avatars: {},
      complete: true,
      headerTotals: {
        followers: headerTotal("followers"),
        following: headerTotal("following")
      },
      exactHeaderTotals: {
        followers: headerTotalIsExact("followers"),
        following: headerTotalIsExact("following")
      },
      headerTotalLabels: {
        followers: headerTotalLabel("followers"),
        following: headerTotalLabel("following")
      }
    };
    let finalStatus = "Collection stopped. Partial snapshot saved.";
    try {
      for (const listType of ["followers", "following"]) {
        if (state.stopRequested) break;
        sendCollectionState(true, `Opening ${listType}...`);
        await openList(listType);
        const headerTotalCount = result.headerTotals[listType];
        const exactHeaderTotal = result.exactHeaderTotals[listType];
        try {
          result[listType] = await scanDialog(
            listType, result.avatars, headerTotalCount, exactHeaderTotal
          );
        } catch (error) {
          if (Array.isArray(error.collectedUsernames)) {
            result[listType] = error.collectedUsernames;
          }
          throw error;
        }
        if (
          headerTotalCount !== null &&
          (exactHeaderTotal
            ? result[listType].length !== headerTotalCount
            : result[listType].length < headerTotalCount)
        ) {
          const expected = !exactHeaderTotal
            ? `at least ${headerTotalCount}`
            : `${headerTotalCount}`;
          const error = new Error(
            `Only ${result[listType].length} ${listType} were collected, but the profile shows ${expected}. The snapshot is partial; try again after the list finishes loading.`
          );
          error.collectedUsernames = result[listType];
          error.countMismatch = {
            listType,
            collected: result[listType].length,
            expected: headerTotalCount,
            exact: exactHeaderTotal
          };
          throw error;
        }
        await closeDialog();
        await sleep(500);
      }
    } catch (error) {
      result.complete = false;
      result.error = error.message;
      if (findDialog()) {
        try {
          await closeDialog();
        } catch {
          // Keep the partial result even if Instagram leaves the dialog mounted.
        }
      }
      if (error.countMismatch && typeof globalThis.confirm === "function") {
        const { listType, collected, expected } = error.countMismatch;
        const accepted = globalThis.confirm(
          `Instagram shows ${expected} ${listType}, but IB Circlio collected ${collected}.\n\n` +
          "Save this snapshot as COMPLETE anyway? It will be used for comparisons, " +
          "but the missing account name cannot be recovered and your comparisons may be inaccurate.\n\n" +
          "Choose OK for complete, or Cancel to keep it partial."
        );
        if (accepted) {
          result.complete = true;
          result.error = null;
        }
      }
    }
    if (state.stopRequested) result.complete = false;
    if (result.error) result.complete = false;

    try {
      const savingStatus = result.complete
        ? `Both lists collected (${result.followers.length} followers, ${result.following.length} following). Saving snapshot...`
        : `Collection finished with ${result.followers.length} followers and ${result.following.length} following. Saving partial snapshot...`;
      await sendCollectionState(true, savingStatus, {
        phase: "saving",
        followers: result.followers.length,
        following: result.following.length
      });
      const saveResponse = await sendRuntimeMessage({
        action: "saveCollection",
        collection: {
          profile: location.pathname.replace(/^\/|\/$/g, ""),
          followers: result.followers,
          following: result.following,
          avatars: result.avatars,
          headerTotals: result.headerTotals,
          headerTotalLabels: result.headerTotalLabels,
          complete: result.complete,
          error: result.error || (
            result.complete ? null : "Collection stopped before both lists finished."
          )
        }
      });
      if (!saveResponse?.ok) {
        throw new Error(saveResponse?.error || "Could not save the collection.");
      }
      const collection = saveResponse.collection;
      const status = result.error
        ? `Partial snapshot saved: ${result.error}`
        : collection.complete
          ? `Saved ${collection.followers.length} followers and ${collection.following.length} following.`
          : "Collection stopped. Partial snapshot saved.";
      finalStatus = status;
      return {
        ...result,
        collection,
        stopped: !result.complete,
        error: result.error || null
      };
    } catch (error) {
      finalStatus = `Collection failed: ${error.message}`;
      throw error;
    } finally {
      state.running = false;
      await sendCollectionState(false, finalStatus);
    }
  }

  function sendCollectionState(active, status, details = {}) {
    state.running = active;
    state.status = status;
    return sendRuntimeMessage({
      action: "collectionState",
      state: { active, status, ...details }
    }).catch(() => {});
  }

  ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === "getCollectionState") {
      sendResponse({
        ok: true,
        state: { active: state.running, status: state.status }
      });
      return;
    }
    if (message.action === "startCollection") {
      if (state.running) {
        sendResponse({ ok: false, error: "A collection is already in progress in this tab." });
        return;
      }
      collectProfile()
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }
    if (message.action === "scan") {
      scanDialog(message.listType)
        .then((users) => {
          sendResponse({ ok: true, users });
        })
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }
    if (message.action === "stop") {
      state.stopRequested = true;
      sendResponse({ ok: true });
    }
  });
})();
