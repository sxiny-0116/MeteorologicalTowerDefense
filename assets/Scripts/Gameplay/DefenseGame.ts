import { Attack, CsvManager, EnemyId, Terrain, TowerId } from '../Config/CsvManager';

const csv = CsvManager.instance;

export type Point = readonly [number, number];
export type Weather = 'clear' | 'rain' | 'ice';
type Atmosphere = 'fog' | 'wind' | 'drizzle' | 'dust' | 'hail' | 'heat' | 'overcast';
export const windDirections = [
    { name: '向右', x: 1, y: 0 }, { name: '向右上', x: .707, y: .707 },
    { name: '向上', x: 0, y: 1 }, { name: '向左上', x: -.707, y: .707 },
    { name: '向左', x: -1, y: 0 }, { name: '向左下', x: -.707, y: -.707 },
    { name: '向下', x: 0, y: -1 }, { name: '向右下', x: .707, y: -.707 },
] as const;
const calmWind = { name: '', x: 0, y: 0 };
export interface WeatherEvent {
    id?: string;
    weather: Weather;
    atmosphere?: Atmosphere;
    wind?: number;
    windFog?: boolean;
    storm?: boolean;
    drizzleFog?: boolean;
    heatDust?: boolean;
    name: string;
    effect: string;
}
const clearSky: WeatherEvent = { weather: 'clear', name: '晴天', effect: '道路正常' };
export const radarSeconds = 1.25;
export const bulletinSeconds = 2.75;

export const weatherClearingSeconds = 5;
export const wavePreparationSeconds = 5;
export const points: Point[] = [
    [55, 340], [148, 340], [298, 180], [680, 180],
    [315, 455], [670, 455], [828, 340], [920, 340],
];
export const roads = [
    { from: 0, to: 1 },
    { from: 1, to: 6 },
    { from: 1, to: 2 }, { from: 2, to: 3 }, { from: 3, to: 6 },
    { from: 1, to: 4 }, { from: 4, to: 5 }, { from: 5, to: 6 },
    { from: 6, to: 7 },
].map(road => ({ ...road, length: Math.hypot(
    points[road.to][0] - points[road.from][0], points[road.to][1] - points[road.from][1],
) }));

// Follow the convoy west to east: fork, flanking roads, bridgeheads, final approach.
export const pads: Point[] = [
    [130, 285], [211, 449], [207, 211], [292, 283], [330, 399],
    [595, 240], [640, 393], [697, 279], [790, 445], [849, 285],
];
export const mountainIntegrity = 54;
export interface Mountain {
    name: string;
    target: Point;
    /** Horizontal direction from the cliff toward the river. */
    inward: 1 | -1;
    health: number;
    marked: boolean;
}

export function inRange(from: Point, to: Point, range: number) {
    return Math.hypot(from[0] - to[0], from[1] - to[1]) <= range;
}

const highRoads = [5, 6, 7];
const routes = [[1], [2, 3, 4], highRoads];
// Two separate forks joined by a narrow pass. Node 7 remains the base.
const desertPoints: Point[] = [
    [72, 467], [163, 367], [179, 218], [357, 186], [403, 312],
    [679, 503], [812, 267], [899, 199], [557, 378],
];
const desertLinks = [
    { from: 0, to: 1 }, { from: 1, to: 4 },
    { from: 1, to: 2 }, { from: 2, to: 3 }, { from: 3, to: 4 },
    { from: 8, to: 5 }, { from: 5, to: 6 }, { from: 8, to: 6 },
    { from: 6, to: 7 }, { from: 4, to: 8 },
];
const desertBypasses = [[1], [2, 3, 4]];
const desertBends: readonly Point[][] = [
    [[114, 451], [116, 399], [141, 379]],
    [[203, 389], [249, 465], [309, 460], [346, 418], [355, 351]],
    [[183, 317], [132, 276], [149, 237]],
    [[224, 217], [271, 165], [316, 167]],
    [[383, 222], [377, 266]],
    [[585, 401], [606, 476], [643, 508]],
    [[738, 493], [782, 432], [766, 366], [779, 308]],
    [[603, 348], [549, 254], [588, 185], [649, 158], [719, 179], [748, 247]],
    [[836, 258], [849, 218]],
    [[445, 299], [487, 316], [513, 361]],
];
const forestBends: readonly Point[][] = [
    [[94, 335], [127, 340]],
    [[227, 340], [305, 347], [358, 340], [414, 340], [527, 340], [594, 340], [670, 332], [742, 340]],
    [[200, 303], [235, 263], [268, 208]],
    [[337, 174], [386, 180], [497, 180], [552, 187], [612, 176]],
    [[715, 205], [753, 270], [773, 301]],
    [[201, 370], [240, 397], [277, 435]],
    [[352, 460], [391, 455], [470, 455], [562, 455], [607, 455], [637, 450]],
    [[713, 433], [740, 410], [772, 370]],
    [[853, 340], [885, 337]],
];
interface RoadSection { a: Point; b: Point; start: number; length: number }
type Road = (typeof roads)[number] & { trail?: Point[]; sections?: RoadSection[] };

function roundedTrail(control: Point[]): Point[] {
    const trail: Point[] = [control[0]];
    const steps = 11;
    for (let i = 1; i < control.length - 1; i++) {
        const a = control[i - 1], b = control[i], c = control[i + 1];
        const start: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const end: Point = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
        for (let j = 0; j <= steps; j++) {
            if (i > 1 && j === 0) continue;
            const t = j / steps, u = 1 - t;
            trail.push([u * u * start[0] + 2 * u * t * b[0] + t * t * end[0],
                u * u * start[1] + 2 * u * t * b[1] + t * t * end[1]]);
        }
    }
    return [...trail, control[control.length - 1]];
}

// Each junction has one travel direction shared by all entering and leaving roads.
// Short tangent handles keep the existing waypoints, bridge decks and fork decisions.
const forestTangents: Point[] = [
    [1, 0], [1, 0], [1, -.54], [1, .5], [1, .48], [1, -.48], [1, 0], [1, 0],
];
const desertTangents: Point[] = [
    [1, -.38], [1, -.32], [1, -.49], [1, .86], [1, .2],
    [1, -.09], [1, -.8], [1, -.3], [1, .12],
];

