import { Color, Graphics } from 'cc';
import { bridgeHalfWidth, DefenseGame, Point, riverBounds } from '../Gameplay/DefenseGame';

type Kind = 'hail' | 'rain' | 'snow';
type Surface = 'water' | 'ice' | 'soil' | 'road' | 'deck' | 'metal';
type River = (y: number, halfWidth: number) => readonly [number, number];
interface Particle {
    kind: Kind;
    x: number;
    y: number;
    radius: number;
    fall: number;
    height: number;
    age: number;
    drift: number;
    sway: number;
    surface?: Surface;
    deposits?: boolean;
    life: number;
}
const random = (i: number, salt: number) => {
    const n = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return n - Math.floor(n);
};

function onSegment(x: number, y: number, a: Point, b: Point, width: number, fraction = 1) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(fraction, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return (x - a[0] - dx * t) ** 2 + (y - a[1] - dy * t) ** 2 <= width * width;
}

// Only resolve material at contact. The result stays fixed while fragments disperse.
export class Precipitation {
    private particles: Particle[] = [];
    private carry = { hail: 0, rain: 0, snow: 0 };
    private serial = 0;
    private vehicles: Point[] = [];
    private residue: { x: number; y: number; r: number; life: number }[] = [];
    private halfWidth = 36;

    constructor(private river: River) {}

    reset() {
        this.particles.length = 0;
        this.residue.length = 0;
        this.carry = { hail: 0, rain: 0, snow: 0 };
    }

    private onArmor(game: DefenseGame, x: number, y: number) {
        const near = (p: Point, r: number) => (p[0] - x) ** 2 + (p[1] - y) ** 2 <= r * r;
        return near(game.points[7], 25) || game.towers.some(t => near(game.pads[t.pad], 18))
            || this.vehicles.some(p => near(p, 14));
    }

    private surface(game: DefenseGame, x: number, y: number): Surface {
        if ((Math.abs(y - 180) <= 17 && Math.abs(x - 426) <= 96)
            || (Math.abs(y - 455) <= 17 && Math.abs(x - this.river(455, this.halfWidth)[0]) <= 100)) return 'deck';
        for (const b of game.bridges) {
            if ((b.build > 0 && onSegment(x, y, b.from, b.to, bridgeHalfWidth, b.build))
                || (b.approach[0] < b.from[0] && onSegment(x, y, b.approach, b.from, 12))) return 'deck';
        }
        const [center, span] = this.river(y, this.halfWidth);
        if (Math.abs(x - center) < span) return game.weather === 'ice' ? 'ice' : 'water';
        for (const road of game.roads) {
            for (const s of road.sections ?? []) {
                if (onSegment(x, y, s.a, s.b, 14)) return 'road';
            }
        }
        return 'soil';
    }

    private emit(kind: Kind, rate: number, dt: number, game: DefenseGame) {
        this.carry[kind] += rate * dt;
        const wind = game.wind.x;
        while (this.carry[kind] >= 1) {
            this.carry[kind]--;
            const i = ++this.serial;
            const y = 89 + random(i, 2) * 513;
            const [center, width] = this.river(y, this.halfWidth);
            const x = i % 8 ? 35 + random(i, 1) * 914 : center + (random(i, 1) - .5) * width * 1.7;
            const near = 1 - (y - 86) / 521;
            const size = (.72 + near * .43) * (.65 + random(i, 4) * .65);
            const snow = kind === 'snow', hail = kind === 'hail';
            const height = snow ? 68 : 85 + random(i, 3) * 72;
            const fall = snow ? 1.8 + random(i, 6) * 1.6 : Math.sqrt(2 * height / 1750) * (hail ? 1 : .72);
            this.particles.push({
                kind, x, y, radius: size * (hail ? 2.45 : snow ? 1.7 : 1.05), height, fall,
                age: -fall + random(i, 7) * dt, drift: (wind ? -wind * .56 : hail ? -.14 : .27) * height + (random(i, 9) - .5) * 9,
                sway: random(i, 8) * 2 - 1, life: 0,
            });
        }
    }

