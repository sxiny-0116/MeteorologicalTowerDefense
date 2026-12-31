import { Color, Graphics } from 'cc';
import type { Point } from '../Gameplay/DefenseGame';

const tau = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const noise = (i: number) => {
    const n = Math.sin(i * 127.1 + 19.7) * 43758.5453;
    return n - Math.floor(n);
};
const polar = (a: number, r: number): Point => [Math.cos(a) * r, Math.sin(a) * r];

// Coordinates are local to the base. The roof sits behind vehicles; the blast is in front.
export class BaseEffects {
    private g: Graphics;
    private age = -1;
    private clock = 0;
    private hp = 1;
    private hit = 0;

    constructor(private roof: Graphics, private blast: Graphics, readonly desert: boolean) {
        this.g = roof;
    }

    get destroying() { return this.age >= 0; }
    get finished() { return this.age >= (this.desert ? 2.45 : 2.2); }
    get collapsed() { return this.age >= (this.desert ? .96 : .81); }

    reset() {
        this.age = -1;
        this.hp = 1;
        this.hit = this.clock = 0;
        this.roof.clear();
        this.blast.clear();
    }

    destroyBase() {
        this.age = 0;
        this.hit = .2;
    }

    step(dt: number, hp: number) {
        this.clock += dt;
        this.hit = hp < this.hp ? .19 : Math.max(0, this.hit - dt);
        this.hp = hp;
        if (this.destroying) this.age += dt;
    }

    draw() {
        this.g = this.roof;
        this.g.clear();
        const age = this.age;
        if (this.collapsed) this.ruins();
        else {
            if (this.desert) this.reactor();
            else this.radar();
            const alarm = this.hp <= .33 || this.destroying;
            const pulse = .55 + .4 * Math.sin(this.clock * (alarm ? 12 : 3));
            for (const side of [-1, 1]) {
                const x = this.desert ? -21 : -19, y = side * (this.desert ? 16 : 20);
                const light = alarm ? '#ff4824' : '#90ffb1';
                this.dot(x, y, 4, light, pulse * .55);
                this.dot(x, y, 1.65, light);
            }
            if (this.hit > 0) this.ring(0, 0, 35 - 36 * this.hit, '#ff8455', 2, this.hit * 4);
        }
        this.g = this.blast;
        this.g.clear();
        if (!this.destroying) {
            if (this.hp < .5) this.smoke(this.clock, 7, 9, 5, .48);
            return;
        }
        if (this.desert) this.sandBurst(age - .96);
        else {
            this.fireball(-14, 13, age - .38, 17);
            this.fireball(15, -12, age - .61, 20);
            this.fireball(0, 1, age - .81, 38);
            this.fireball(-18, -8, age - 1.04, 16);
        }
        if (this.collapsed) {
            const t = age - (this.desert ? .96 : .81);
            if (this.desert) this.flyingPanels(t);
            this.debris(t);
            this.smoke(t, 0, 0, 18, 1);
            this.sparks(t);
        }
    }

    private radar() {
        const a = this.clock * 1.55;
        this.dot(1, -2, 16, '#121e1c', .74);
        this.dot(0, 0, 15, '#354336');
        this.ring(0, 0, 14, '#9da88b', 1.5);
        this.dot(0, 0, 11, '#182e28');
        for (let i = 0; i < 8; i++) {
            this.dot(...polar(i * tau / 8, 12), .8, '#bdc8ae');
            this.line([0, 0], polar(a - i * .115, 10), '#76ffc6', 1.7, .65 - i * .08);
        }
        this.line(polar(a, -8), polar(a, 11), '#bcffcd', 1.2);
        this.dot(0, 0, 3.5, '#627d69');
        this.dot(-.6, .6, 2, '#c4d5b4');
        if (this.destroying) {
            for (let i = 0; i < 3; i++) {
                const theta = i * tau / 3 + Math.floor(this.age * 15);
                const mid = polar(theta + .36, 12);
                this.line([0, 0], mid, '#ecfffc', 1.4);
                this.line(mid, polar(theta, 25), '#7bfaff', 1);
            }
        }
    }