function curvedRoads(waypoints: Point[], bends: readonly Point[][], tangents: Point[],
    links: { from: number; to: number }[] = roads): Road[] {
    const handle = (node: number, neighbor: Point, direction: number): Point => {
        const [x, y] = waypoints[node], [dx, dy] = tangents[node];
        const reach = Math.min(23, Math.hypot(neighbor[0] - x, neighbor[1] - y) * .46);
        const k = direction * reach / Math.hypot(dx, dy);
        return [x + k * dx, y + k * dy];
    };
    return links.map(({ from, to }, index) => {
        const turns = bends[index];
        const trail = roundedTrail([waypoints[from], handle(from, turns[0], 1),
            ...turns, handle(to, turns[turns.length - 1], -1), waypoints[to]]);
        let length = 0;
        const sections = trail.slice(1).map((b, i) => {
            const a = trail[i];
            const section = { a, b, start: length, length: Math.hypot(b[0] - a[0], b[1] - a[1]) };
            length += section.length;
            return section;
        });
        return { from, to, length, trail, sections };
    });
}
const desertRoads = curvedRoads(desertPoints, desertBends, desertTangents, desertLinks);
const forestRoads = curvedRoads(points, forestBends, forestTangents);
// Preserve the river crossings, but approach them via each district's own ramps.
const flanks: Record<number, [Point[], Point[], Point[], Point[]]> = {
    3: [[[194,337],[201,178],[265,178]], [[748,180],[785,336]], [[230,340],[255,452]], [[755,455],[768,344]]],
    4: [[[198,311],[222,179],[267,158]], [[726,207],[778,236],[751,318]], [[196,399],[283,396],[286,449]], [[709,403],[805,427]]],
    5: [[[254,335],[266,202]], [[707,204],[718,332]], [[202,344],[205,471],[271,469]], [[727,466],[749,366]]],
    6: [[[178,318],[244,276],[211,201],[261,168]], [[740,178],[753,279],[812,307]], [[236,383],[287,466]], [[708,385],[777,390]]],
    7: [[[200,292],[268,304],[248,208]], [[707,217],[790,221],[755,309]], [[192,379],[218,462]], [[743,444],[805,352]]],
};
const relocations: Record<number, Record<number, Point>> = {
    3: { 1: [203,453], 2: [155,195], 8: [802,449] },
    4: { 2: [167,199], 8: [794,469] },
    5: { 1: [163,469], 3: [312,287], 7: [761,259] },
    6: { 2: [167,203] },
    7: { 1: [179,477], 3: [312,283], 8: [798,453] },
};
const regionalPads: Record<number, Point[]> = {};
const regionalRoads: Record<number, Road[]> = {};
for (const id of Object.keys(flanks).map(Number)) {
    regionalPads[id] = pads.map((p, i) => relocations[id][i] ?? p);
    const bends = forestBends.slice();
    [2, 4, 5, 7].forEach((edge, i) => bends[edge] = flanks[id][i]);
    regionalRoads[id] = curvedRoads(points, bends, forestTangents);
}
const fordX = 473;
const fordSegment = forestRoads[1].sections!.find(segment => segment.b[0] >= fordX)!;
const fordProgress = fordSegment.start
    + fordSegment.length * (fordX - fordSegment.a[0]) / (fordSegment.b[0] - fordSegment.a[0]);
const desertPads: Point[] = [
    [169, 440], [230, 309], [285, 232], [286, 390],
    [419, 369], [474, 242], [537, 443],
    [681, 444], [638, 237], [704, 332], [809, 177],
];

const exit = points.length - 1;
function adjacency(nodes: Point[], links: Road[]) {
    const edges = nodes.map((): number[] => []);
    links.forEach((road, index) => edges[road.from].push(index));
    return edges;
}
const forestOutgoing = adjacency(points, forestRoads);
const desertOutgoing = adjacency(desertPoints, desertRoads);
export const riverCrossing = { road: 1, start: fordProgress - 88, end: fordProgress + 88 };
export const floodSeconds = 4.5;
export const closureLevel = 0.3;

export function riverBounds(level: number): readonly [number, number] {
    const center = (riverCrossing.start + riverCrossing.end) / 2;
    const halfWidth = 36 + ((riverCrossing.end - riverCrossing.start) / 2 - 36) * level;
    return [center - halfWidth, center + halfWidth];
}

export const bridgeSeconds = 2.4;
export const bridgeIntegrity = 68;
export const bridgeHalfWidth = 15;
interface RoadPosition { road: number; progress: number }
export interface EnemyBridge {
    entry: RoadPosition;
    approach: Point;
    landing: RoadPosition;
    from: Point;
    to: Point;
    length: number;
    build: number;
    health: number;
    marked: boolean;
    launchDelay: number;
}
interface Enemy extends RoadPosition {
    id: EnemyId;
    openingRoute?: number[];
    gustChecked?: boolean;
    hp: number;
    maxHp: number;
    bridge?: EnemyBridge;
    travel: number;
    chill: number;
    burn?: number;
    exposed?: number;
    stun?: number;
    age?: number;
    shield?: number;
    armored?: boolean;
    dashing?: boolean;
    repaired?: number;
    dodged?: number;
    hitsTaken?: number;
    enraged?: boolean;
}
interface Tower { id: TowerId; pad: number; cooldown: number; jam?: number; chilled?: boolean }
export interface Shot {
    from: Point;
    to: Point;
    attack: Attack;
    hits: Point[];
    range: number;
    radius: number;
    life: number;
    duration: number;
}
interface FloodImpact { at: Point; life: number; gust?: boolean }
interface Roadblock { road: number; start: number; end: number }

function project(point: Point, from: Point, to: Point) {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy);
    const fraction = length === 0 ? 0 : Math.max(0, Math.min(1,
        ((point[0] - from[0]) * dx + (point[1] - from[1]) * dy) / (length * length)));
    return {
        along: fraction * length,
        distance: Math.hypot(point[0] - from[0] - dx * fraction, point[1] - from[1] - dy * fraction),
    };
}

export function bridgePoint(bridge: EnemyBridge, fraction: number, offset = 0): Point {
    const { from, to, length } = bridge;
    const dx = to[0] - from[0], dy = to[1] - from[1];
    return [from[0] + dx * fraction - dy * offset / length, from[1] + dy * fraction + dx * offset / length];
}

// Range is measured to the deck edge. Towers can hit either end of a long span.
export function bridgeTarget(from: Point, bridge: EnemyBridge, range: number): Point | undefined {
    const span = project(from, bridge.from, bridge.to);
    const ramp = project(from, bridge.approach, bridge.from);
    const onRamp = ramp.distance < span.distance;
    const distance = onRamp ? ramp.distance : span.distance;
    if (distance > range + bridgeHalfWidth) return;
    const center: Point = onRamp ? [bridge.approach[0] + ramp.along, bridge.from[1]]
        : bridgePoint(bridge, span.along / bridge.length);
    const t = distance <= range ? 1 : range / distance;
    return [from[0] + (center[0] - from[0]) * t, from[1] + (center[1] - from[1]) * t];
}

