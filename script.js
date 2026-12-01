/* ============================================================================
   RĂNG ĐEN MÔI ĐỎ — VISUAL ART ZINE
   Interactive 3D Page-Flipping Book Engine (13 Spreads = 26 Pages)
   ============================================================================ */

(function () {
  "use strict";

  const TOTAL_SPREADS = 13; // 13 spreads = 26 single pages (0..25)
  const TOTAL_PAGES = TOTAL_SPREADS * 2;
  const FLIP_MS = 650;

  // DOM Elements
  const body = document.body;
  const langModal = document.getElementById("lang-modal");
  const btnChooseVi = document.getElementById("btn-choose-vi");
  const btnChooseEn = document.getElementById("btn-choose-en");
  const langToggleBtn = document.getElementById("lang-toggle-btn");
  const viewToggleBtn = document.getElementById("view-toggle-btn");

  const bookFrame = document.getElementById("book-frame");
  const bookStage = document.getElementById("book-stage");
  const flipLayer = document.getElementById("flip-layer");
  const cornerHint = document.getElementById("corner-hint");
  const spreads = Array.from(document.querySelectorAll(".zine-spread"));

  const btnPrev = document.getElementById("btn-prev");
  const btnNext = document.getElementById("btn-next");
  const hitPrev = document.getElementById("hit-prev");
  const hitNext = document.getElementById("hit-next");
  const pageCounter = document.getElementById("page-counter");
  const pageDots = document.getElementById("page-dots");
  const spreadChapter = document.getElementById("spread-chapter");

  const feedbackForm = document.getElementById("feedback-form");
  const feedbackSender = document.getElementById("feedback-sender");
  const feedbackInput = document.getElementById("feedback-input");
  const feedbackSubmit = document.getElementById("feedback-submit");
  const feedbackStatus = document.getElementById("feedback-status");

  // App State
  let currentLang = "vi";
  let viewMode = "2p"; // "2p" (open 2-page spread) or "1p" (single-page focus)
  let currentSpread = 0; // 0..12
  let currentPage = 0; // 0..25 (used in 1p mode; synced with currentSpread)
  let isFlipping = false;

  /* --------------------------------------------------------------------------
     1. RESPONSIVE SPREAD SCALE UNIT (--spread-w -> --u)
     -------------------------------------------------------------------------- */
  function updateSpreadScale() {
    if (!bookFrame) return;
    const rect = bookFrame.getBoundingClientRect();
    const spreadWidth = viewMode === "1p" ? rect.width * 2 : rect.width;
    if (spreadWidth > 0) {
      document.documentElement.style.setProperty("--spread-w", spreadWidth.toFixed(2) + "px");
    }
  }

  if (typeof ResizeObserver !== "undefined" && bookFrame) {
    const ro = new ResizeObserver(updateSpreadScale);
    ro.observe(bookFrame);
  }
  window.addEventListener("resize", updateSpreadScale);
  window.addEventListener("orientationchange", () => setTimeout(updateSpreadScale, 150));

  /* --------------------------------------------------------------------------
     2. LANGUAGE SYSTEM (VI / EN)
     -------------------------------------------------------------------------- */
  function setLanguage(lang, closeModal) {
    currentLang = lang === "en" ? "en" : "vi";
    body.setAttribute("data-lang", currentLang);
    document.documentElement.lang = currentLang;

    // Update form placeholders
    if (feedbackSender) {
      feedbackSender.placeholder = feedbackSender.getAttribute("data-ph-" + currentLang) || "";
    }
    if (feedbackInput) {
      feedbackInput.placeholder = feedbackInput.getAttribute("data-ph-" + currentLang) || "";
    }

    updateUI();

    if (closeModal && langModal) {
      langModal.classList.add("is-hidden");
      body.classList.remove("modal-open");
      updateSpreadScale();
      preloadNearby(currentSpread);
    }
  }

  if (btnChooseVi) btnChooseVi.addEventListener("click", () => setLanguage("vi", true));
  if (btnChooseEn) btnChooseEn.addEventListener("click", () => setLanguage("en", true));
  if (langToggleBtn) {
    langToggleBtn.addEventListener("click", () => {
      setLanguage(currentLang === "vi" ? "en" : "vi", false);
    });
  }

  /* --------------------------------------------------------------------------
     3. VIEW MODE TOGGLE (2P OPEN BOOK <-> 1P SINGLE PAGE FOCUS)
     -------------------------------------------------------------------------- */
  function setViewMode(mode) {
    if (isFlipping || mode === viewMode) return;
    viewMode = mode;

    if (viewMode === "1p") {
      currentPage = currentSpread * 2;
      body.classList.remove("view-2p");
      body.classList.add("view-1p", "side-left");
      body.classList.remove("side-right");
    } else {
      currentSpread = Math.floor(currentPage / 2);
      body.classList.remove("view-1p", "side-left", "side-right");
      body.classList.add("view-2p");
    }

    syncCurrentSpreadDom();
    buildDots();
    updateUI();
    requestAnimationFrame(updateSpreadScale);
  }

  if (viewToggleBtn) {
    viewToggleBtn.addEventListener("click", () => {
      setViewMode(viewMode === "2p" ? "1p" : "2p");
    });
  }

  /* --------------------------------------------------------------------------
     4. PRELOAD ADJACENT SPREAD IMAGES FOR INSTANT FLIPS
     -------------------------------------------------------------------------- */
  const preloaded = new Set();
  function preloadNearby(spreadIdx) {
    [spreadIdx - 1, spreadIdx, spreadIdx + 1, spreadIdx + 2].forEach((idx) => {
      if (idx < 0 || idx >= TOTAL_SPREADS || preloaded.has(idx)) return;
      const img = spreads[idx] && spreads[idx].querySelector(".spread-img");
      if (img && img.getAttribute("src")) {
        const loader = new Image();
        loader.src = img.getAttribute("src");
        preloaded.add(idx);
      }
    });
  }

  /* --------------------------------------------------------------------------
     5. CLONE HELPER FOR 3D FLIP ANIMATION (SANITIZES DUPLICATE IDS)
     -------------------------------------------------------------------------- */
  function createHalfClone(spreadIdx, side) {
    const clip = document.createElement("div");
    clip.className = "flip-clip-content " + (side === "left" ? "show-left" : "show-right");

    const source = spreads[spreadIdx];
    const clone = source.cloneNode(true);
    clone.classList.add("is-current");

    // Strip IDs on clone so form inputs never duplicate active IDs
    clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));

    // Preserve typed values if cloning final spread
    if (spreadIdx === TOTAL_SPREADS - 1) {
      const srcInput = source.querySelector("input");
      const clnInput = clone.querySelector("input");
      if (srcInput && clnInput) clnInput.value = srcInput.value;

      const srcArea = source.querySelector("textarea");
      const clnArea = clone.querySelector("textarea");
      if (srcArea && clnArea) clnArea.value = srcArea.value;
    }

    clip.appendChild(clone);
    return clip;
  }

  /* --------------------------------------------------------------------------
     6. TRUE 3D PAGE-FLIP ENGINE (2P & 1P)
     -------------------------------------------------------------------------- */
  function syncCurrentSpreadDom() {
    spreads.forEach((el, idx) => {
      el.classList.toggle("is-current", idx === currentSpread);
    });
    if (viewMode === "1p") {
      const isRight = currentPage % 2 === 1;
      body.classList.toggle("side-left", !isRight);
      body.classList.toggle("side-right", isRight);
    }
    bookFrame.classList.toggle("on-final", currentSpread === TOTAL_SPREADS - 1);
  }

  function flip2P(targetSpread) {
    if (isFlipping || targetSpread === currentSpread) return;
    if (targetSpread < 0 || targetSpread >= TOTAL_SPREADS) return;

    isFlipping = true;
    const fromSpread = currentSpread;
    const isNext = targetSpread > fromSpread;

    // Build 3D flip stage
    flipLayer.innerHTML = "";
    flipLayer.className = "flip-layer is-active";

    // Left & Right static base halves
    const baseLeft = document.createElement("div");
    baseLeft.className = "flip-half-base is-left";
    baseLeft.appendChild(createHalfClone(isNext ? fromSpread : targetSpread, "left"));

    const baseRight = document.createElement("div");
    baseRight.className = "flip-half-base is-right";
    baseRight.appendChild(createHalfClone(isNext ? targetSpread : fromSpread, "right"));

    // Cast shadow onto revealed page
    const castShadow = document.createElement("div");
    castShadow.className = "flip-cast-shadow" + (isNext ? "" : " is-right-cast");
    (isNext ? baseRight : baseLeft).appendChild(castShadow);

    // 3D Turning Leaf
    const leaf = document.createElement("div");
    leaf.className = "flip-leaf mode-2p " + (isNext ? "dir-next" : "dir-prev");

    const faceFront = document.createElement("div");
    faceFront.className = "flip-face flip-face-front";
    faceFront.appendChild(createHalfClone(fromSpread, isNext ? "right" : "left"));

    const faceBack = document.createElement("div");
    faceBack.className = "flip-face flip-face-back";
    faceBack.appendChild(createHalfClone(targetSpread, isNext ? "left" : "right"));

    leaf.appendChild(faceFront);
    leaf.appendChild(faceBack);

    flipLayer.appendChild(baseLeft);
    flipLayer.appendChild(baseRight);
    flipLayer.appendChild(leaf);

    // Commit target underneath immediately so completion is seamless
    currentSpread = targetSpread;
    currentPage = targetSpread * 2;
    syncCurrentSpreadDom();
    updateUI();
    preloadNearby(currentSpread);

    // Trigger 3D turn on next animation frame
    let finished = false;
    const finishFlip = () => {
      if (finished) return;
      finished = true;
      flipLayer.className = "flip-layer";
      flipLayer.innerHTML = "";
      isFlipping = false;
    };

    leaf.addEventListener("transitionend", (e) => {
      if (e.propertyName === "transform") finishFlip();
    });

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        flipLayer.classList.add("is-turning");
        leaf.classList.add("is-turning");
      });
    });

    // Safety timeout in case transitionend doesn't fire
    setTimeout(finishFlip, FLIP_MS + 120);
  }

  function flip1P(targetPage) {
    if (isFlipping || targetPage === currentPage) return;
    if (targetPage < 0 || targetPage >= TOTAL_PAGES) return;

    isFlipping = true;
    const fromPage = currentPage;
    const isNext = targetPage > fromPage;

    const fromSpread = Math.floor(fromPage / 2);
    const fromSide = fromPage % 2 === 0 ? "left" : "right";
    const toSpread = Math.floor(targetPage / 2);
    const toSide = targetPage % 2 === 0 ? "left" : "right";

    flipLayer.innerHTML = "";
    flipLayer.className = "flip-layer is-active";

    // Static underneath full single page
    const fullBase = document.createElement("div");
    fullBase.className = "flip-full-base";
    fullBase.appendChild(createHalfClone(isNext ? toSpread : fromSpread, isNext ? toSide : fromSide));

    // Turning leaf
    const leaf = document.createElement("div");
    leaf.className = "flip-leaf mode-1p " + (isNext ? "dir-next" : "dir-prev");

    const faceFront = document.createElement("div");
    faceFront.className = "flip-face flip-face-front";
    faceFront.appendChild(createHalfClone(isNext ? fromSpread : toSpread, isNext ? fromSide : toSide));

    const faceBack = document.createElement("div");
    faceBack.className = "flip-face flip-face-back";
    faceBack.style.background = "#e9e6de";

    leaf.appendChild(faceFront);
    leaf.appendChild(faceBack);

    flipLayer.appendChild(fullBase);
    flipLayer.appendChild(leaf);

    currentPage = targetPage;
    currentSpread = toSpread;
    syncCurrentSpreadDom();
    updateUI();
    preloadNearby(currentSpread);

    let finished = false;
    const finishFlip = () => {
      if (finished) return;
      finished = true;
      flipLayer.className = "flip-layer";
      flipLayer.innerHTML = "";
      isFlipping = false;
    };

    leaf.addEventListener("transitionend", (e) => {
      if (e.propertyName === "transform") finishFlip();
    });

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        flipLayer.classList.add("is-turning");
        leaf.classList.add("is-turning");
      });
    });

    setTimeout(finishFlip, FLIP_MS + 120);
  }

  function goNext() {
    if (viewMode === "1p") {
      flip1P(currentPage + 1);
    } else {
      flip2P(currentSpread + 1);
    }
  }

  function goPrev() {
    if (viewMode === "1p") {
      flip1P(currentPage - 1);
    } else {
      flip2P(currentSpread - 1);
    }
  }

  /* --------------------------------------------------------------------------
     7. NAVIGATION DOTS & COUNTER UI
     -------------------------------------------------------------------------- */
  function buildDots() {
    if (!pageDots) return;
    pageDots.innerHTML = "";
    for (let i = 0; i < TOTAL_SPREADS; i++) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "dot-btn" + (i === currentSpread ? " is-active" : "");
      dot.setAttribute("aria-label", "Spread " + (i + 1));
      dot.addEventListener("click", () => {
        if (viewMode === "1p") {
          flip1P(i * 2);
        } else {
          flip2P(i);
        }
      });
      pageDots.appendChild(dot);
    }
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function updateUI() {
    const isAtStart = viewMode === "1p" ? currentPage === 0 : currentSpread === 0;
    const isAtEnd = viewMode === "1p" ? currentPage === TOTAL_PAGES - 1 : currentSpread === TOTAL_SPREADS - 1;

    if (btnPrev) btnPrev.disabled = isAtStart;
    if (btnNext) btnNext.disabled = isAtEnd;
    if (hitPrev) hitPrev.disabled = isAtStart;
    if (hitNext) hitNext.disabled = isAtEnd;
    if (cornerHint) cornerHint.classList.toggle("is-hidden", isAtEnd);

    if (pageCounter) {
      if (viewMode === "1p") {
        pageCounter.textContent = pad2(currentPage + 1) + " / " + pad2(TOTAL_PAGES);
      } else {
        const p1 = currentSpread * 2 + 1;
        const p2 = p1 + 1;
        pageCounter.textContent = pad2(p1) + "–" + pad2(p2) + " / " + pad2(TOTAL_PAGES);
      }
    }

    if (spreadChapter) {
      const sp = spreads[currentSpread];
      if (sp) {
        spreadChapter.textContent = sp.getAttribute("data-" + currentLang) || "";
      }
    }

    if (pageDots) {
      Array.from(pageDots.children).forEach((dot, idx) => {
        dot.classList.toggle("is-active", idx === currentSpread);
      });
    }
  }

  /* --------------------------------------------------------------------------
     8. INPUT HANDLERS (BUTTONS, KEYBOARD, TOUCH SWIPE)
     -------------------------------------------------------------------------- */
  if (btnPrev) btnPrev.addEventListener("click", goPrev);
  if (btnNext) btnNext.addEventListener("click", goNext);
  if (hitPrev) hitPrev.addEventListener("click", goPrev);
  if (hitNext) hitNext.addEventListener("click", goNext);

  document.addEventListener("keydown", (e) => {
    if (body.classList.contains("modal-open")) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === "ArrowRight" || e.key === "PageDown") {
      e.preventDefault();
      goNext();
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      goPrev();
    }
  });

  // Touch swipe detection on the book
  let touchStartX = 0;
  let touchStartY = 0;
  let touchBlocked = false;

  if (bookFrame) {
    bookFrame.addEventListener(
      "touchstart",
      (e) => {
        if (!e.touches || e.touches.length !== 1) {
          touchBlocked = true;
          return;
        }
        const target = e.target;
        if (target && target.closest && target.closest(".no-flip, input, textarea, button, a")) {
          touchBlocked = true;
          return;
        }
        touchBlocked = false;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );

    bookFrame.addEventListener(
      "touchend",
      (e) => {
        if (touchBlocked || !e.changedTouches || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          if (dx < 0) goNext();
          else goPrev();
        }
      },
      { passive: true }
    );
  }

  /* --------------------------------------------------------------------------
     9. FEEDBACK FORM SUBMISSION -> nene289.net@gmail.com
     -------------------------------------------------------------------------- */
  if (feedbackForm) {
    feedbackForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const message = (feedbackInput && feedbackInput.value || "").trim();
      const sender = (feedbackSender && feedbackSender.value || "").trim() || "Bạn đọc Zine";

      if (!message) {
        if (feedbackStatus) {
          feedbackStatus.className = "final-status is-err";
          feedbackStatus.textContent =
            currentLang === "en"
              ? "Please write a few words before sending!"
              : "Bạn nhắn đôi lời trước khi gửi nha!";
        }
        if (feedbackInput) feedbackInput.focus();
        return;
      }

      if (feedbackSubmit) feedbackSubmit.disabled = true;
      if (feedbackStatus) {
        feedbackStatus.className = "final-status";
        feedbackStatus.textContent =
          currentLang === "en" ? "Sending your note to Nè Ne..." : "Đang gửi lời nhắn đến Nè Ne...";
      }

      const payload = {
        _subject: "[Zine Răng Đen Môi Đỏ] Feedback từ " + sender,
        sender: sender,
        message: message,
        language: currentLang.toUpperCase(),
        _captcha: "false",
        _template: "table"
      };

      let sent = false;

      // 1. Primary: Direct FormSubmit AJAX (works on GitHub Pages & HTTPS tunnels)
      try {
        const res = await fetch("https://formsubmit.co/ajax/nene289.net@gmail.com", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json"
          },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data.success === "true" || data.success === true || res.status === 200) {
            sent = true;
          }
        }
      } catch (_) {
        // Fallback below
      }

      // 2. Fallback: Local proxy /api/feedback (if running via server.ps1)
      if (!sent) {
        try {
          const res2 = await fetch("/api/feedback", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json"
            },
            body: JSON.stringify(payload)
          });
          if (res2.ok) sent = true;
        } catch (_) {
          // Handled below
        }
      }

      if (feedbackSubmit) feedbackSubmit.disabled = false;

      if (sent) {
        if (feedbackInput) feedbackInput.value = "";
        if (feedbackSender) feedbackSender.value = "";
        if (feedbackStatus) {
          feedbackStatus.className = "final-status is-ok";
          feedbackStatus.textContent =
            currentLang === "en"
              ? "Thank you so much! Your note has been sent to Nè Ne."
              : "Cảm ơn bạn thật nhiều! Lời nhắn đã được gửi đến Nè Ne.";
        }
      } else {
        if (feedbackStatus) {
          feedbackStatus.className = "final-status is-err";
          feedbackStatus.textContent =
            currentLang === "en"
              ? "Could not send right now—please check your connection or DM @nene.neth!"
              : "Chưa gửi được lúc này, bạn thử kiểm tra mạng hoặc nhắn @nene.neth nha!";
        }
      }
    });
  }

  /* --------------------------------------------------------------------------
     10. INIT
     -------------------------------------------------------------------------- */
  buildDots();
  syncCurrentSpreadDom();
  updateUI();
  updateSpreadScale();
  preloadNearby(0);

  // Quietly warm-cache all remaining spreads after initial paint for zero-lag flipping
  setTimeout(() => {
    for (let i = 0; i < TOTAL_SPREADS; i++) {
      preloadNearby(i);
    }
  }, 450);
})();