    private reactor() {
        const charge = clamp(this.age / .96);
        this.hex(0, -3, 33, '#432e22');
        this.hex(0, 0, 32, '#f1c37d');
        this.hex(0, 0, 30, '#915a32');
        this.hex(0, 0, 26, '#302f32');
        for (let i = 0; i < 6; i++) {
            const a = (i + .5) * tau / 6;
            const block = (r: number, w: number, h: number, color: string) => {
                this.polygon([[-w,-h],[w,-h],[w,h],[-w,h]].map(([x,y]): Point =>
                    [(r+y)*Math.cos(a)-x*Math.sin(a), (r+y)*Math.sin(a)+x*Math.cos(a)]), color);
            };
            block(23, 9, 6, '#443729');
            block(24, 8, 5, '#d69c58');
            block(24, 6, 3.5, '#283946');
            for (let k = -1; k <= 1; k++) block(24 + k * 2, 5, .5, '#6298af');
            this.dot(...polar(a, 16), 1.5, '#ffc361');
        }
        this.ring(0, 0, 13, '#cd9b57', 2);
        const r = 9 + Math.sin(this.clock * 3) - 6 * charge;
        this.dot(0, 0, 15, '#4adfff', .23 + charge * .4);
        this.dot(0, 0, r, '#4adfff');
        this.dot(0, 0, r * .6, '#eaffff');
        if (charge > 0) {
            for (let i = 0; i < 12; i++) {
                const a = i * tau / 12 + charge * 2;
                const d = (1 - charge) * (28 + noise(i) * 19);
                this.line(polar(a, d), polar(a - .1, d + 6), '#afffff', 1.3, charge);
            }
        }
    }

    private fireball(x: number, y: number, t: number, radius: number) {
        if (t < 0 || t > .83) return;
        const f = t / .83;
        const r = radius * (.28 + .72 * (1 - Math.exp(-17 * f)));
        for (let i = 0; i < 6; i++) this.dot(x, y, r * (1.66 - i * .14), '#ff872b', .07 * (1 - f));
        this.ring(x, y, r * (1 + f), '#ffca72', 2, clamp(1 - 3 * f));
        for (let i = 0; i < 11; i++) {
            const [dx, dy] = polar(i * 2.4, r * noise(i) * .74);
            const px = x + dx, py = y + dy + 21 * f;
            const size = r * (.26 + noise(i + 11) * .36) * (1 - f);
            this.dot(px, py, size, '#cb3914', .72 * (1 - f));
            for (let j = 0; j < 4; j++) {
                const [sx, sy] = polar(i * 4 + j * 1.57 + f * 3, size * .72);
                this.dot(px + sx, py + sy, size * (.29 + noise(i + j) * .33), '#ff6721', (1 - f) * .65);
            }
            this.dot(px - 1, py + 1, size * .74, '#ff9522', 1 - f);
            this.dot(px, py, size * .44, '#ffe389', clamp(1 - f * 1.6));
        }
        this.dot(x, y, r * .9, '#fff9d4', clamp(1 - 4 * f));
    }

    private sandBurst(t: number) {
        if (t < 0) return;
        const f = clamp(t / 1.36);
        const r = 12 + 102 * (1 - Math.exp(-3 * f));
        this.ring(0, 0, r, '#80f5ff', 4 * (1 - f), clamp(1 - 2 * f));
        for (let i = 0; i < 8; i++) {
            this.dot(0, 0, 48 - i * 5, '#70efff', .35 * clamp(1 - 4 * f));
        }
        for (let i = 0; i < 36; i++) {
            const a = i * tau / 36 + .12 * f;
            const [x, y] = polar(a, r * (.57 + .3 * noise(i)));
            const size = (7 + 17 * noise(i + 54)) * (.44 + f);
            this.dot(x, y * .79, size, '#ae6833', .58 * (1 - f));
            this.dot(x - 3, y * .79 + 4, size * .81, '#ffda94', .66 * (1 - f));
            if (i % 3 === 0) this.line(polar(a, r * .4), polar(a, r), '#d4ffff', 2, clamp(1 - 3 * f));
        }
        this.dot(0, 0, 26, '#f6ffff', clamp(1 - 6 * f));
    }

    private flyingPanels(t: number) {
        for (let i = 0; i < 6; i++) {
            const f = clamp(t / (.64 + noise(i + 8) * .42));
            const a = (i + .5) * tau / 6;
            const [x, y] = polar(a, 23 + (25 + 29 * noise(i)) * f * (2 - f));
            const z = 4 * f * (1 - f) * (15 + 23 * noise(i + 4));
            const [dx, dy] = polar(a + Math.PI / 2 + 6 * f, 7);
            this.line([x - dx, y - dy], [x + dx, y + dy], '#332317', 8, .4);
            const start: Point = [x - dx, y + z - dy], end: Point = [x + dx, y + z + dy];
            this.line(start, end, '#583a2a', 9);
            this.line(start, end, '#af7543', 7);
            this.line(start, end, '#243c45', 4);
            this.line(start, end, '#9defff', 1.2, 1 - f);
        }
    }