export function position(enemy: RoadPosition & { bridge?: EnemyBridge; travel?: number },
    path: Road[] = roads, waypoints = points): Point {
    if (enemy.bridge && enemy.travel) return bridgePoint(enemy.bridge, enemy.travel / enemy.bridge.length);
    const road = path[enemy.road];
    if (road.sections) {
        const at = Math.min(road.length, Math.max(0, enemy.progress));
        const section = road.sections.find(item => at < item.start + item.length) ?? road.sections[road.sections.length - 1];
        const t = (at - section.start) / section.length;
        return [section.a[0] + (section.b[0] - section.a[0]) * t, section.a[1] + (section.b[1] - section.a[1]) * t];
    }
    const [x, y] = waypoints[road.from];
    const [endX, endY] = waypoints[road.to];
    const fraction = enemy.progress / road.length;
    return [x + (endX - x) * fraction, y + (endY - y) * fraction];
}

export class DefenseGame {
    get desert() { return this.levelId === 2; }
    get points() { return this.desert ? desertPoints : points; }
    get roads(): Road[] { return this.desert ? desertRoads : regionalRoads[this.levelId] ?? forestRoads; }
    get pads() { return this.desert ? desertPads : regionalPads[this.levelId] ?? pads; }
    get waveCount() { return csv.getWaveCount(this.levelId); }
    get shop() { return csv.getShop(this.levelId); }
    get towerIds() { return csv.getLevel(this.levelId)?.towers ?? []; }
    private get openingWeather() { return csv.getOpeningWeather(this.levelId) ?? clearSky; }
    position(unit: Parameters<typeof position>[0]) { return position(unit, this.roads, this.points); }
    sandDrift = 0;
    sandCenter = .5;
    private sandBlock?: Roadblock;
    weather: Weather = 'clear';
    currentWeather = clearSky;
    bulletin?: { event: WeatherEvent; elapsed: number };
    private weatherAge = 0;
    private clearingElapsed?: number;
    private clearingFlood = 0;
    get clearingProgress() {
        if (this.clearingElapsed === undefined) return 0;
        const t = Math.min(1, this.clearingElapsed / weatherClearingSeconds);
        return t * t * (3 - 2 * t);
    }
    get weatherStrength() { return 1 - this.clearingProgress; }
    get clearingWeather() { return this.clearingElapsed !== undefined; }
    get wind() {
        const wind = windDirections[this.currentWeather.wind] ?? calmWind;
        return { name: wind.name, x: wind.x * this.weatherStrength, y: wind.y * this.weatherStrength };
    }
    get fogDensity() {
        if (this.currentWeather.drizzleFog) return this.weatherStrength * .8;
        if (this.currentWeather.windFog) return this.weatherStrength * Math.max(0, 1 - this.weatherAge / 8);
        if (this.currentWeather.atmosphere === 'fog') return this.weatherStrength * (this.weather === 'rain' ? 1.2 : 1);
        return 0;
    }
    get hailIntensity() {
        if (this.currentWeather.atmosphere !== 'hail') return 0;
        if (this.weather === 'rain') return this.weatherStrength * (1 - .75 * Math.min(1, this.weatherAge / 7));
        return this.weatherStrength * (this.weather === 'ice' ? 1.4 : 1);
    }
    private scheduledWeather?: { event: WeatherEvent; at: number; openingRoute: number[] };
    towerRange(id: TowerId) {
        const atmosphere = this.currentWeather.atmosphere;
        const tower = csv.getTower(id);
        if (tower.attack === 'radar') return tower.range;
        const dustPenalty = this.currentWeather.storm ? .35 : atmosphere === 'dust' ? .15 : 0;
        return tower.range * (1 - this.fogDensity * .25 - dustPenalty * this.weatherStrength);
    }
    private enemySpeed(id: EnemyId, road?: number) {
        const profile = csv.getEnemy(id);
        const atmosphere = this.currentWeather.atmosphere;
        const regional = this.weather === 'clear' && atmosphere ? 1 : profile.weather[this.weather] ?? 1;
        let local = 1;
        if (atmosphere === 'fog') {
            local = profile.weather.fog ?? 1;
        } else if (atmosphere === 'wind') {
            const resistance = profile.weather.wind ?? .85;
            local = 1 + this.wind.x * (1 - resistance + .07);
            if (road !== undefined) {
                const segment = this.roads[road];
                const slope = (this.points[segment.to][1] - this.points[segment.from][1]) / segment.length;
                local *= 1 + slope * this.wind.y * .18;
            }
            local *= 1 + ((profile.weather.fog ?? 1) - 1) * this.fogDensity;
        } else if (atmosphere === 'hail') {
            local = 1 - .2 * this.hailIntensity;
        } else if (this.currentWeather.storm) {
            const resistance = profile.weather.storm ?? (id === 'scout' || id === 'snow' ? .76 : .87);
            local = 1 + (resistance - 1) * this.weatherStrength;
        }
        if (atmosphere === 'heat' || this.currentWeather.heatDust) {
            const heat = profile.weather.heat ?? (id === 'alpine' || id === 'amphibious' ? .88 : 1);
            local *= 1 + (heat - 1) * this.weatherStrength;
        }
        return profile.speed * regional * local;
    }
    flood = 0;
    drowned = 0;
    readonly mountains: Mountain[] = [
        { name: '西山', target: [253, 531], inward: 1, health: mountainIntegrity, marked: false },
        { name: '东山', target: [753, 531], inward: -1, health: mountainIntegrity, marked: false },
    ];
    roadblocks: Roadblock[] = [];
    bridges: EnemyBridge[] = [];
    bridgeImpacts: { at: Point; life: number; lost: number }[] = [];
    crushedEnemies = 0;
    crushedTowers = 0;
    wave = 0;
    coins = csv.ready ? csv.getEconomy().startingCoins : 0;
    private stock = new Map<TowerId, number>();
    base: number;
    elapsed = 0;
    // The final upload window consists of six 60-second combat intervals.
    get remainingDefense() {
        if (this.levelId !== 8) return undefined;
        return Math.max(0, Math.ceil(60 * (this.waveCount - Math.max(0, this.wave - 1)) - this.elapsed - 1e-6));
    }

    offline(id: TowerId) {
        return this.levelId === 8 && (this.remainingDefense ?? 360) <= 180 && (id === 'arc' || id === 'frost');
    }

    get disconnectedPad() {
        const wave = this.wave + (this.state === 'ready' ? 1 : 0);
        if (this.levelId !== 7 || wave < 2) return -1;
        return (wave * 3) % this.pads.length;
    }
    preparationRemaining?: number;
    state: 'ready' | 'running' | 'won' | 'lost' = 'ready';
    enemies: Enemy[] = [];
    towers: Tower[] = [];
    shots: Shot[] = [];
    floodImpacts: FloodImpact[] = [];
    private spawned = 0;
    get boss() { return this.enemies.find(e => e.hp > 0 && csv.getEnemy(e.id).boss); }
    get bossId() { return csv.getLevel(this.levelId)?.enemies.find(id => csv.getEnemy(id).boss); }
    private bossEntered = false;
    get bossPending() {
        return this.wave === this.waveCount && this.state === 'running' && !this.bossEntered;
    }