    step(game: DefenseGame, dt: number) {
        if (game.desert || dt <= 0) return;
        const drizzle = game.currentWeather.atmosphere === 'drizzle';
        const rain = game.weather === 'rain' || drizzle;
        const snow = game.weather === 'ice';
        if (this.residue.length) {
            const melt = dt * (rain ? 1.6 : snow ? .15 : game.hailIntensity ? .31 : .8);
            this.residue = this.residue.filter(p => (p.life -= melt) > 0);
        }
        if (!this.particles.length && !rain && !snow && !game.hailIntensity) return;
        const [entry, exit] = riverBounds(game.flood);
        this.halfWidth = (exit - entry) / 2;
        this.vehicles = game.enemies.map(e => game.position(e));
        let kept = 0;
        for (const p of this.particles) {
            p.age += dt;
            // Test the raised roof once, even when a low frame rate skips over it.
            if (!p.surface && p.kind !== 'snow') {
                const roof = 7;
                const remaining = (1.7 - Math.sqrt(2.89 - 2.8 * roof / p.height)) / 1.4;
                const sinceRoof = p.age + remaining * p.fall;
                const x = p.x + remaining * p.drift;
                if (sinceRoof >= 0 && sinceRoof < dt && this.onArmor(game, x, p.y + roof)) {
                    p.x = x;
                    p.y += roof;
                    p.age = sinceRoof;
                    p.surface = 'metal';
                    p.life = p.kind === 'hail' ? .19 : .145;
                }
            }
            if (p.age >= 0 && !p.surface) {
                p.surface = this.surface(game, p.x, p.y);
                const water = p.surface === 'water';
                p.deposits = p.kind === 'hail' && p.surface === 'soil' && !rain && p.radius > 2.2;
                p.life = p.kind === 'rain' ? (water ? .31 : .145)
                    : p.kind === 'snow' ? .75 : water ? .44
                    : (.82 + Math.abs(p.sway) * .74) * (snow ? 1.6 : rain ? .54 : 1);
            }
            if (p.age < p.life) this.particles[kept++] = p;
            else if (p.deposits && game.hailIntensity && !rain && this.residue.length < 140) {
                this.residue.push({ x: p.x + 4 * (p.sway * .85 + .24), y: p.y - 1, r: p.radius * .48, life: 1 });
            }
        }
        this.particles.length = kept;
        if (game.hailIntensity) this.emit('hail', 92 * game.hailIntensity, dt, game);
        if (rain) this.emit('rain', (drizzle ? 106 : 235 + game.flood * 310) * game.weatherStrength, dt, game);
        if (snow) this.emit('snow', 58 * game.weatherStrength, dt, game);
    }

    draw(ground: Graphics, air: Graphics) {
        for (const p of this.residue) this.dot(ground, p.x, p.y, p.r, 145 * p.life);
        for (const p of this.particles) {
            if (p.age < 0) this.fall(ground, air, p);
            else this.hit(p.surface === 'metal' ? air : ground, p);
        }
    }

    private fall(ground: Graphics, air: Graphics, p: Particle) {
        const remaining = -p.age / p.fall;
        const snow = p.kind === 'snow';
        const z = p.height * (snow ? remaining : remaining * (1.7 - .7 * remaining));
        const x = p.x + remaining * p.drift + (snow ? Math.sin(p.age * 3) * 11 * p.sway : 0);
        const y = p.y + z;
        if (y > 607 || x < 30 || x > 954) return;
        const alpha = Math.min(1, (1 - remaining) * 6, (607 - y) / 15);
        const r = p.radius * (1 + .32 * remaining);
        if (p.kind === 'rain') {
            const length = Math.min(607 - y, 19 * r);
            this.line(air, x, y, x + length * p.drift / p.height, y + length, r, 118 * alpha);
        } else if (snow) {
            this.dot(r < 1.4 ? ground : air, x, y, r, 177 * alpha);
        } else {
            const approach = Math.max(0, 1 - z / 74);
            if (approach) this.shadow(ground, x + z * .14, p.y - z * .06, r * (1.7 - approach * .6), approach);
            const tail = Math.min(607 - y, r * (2 + 3 * (1 - remaining)));
            this.line(air, x, y, x + tail * p.drift / p.height, y + tail, r, alpha * 95);
            this.pellet(air, x, y, r, alpha);
        }
    }

