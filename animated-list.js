/* ============================================================
   AnimatedList — vanilla JS port of neet-roadmap's AnimatedList
   - items scale/fade in and out as they enter the viewport
   - hover/click selection state
   - optional scrollable container, gradients, scrollbar toggle
   - optional keyboard navigation and select event
   - auto-enhances the roadmap accordion list items
   ============================================================ */
(function () {
    'use strict';

    const instances = new WeakMap();
    const observedElements = new Set();
    let sharedObserver = null;

    function getObserver() {
        if (sharedObserver || typeof IntersectionObserver === 'undefined') {
            return sharedObserver;
        }

        sharedObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                const el = entry.target;
                if (entry.isIntersecting) {
                    el.classList.add('animated-in-view');
                } else {
                    el.classList.remove('animated-in-view');
                }
            });
        }, { threshold: 0.5 });

        return sharedObserver;
    }

    function markReady(container) {
        if (container) container.classList.add('animated-list-ready');
    }

    function observeItem(el, index) {
        if (!el || el.dataset.animatedObserved === 'true') return;

        el.dataset.animatedObserved = 'true';
        el.classList.add('animated-list-item');

        const delay = Math.min((Number(index) || 0) * 0.04, 0.32);
        el.style.setProperty('--animated-delay', `${delay.toFixed(2)}s`);
        el.dataset.animatedIndex = String(index);

        const observer = getObserver();
        if (observer) {
            observer.observe(el);
            observedElements.add(el);
        } else {
            el.classList.add('animated-in-view');
        }
    }

    function pruneObserved() {
        observedElements.forEach((el) => {
            if (!el.isConnected) {
                if (sharedObserver) sharedObserver.unobserve(el);
                observedElements.delete(el);
            }
        });
    }

    class AnimatedList {
        constructor(container, options = {}) {
            this.container = typeof container === 'string'
                ? document.querySelector(container)
                : container;
            if (!this.container) return;

            this.options = Object.assign({
                itemSelector: '.animated-list-item, .item',
                onItemSelect: null,
                showGradients: true,
                enableArrowNavigation: false,
                displayScrollbar: true,
                initialSelectedIndex: -1
            }, options);

            this.listEl = this.container.querySelector('.scroll-list') || this.container;
            this.items = Array.from(this.listEl.querySelectorAll(this.options.itemSelector));
            this.selectedIndex = this.options.initialSelectedIndex;
            this.keyboardNav = false;
            this.onKeyDown = null;

            instances.set(this.container, this);
            this.init();
        }

        init() {
            markReady(this.container);

            if (!this.options.displayScrollbar) {
                this.listEl.classList.add('no-scrollbar');
            }

            this.items.forEach((item, index) => {
                item.dataset.index = String(index);
                observeItem(item, index);

                item.addEventListener('mouseenter', () => {
                    this.setSelectedIndex(index);
                });

                item.addEventListener('click', () => {
                    this.setSelectedIndex(index);
                    this.notifySelect(index);
                });
            });

            if (this.selectedIndex >= 0) {
                this.applySelectedClass();
            }

            if (this.options.showGradients) {
                this.setupGradients();
                this.listEl.addEventListener('scroll', () => this.updateGradients(), { passive: true });
                this.updateGradients();
            }

            if (this.options.enableArrowNavigation) {
                this.setupKeyboardNav();
            }
        }

        setSelectedIndex(index) {
            if (!Number.isFinite(index)) return;
            const clamped = Math.max(0, Math.min(index, this.items.length - 1));
            if (this.selectedIndex === clamped) return;
            this.selectedIndex = clamped;
            this.applySelectedClass();
        }

        applySelectedClass() {
            this.items.forEach((item, index) => {
                item.classList.toggle('selected', index === this.selectedIndex);
            });
        }

        notifySelect(index) {
            const item = this.items[index];
            if (!item) return;

            if (typeof this.options.onItemSelect === 'function') {
                this.options.onItemSelect(item, index);
            }

            this.container.dispatchEvent(new CustomEvent('animatedlist:select', {
                bubbles: true,
                detail: {
                    item,
                    index,
                    text: item.textContent.trim()
                }
            }));
        }

        setupGradients() {
            this.topGradient = this.container.querySelector('.top-gradient');
            this.bottomGradient = this.container.querySelector('.bottom-gradient');

            if (!this.topGradient) {
                this.topGradient = document.createElement('div');
                this.topGradient.className = 'top-gradient';
                this.container.appendChild(this.topGradient);
            }

            if (!this.bottomGradient) {
                this.bottomGradient = document.createElement('div');
                this.bottomGradient.className = 'bottom-gradient';
                this.container.appendChild(this.bottomGradient);
            }
        }

        updateGradients() {
            if (!this.topGradient || !this.bottomGradient || !this.listEl) return;

            const scrollTop = this.listEl.scrollTop;
            const scrollHeight = this.listEl.scrollHeight;
            const clientHeight = this.listEl.clientHeight;

            const topOpacity = Math.min(scrollTop / 50, 1);
            const bottomDistance = scrollHeight - (scrollTop + clientHeight);
            const bottomOpacity = scrollHeight <= clientHeight
                ? 0
                : Math.min(Math.max(bottomDistance, 0) / 50, 1);

            this.topGradient.style.opacity = String(topOpacity);
            this.bottomGradient.style.opacity = String(bottomOpacity);
        }

        scrollSelectedIntoView() {
            const selectedItem = this.items[this.selectedIndex];
            if (!selectedItem || !this.listEl) return;

            const extraMargin = 50;
            const containerRect = this.listEl.getBoundingClientRect();
            const itemRect = selectedItem.getBoundingClientRect();

            if (itemRect.top < containerRect.top + extraMargin) {
                this.listEl.scrollTo({
                    top: this.listEl.scrollTop + (itemRect.top - containerRect.top) - extraMargin,
                    behavior: 'smooth'
                });
            } else if (itemRect.bottom > containerRect.bottom - extraMargin) {
                this.listEl.scrollTo({
                    top: this.listEl.scrollTop + (itemRect.bottom - containerRect.bottom) + extraMargin,
                    behavior: 'smooth'
                });
            }
        }

        setupKeyboardNav() {
            this.onKeyDown = (event) => {
                const target = event.target;
                const tagName = target && target.tagName ? target.tagName : '';
                if (
                    ['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName) ||
                    (target && target.isContentEditable)
                ) {
                    return;
                }

                if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey)) {
                    event.preventDefault();
                    this.keyboardNav = true;
                    this.setSelectedIndex(Math.min(this.selectedIndex + 1, this.items.length - 1));
                    this.scrollSelectedIntoView();
                } else if (event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey)) {
                    event.preventDefault();
                    this.keyboardNav = true;
                    this.setSelectedIndex(Math.max(this.selectedIndex - 1, 0));
                    this.scrollSelectedIntoView();
                } else if (event.key === 'Enter') {
                    if (this.selectedIndex >= 0 && this.selectedIndex < this.items.length) {
                        event.preventDefault();
                        this.notifySelect(this.selectedIndex);
                    }
                }
            };

            window.addEventListener('keydown', this.onKeyDown);
        }
    }

    function initAnimatedLists(root = document) {
        root.querySelectorAll('[data-animated-list]').forEach((container) => {
            if (instances.has(container)) return;

            const initialSelected = Number(container.dataset.initialSelectedIndex);
            new AnimatedList(container, {
                itemSelector: container.dataset.itemSelector || '.animated-list-item, .item',
                showGradients: container.dataset.showGradients !== 'false',
                enableArrowNavigation: container.dataset.enableArrowNavigation === 'true',
                displayScrollbar: container.dataset.displayScrollbar !== 'false',
                initialSelectedIndex: Number.isFinite(initialSelected) ? initialSelected : -1
            });
        });
    }

    /* ---------- Roadmap accordion integration ---------- */

    function setRoadmapSelected(container, item) {
        if (!item) return;

        if (item.classList.contains('sub-collapsible')) {
            const parent = item.parentElement;
            if (!parent) return;
            parent.querySelectorAll(':scope > .sub-collapsible.animated-selected').forEach((el) => {
                if (el !== item) el.classList.remove('animated-selected');
            });
        } else {
            container.querySelectorAll(':scope > .collapsible.animated-selected').forEach((el) => {
                if (el !== item) el.classList.remove('animated-selected');
            });
        }

        item.classList.add('animated-selected');
    }

    let roadmapEventsBound = false;

    function bindRoadmapEvents(container) {
        if (roadmapEventsBound || !container) return;
        roadmapEventsBound = true;

        container.addEventListener('click', (event) => {
            const item = event.target.closest('.collapsible, .sub-collapsible');
            if (item && container.contains(item)) {
                setRoadmapSelected(container, item);
            }
        });
    }

    function enhanceRoadmapLists() {
        const container = document.getElementById('roadmap-container');
        if (!container) return;

        markReady(container);
        bindRoadmapEvents(container);

        const items = container.querySelectorAll('.collapsible, .sub-collapsible');
        items.forEach((item) => {
            if (item.dataset.animatedEnhanced === 'true') return;
            item.dataset.animatedEnhanced = 'true';

            let index = 0;
            if (item.classList.contains('sub-collapsible')) {
                const parent = item.parentElement;
                if (parent) {
                    index = Array.from(parent.children)
                        .filter((child) => child.classList && child.classList.contains('sub-collapsible'))
                        .indexOf(item);
                }
            } else {
                index = Array.from(container.children)
                    .filter((child) => child.classList && child.classList.contains('collapsible'))
                    .indexOf(item);
            }

            observeItem(item, Math.max(index, 0));
        });
    }

    let roadmapObserver = null;

    function observeRoadmap() {
        const container = document.getElementById('roadmap-container');
        if (!container || roadmapObserver) return;

        roadmapObserver = new MutationObserver(() => {
            pruneObserved();
            enhanceRoadmapLists();
            initAnimatedLists(container);
        });

        roadmapObserver.observe(container, { childList: true, subtree: true });
    }

    function bootstrap() {
        observeRoadmap();
        enhanceRoadmapLists();
        initAnimatedLists();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrap);
    } else {
        bootstrap();
    }

    window.AnimatedList = AnimatedList;
    window.initAnimatedLists = initAnimatedLists;
    window.enhanceRoadmapLists = enhanceRoadmapLists;
})();