    constructor(private readonly random: () => number = Math.random, readonly levelId = 1) {
        this.base = csv.getLevel(this.levelId)?.baseHp ?? 12;
        this.currentWeather = this.openingWeather;
        if (this.desert) this.mountains.length = 0;
    }


    inventory(id: TowerId) { return this.stock.get(id) ?? 0; }

    purchase(quantities: ReadonlyMap<TowerId, number>): boolean {
        if (!csv.ready || this.state !== 'ready' || !quantities.size) return false;
        let total = 0;
        for (const [id, count] of quantities) {
            const item = this.shop.find(row => row.tower === id);
            if (!item || !Number.isSafeInteger(count) || count < 1) return false;
            total += count * item.price;
        }
        if (!Number.isSafeInteger(total) || total > this.coins) return false;
        this.coins -= total;
        for (const [id, count] of quantities) this.stock.set(id, this.inventory(id) + count);
        return true;
    }

    build(pad: number, id: TowerId = this.towerIds[0]): boolean {
        if (!csv.ready || this.towerIds.indexOf(id) < 0) return false;
        const profile = csv.getTower(id);
        if (!this.pads[pad] || !profile || this.bulletin || this.inventory(id) < 1 || this.towers.some(tower => tower.pad === pad)
            || this.state === 'won' || this.state === 'lost') return false;
        this.stock.set(id, this.inventory(id) - 1);
        this.towers.push({ id, pad, cooldown: 0 });
        return true;
    }

    recycle(pad: number): number {
        if (this.state === 'won' || this.state === 'lost' || this.bulletin) return 0;
        const tower = this.towers.find(item => item.pad === pad);
        if (!tower) return 0;
        this.towers = this.towers.filter(item => item !== tower);
        const refund = this.refundFor(tower.id);
        this.coins += refund;
        return refund;
    }

    refundFor(id: TowerId) {
        return csv.getTowerRefund(id, this.levelId);
    }

    toggleMountain(mountain: Mountain) {
        if (!mountain.health || this.state === 'won' || this.state === 'lost') return;
        mountain.marked = !mountain.marked;
    }

    bridgeAt(at: Point, tolerance = bridgeHalfWidth + 6) {
        let nearest: EnemyBridge | undefined;
        for (const bridge of this.bridges) {
            const distance = Math.min(project(at, bridge.from, bridge.to).distance,
                project(at, bridge.approach, bridge.from).distance);
            if (distance > tolerance) continue;
            nearest = bridge;
            tolerance = distance;
        }
        return nearest;
    }

    toggleBridge(bridge: EnemyBridge) {
        if (bridge.build < 1 || !bridge.health || this.state === 'won' || this.state === 'lost') return;
        bridge.marked = !bridge.marked;
    }

    settleRock(at: Point, radius: number): boolean {
        let nearest: { road: number; along: number; distance: number } | undefined;
        for (const index of highRoads) {
            const road = this.roads[index];
            const projection = road.sections
                ? road.sections.reduce((best, section) => {
                    const sample = project(at, section.a, section.b);
                    return sample.distance < best.distance ? { ...sample, along: section.start + sample.along } : best;
                }, { along: 0, distance: Infinity })
                : project(at, this.points[road.from], this.points[road.to]);
            if (projection.distance <= 16 && (!nearest || projection.distance < nearest.distance)) {
                nearest = { road: index, ...projection };
            }
        }
        if (!nearest) return false;

        // Both slopes can drop rocks on road 6. Keep the space between the piles traversable.
        const extent = radius + 10;
        const pile = {
            road: nearest.road,
            start: Math.max(0, nearest.along - extent),
            end: Math.min(this.roads[nearest.road].length, nearest.along + extent),
        };
        this.roadblocks = this.roadblocks.filter(block => {
            if (block.road !== pile.road || block.end < pile.start || block.start > pile.end) return true;
            pile.start = Math.min(pile.start, block.start);
            pile.end = Math.max(pile.end, block.end);
            return false;
        });
        this.roadblocks.push(pile);
        this.roadblocks.sort((a, b) => a.start - b.start);
        return true;
    }

    crushAlong(from: Point, to: Point, radius: number) {
        const enemiesBefore = this.enemies.length;
        const towersBefore = this.towers.length;
        this.enemies = this.enemies.filter(enemy => project(this.position(enemy), from, to).distance > radius + 11);
        this.towers = this.towers.filter(tower => project(this.pads[tower.pad], from, to).distance > radius + 16);
        this.crushedEnemies += enemiesBefore - this.enemies.length;
        this.crushedTowers += towersBefore - this.towers.length;
    }

    start() {
        if (!csv.ready || this.state !== 'ready') return;
        this.wave++;
        this.preparationRemaining = undefined;
        this.elapsed = this.spawned = 0;
        this.scheduledWeather = undefined;
        const pool = csv.getWeatherPool(this.levelId);
        if (this.random() < csv.getLevel(this.levelId)!.weatherChance) {
            // Sample both forks for the first vehicle so forecast timing follows its actual path.
            const route: number[] = [];
            let distance = 0;
            for (let node = 0; node !== exit;) {
                const edge = this.chooseRoad(node);
                route.push(edge);
                distance += this.roads[edge].length;
                node = this.roads[edge].to;
            }
            const progress = .2 + this.random() * .6;
            const firstEnemy = csv.getWave(this.wave, this.levelId)[0];
            this.scheduledWeather = {
                event: pool[Math.floor(this.random() * pool.length)],
                at: firstEnemy.at + distance * progress
                    / (csv.getEnemy(firstEnemy.enemy).speed * (csv.getEnemy(firstEnemy.enemy).weather.clear ?? 1)),
                openingRoute: route,
            };
        }
        this.state = 'running';
    }

    prepareNextWave() {
        if (csv.ready && this.state === 'ready' && this.preparationRemaining === undefined) {
            this.preparationRemaining = wavePreparationSeconds;
        }
    }

