/**
 * 펀드 상품 상세 - 모바일 스크롤 비주얼 인터랙션 모듈
 * - 차트 영역(#sectionYield, #sectionPortfolio)은 별도 차트 구현 예정이므로 제외
 * - 방어적 프로그래밍(Optional Chaining, Nullish Coalescing, try-catch, 유효성 검증) 적용
 * - 언마운트(pagehide) 시 옵저버·타이머·이벤트 리스너 전수 해제로 메모리 누수 방지
 */
(function initFundScrollVisuals() {
  "use strict";

  const activeObservers = new Set();
  const activeRafIds = new Set();
  const activeTimeoutIds = new Set();
  const cleanupCallbacks = [];

  /**
   * 숫자 데이터 유효성 검증 후 파싱
   * @param {string | undefined | null} rawValue
   * @returns {number | null}
   */
  function parseValidNumber(rawValue) {
    if (typeof rawValue !== "string" || rawValue.trim() === "") {
      return null;
    }
    const parsed = Number.parseFloat(rawValue);
    return Number.isFinite(parsed) ? parsed : null;
  }

  /**
   * easeOutCubic 이징 함수
   * @param {number} progress 0 ~ 1
   * @returns {number}
   */
  function easeOutCubic(progress) {
    const clamped = Math.min(1, Math.max(0, progress));
    return 1 - Math.pow(1 - clamped, 3);
  }

  /**
   * [스크롤 인터랙션 2-B & 4] 수익률 숫자 롤링 카운트업 실행
   * @param {HTMLElement} targetEl
   * @param {boolean} allowMotion
   */
  function runCountUp(targetEl, allowMotion) {
    if (!(targetEl instanceof HTMLElement)) {
      return;
    }
    if (targetEl.dataset?.counted === "true") {
      return;
    }
    targetEl.dataset.counted = "true";

    const endValue = parseValidNumber(targetEl.dataset?.countTo ?? null);
    if (endValue === null) {
      return;
    }

    const prefix = targetEl.dataset?.countPrefix ?? "";
    const suffix = targetEl.dataset?.countSuffix ?? "%";
    const finalFormatted = `${prefix}${endValue.toFixed(2)}${suffix}`;

    if (!allowMotion) {
      targetEl.textContent = finalFormatted;
      return;
    }

    const durationMs = 850;
    const startTime = performance.now();
    let currentRafId = 0;

    function step(now) {
      activeRafIds.delete(currentRafId);
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const currentValue = endValue * easeOutCubic(progress);

      if (progress < 1) {
        const displayNum = Object.is(currentValue, -0) ? 0 : currentValue;
        targetEl.textContent = `${prefix}${displayNum.toFixed(2)}${suffix}`;
        currentRafId = window.requestAnimationFrame(step);
        activeRafIds.add(currentRafId);
      } else {
        targetEl.textContent = finalFormatted;
      }
    }

    currentRafId = window.requestAnimationFrame(step);
    activeRafIds.add(currentRafId);
  }

  /**
   * [스크롤 인터랙션 2-D] 메인 상품 표기 텍스트 포커스 리빌 & 블루 광택(Shimmer) 스위프 재생
   * @param {boolean} allowMotion
   */
  function triggerHeroTitleShimmer() {
    const titleText = document.getElementById("fundTitleText");
    if (!titleText) {
      return;
    }
    titleText.classList.remove("is-shimmering");
    // 리플로우 강제 후 광택 애니메이션 재실행
    void titleText.offsetWidth;
    titleText.classList.add("is-shimmering");
  }

  function setupHeroTitleEntrance(allowMotion) {
    const heroHeader = document.getElementById("heroHeader");
    if (!heroHeader) {
      return;
    }

    if (!allowMotion) {
      heroHeader.classList.add("is-hero-entered");
      return;
    }

    const enterRafId = window.requestAnimationFrame(() => {
      activeRafIds.delete(enterRafId);
      heroHeader.classList.add("is-hero-entered");
      triggerHeroTitleShimmer();
    });
    activeRafIds.add(enterRafId);
  }

  /**
   * [스크롤 인터랙션 2-C] 총 규모·클래스 규모 숫자 슬롯 오도미터(Odometer) 휠 구성 및 실행
   * - 각 자릿수(0~9)가 수직 릴을 타고 회전하며 목표 숫자에 안착
   * - 스크린리더용 .sr-only 원문 보존
   * @param {boolean} allowMotion
   */
  function setupOdometerNumbers(allowMotion) {
    const odometerNodes = document.querySelectorAll("[data-odometer]");
    if (odometerNodes.length === 0) {
      return;
    }

    odometerNodes.forEach((node) => {
      if (!(node instanceof HTMLElement) || node.dataset?.odometerReady === "true") {
        return;
      }
      const rawTarget = (node.dataset?.odometer ?? "").trim();
      const suffix = node.dataset?.odometerSuffix ?? "";
      if (!rawTarget) {
        return;
      }
      node.dataset.odometerReady = "true";

      const fullLabel = `${rawTarget}${suffix}`;
      if (!allowMotion) {
        node.textContent = fullLabel;
        return;
      }

      const srSpan = document.createElement("span");
      srSpan.className = "sr-only";
      srSpan.textContent = fullLabel;

      const odometerWrap = document.createElement("span");
      odometerWrap.className = "odometer";
      odometerWrap.setAttribute("aria-hidden", "true");

      let digitOrder = 0;
      for (const ch of Array.from(rawTarget)) {
        if (!/^\d$/.test(ch)) {
          const sepSpan = document.createElement("span");
          sepSpan.className = "odometer__sep";
          sepSpan.textContent = ch;
          odometerWrap.appendChild(sepSpan);
          continue;
        }

        const targetDigit = Number.parseInt(ch, 10);
        const windowSpan = document.createElement("span");
        windowSpan.className = "odometer__window";

        const trackSpan = document.createElement("span");
        trackSpan.className = "odometer__track";
        trackSpan.style.setProperty("--digit-idx", String(digitOrder));

        // 0번 인덱스('0')에서 출발해 10번 인덱스(목표 숫자)에 정확히 멈추는 11칸 슬롯 생성
        for (let step = 0; step <= 10; step += 1) {
          const cellSpan = document.createElement("span");
          cellSpan.className = "odometer__cell";
          if (step === 0) {
            cellSpan.textContent = "0";
          } else if (step === 10) {
            cellSpan.textContent = String(targetDigit);
          } else {
            cellSpan.textContent = String((targetDigit + step) % 10);
          }
          trackSpan.appendChild(cellSpan);
        }

        windowSpan.appendChild(trackSpan);
        odometerWrap.appendChild(windowSpan);
        digitOrder += 1;
      }

      if (suffix) {
        const suffixSpan = document.createElement("span");
        suffixSpan.className = "odometer__suffix";
        suffixSpan.textContent = suffix;
        odometerWrap.appendChild(suffixSpan);
      }

      node.textContent = "";
      node.appendChild(srSpan);
      node.appendChild(odometerWrap);
    });

    if (!allowMotion) {
      return;
    }

    const odometerObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }
          const target = entry.target;
          if (target instanceof HTMLElement) {
            const rollRafId = window.requestAnimationFrame(() => {
              activeRafIds.delete(rollRafId);
              target.classList.add("is-rolling");
            });
            activeRafIds.add(rollRafId);
          }
          observer.unobserve(target);
        });
      },
      { threshold: 0.4 }
    );

    odometerNodes.forEach((el) => odometerObserver.observe(el));
    activeObservers.add(odometerObserver);
  }

  /**
   * [스크롤 인터랙션 1] 상단 글래스 헤더 전환 & 히어로 타이틀 통과 시 축약 상품명 노출
   */
  function setupHeaderVisuals() {
    const appHeader = document.getElementById("appHeader");
    const fundTitle = document.getElementById("fundTitle");
    if (!appHeader) {
      return;
    }

    // 스크롤 최상단 감시용 1px 센티넬 생성 (scroll 이벤트 폴링 대신 IntersectionObserver 활용)
    const topSentinel = document.createElement("div");
    topSentinel.setAttribute("aria-hidden", "true");
    topSentinel.style.cssText =
      "position:absolute;top:0;left:0;width:1px;height:12px;pointer-events:none;";
    document.body?.prepend(topSentinel);

    const headerScrollObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          appHeader.classList.toggle("app-header--scrolled", !entry.isIntersecting);
        }
      },
      { threshold: 0 }
    );
    headerScrollObserver.observe(topSentinel);
    activeObservers.add(headerScrollObserver);
    cleanupCallbacks.push(() => topSentinel.remove());

    // [스크롤 인터랙션 1-A] 히어로 메인 상품명이 상단 헤더 뒤로 사라질 때 축약 타이틀 슬라이드업
    if (fundTitle) {
      let wasPassedAbove = false;
      const compactTitleObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const passedAbove =
              !entry.isIntersecting && (entry.boundingClientRect?.top ?? 0) < 103;
            appHeader.classList.toggle("app-header--compact", passedAbove);

            // 다시 최상단 히어로 영역으로 복귀할 때 메인 상품명 블루 광택 스위프 재연출
            if (wasPassedAbove && !passedAbove && entry.isIntersecting) {
              triggerHeroTitleShimmer();
            }
            wasPassedAbove = passedAbove;
          }
        },
        {
          rootMargin: "-103px 0px 0px 0px",
          threshold: 0,
        }
      );
      compactTitleObserver.observe(fundTitle);
      activeObservers.add(compactTitleObserver);
    }
  }

  /**
   * [스크롤 인터랙션 3-B] 강조 문구(추천해요·특징이 있어요·운용해요) 글자 단위 순차 컬러 전환 세팅
   * - 스크린리더가 음절 단위로 끊어 읽지 않도록 .sr-only 원문 유지 + 글자 래퍼는 aria-hidden 처리
   * @param {boolean} allowMotion
   */
  function setupSequentialCharHighlight(allowMotion) {
    if (!allowMotion) {
      return;
    }

    const highlightNodes = document.querySelectorAll(".point-item__highlight");
    if (highlightNodes.length === 0) {
      return;
    }

    const segmenter =
      typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter("ko", { granularity: "grapheme" })
        : null;

    highlightNodes.forEach((node) => {
      if (!(node instanceof HTMLElement) || node.dataset?.charSplit === "true") {
        return;
      }
      const rawText = (node.textContent ?? "").trim();
      if (!rawText) {
        return;
      }
      node.dataset.charSplit = "true";

      const graphemes = segmenter
        ? Array.from(segmenter.segment(rawText), (item) => item.segment)
        : Array.from(rawText);

      const srSpan = document.createElement("span");
      srSpan.className = "sr-only";
      srSpan.textContent = rawText;

      const visualWrap = document.createElement("span");
      visualWrap.className = "point-item__chars";
      visualWrap.setAttribute("aria-hidden", "true");

      let charIndex = 0;
      for (const ch of graphemes) {
        if (/\s/.test(ch)) {
          visualWrap.appendChild(document.createTextNode(ch));
          continue;
        }
        const charSpan = document.createElement("span");
        charSpan.className = "point-item__char";
        charSpan.style.setProperty("--char-idx", String(charIndex));
        charSpan.textContent = ch;
        visualWrap.appendChild(charSpan);
        charIndex += 1;
      }

      node.textContent = "";
      node.appendChild(srSpan);
      node.appendChild(visualWrap);
    });
  }

  /**
   * [스크롤 인터랙션 3, 4, 5, 6, 7-A] 뷰포트 진입 시 리빌 애니메이션 및 카운트업 트리거
   * @param {boolean} allowMotion
   */
  function setupInViewReveals(allowMotion) {
    const revealTargets = document.querySelectorAll("[data-scroll-reveal]");
    const standaloneCountTargets = document.querySelectorAll(
      ".hero-section [data-count-to]"
    );

    if (!allowMotion) {
      revealTargets.forEach((el) => el.classList.add("is-revealed"));
      document
        .querySelectorAll("[data-count-to]")
        .forEach((el) => runCountUp(el, false));
      return;
    }

    // 히어로 영역 내 수익률 요약 카운트업 감시
    if (standaloneCountTargets.length > 0) {
      const heroCountObserver = new IntersectionObserver(
        (entries, observer) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) {
              return;
            }
            if (entry.target instanceof HTMLElement) {
              runCountUp(entry.target, true);
            }
            observer.unobserve(entry.target);
          });
        },
        { threshold: 0.4 }
      );

      standaloneCountTargets.forEach((el) => heroCountObserver.observe(el));
      activeObservers.add(heroCountObserver);
    }

    // 각 섹션 및 카드 뷰포트 진입 리빌 감시
    if (revealTargets.length > 0) {
      const revealObserver = new IntersectionObserver(
        (entries, observer) => {
          let cardBatchIndex = 0;

          entries.forEach((entry) => {
            if (!entry.isIntersecting) {
              return;
            }
            const target = entry.target;
            if (!(target instanceof HTMLElement)) {
              return;
            }

            const revealType = target.dataset?.scrollReveal ?? "";

            // [스크롤 인터랙션 6] 한 프레임에 여러 카드가 동시에 진입하면 계단식 딜레이 자동 부여
            if (revealType === "card") {
              const delayMs = cardBatchIndex * 55;
              cardBatchIndex += 1;
              if (delayMs > 0) {
                target.style.transitionDelay = `${delayMs}ms`;
                const timerId = window.setTimeout(() => {
                  activeTimeoutIds.delete(timerId);
                  target.style.transitionDelay = "";
                }, delayMs + 650);
                activeTimeoutIds.add(timerId);
              }
            }

            target.classList.add("is-revealed");

            // [스크롤 인터랙션 4] 누적 수익 섹션 진입 시 내부 퍼센트 셀 카운트업 동시 실행
            const innerCounters = target.querySelectorAll("[data-count-to]");
            innerCounters.forEach((counterEl) => {
              if (counterEl instanceof HTMLElement) {
                runCountUp(counterEl, true);
              }
            });

            observer.unobserve(target);
          });
        },
        {
          rootMargin: "0px 0px -6% 0px",
          threshold: 0.08,
        }
      );

      revealTargets.forEach((el) => revealObserver.observe(el));
      activeObservers.add(revealObserver);
    }
  }

  /**
   * [스크롤 인터랙션 7-B] 최하단 도달 시 하단 고정 CTA의 플로팅 그림자 자연스럽게 완화
   */
  function setupFooterFloatingShadow() {
    const appFooter = document.getElementById("appFooter");
    const bottomSupport = document.getElementById("bottomSupportSection");
    if (!appFooter || !bottomSupport) {
      return;
    }

    const bottomEndSentinel = document.createElement("div");
    bottomEndSentinel.setAttribute("aria-hidden", "true");
    bottomEndSentinel.style.cssText = "width:1px;height:1px;pointer-events:none;";
    bottomSupport.appendChild(bottomEndSentinel);

    const footerShadowObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          appFooter.classList.toggle("app-footer--floating", !entry.isIntersecting);
        }
      },
      { threshold: 0.1 }
    );

    footerShadowObserver.observe(bottomEndSentinel);
    activeObservers.add(footerShadowObserver);
    cleanupCallbacks.push(() => bottomEndSentinel.remove());
  }

  /**
   * [스크롤 인터랙션 폴백] CSS Scroll-Driven Animation 미지원 브라우저용 경량 rAF 스크롤 연동
   * @param {boolean} allowMotion
   */
  function setupScrollTimelineFallback(allowMotion) {
    if (!allowMotion) {
      return;
    }

    const supportsScrollTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("(animation-timeline: scroll()) and (animation-range: 0% 100%)");

    const supportsViewTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("(animation-timeline: view()) and (animation-range: entry)");

    if (supportsScrollTimeline && supportsViewTimeline) {
      return;
    }

    const progressBar = document.getElementById("scrollProgressBar");
    const heroHeader = document.getElementById("heroHeader");
    const heroCards = document.getElementById("heroCards");
    const parallaxIllusts = Array.from(
      document.querySelectorAll("[data-parallax-illust]")
    );

    let scrollRafId = 0;

    function updateOnScroll() {
      scrollRafId = 0;
      const scrollY = window.scrollY ?? 0;
      const viewportHeight = window.innerHeight || 1;
      const docHeight = Math.max(
        document.documentElement?.scrollHeight ?? 0,
        viewportHeight
      );
      const maxScroll = Math.max(1, docHeight - viewportHeight);

      if (!supportsScrollTimeline) {
        const progressRatio = Math.min(1, Math.max(0, scrollY / maxScroll));
        progressBar?.style.setProperty("--scroll-progress", progressRatio.toFixed(4));

        if (heroHeader) {
          const heroRatio = Math.min(1, Math.max(0, scrollY / 240));
          const scale = 1 - 0.08 * heroRatio;
          const translateY = 22 * heroRatio;
          const opacity = 1 - 0.82 * heroRatio;
          heroHeader.style.opacity = opacity.toFixed(3);
          heroHeader.style.transform = `translate3d(0, ${translateY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        }

        if (heroCards) {
          const cardRatio = Math.min(1, Math.max(0, scrollY / 280));
          heroCards.style.transform = `translate3d(0, ${(-12 * cardRatio).toFixed(1)}px, 0)`;
        }
      }

      if (!supportsViewTimeline && parallaxIllusts.length > 0) {
        for (const illustEl of parallaxIllusts) {
          if (!(illustEl instanceof HTMLElement)) {
            continue;
          }
          const rect = illustEl.getBoundingClientRect();
          if (rect.bottom < 0 || rect.top > viewportHeight) {
            continue;
          }
          const ratio = (viewportHeight - rect.top) / (viewportHeight + rect.height);
          const offsetY = 16 - 32 * Math.min(1, Math.max(0, ratio));
          illustEl.style.transform = `translate3d(0, ${offsetY.toFixed(1)}px, 0)`;
        }
      }
    }

    function onScrollTick() {
      if (scrollRafId !== 0) {
        return;
      }
      scrollRafId = window.requestAnimationFrame(updateOnScroll);
      activeRafIds.add(scrollRafId);
    }

    window.addEventListener("scroll", onScrollTick, { passive: true });
    window.addEventListener("resize", onScrollTick, { passive: true });
    updateOnScroll();

    cleanupCallbacks.push(() => {
      window.removeEventListener("scroll", onScrollTick);
      window.removeEventListener("resize", onScrollTick);
    });
  }

  /**
   * 모든 옵저버, 타이머, rAF, 이벤트 리스너 일괄 해제 (메모리 누수 방지)
   */
  function disposeAllResources() {
    activeObservers.forEach((observer) => observer?.disconnect?.());
    activeObservers.clear();

    activeRafIds.forEach((rafId) => window.cancelAnimationFrame(rafId));
    activeRafIds.clear();

    activeTimeoutIds.forEach((timerId) => window.clearTimeout(timerId));
    activeTimeoutIds.clear();

    while (cleanupCallbacks.length > 0) {
      const fn = cleanupCallbacks.pop();
      try {
        fn?.();
      } catch {
        // 개별 클린업 예외가 전체 해제를 중단하지 않도록 보호
      }
    }
  }

  // 초기화 실행 (방어 코드)
  try {
    const motionMedia = window.matchMedia?.(
      "(prefers-reduced-motion: no-preference)"
    );
    const allowMotion = motionMedia?.matches ?? true;

    if (allowMotion) {
      document.documentElement?.classList.add("js-scroll-ready");
    }

    setupHeaderVisuals();
    setupHeroTitleEntrance(allowMotion);
    setupOdometerNumbers(allowMotion);
    setupSequentialCharHighlight(allowMotion);
    setupInViewReveals(allowMotion);
    setupFooterFloatingShadow();
    setupScrollTimelineFallback(allowMotion);

    window.addEventListener("pagehide", disposeAllResources, { once: true });
  } catch (error) {
    // 예외 발생 시에도 모든 콘텐츠가 가려지지 않도록 복구
    document.documentElement?.classList.remove("js-scroll-ready");
    console.error("스크롤 비주얼 인터랙션 초기화 중 예외가 발생했습니다:", error);
  }
})();
