/* ============================================================
   RubberSegment — dependency-free vanilla port
   Supports pointer taps, dragging/flicking, keyboard navigation,
   and the elastic stretch + squash thumb motion.
   ============================================================ */
(function () {
    'use strict';

    const EASE_OUT = (t) => 1 - Math.pow(1 - t, 4);
    const EASE_UI = (t) => 1 - Math.pow(1 - t, 3);
    const DILATE = 0.19;
    const HANDOFF = 0.105;
    const FLICK = 110;
    const MAX_VELOCITY = 2000;
    const DEADZONE = 4;
    const SLOP = 10;
    const RUBBER = 0.55;

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const rubber = (over, dim) => (over * dim * RUBBER) / (dim + RUBBER * Math.abs(over));
    const project = (v, glide) => {
        const d = 1 - 0.1 * Math.pow(0.05, glide / 100);
        return ((v / 1000) * d) / (1 - d);
    };
    const velocityOf = (hist, now) => {
        const recent = hist.filter(([t]) => now - t <= 100);
        if (recent.length < 2) return 0;
        const [t0, x0] = recent[0];
        const [t1, x1] = recent[recent.length - 1];
        return t1 - t0 >= 8 ? ((x1 - x0) / (t1 - t0)) * 1000 : 0;
    };
    const nearestSlot = (slots, x) => {
        let best = 0;
        for (let i = 1; i < slots.length; i++) {
            if (Math.abs((slots[i].l + slots[i].r) / 2 - x) < Math.abs((slots[best].l + slots[best].r) / 2 - x)) best = i;
        }
        return best;
    };

    class RubberSegment {
        constructor(track, options = {}) {
            if (!track) return;

            this.track = track;
            this.options = Object.assign({
                value: undefined,
                defaultValue: undefined,
                onChange: null,
                stretch: 100,
                squash: 3,
                speed: 1,
                glide: 75,
                draggable: true,
                disabled: false,
                radius: 13,
                inset: 4,
                equalSlots: true
            }, options);

            this.items = Array.from(this.track.children).filter((el) =>
                el.classList && el.classList.contains('rubber-segment__item')
            );
            if (!this.items.length) return;

            this.thumb = this.track.querySelector(':scope > .rubber-segment__thumb');
            if (!this.thumb) {
                this.thumb = document.createElement('span');
                this.thumb.className = 'rubber-segment__thumb';
                this.thumb.setAttribute('aria-hidden', 'true');
                this.items.forEach((item) => {
                    const copy = document.createElement('span');
                    copy.className = 'rubber-segment__item rubber-segment__copy';
                    copy.textContent = item.textContent.trim();
                    this.thumb.appendChild(copy);
                });
                this.track.appendChild(this.thumb);
            }

            this.values = this.items.map((item, i) =>
                item.dataset.value || item.id || item.textContent.trim().toLowerCase() || String(i)
            );
            this.inset = Number(this.options.inset) || 0;
            this.radius = Math.max(0, Number(this.options.radius) - this.inset);
            this.reduceMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

            if (this.options.equalSlots) this.track.setAttribute('data-equal', '');
            if (this.options.draggable && !this.options.disabled) this.track.setAttribute('data-draggable', '');
            if (this.options.disabled) this.track.setAttribute('aria-disabled', 'true');

            this.slots = [];
            this.box = null;
            this.innerW = 0;
            this.edgeL = 0;
            this.edgeR = 0;
            this.gen = 0;
            this.handoffTimer = 0;
            this.drag = null;
            this.animations = { l: null, r: null };

            const initialValue = this.options.value !== undefined ? this.options.value : this.options.defaultValue;
            let initialIndex = initialValue !== undefined
                ? this.values.indexOf(initialValue)
                : this.items.findIndex((item) => item.getAttribute('aria-checked') === 'true');
            if (initialIndex < 0) initialIndex = 0;
            this.committed = initialIndex;

            this.applyState();
            this.bind();
            this.measure();

            if (typeof ResizeObserver !== 'undefined') {
                this.resizeObserver = new ResizeObserver(() => this.measure());
                this.resizeObserver.observe(this.track);
            } else {
                this.onResize = () => this.measure();
                window.addEventListener('resize', this.onResize);
            }
            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(() => this.measure());
            }
        }

        applyState() {
            this.items.forEach((item, i) => {
                const active = i === this.committed;
                item.setAttribute('aria-checked', String(active));
                item.tabIndex = active ? 0 : -1;
                item.classList.toggle('active', active);
                if (active) item.setAttribute('aria-current', 'page');
                else item.removeAttribute('aria-current');
            });
        }

        applyClip() {
            if (!this.thumb) return;
            const right = Math.max(0, this.innerW - this.edgeR);
            const left = Math.max(0, this.edgeL);
            this.thumb.style.clipPath = `inset(0 ${right}px 0 ${left}px round ${this.radius}px)`;
        }

        measure() {
            if (!this.track || !this.items.length) return;
            const rect = this.track.getBoundingClientRect();
            if (!rect.width) return;
            this.box = rect;
            this.slots = this.items.map((item) => {
                const r = item.getBoundingClientRect();
                return {
                    l: r.left - rect.left - this.inset,
                    r: r.right - rect.left - this.inset
                };
            });
            this.innerW = rect.width - this.inset * 2;
            this.jumpTo(this.committed);
        }

        stopEdges() {
            clearTimeout(this.handoffTimer);
            this.handoffTimer = 0;
            ['l', 'r'].forEach((side) => {
                const anim = this.animations[side];
                if (!anim) return;
                if (anim.raf) cancelAnimationFrame(anim.raf);
                if (anim.timer) clearTimeout(anim.timer);
                if (anim.resolve) anim.resolve();
                this.animations[side] = null;
            });
        }

        setEdge(side, value) {
            if (side === 'l') this.edgeL = value;
            else this.edgeR = value;
            this.applyClip();
        }

        animateEdge(side, to, { duration = 0.3, ease = EASE_UI, delay = 0, gen = null } = {}) {
            if (!this.box) return Promise.resolve();
            const current = this.animations[side];
            if (current) {
                if (current.raf) cancelAnimationFrame(current.raf);
                if (current.timer) clearTimeout(current.timer);
                if (current.resolve) current.resolve();
            }

            const from = side === 'l' ? this.edgeL : this.edgeR;
            if (this.reduceMotion || duration <= 0) {
                this.setEdge(side, to);
                return Promise.resolve();
            }

            return new Promise((resolve) => {
                const anim = { raf: 0, timer: 0, resolve };
                this.animations[side] = anim;
                const startAt = performance.now() + delay * 1000;
                const total = Math.max(duration * 1000, 1);

                const step = (now) => {
                    if (gen !== null && gen !== this.gen) {
                        resolve();
                        return;
                    }
                    const elapsed = now - startAt;
                    if (elapsed < 0) {
                        anim.raf = requestAnimationFrame(step);
                        return;
                    }
                    const progress = Math.min(1, elapsed / total);
                    this.setEdge(side, from + (to - from) * ease(progress));
                    if (progress < 1) {
                        anim.raf = requestAnimationFrame(step);
                    } else {
                        if (this.animations[side] === anim) this.animations[side] = null;
                        resolve();
                    }
                };
                anim.raf = requestAnimationFrame(step);
            });
        }

        jumpTo(index) {
            const slot = this.slots[index];
            if (!slot) return;
            this.stopEdges();
            this.edgeL = slot.l;
            this.edgeR = slot.r;
            this.applyClip();
        }

        commit(index) {
            if (index === this.committed) return false;
            this.committed = index;
            this.applyState();
            if (typeof this.options.onChange === 'function') {
                this.options.onChange(this.values[index], index);
            }
            return true;
        }

        t(seconds) {
            return seconds / (this.options.speed || 1);
        }

        land(to, velocity, flick, withSquash) {
            const slot = this.slots[to];
            if (!slot) return;
            this.stopEdges();
            const gen = ++this.gen;
            const currentMid = (this.edgeL + this.edgeR) / 2;
            const dir = Math.sign((slot.l + slot.r) / 2 - currentMid) || 1;
            const movingRight = dir > 0;
            const leadSide = movingRight ? 'r' : 'l';
            const leadTarget = movingRight ? slot.r : slot.l;
            const trailSide = movingRight ? 'l' : 'r';
            const trailTarget = movingRight ? slot.l : slot.r;
            const squash = Number(this.options.squash) || 0;

            const leadDuration = this.t(flick ? 0.4 : 0.3);
            const trailDuration = this.t(0.3);

            this.animateEdge(leadSide, leadTarget, {
                duration: leadDuration,
                ease: EASE_UI,
                gen
            });

            if (!withSquash || squash <= 0) {
                this.animateEdge(trailSide, trailTarget, {
                    duration: trailDuration,
                    ease: EASE_UI,
                    gen
                });
                return;
            }

            this.animateEdge(trailSide, trailTarget + dir * squash, {
                duration: trailDuration,
                ease: EASE_UI,
                gen
            }).then(() => {
                if (gen !== this.gen) return;
                this.animateEdge(trailSide, trailTarget, {
                    duration: this.t(0.16),
                    ease: EASE_UI,
                    gen
                });
            });
        }

        travel(from, to) {
            const a = this.slots[from];
            const b = this.slots[to];
            if (!a || !b) return;
            this.stopEdges();
            const gen = ++this.gen;
            if (this.reduceMotion) {
                this.edgeL = b.l;
                this.edgeR = b.r;
                this.applyClip();
                return;
            }
            const u = (Number(this.options.stretch) || 0) / (100 * Math.sqrt(Math.abs(to - from) || 1));
            const duration = this.t(DILATE);
            const edgeLTarget = b.l + (Math.min(a.l, b.l) - b.l) * u;
            const edgeRTarget = b.r + (Math.max(a.r, b.r) - b.r) * u;
            this.animateEdge('l', edgeLTarget, { duration, ease: EASE_OUT, gen });
            this.animateEdge('r', edgeRTarget, { duration, ease: EASE_OUT, gen });
            this.handoffTimer = setTimeout(() => {
                if (gen !== this.gen) return;
                this.land(to, null, false, true);
            }, this.t(HANDOFF) * 1000);
        }

        setValue(value, { silent = false } = {}) {
            const index = this.values.indexOf(value);
            if (index < 0 || index === this.committed) return;
            if (silent) {
                this.committed = index;
                this.applyState();
                this.jumpTo(index);
            } else {
                const from = this.committed;
                this.commit(index);
                this.travel(from, index);
            }
        }

        /* ---------- Pointer events ---------- */

        localX(event) {
            const rect = this.box || this.track.getBoundingClientRect();
            return event.clientX - rect.left - this.inset;
        }

        handlePointerDown(event, index) {
            if (this.options.disabled || this.drag || event.button !== 0) return;
            this.box = this.track.getBoundingClientRect();
            const item = this.items[index];
            try {
                item.setPointerCapture(event.pointerId);
            } catch (error) {
                /* ignore synthetic events without an active pointer */
            }
            const x = this.localX(event);
            const onThumb = this.options.draggable && x >= this.edgeL && x <= this.edgeR;
            this.drag = {
                id: event.pointerId,
                x0: x,
                slot: index,
                onThumb,
                live: false,
                offset: 0,
                w: 0,
                hist: [[event.timeStamp, x]]
            };
            if (onThumb) {
                clearTimeout(this.handoffTimer);
                this.handoffTimer = 0;
                this.stopEdges();
                this.gen += 1;
            } else if (!this.reduceMotion) {
                item.dataset.pressed = '';
            }
        }

        handlePointerMove(event) {
            const d = this.drag;
            if (!d || event.pointerId !== d.id || !d.onThumb) return;
            const x = this.localX(event);
            d.hist.push([event.timeStamp, x]);
            if (d.hist.length > 8) d.hist.shift();
            if (!d.live) {
                if (Math.abs(x - d.x0) < DEADZONE) return;
                d.live = true;
                d.offset = d.x0 - this.edgeL;
                d.w = this.edgeR - this.edgeL;
                this.track.dataset.held = '';
            }
            const width = this.innerW;
            const l = x - d.offset;
            const maxL = width - d.w;
            if (this.reduceMotion) {
                const c = clamp(l, 0, maxL);
                this.edgeL = c;
                this.edgeR = c + d.w;
            } else if (l < 0) {
                this.edgeL = 0;
                this.edgeR = d.w - rubber(-l, d.w);
            } else if (l > maxL) {
                this.edgeR = width;
                this.edgeL = maxL + rubber(l - maxL, d.w);
            } else {
                this.edgeL = l;
                this.edgeR = l + d.w;
            }
            this.applyClip();
        }

        releaseDrag() {
            const d = this.drag;
            this.drag = null;
            delete this.track.dataset.held;
            if (d) {
                const item = this.items[d.slot];
                if (item) delete item.dataset.pressed;
            }
            return d;
        }

        handlePointerUp(event) {
            const d = this.drag;
            if (!d || event.pointerId !== d.id) return;
            this.releaseDrag();
            const x = this.localX(event);
            if (!d.live) {
                if (Math.abs(x - d.x0) <= SLOP && d.slot !== this.committed) {
                    const from = this.committed;
                    this.commit(d.slot);
                    this.travel(from, d.slot);
                } else if (d.onThumb) {
                    if (this.reduceMotion) this.jumpTo(this.committed);
                    else this.land(this.committed, null, false, false);
                }
                return;
            }
            const v = velocityOf(d.hist, event.timeStamp);
            const flick = Math.abs(v) > FLICK;
            let to = nearestSlot(this.slots, (this.edgeL + this.edgeR) / 2 + project(v, Number(this.options.glide) || 0));
            if (flick && to === this.committed) {
                to = clamp(to + Math.sign(v), 0, this.items.length - 1);
            }
            this.commit(to);
            if (this.reduceMotion) this.jumpTo(to);
            else this.land(to, v, flick, flick);
        }

        handlePointerCancel(event) {
            const d = this.drag;
            if (!d || event.pointerId !== d.id) return;
            this.releaseDrag();
            if (!d.onThumb) return;
            if (this.reduceMotion) this.jumpTo(this.committed);
            else this.land(this.committed, null, false, false);
        }

        /* ---------- Keyboard ---------- */

        handleKeyDown(event, index) {
            if (this.options.disabled) return;
            const last = this.items.length - 1;
            let next = null;
            const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
            if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                next = clamp(index + (rtl && event.key === 'ArrowRight' ? -1 : 1), 0, last);
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                next = clamp(index + (rtl && event.key === 'ArrowLeft' ? 1 : -1), 0, last);
            } else if (event.key === 'Home') {
                next = 0;
            } else if (event.key === 'End') {
                next = last;
            }
            if (next === null) return;
            event.preventDefault();
            if (next === index) return;
            const from = this.committed;
            this.commit(next);
            this.travel(from, next);
            this.items[next].focus({ preventScroll: true });
        }

        bind() {
            this.items.forEach((item, index) => {
                item.addEventListener('pointerdown', (event) => this.handlePointerDown(event, index));
                item.addEventListener('keydown', (event) => this.handleKeyDown(event, index));
                item.addEventListener('click', (event) => {
                    event.preventDefault();
                    if (event.detail === 0 && index !== this.committed) {
                        const from = this.committed;
                        this.commit(index);
                        this.travel(from, index);
                    }
                });
            });
            this.track.addEventListener('pointermove', (event) => this.handlePointerMove(event));
            this.track.addEventListener('pointerup', (event) => this.handlePointerUp(event));
            this.track.addEventListener('pointercancel', (event) => this.handlePointerCancel(event));
            this.track.addEventListener('lostpointercapture', (event) => this.handlePointerCancel(event));
        }
    }

    window.RubberSegment = RubberSegment;
})();