    step(dt: number, shopping = false) {
        this.shots = this.shots.filter(shot => (shot.life -= dt) > 0);
        this.floodImpacts = this.floodImpacts.filter(impact => (impact.life -= dt) > 0);
        this.bridgeImpacts = this.bridgeImpacts.filter(impact => (impact.life -= dt) > 0);
        if (this.state === 'lost' || this.state === 'won') return;
        if (!this.bulletin || this.clearingWeather) this.weatherAge += dt;
        if (this.clearingElapsed !== undefined) {
            this.clearingElapsed += dt;
            this.flood = this.clearingFlood * this.weatherStrength;
            if (this.clearingElapsed >= weatherClearingSeconds) {
                this.clearingElapsed = undefined;
                this.currentWeather = this.openingWeather;
                this.weather = 'clear';
                this.weatherAge = 0;
                this.flood = 0;
            }
        }
        if (this.desert && !this.bulletin) this.updateSandDrift(dt);
        if (this.state === 'ready') {
            if (shopping) return;
            if (this.levelId !== 8) this.fireTowers(dt);
            if (this.preparationRemaining !== undefined) {
                this.preparationRemaining -= dt;
                if (this.preparationRemaining <= 1e-6) this.start();
            }
            return;
        }
        if (this.state !== 'running') return;
        const wave = csv.getWave(this.wave, this.levelId);
        if (this.bulletin) {
            this.bulletin.elapsed += dt;
            if (this.bulletin.elapsed >= radarSeconds + bulletinSeconds) {
                this.currentWeather = this.bulletin.event;
                this.weatherAge = 0;
                this.clearingElapsed = undefined;
                this.weather = this.currentWeather.weather;
                if (this.weather !== 'rain') this.flood = 0;
                this.bulletin = undefined;
            }
            return;
        }
        this.elapsed += dt;
        if (this.scheduledWeather && this.elapsed >= this.scheduledWeather.at) {
            const original = this.scheduledWeather.event;
            const event = original.atmosphere === 'wind' || original.storm
                ? { ...original, wind: Math.floor(this.random() * windDirections.length) } : original;
            this.bulletin = { event, elapsed: 0 };
            this.scheduledWeather = undefined;
            return;
        }

        if (this.weather === 'rain' && !this.clearingWeather) {
            this.flood = Math.min(1, this.flood + dt * (1 - this.wind.y * .24) / floodSeconds);
        } else if (this.weather !== 'rain') {
            this.flood = 0;
        }

        while (this.spawned < wave.length && wave[this.spawned].at <= this.elapsed) {
            const openingRoute = this.spawned === 0 ? this.scheduledWeather?.openingRoute : undefined;
            const { enemy: id, healthMultiplier } = wave[this.spawned++];
            const profile = csv.getEnemy(id);
            const hp = Math.max(1, Math.round(profile.hp * healthMultiplier));
            if (profile.boss) this.bossEntered = true;
            const riverRoute = profile.ability === 'skiff' || profile.ability === 'leviathan';
            this.enemies.push({
                id, openingRoute: riverRoute ? [0, 1, 8] : openingRoute,
                road: this.chooseRoad(0), progress: 0, hp, maxHp: hp,
                travel: 0, chill: 0,
            });
        }

        for (const bridge of this.bridges) {
            bridge.launchDelay -= dt;
            if (this.landingBlocked(bridge.landing)) {
                // A flood or a new rockslide can cut off yesterday's landing.
                // Vehicles already on deck finish crossing; the queue stays ashore.
                for (const enemy of this.enemies) {
                    if (enemy.bridge === bridge && !enemy.travel) enemy.bridge = undefined;
                }
                continue;
            }
        }
        this.updateConvoy(dt);
        this.enemies = this.enemies.filter(enemy => this.moveEnemy(enemy, dt));

        this.fireTowers(dt);
        this.enemies = this.enemies.filter(enemy => enemy.hp > 0);
        // Resolve casualties before giving surviving builders any construction time.
        for (const bridge of this.bridges) {
            if (bridge.build < 1 && this.enemies.some(e => e.bridge === bridge)) {
                bridge.build = Math.min(1, bridge.build + dt / bridgeSeconds);
            }
        }
        this.bridges = this.bridges.filter(b => b.build === 1 || this.enemies.some(e => e.bridge === b));

        if (this.base === 0) {
            this.state = 'lost';
        } else if (this.levelId === 8 ? this.elapsed >= 60 - 1e-6 && !this.boss && !this.bossPending :
            this.spawned === wave.length && this.enemies.length === 0
            && (this.wave === this.waveCount || this.weather !== 'rain' || this.flood === 1 || this.clearingWeather)) {
            this.state = this.wave === this.waveCount ? 'won' : 'ready';
            this.coins += csv.getEconomy().waveCoins;
            if (this.state === 'ready' && this.currentWeather !== this.openingWeather && !this.clearingWeather) {
                this.clearingElapsed = 0;
                this.clearingFlood = this.flood;
            }
        }
    }

    private updateSandDrift(dt: number) {
        const target = this.currentWeather.storm ? this.weatherStrength : 0;
        if (target > 0 && this.sandDrift < .01) this.sandCenter = .5 + this.wind.x * .13 + this.wind.y * .05;
        const difference = target - this.sandDrift;
        this.sandDrift += Math.sign(difference) * Math.min(Math.abs(difference), dt * (difference > 0 ? .29 : .13));
        if (!this.sandBlock && this.sandDrift >= .67) {
            const length = this.roads[3].length;
            this.sandBlock = { road: 3, start: length * (this.sandCenter - .08), end: length * (this.sandCenter + .08) };
            this.roadblocks.push(this.sandBlock);
        } else if (this.sandBlock && this.sandDrift < .48) {
            const old = this.sandBlock;
            this.sandBlock = undefined;
            this.roadblocks = this.roadblocks.filter(block => block !== old);
            for (const enemy of this.enemies) {
                if (enemy.road === old.road && enemy.bridge && enemy.travel === 0) enemy.bridge = undefined;
            }
        }
    }

    private updateConvoy(dt: number) {
        for (const tower of this.towers) {
            tower.jam = Math.max(0, (tower.jam ?? 0) - dt);
            tower.chilled = false;
        }
        const boss = this.boss;
        const guard = boss && csv.getEnemy(boss.id).ability === 'marshal' ? this.position(boss) : undefined;
        for (const e of this.enemies) {
            const skill = csv.getEnemy(e.id).ability;
            const age = e.age ?? 0;
            e.age = age + dt;
            e.armored = !!guard && e !== boss && inRange(guard, this.position(e), 105);
            if (e.dodged) e.dodged = Math.max(0, e.dodged - dt);
            if (e.repaired) e.repaired = Math.max(0, e.repaired - dt);
            if (!skill) continue;
            const tick = (period: number) => Math.floor(age / period) < Math.floor(e.age! / period);
            if (skill === 'jet' || skill === 'scorpion') {
                e.dashing = skill === 'jet' ? e.age % 4 >= 3 : e.age % 5 >= 3.5;
            }
            if (skill === 'medic' && tick(3)) {
                const center = this.position(e);
                for (const ally of this.enemies) {
                    if (ally === e || ally.hp <= 0 || ally.hp >= ally.maxHp || !inRange(center, this.position(ally), 92)) continue;
                    ally.hp = Math.min(ally.maxHp, ally.hp + 10);
                    ally.repaired = .55;
                }
            }
            if (skill === 'forge' && !e.burn && e.hp < e.maxHp) {
                e.hp = Math.min(e.maxHp, e.hp + 12 * dt);
                e.repaired = .15;
            }
            if (skill === 'glacier' || skill === 'oracle' && tick(4)) {
                const [x, y] = this.position(e);
                let nearest: Tower | undefined;
                let distance = Infinity;
                for (const tower of this.towers) {
                    const [tx, ty] = this.pads[tower.pad];
                    const gap = Math.hypot(tx - x, ty - y);
                    if (skill === 'glacier' && gap <= 120) tower.chilled = true;
                    if (gap < distance) { distance = gap; nearest = tower; }
                }
                if (skill === 'oracle' && nearest) nearest.jam = 1.6;
            }
            if ((skill === 'breach' || skill === 'overmind') && !e.enraged && e.hp <= e.maxHp / 2) {
                e.enraged = true;
                e.shield = skill === 'breach' ? 180 : 125;
                e.age = 0;
            } else if (skill === 'overmind' && e.enraged && tick(5)) e.shield = 125;
        }
    }