    private sparks(t: number) {
        for (let i = 0; i < 28; i++) {
            const f = (t - noise(i) * .31) / (.48 + noise(i + 15) * .67);
            if (f < 0 || f >= 1) continue;
            const [dx, dy] = polar(i * 2.4, 40 + 74 * noise(i + 31));
            const at = (u: number): Point => [dx * u, dy * u + 78 * u * (1 - u)];
            const color = this.desert ? '#a8fcff' : '#ffcb63';
            this.line(at(f), at(Math.max(0, f - .06)), color, 1.1, 1 - f);
            this.dot(...at(f), 1.6, '#fff9dc', 1 - f);
        }
    }

    private debris(t: number) {
        for (let i = 0; i < 34; i++) {
            const a = i * 2.4;
            const f = clamp(t / (.45 + noise(i) * .61));
            const [x, y] = polar(a, (22 + noise(i + 2) * 62) * f * (2 - f));
            const z = (28 + noise(i + 9) * 44) * 4 * f * (1 - f);
            const r = .9 + noise(i + 3) * 2.8;
            this.dot(x + z * .13, y, r, '#191813', .34);
            const [dx, dy] = polar(a + f * 11, r);
            this.line([x - dx, y + z - dy], [x + dx, y + z + dy],
                this.desert ? '#764328' : '#3c3833', r * 1.3);
            this.dot(x + dx, y + z + dy, r * .52, this.desert ? '#94efff' : '#ffb341', 1 - f);
        }
    }

    private smoke(time: number, x: number, y: number, count: number, scale: number) {
        for (let i = 0; i < count; i++) {
            const age = time * .67 - i / count;
            if (this.destroying && age < 0) continue;
            const f = age - Math.floor(age);
            const r = (6 + f * 17) * scale;
            const px = x + scale * ((noise(i) - .5) * 22 - f * 31);
            const py = y + scale * f * (47 + noise(i + 5) * 39);
            this.dot(px, py, r, this.desert ? '#765746' : '#2d2928', .63 * (1 - f));
            this.dot(px - .2 * r, py + .28 * r, r * .8, '#999083', .34 * (1 - f));
        }
    }

    private ruins() {
        this.dot(0, 0, 32, '#251c16', .52);
        if (this.desert) {
            this.hex(0, -2, 28, '#3f352e');
            this.hex(0, 0, 24, '#211f20');
            this.ring(0, 0, 10, '#5192a8', 2, .6);
        } else {
            this.polygon([[-25,-24],[21,-24],[26,-14],[26,26],[-23,26]], '#514941');
            this.polygon([[-22,-20],[20,-20],[22,13],[13,22],[-21,22]], '#251f1e');
            this.line([-17, -10], [13, 18], '#76695c', 4);
            this.ring(-5, 4, 12, '#594437', 3);
        }
        for (let i = 0; i < 21; i++) {
            const [x, y] = polar(i * 2.4, 8 + 19 * noise(i));
            this.hex(x, y, 2 + 5 * noise(i + 6), i % 2 ? '#53483c' : '#6b5a47');
            this.dot(x, y, 1.5, this.desert ? '#81edff' : '#ff8721', .56 + .4 * Math.sin(i + this.age * 7));
        }
    }

    private color(hex: string, opacity: number) {
        const color = new Color(hex);
        color.a = Math.round(255 * clamp(opacity));
        return color;
    }

    private dot(x: number, y: number, r: number, hex: string, opacity = 1) {
        if (opacity <= 0 || r < .1) return;
        this.g.fillColor = this.color(hex, opacity);
        this.g.circle(x, y, r);
        this.g.fill();
    }

    private ring(x: number, y: number, r: number, hex: string, width: number, opacity = 1) {
        if (opacity <= 0) return;
        this.g.strokeColor = this.color(hex, opacity);
        this.g.lineWidth = width;
        this.g.circle(x, y, r);
        this.g.stroke();
    }

    private line(a: Point, b: Point, hex: string, width: number, opacity = 1) {
        if (opacity <= 0) return;
        this.g.strokeColor = this.color(hex, opacity);
        this.g.lineWidth = width;
        this.g.moveTo(...a);
        this.g.lineTo(...b);
        this.g.stroke();
    }

    private polygon(vertices: Point[], hex: string) {
        this.g.fillColor = new Color(hex);
        this.g.moveTo(...vertices[0]);
        for (let i = 1; i < vertices.length; i++) this.g.lineTo(...vertices[i]);
        this.g.close();
        this.g.fill();
    }

    private hex(x: number, y: number, r: number, hex: string) {
        const points: Point[] = [];
        for (let i = 0; i < 6; i++) {
            const [dx, dy] = polar(i * tau / 6, r);
            points.push([x + dx, y + dy]);
        }
        this.polygon(points, hex);
    }
}
