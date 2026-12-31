import { EventMouse, EventTouch, Node, UITransform, Vec3 } from 'cc';
import type { Point } from '../Gameplay/DefenseGame';

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
const scaleX = 1280 / 924, scaleY = 720 / 521;
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Camera offsets are measured in design pixels relative to the full-map view.
export class BattleView {
    private zoom = 1;
    private x = 0;
    private y = 0;
    private target = 1;
    private tx = 0;
    private ty = 0;
    private fingers = new Map<number, Point>();
    private dragged = false;
    following = false;

    constructor(private map: Node, private screen: UITransform) {
        this.apply();
    }

    get mode() { return this.following ? 2 : this.target > 1 ? 1 : 0; }

    reset() {
        this.fingers.clear();
        this.dragged = false;
        this.select(0);
        this.zoom = 1;
        this.x = this.y = 0;
        this.apply();
    }

    focusBase(point: Point) {
        this.fingers.clear();
        this.following = false;
        this.target = 2.1;
        this.center(point);
    }

    select(mode: number, focus?: Point) {
        this.following = mode === 2;
        this.target = [1, 1.65, 1.42][mode];
        this.tx = this.ty = 0;
        if (focus) this.center(focus);
    }

    private center([x, y]: Point) {
        this.tx = clamp((492 - x) * scaleX * this.target, 640 * (this.target - 1));
        this.ty = clamp((346.5 - y) * scaleY * this.target, 360 * (this.target - 1));
    }

    update(dt: number, subject?: Point) {
        if (this.fingers.size) return;
        const tracking = this.following && subject;
        if (tracking) this.center(subject);
        if (this.zoom === this.target && this.x === this.tx && this.y === this.ty) return;
        const ease = 1 - Math.exp(-dt * 10);
        const pan = (delta: number) => tracking ? clamp(delta * (1 - Math.exp(-dt * 3)), 350 * dt) : delta * ease;
        this.zoom += (this.target - this.zoom) * ease;
        if (Math.abs(this.target - this.zoom) < .0001) this.zoom = this.target;
        this.x += pan(this.tx - this.x);
        this.y += pan(this.ty - this.y);
        if (Math.abs(this.tx - this.x) < .01) this.x = this.tx;
        if (Math.abs(this.ty - this.y) < .01) this.y = this.ty;
        this.apply();
    }

    private apply() {
        this.x = clamp(this.x, 640 * (this.zoom - 1));
        this.y = clamp(this.y, 360 * (this.zoom - 1));
        this.map.setScale(scaleX * this.zoom, scaleY * this.zoom, 1);
        this.map.setPosition(148 * scaleX * this.zoom + this.x, 13.5 * scaleY * this.zoom + this.y);
    }

    private local(event: EventTouch | EventMouse): Point {
        const ui = event.getUILocation();
        const p = this.screen.convertToNodeSpaceAR(new Vec3(ui.x, ui.y));
        return [p.x, p.y];
    }

    private transform(anchor: Point, factor: number, dx = 0, dy = 0) {
        this.following = false;
        this.target = Math.max(1, Math.min(2.15, this.zoom * factor));
        const ratio = this.target / this.zoom;
        this.tx = this.x = anchor[0] + (this.x - anchor[0]) * ratio + dx;
        this.ty = this.y = anchor[1] + (this.y - anchor[1]) * ratio + dy;
        this.zoom = this.target;
        this.apply();
        this.tx = this.x;
        this.ty = this.y;
    }

    wheel(event: EventMouse) {
        this.transform(this.local(event), event.getScrollY() > 0 ? 1.12 : 1 / 1.12);
    }

    start(event: EventTouch) {
        this.dragged = this.fingers.size > 0;
        this.fingers.set(event.getID(), this.local(event));
    }

    move(event: EventTouch) {
        const id = event.getID(), prev = this.fingers.get(id);
        if (!prev) return;
        const p = this.local(event);
        if (!this.dragged && distance(prev, p) < 8) return;
        this.dragged = true;
        this.fingers.set(id, p);
        const other = Array.from(this.fingers.entries()).find(([key]) => key !== id);
        if (other) {
            const q = other[1];
            this.transform(q, distance(p, q) / Math.max(1, distance(prev, q)));
        } else if (this.zoom > 1) {
            this.transform(prev, 1, p[0] - prev[0], p[1] - prev[1]);
        }
    }

    end(event: EventTouch) {
        const tracked = this.fingers.delete(event.getID());
        return tracked && !this.dragged;
    }
}