    private fireTowers(dt: number) {
        for (const tower of this.towers) {
            if (this.offline(tower.id) || tower.pad === this.disconnectedPad) continue;
            if (tower.jam) continue;
            tower.cooldown -= tower.chilled ? dt * .6 : dt;
            if (tower.cooldown > 0) continue;
            const from = this.pads[tower.pad];
            const profile = csv.getTower(tower.id);
            const range = this.towerRange(tower.id);

            if (this.fireAtBridge(tower, from)) continue;

            const mountain = this.mountains.find(m => m.marked && inRange(from, m.target, range));
            if (mountain) {
                tower.cooldown = profile.interval;
                mountain.health = Math.max(0, mountain.health - profile.mountainDamage);
                this.recordShot(tower, mountain.target);
                if (!mountain.health) mountain.marked = false;
                continue;
            }

            let enemy: Enemy | undefined;
            for (const target of this.enemies) {
                if (target.hp <= 0 || !inRange(from, this.position(target), range)) continue;
                if (profile.attack === 'sniper') {
                    if (!enemy || target.hp > enemy.hp) enemy = target;
                } else if (profile.attack === 'naval') {
                    if (!enemy) enemy = target;
                    if (csv.getEnemy(target.id).amphibious) { enemy = target; break; }
                } else if (profile.attack === 'radar') {
                    if (!enemy || (target.exposed ?? 0) < (enemy.exposed ?? 0)) enemy = target;
                    if (!enemy.exposed) break;
                } else { enemy = target; break; }
            }
            if (!enemy) continue;
            tower.cooldown = profile.interval * (this.levelId === 5 && tower.id === 'cannon' ? .7 : 1);
            this.attackVehicles(tower, enemy, range);
        }
    }

    private recordShot(tower: Tower, to: Point, hits = [to], radius = 0) {
        const { attack } = csv.getTower(tower.id);
        const duration = attack === 'pulse' || attack === 'missile' || attack === 'frost' ? .44 : attack === 'blast' ? .34 : attack === 'rapid' ? .14 : .22;
        this.shots.push({ from: this.pads[tower.pad], to, attack, hits, radius, range: this.towerRange(tower.id), life: duration, duration });
    }

    private attackVehicles(tower: Tower, primary: Enemy, range: number) {
        const { attack, damage } = csv.getTower(tower.id);
        const from = this.pads[tower.pad];
        const aim = this.position(primary);
        const economy = csv.getEconomy();
        const hits: Point[] = [];
        const hit = (enemy: Enemy, point: Point, multiplier = 1) => {
            hits.push(point);
            const skill = csv.getEnemy(enemy.id).ability;
            if (skill === 'spectre') {
                enemy.hitsTaken = (enemy.hitsTaken ?? 0) + 1;
                if (!enemy.exposed && attack !== 'radar' && enemy.hitsTaken % 4 === 0) {
                    enemy.dodged = .3;
                    return;
                }
            }
            if (enemy.armored) multiplier *= .7;
            if (skill === 'jammer' && !enemy.exposed && attack !== 'radar' && !inRange(from, point, 110)) multiplier *= .6;
            if (skill === 'leviathan' && enemy.road === riverCrossing.road) {
                const [start, end] = riverBounds(this.flood);
                if (enemy.progress > start && enemy.progress < end && this.weather !== 'ice') multiplier *= .6;
            }
            let amount = Math.max(1, Math.round(damage * multiplier * (enemy.exposed ? 1.35 : 1)) - (skill === 'bulwark' ? 4 : 0));
            if (enemy.shield) {
                const absorbed = Math.min(amount, enemy.shield);
                enemy.shield -= absorbed;
                amount -= absorbed;
            }
            enemy.hp -= amount;
            if (enemy.hp <= 0) this.coins += economy.killCoins;
            return true;
        };
        // One hit bonus per volley, even when several vehicles are destroyed.
        if (damage > 0) this.coins += economy.hitCoins;
        if (attack === 'rail') {
            const dx = aim[0] - from[0], dy = aim[1] - from[1];
            const length = Math.hypot(dx, dy) || 1;
            const end: Point = [from[0] + dx * range / length, from[1] + dy * range / length];
            const targets = [];
            for (const enemy of this.enemies) {
                if (enemy.hp <= 0) continue;
                const point = this.position(enemy);
                const { distance, along } = project(point, from, end);
                if (distance <= 12 && inRange(from, point, range)) targets.push({ enemy, point, along });
            }
            targets.sort((a, b) => a.along - b.along);
            targets.forEach(({ enemy, point }, i) => hit(enemy, point, 1 + .25 * Math.min(4, i)));
            this.recordShot(tower, end, hits);
            return;
        }
        if (attack === 'flame' || attack === 'scatter' || attack === 'pulse' || attack === 'missile') {
            const dx = aim[0] - from[0], dy = aim[1] - from[1];
            const length = Math.hypot(dx, dy);
            const apply = (target: Enemy, point: Point) => {
                if (hit(target, point, attack === 'scatter' && inRange(from, point, 70) ? 2 : 1)) {
                    if (attack === 'pulse') target.stun = .55;
                    if (attack === 'flame') target.burn = 2;
                }
            };
            apply(primary, aim);
            for (const target of this.enemies) {
                if (target === primary || target.hp <= 0) continue;
                const point = this.position(target);
                if (!inRange(from, point, range)) continue;
                if (attack === 'flame' || attack === 'scatter') {
                    const x = point[0] - from[0], y = point[1] - from[1];
                    const threshold = attack === 'flame' ? .91 : .8;
                    if (x * dx + y * dy < threshold * length * Math.hypot(x, y)) continue;
                }
                apply(target, point);
                if (attack === 'missile' && hits.length === 3) break;
            }
            this.recordShot(tower, aim, hits, attack === 'pulse' ? range : 0);
            return;
        }
        const connected = hit(primary, aim, attack === 'naval' && csv.getEnemy(primary.id).amphibious ? 2 : 1);
        if (attack === 'radar') primary.exposed = 3;
        let end = aim;
        let radius = 0;
        if (attack === 'chain') {
            const struck = new Set([primary]);
            let last = aim;
            while (struck.size < 4) {
                let nearest: Enemy | undefined;
                let distance = 76;
                for (const enemy of this.enemies) {
                    if (enemy.hp <= 0 || struck.has(enemy)) continue;
                    const point = this.position(enemy);
                    const gap = Math.hypot(point[0] - last[0], point[1] - last[1]);
                    if (gap <= distance) {
                        nearest = enemy;
                        distance = gap;
                    }
                }
                if (!nearest) break;
                last = this.position(nearest);
                hit(nearest, last, Math.pow(.75, struck.size));
                struck.add(nearest);
            }
        } else if (attack === 'pierce' || attack === 'frost' || attack === 'blast' || attack === 'split') {
            if (attack === 'pierce') {
                const dx = aim[0] - from[0], dy = aim[1] - from[1];
                const scale = range / (Math.hypot(dx, dy) || 1);
                end = [from[0] + dx * scale, from[1] + dy * scale];
            } else if (attack === 'frost') {
                if (connected && csv.getEnemy(primary.id).ability !== 'plow') primary.chill = 1.6;
                radius = range;
            } else if (attack === 'blast') radius = 55;
            for (const enemy of this.enemies) {
                if (enemy === primary || enemy.hp <= 0) continue;
                const point = this.position(enemy);
                if (attack === 'blast') {
                    if (inRange(aim, point, radius)) hit(enemy, point, .5);
                } else if (inRange(from, point, range)) {
                    if (attack === 'split') {
                        hit(enemy, point, .6);
                        break;
                    }
                    if (attack === 'pierce' && project(point, from, end).distance <= 13) hit(enemy, point, .6);
                    if (attack === 'frost') {
                        if (hit(enemy, point) && csv.getEnemy(enemy.id).ability !== 'plow') enemy.chill = 1.6;
                    }
                }
            }
        }
        this.recordShot(tower, end, hits, radius);
    }