    private hit(g: Graphics, p: Particle) {
        const { x, y, age, radius: r, surface } = p;
        const t = age / p.life, fade = 1 - t;
        if (p.kind === 'snow') {
            this.dot(g, x, y, r * (1 + t), 128 * fade);
            return;
        }
        const hail = p.kind === 'hail';
        if (surface === 'water') {
            const size = (hail ? 16 : 10) * Math.sqrt(t);
            g.strokeColor = new Color(189, 242, 255, 195 * fade);
            g.lineWidth = hail ? 1.5 : .9;
            g.ellipse(x - 640, y - 360 - 6 * t, size + 1, size * .57 + .5);
            g.stroke();
            if (t < .54) this.scatter(g, p, t / .54, hail ? 5 : 2, hail ? 12 : 5);
            return;
        }
        if (!hail) {
            if (surface === 'soil') this.shadow(g, x, y, 1 + t * 3, fade * .46);
            else this.scatter(g, p, t, 2, surface === 'metal' ? 7 : 4);
            return;
        }
        const hard = surface !== 'soil';
        if (age < .19) this.scatter(g, p, age / .19, hard ? 4 : 2, hard ? 9 : 3);
        if (surface === 'metal') return;
        // Two ballistic hops, then a short skid. Ice retains more horizontal speed.
        const bounce = hard ? .21 : .105;
        const u = age / bounce;
        const arc = u < 1 ? 4 * u * (1 - u) : u < 1.5 ? 4 * (u - 1) * (1.5 - u) : 0;
        const travel = (1 - Math.exp(-age * 6)) * (surface === 'ice' ? 27 : hard ? 13 : 4);
        const bx = x + travel * (p.sway * .85 + .24), by = y - travel * .28;
        const h = arc * (hard ? 11 : 2.5);
        const opacity = Math.min(1, fade * 1.65 + (p.deposits ? .48 : 0));
        if (u > 1.5) {
            this.dot(g, bx, by, r * (.64 - .19 * t), 194 * opacity);
            return;
        }
        this.shadow(g, bx + h * .16, by, r, opacity * (1 - h / 16));
        this.pellet(g, bx, by + h, r * (.84 - .45 * t), opacity);
    }

    private scatter(g: Graphics, p: Particle, t: number, count: number, height: number) {
        for (let i = 0; i < count; i++) {
            const angle = i * 2.4 + p.sway * 3;
            const x = p.x + Math.cos(angle) * t * height * 1.35;
            const y = p.y + Math.sin(angle) * t * height * .56 + height * 4 * t * (1 - t);
            this.dot(g, x, y, .75 + p.radius * .22, 220 * (1 - t));
        }
    }

    private shadow(g: Graphics, x: number, y: number, r: number, opacity: number) {
        g.fillColor = new Color(9, 27, 37, 126 * opacity);
        g.ellipse(x - 640, y - 360, r * 1.3, r * .67);
        g.fill();
    }

    private pellet(g: Graphics, x: number, y: number, r: number, opacity: number) {
        g.fillColor = new Color(133, 191, 218, 226 * opacity);
        g.circle(x - 640, y - 360, r);
        g.fill();
        this.dot(g, x - r * .22, y + r * .26, r * .65, 250 * opacity);
    }

    private dot(g: Graphics, x: number, y: number, r: number, alpha: number) {
        g.fillColor = new Color(231, 251, 255, alpha);
        g.circle(x - 640, y - 360, r);
        g.fill();
    }

    private line(g: Graphics, x: number, y: number, endX: number, endY: number, width: number, alpha: number) {
        g.strokeColor = new Color(183, 224, 244, alpha);
        g.lineWidth = width;
        g.moveTo(x - 640, y - 360);
        g.lineTo(endX - 640, endY - 360);
        g.stroke();
    }
}