    private fireAtBridge(tower: Tower, from: Point) {
        const profile = csv.getTower(tower.id);
        for (const bridge of this.bridges) {
            if (!bridge.marked) continue;
            const to = bridgeTarget(from, bridge, this.towerRange(tower.id));
            if (!to) continue;
            tower.cooldown = profile.interval;
            this.recordShot(tower, to);
            bridge.health = Math.max(0, bridge.health - profile.bridgeDamage);
            if (!bridge.health) this.destroyBridge(bridge);
            return true;
        }
        return false;
    }

    private destroyBridge(bridge: EnemyBridge) {
        bridge.marked = false;
        this.bridges = this.bridges.filter(b => b !== bridge);
        let lost = 0;
        for (const enemy of this.enemies) {
            if (enemy.bridge !== bridge) continue;
            const onRamp = bridge.approach[0] < bridge.from[0] && this.position(enemy)[0] > bridge.approach[0];
            if ((enemy.travel > 0 || onRamp) && enemy.hp > 0) {
                enemy.hp = 0;
                lost++;
            }
            enemy.bridge = undefined;
            enemy.travel = 0;
        }
        this.bridgeImpacts.push({ at: bridgePoint(bridge, 0.5), life: 1, lost });
    }

    private chooseRoad(node: number): number {
        const choices = (this.desert ? desertOutgoing : forestOutgoing)[node];
        if (choices.length === 1) return choices[0];
        return choices[Math.floor(this.random() * choices.length)];
    }

    // Compare only forward landing sites. A pile farther along the new route is
    // still discovered by the vehicle when it actually reaches that pile.
    private nearestLanding(source: RoadPosition): RoadPosition {
        const from = this.position(source);
        let nearest: RoadPosition | undefined;
        let distance = Infinity;
        for (const route of this.desert ? desertBypasses : routes) {
            if (route.indexOf(source.road) >= 0) continue;
            for (const road of route) {
                const segment = this.roads[road];
                const a = this.points[segment.from], b = this.points[segment.to];
                if (b[0] < from[0]) continue;
                let progress = segment.sections ? this.projectForward(from, segment.sections)
                    : Math.max(project(from, a, b).along, segment.length * (from[0] - a[0]) / (b[0] - a[0]));
                if (!this.desert && road === riverCrossing.road && this.flood >= closureLevel
                    && progress >= riverCrossing.start - 10 && progress < riverCrossing.end + 10) {
                    progress = riverCrossing.end + 10;
                }
                for (const pile of this.roadblocks) {
                    if (pile.road === road && progress >= pile.start - 10 && progress < pile.end + 10) {
                        progress = pile.end + 10;
                    }
                }
                if (progress > segment.length) continue;
                const to = this.position({ road, progress });
                const span = Math.hypot(from[0] - to[0], from[1] - to[1]);
                if (span > 0 && span < distance) {
                    nearest = { road, progress };
                    distance = span;
                }
            }
        }
        // Each blockable branch has a parallel bypass before the next merge.
        return nearest!;
    }

    private projectForward(from: Point, sections: readonly RoadSection[]) {
        let best = Infinity, progress = Infinity;
        for (const section of sections) {
            if (section.b[0] < from[0]) continue;
            const { a, b, length, start } = section;
            const projected = project(from, a, b).along;
            const along = Math.max(projected, length * (from[0] - a[0]) / (b[0] - a[0]));
            const t = along / length;
            const distance = Math.hypot(a[0] + (b[0] - a[0]) * t - from[0], a[1] + (b[1] - a[1]) * t - from[1]);
            if (distance < best) { best = distance; progress = start + along; }
        }
        return progress;
    }

    private landingBlocked({ road, progress }: RoadPosition) {
        if (road === riverCrossing.road && this.flood >= closureLevel) {
            const [start, end] = riverBounds(this.flood);
            return progress >= start && progress < end;
        }
        return this.roadblocks.some(p => p.road === road && progress >= p.start && progress < p.end);
    }

    private joinBridge(enemy: Enemy) {
        const { road, progress } = enemy;
        // As the water rises, extend the approach to the same work site.
        const approach = road === riverCrossing.road ? riverBounds(closureLevel)[0] - riverCrossing.start : 0;
        const existing = this.bridges.find(b => b.entry.road === road
            && b.entry.progress >= progress && b.entry.progress - progress <= approach);
        const from = this.position(enemy);
        if (existing && this.landingBlocked(existing.landing)) {
            // Rebuild at this site only after the last vehicle has left the old span.
            if (this.enemies.some(e => e.bridge === existing && e.travel)) return;
            this.bridges = this.bridges.filter(b => b !== existing);
        } else if (existing) {
            if (from[0] < existing.approach[0]) existing.approach = from;
            enemy.bridge = existing;
            return;
        }
        const landing = this.nearestLanding(enemy);
        const to = this.position(landing);
        enemy.bridge = {
            entry: { road, progress }, landing, from, approach: from, to,
            length: Math.hypot(from[0] - to[0], from[1] - to[1]),
            build: 0, health: bridgeIntegrity, marked: false, launchDelay: 0,
        };
        this.bridges.push(enemy.bridge);
    }

    private crossBridge(enemy: Enemy, bridge: EnemyBridge, dt: number) {
        if (bridge.build < 1) return;
        const step = this.enemySpeed(enemy.id) * dt;
        if (enemy.progress < bridge.entry.progress) {
            enemy.progress = Math.min(bridge.entry.progress, enemy.progress + step);
            return;
        }
        if (!enemy.travel) {
            if (bridge.launchDelay > 0) return;
            bridge.launchDelay = 0.52;
        }
        enemy.travel += step;
        if (enemy.travel < bridge.length) return;
        enemy.road = bridge.landing.road;
        enemy.progress = bridge.landing.progress;
        enemy.bridge = undefined;
        enemy.travel = 0;
    }

    private moveEnemy(enemy: Enemy, dt: number): boolean {
        if (enemy.exposed) enemy.exposed = Math.max(0, enemy.exposed - dt);
        if (enemy.burn) {
            enemy.hp -= 12 * Math.min(dt, enemy.burn);
            enemy.burn = Math.max(0, enemy.burn - dt);
            if (enemy.hp <= 1e-6) {
                this.coins += csv.getEconomy().killCoins;
                return false;
            }
        }
        const stopped = Math.min(enemy.stun ?? 0, dt);
        if (stopped) enemy.stun = Math.max(0, (enemy.stun ?? 0) - dt);
        const chilledTime = Math.min(enemy.chill, dt);
        enemy.chill -= chilledTime;
        dt -= stopped + Math.max(0, chilledTime - stopped) * .4;
        if (dt <= 0) return true;
        const profile = csv.getEnemy(enemy.id);
        const road = this.roads[enemy.road];
        const crossing = !this.desert && enemy.road === riverCrossing.road;
        const [waterEntry, waterExit] = riverBounds(this.flood);
        // Roll once per vehicle when it first enters the flooded bank's gust zone.
        if (crossing && !enemy.gustChecked && !enemy.travel && this.flood >= closureLevel && this.wind.y > 0
            && enemy.progress >= riverCrossing.start - 26 && enemy.progress <= waterEntry) {
            enemy.gustChecked = true;
            if (this.random() < .03 * this.wind.y) {
                enemy.bridge = undefined;
                enemy.progress = waterEntry + 8;
                this.floodImpacts.push({ at: this.position(enemy), life: .5, gust: true });
            }
        }
        const inWater = crossing && enemy.progress > waterEntry && enemy.progress < waterExit;

        if (enemy.bridge && crossing && this.flood < closureLevel && enemy.travel === 0) {
            enemy.bridge = undefined;
        }
        const bridge = enemy.bridge;
        const onDeck = !!bridge && (enemy.travel > 0 || (bridge.build === 1
            && bridge.approach[0] < bridge.from[0] && this.position(enemy)[0] > bridge.approach[0]
            && this.position(enemy)[0] <= bridge.from[0]));
        const flooded = this.weather === 'rain' && this.flood > 0 && inWater && !onDeck;
        const submerged = flooded && !profile.amphibious;
        if (submerged) enemy.bridge = undefined;
        if (submerged && this.flood === 1) {
            this.floodImpacts.push({ at: this.position(enemy), life: 0.85 });
            this.drowned++;
            return false;
        }
        if (enemy.bridge) {
            this.crossBridge(enemy, enemy.bridge, dt);
            return true;
        }

        let terrain: Terrain = 'road';
        if (this.desert) terrain = enemy.road >= 2 && enemy.road <= 4 ? 'sand' : 'gravel';
        else if (inWater) terrain = flooded ? 'water' : this.weather === 'ice' ? 'ice' : 'ford';
        else if (enemy.road >= 2 && enemy.road <= 4) terrain = this.weather === 'rain' ? 'mud' : 'forest';
        else if (highRoads.indexOf(enemy.road) >= 0) terrain = 'highland';
        const wetForest = terrain === 'forest' && this.currentWeather.atmosphere === 'drizzle';
        const factor = submerged ? .78 : wetForest
            ? ((profile.terrain.forest ?? 1) + (profile.terrain.mud ?? 1)) / 2
            : profile.terrain[terrain] ?? 1;
        const hotSand = terrain === 'sand' && (this.currentWeather.atmosphere === 'heat' || this.currentWeather.heatDust)
            ? 1 - .15 * this.weatherStrength : 1;
        const downhill = this.levelId === 4 && enemy.road === 7 && this.weather === 'ice';
        const floodedUnderpass = this.levelId === 3 && this.weather === 'rain' && enemy.road === 3;
        const boost = enemy.dashing ? 1.8 : enemy.enraged && profile.ability === 'overmind' ? 1.4 : 1;
        const speed = boost * (downhill ? 1.45 : floodedUnderpass ? .6 : 1);
        let nextProgress = enemy.progress + this.enemySpeed(enemy.id, enemy.road) * factor * hotSand * speed * dt;
        if (this.bridges.length && (crossing || highRoads.indexOf(enemy.road) >= 0
            || this.sandBlock?.road === enemy.road)) {
            // Queue on the approach instead of stacking several sprites on the builder.
            for (const front of this.enemies) {
                if (crossing && profile.amphibious && front.bridge) continue;
                if (front.road === enemy.road && !front.travel && front.progress > enemy.progress) {
                    nextProgress = Math.min(nextProgress, Math.max(enemy.progress, front.progress - 42));
                }
            }
        }
        if (crossing && !profile.amphibious && !submerged && this.flood >= closureLevel && enemy.progress <= waterEntry
            && nextProgress >= riverCrossing.start) {
            // Use the high-water bank so rising water cannot reach the work site.
            enemy.progress = Math.max(enemy.progress, riverCrossing.start);
            this.joinBridge(enemy);
            return true;
        }

        const block = this.roadblocks.find(pile => pile.road === enemy.road
            && enemy.progress < pile.end && nextProgress >= pile.start);
        if (block) {
            enemy.progress = Math.max(enemy.progress, block.start);
            this.joinBridge(enemy);
            return true;
        }

        enemy.progress = nextProgress;
        if (enemy.progress < road.length) return true;
        if (road.to === exit) {
            this.base = Math.max(0, this.base - profile.attack);
            return false;
        }
        enemy.road = enemy.openingRoute?.find(edge => this.roads[edge].from === road.to) ?? this.chooseRoad(road.to);
        enemy.progress = 0;
        return true;
    }
}

