import {
    _decorator, Color, Component, director, EventTouch, Graphics, Label, Node, TextAsset,
    ResolutionPolicy, instantiate, Prefab, Sprite, SpriteFrame, UIOpacity, UITransform, Vec3, view,
} from 'cc';
import {
    bridgeHalfWidth, bridgeIntegrity, bridgePoint, bridgeTarget, closureLevel, DefenseGame, EnemyBridge,
    inRange, Mountain, mountainIntegrity, Point, points, roads,
    bulletinSeconds, radarSeconds, riverBounds, riverCrossing, Weather, windDirections,
} from '../Gameplay/DefenseGame';
import { RockfallPhysics } from '../Gameplay/RockfallPhysics';
import { CsvManager, EnemyId, TowerId } from '../Config/CsvManager';
import { ArmoryUI, armoryId } from '../UI/Screens/ArmoryUI';
import { LevelSelectUI, battleScreenId, desertLevel, forestLevel, levelSelectId } from '../UI/Screens/LevelSelectUI';
import { BattleScreenUI } from '../UI/Screens/BattleScreenUI';
import { UIManager } from '../UI/Core/UIManager';
import { ResourceManager } from '../Resources/ResourceManager';
import { uiPart } from '../UI/Core/PrefabUI';

const csv = CsvManager.instance;

const { ccclass, property } = _decorator;
let launchLevel: number | undefined;
const width = 1280;
const height = 720;
const uiManager = UIManager.instance;
const assets = ResourceManager.instance;
const weatherColor: Record<Weather, string> = { clear: '#f4ce89', rain: '#79d9fb', ice: '#b8eefa' };
const crossingRoad = roads[riverCrossing.road];
const [, crossingY] = points[crossingRoad.from];
const buildHint = '点击 ＋ 建造炮台，点击西山或东山标记落石目标';
// River samples run from the upstream edge of the map to its downstream edge.
const riverAxis: Point[] = [
    [432, 607], [438, 578], [453, 546], [480, 513], [494, 489], [503, 461],
    [499, 430], [487, 393], [476, 366], [473, 340], [471, 317], [451, 283],
    [424, 245], [419, 210], [426, 180], [444, 145], [467, 111], [479, 86],
];
const shoreScale = [1.24, 1.14, 1.05, 0.98, 0.90, 0.94, 1.10, 1.18, 1.08,
    1, 0.99, 1.13, 1.14, 0.94, 0.88, 0.92, 1.12, 1.27];

function riverAt(y: number, halfWidth: number): readonly [number, number] {
    for (let i = 1; i < riverAxis.length; i++) {
        const [nextX, nextY] = riverAxis[i];
        if (y < nextY) continue;
        const [x, previousY] = riverAxis[i - 1];
        const t = (previousY - y) / (previousY - nextY);
        return [x + (nextX - x) * t, (shoreScale[i - 1] + (shoreScale[i] - shoreScale[i - 1]) * t) * halfWidth];
    }
    return [riverAxis[riverAxis.length - 1][0], shoreScale[shoreScale.length - 1] * halfWidth];
}

function noise(index: number, salt: number) {
    const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
    return value - Math.floor(value);
}

const rain = Array.from({ length: 340 }, (_, i) => {
    const river = i < 58;
    const y = 103 + noise(i, 2) * 456;
    const [center, span] = riverAt(y, 33);
    return {
        x: river ? center + (noise(i, 1) - 0.5) * span * 1.8 : 55 + noise(i, 1) * 865,
        y,
        phase: noise(i, 3),
        period: 0.52 + noise(i, 4) * 0.88,
        fall: 48 + noise(i, 5) * 44,
        river,
    };
});


@ccclass('WeatherDefense')
export class WeatherDefense extends Component {
    @property levelId = 1;
    private get level() { return this.levelId === 2 ? desertLevel : forestLevel; }
    private game = new DefenseGame(Math.random, this.levelId);
    private field!: Graphics;
    private terrain!: Sprite;
    private routeLayer!: Graphics;
    private riverLayer!: Graphics;
    private bridgeLayer!: Graphics;
    private bridgeBadges = new Map<EnemyBridge, Point>();
    private mountainLayer!: Graphics;
    private rockLayer!: Graphics;
    private rockfall!: RockfallPhysics;
    private mountainLabels: Label[] = [];
    private mountainKey = '';
    private unitLayer!: Node;
    private baseSprite!: Sprite;
    private unitShadows!: Graphics;
    private controls!: Graphics;
    private controlLabels: Label[] = [];
    private paused = false;
    private speed = 1;
    private showLegend = false;
    private legend!: Label;
    private legendBacking!: Graphics;
    private sceneReady = false;
    private gameScreen!: BattleScreenUI;
    private effects!: Graphics;
    private actors!: Graphics;
    private crossing!: Label;
    private hud!: Label;
    private weather!: Label;
    private radar!: Graphics;
    private bulletinTitle!: Label;
    private bulletinDetail!: Label;
    private message!: Label;
    private action!: Label;
    private status = buildHint;
    private mapKey = '';
    private clock = 0;
    private riverTravel = 0;
    private sandTravelX = 0;
    private sandTravelY = 0;
    private terrainFrames: Partial<Record<Weather, SpriteFrame>> = {};
    private clearingTerrain!: Sprite;
    private clearingOpacity!: UIOpacity;
    private enemyFrames: Partial<Record<EnemyId, SpriteFrame>> = {};
    private towerFrames = new Map<TowerId, SpriteFrame>();
    private selectedPad = -1;
    private towerPage = 0;
    private towerMenu!: Graphics;
    private towerMenuTitle!: Label;
    private towerOptions: Label[] = [];
    private armory!: ArmoryUI;
    private levelSelect!: LevelSelectUI;
    private shopButton!: Label;
    private levelButton!: Label;
    private enteredLevel = false;
    private get shopOpen() { return uiManager.isOpen(armoryId); }
    private get choosingLevel() { return uiManager.isOpen(levelSelectId); }
    private waveCountdown!: Label;
    private countdownBacking!: Graphics;
    private battlefield!: Node;
    private enemySprites = new Map<DefenseGame['enemies'][number], Sprite>();
    private towerSprites = new Map<DefenseGame['towers'][number], Sprite>();

    start() {
        view.setDesignResolutionSize(width, height, ResolutionPolicy.SHOW_ALL);
        void this.initialize().catch(error => {
            if (!this.isValid) return;
            this.label('界面资源加载失败 · ' + error.message, 640, 360, 19, '#fff3d1').node.setParent(this.node);
            console.error(error);
        });
    }

    private async initialize() {
        const prefabs = await assets.loadFolder({ path: 'ui/prefabs' }, Prefab);
        if (!this.isValid) return;
        this.game = new DefenseGame(Math.random, this.levelId);
        const screen = this.child('Game screen');
        this.gameScreen = screen.addComponent(BattleScreenUI);
        const mount = (name: string, parent = screen) => {
            const prefab = prefabs.find(asset => asset.name === name);
            if (!prefab) throw new Error('缺少 UI 预制体：' + name);
            const node = instantiate(prefab);
            node.setParent(parent);
            return node;
        };
        this.battlefield = this.child('Full-screen battlefield');
        this.battlefield.setPosition((640 - 492) * width / 924, (360 - 346.5) * height / 521);
        this.battlefield.setScale(width / 924, height / 521, 1);
        this.field = this.child('Map').addComponent(Graphics);
        this.terrain = this.makeSprite('Terrain texture', 492, 346.5, 924, 521);
        this.clearingTerrain = this.makeSprite('Clearing sky terrain', 492, 346.5, 924, 521);
        this.clearingOpacity = this.clearingTerrain.node.addComponent(UIOpacity);
        this.routeLayer = this.child('Roads').addComponent(Graphics);
        this.riverLayer = this.child('River and crossings').addComponent(Graphics);
        this.mountainLayer = this.child('Mountain relief').addComponent(Graphics);
        this.bridgeLayer = this.child('Enemy field bridges').addComponent(Graphics);
        this.rockfall = new RockfallPhysics(this.child('Rockfall rigid bodies'));
        this.unitShadows = this.child('Unit shadows').addComponent(Graphics);
        this.unitLayer = this.child('Unit Sprites');
        this.baseSprite = this.makeSprite('Concrete outpost', ...this.game.points[7], 68, 68, this.unitLayer);
        this.rockLayer = this.child('Rolling rocks').addComponent(Graphics);
        this.effects = this.child('Weather Effects').addComponent(Graphics);
        this.actors = this.child('Actors').addComponent(Graphics);
        const stoneBridge = this.label(this.game.desert ? '北侧岩脊' : '高地石桥', this.game.desert ? 680 : 550, this.game.desert ? 536 : 477, 15, '#e2e8d4');
        this.mountainLabels = this.game.mountains.map(({ target: [x, y], inward }) =>
            this.label('', x - inward * 40, y, 15, '#fff2cf'));
        this.crossing = this.label('', 528, 391, 16, '#e3faff');
        const woodBridge = this.label(this.game.desert ? '西南沙沟' : '林道便桥', this.game.desert ? 290 : 535, this.game.desert ? 132 : 150, 15, '#fff0cb');
        const entrance = this.label('入口', this.game.points[0][0], this.game.points[0][1] - 45, 15, '#ffdcad');
        const base = this.label('基地', this.game.points[7][0], this.game.points[7][1] - 45, 15, '#d4fbef');
        for (const node of [this.field.node, this.terrain.node, this.clearingTerrain.node, this.routeLayer.node, this.riverLayer.node,
            this.mountainLayer.node, this.bridgeLayer.node, this.unitShadows.node, this.unitLayer,
            this.rockLayer.node, this.effects.node, this.actors.node, stoneBridge.node,
            ...this.mountainLabels.map(label => label.node), this.crossing.node, woodBridge.node, entrance.node, base.node]) {
            node.setParent(this.battlefield);
        }
        const hud = mount('battle-hud');
        this.controls = uiPart(hud, 'Backdrop', Graphics);
        this.hud = uiPart(hud, 'Stats', Label);
        this.weather = uiPart(hud, 'Weather', Label);
        this.action = uiPart(hud, 'Action', Label);
        this.message = uiPart(hud, 'Message', Label);
        this.controlLabels = ['Pause', 'Speed', 'Legend'].map(name => uiPart(hud, name, Label));
        this.shopButton = uiPart(hud, 'Armory', Label);
        this.levelButton = uiPart(hud, 'LevelSelect', Label);
        const towerPanel = mount('tower-panel');
        this.towerMenu = uiPart(towerPanel, 'Backdrop', Graphics);
        this.towerMenuTitle = uiPart(towerPanel, 'Title', Label);
        this.towerOptions = [0, 1, 2].map(i => uiPart(towerPanel, 'Option' + i, Label));
        const legend = mount('map-legend');
        this.legendBacking = uiPart(legend, 'Backdrop', Graphics);
        this.legend = uiPart(legend, 'Detail', Label);
        const countdown = mount('wave-countdown');
        this.countdownBacking = uiPart(countdown, 'Backdrop', Graphics);
        this.waveCountdown = uiPart(countdown, 'Count', Label);
        const input = this.child('Input');
        input.on(Node.EventType.TOUCH_END, this.tap, this);
        const bulletin = mount('weather-bulletin');
        this.radar = uiPart(bulletin, 'Backdrop', Graphics);
        this.bulletinTitle = uiPart(bulletin, 'Title', Label);
        this.bulletinDetail = uiPart(bulletin, 'Detail', Label);
        this.armory = mount('armory').addComponent(ArmoryUI);
        this.armory.initialize(() => this.game, () => {
            this.status = '购买完成 · 点击空塔位部署库存炮台';
        });
        this.gameScreen.initialize();
        this.levelSelect = mount('level-select', this.node).addComponent(LevelSelectUI);
        this.levelSelect.initialize(level => this.selectLevel(level), this.levelId);
        uiManager.open(levelSelectId);
        this.status = '正在读取 CSV 配置…';
        this.sceneReady = true;
        csv.load(async table => (await assets.loadAsset(`config/${table}`, TextAsset)).text).then(() => {
            if (!this.isValid) return;
            this.game = new DefenseGame(Math.random, this.levelId);
            this.loadArt();
            this.status = buildHint;
            if (this.levelId === launchLevel || this.game.desert) {
                launchLevel = undefined;
                this.selectLevel(this.levelId);
            }
            this.refresh();
        }).catch(error => {
            if (!this.isValid) return;
            this.status = `配置加载失败 · ${error.message}`;
            this.refresh();
        });
        this.refresh();
    }

    update(dt: number) {
        if (!this.sceneReady || !this.gameScreen.isOpen) return;
        const step = Math.min(dt, 0.05);
        this.clock += step;
        if (this.game.desert && this.game.currentWeather.storm) {
            this.sandTravelX += this.game.wind.x * step * 165;
            this.sandTravelY += this.game.wind.y * step * 165;
        }
        if (this.game.weather !== 'ice' || this.game.clearingWeather) {
            const wind = this.game.wind;
            this.riverTravel += step * (69 + this.game.flood * 83 - wind.y * 17);
        }
        const previousState = this.game.state;
        this.rockfall.setPaused(this.paused || this.choosingLevel || this.shopOpen || !!this.game.bulletin);
        if (!this.paused && !this.choosingLevel) {
            const steps = previousState === 'running' && !this.game.bulletin ? this.speed : 1;
            if (!this.shopOpen && !this.game.bulletin) this.rockfall.step(step, this.game);
            for (let i = 0; i < steps; i++) {
                this.game.step(step, this.shopOpen);
                if (this.game.bulletin || this.game.state !== previousState) break;
            }
        }
        if (previousState === 'running' && this.game.state === 'ready') this.openShop();
        if (previousState === 'ready' && this.game.state === 'running') {
            this.selectedPad = -1;
            this.status = '敌车会在受阻处架桥 · 桥建成后可点击标记';
        }
        this.refresh();
    }

    private child(name: string, x = 640, y = 360) {
        const node = new Node(name);
        node.layer = this.node.layer;
        (this.gameScreen?.node ?? this.node).addChild(node);
        node.setPosition(x - 640, y - 360);
        node.addComponent(UITransform).setContentSize(width, height);
        return node;
    }

    private makeSprite(name: string, x: number, y: number, w: number, h: number, layer?: Node) {
        const node = this.child(name, x, y);
        if (layer) layer.addChild(node);
        node.getComponent(UITransform)!.setContentSize(w, h);
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        return sprite;
    }

    private loadArt() {
        const applyFrame = (request: Promise<SpriteFrame>, apply: (frame: SpriteFrame) => void) => {
            void request.then(frame => {
                if (this.isValid) apply(frame);
            }).catch(error => console.error(error));
        };
        const weatherStates: Weather[] = this.game.desert ? ['clear'] : ['clear', 'rain', 'ice'];
        for (const weather of weatherStates) {
            applyFrame(assets.loadBundleAsset('battlefield', this.game.desert ? 'terrain/desert/spriteFrame' : `terrain/terrain-${weather}/spriteFrame`, SpriteFrame), frame => {
                this.terrainFrames[weather] = frame;
                if (weather === 'clear') this.clearingTerrain.spriteFrame = frame;
                if (this.game.weather === weather) {
                    this.terrain.spriteFrame = frame;
                    this.drawRoads();
                }
            });
        }
        for (const id of csv.getLevel(this.levelId)!.enemies) {
            applyFrame(assets.loadAsset(`art/enemies/enemy-${id}/spriteFrame`, SpriteFrame), frame => { this.enemyFrames[id] = frame; });
        }
        for (const id of this.game.towerIds) {
            applyFrame(assets.loadAsset(`art/towers/${csv.getTower(id).sprite}/spriteFrame`, SpriteFrame), frame => { this.towerFrames.set(id, frame); });
        }
        applyFrame(assets.loadAsset('art/structures/outpost/spriteFrame', SpriteFrame), frame => { this.baseSprite.spriteFrame = frame; });
    }

    private label(value: string, x: number, y: number, size: number, tint: string) {
        const label = this.child(value || 'Readout', x, y).addComponent(Label);
        label.fontSize = size;
        label.lineHeight = size + 9;
        label.color = new Color(tint);
        label.string = value;
        return label;
    }

    private tap(event: EventTouch) {
        if (!csv.ready || this.game.bulletin) return;
        const ui = event.getUILocation();
        const local = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(ui.x, ui.y));
        const x = local.x + 640;
        const y = local.y + 360;
        if (this.choosingLevel || this.shopOpen) return;
        if (Math.abs(x - 1149) <= 53 && y >= 644 && y <= 686) {
            uiManager.open(levelSelectId);
            this.selectedPad = -1;
            this.refresh();
            return;
        }
        if (this.game.state === 'ready' && Math.abs(x - 972) <= 68 && Math.abs(y - 42) <= 24) {
            this.openShop();
            this.refresh();
            return;
        }
        if (y >= 643 && y <= 688) {
            const control = [742, 860, 978].findIndex(center => Math.abs(x - center) <= 53);
            if (control === 0 && this.game.state === 'running') this.paused = !this.paused;
            if (control === 1) this.speed = this.speed === 2 ? 1 : 2;
            if (control === 2) {
                this.showLegend = !this.showLegend;
                if (this.showLegend) this.selectedPad = -1;
            }
            if (control >= 0) { this.refresh(); return; }
        }
        if (x >= 1060 && x <= 1240 && y >= 17 && y <= 67
            && (this.game.state === 'won' || this.game.state === 'lost')) {
            this.selectedPad = -1;
            uiManager.open(levelSelectId);
            this.refresh();
            return;
        }
        if (y >= 622 && x >= 24 && x <= 622) return;
        const map = this.battlefield.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(ui.x, ui.y));
        const mx = map.x + 640, my = map.y + 360;
        const pad = this.game.pads.findIndex(point => Math.hypot(mx - point[0], my - point[1]) < 28);
        if (this.game.state === 'won' || this.game.state === 'lost') return;
        if (this.selectedPad >= 0 && x >= 998 && x <= 1242) {
            const tower = this.game.towers.find(item => item.pad === this.selectedPad);
            if (!tower && this.game.towerIds.length > 3 && Math.abs(y - 290) < 11) {
                this.towerPage = (this.towerPage + 1) % Math.ceil(this.game.towerIds.length / 3);
                this.refresh();
                return;
            }
            const row = this.towerOptions.findIndex((_, index) => Math.abs(y - this.towerRowY(index)) < 21);
            if (row >= 0) {
                if (tower && row === 1) {
                    const refund = this.game.recycle(this.selectedPad);
                    this.status = `已回收 ${csv.getTower(tower.id).name} · 返还 ${refund} 金`;
                } else if (!tower) {
                    const id = this.game.towerIds[this.towerPage * 3 + row];
                    if (!id) return;
                    this.status = this.game.build(this.selectedPad, id)
                        ? `${csv.getTower(id).name} 已部署` : '库存不足 · 波前可在军械商店购买';
                }
                this.refresh();
                return;
            }
        }
        if (this.showLegend && x >= 992 && y >= 139 && y <= 309) return;
        if (pad < 0) {
            this.selectedPad = -1;
            const bridge = this.game.bridges.find(b => {
                const [bx, by] = this.bridgeBadges.get(b)!;
                return Math.hypot(mx - bx, my - by) <= 21;
            }) || this.game.bridgeAt([mx, my]);
            if (bridge) {
                this.game.toggleBridge(bridge);
                this.refresh();
                return;
            }
            const mountain = this.mountainAt(mx, my);
            if (!mountain) { this.refresh(); return; }
            this.game.toggleMountain(mountain);
            this.status = !mountain.health ? mountain.name + '已坍塌'
                : mountain.marked ? mountain.name + '已标记，附近炮台将优先攻击'
                : '已取消' + mountain.name + '标记';
            this.refresh();
            return;
        }
        this.selectedPad = this.selectedPad === pad ? -1 : pad;
        if (this.selectedPad >= 0) this.showLegend = false;
        this.towerPage = 0;
        this.refresh();
    }

    private towerRowY(index: number) { return 257 - 46 * index; }

    private selectLevel(level: number) {
        if (level !== this.levelId) {
            if (launchLevel !== undefined) return;
            launchLevel = level;
            if (!director.loadScene(level === 2 ? 'DesertDefense' : 'WeatherDefense')) {
                launchLevel = undefined;
                this.status = '关卡场景加载失败';
                this.refresh();
            }
            return;
        }
        this.levelSelect.close();
        this.levelSelect.open(battleScreenId);
        if (!this.enteredLevel || this.game.state === 'won' || this.game.state === 'lost') {
            this.rockfall.reset();
            this.game = new DefenseGame(Math.random, this.levelId);
            this.paused = false;
            this.speed = 1;
            this.showLegend = false;
            this.status = buildHint;
            this.enteredLevel = true;
            this.openShop();
        }
        this.refresh();
    }

    private drawLevelSelection() {
        const canResume = this.enteredLevel && this.game.state !== 'won' && this.game.state !== 'lost';
        const detail = (id: number) => csv.ready ? `${csv.getWaveCount(id)} 波 · ${csv.getLevel(id)?.name}防守` : this.status;
        this.levelSelect.render(csv.ready, canResume, detail(1), detail(2), this.levelId);
    }

    private openShop() {
        this.selectedPad = -1;
        uiManager.open(armoryId);
    }

    private drawTowerMenu() {
        const g = this.towerMenu;
        g.clear();
        const game = this.game;
        const active = this.selectedPad >= 0 && game.state !== 'won' && game.state !== 'lost';
        const tower = active ? game.towers.find(item => item.pad === this.selectedPad) : undefined;
        this.towerMenuTitle.string = tower ? csv.getTower(tower.id).name
            : active ? '选择炮台' : '';
        if (active) {
            this.box(g, 992, 136, 256, 173, '#0c241de8', 12);
            this.line(g, [1010, 278], [1230, 278], '#63836c88', 1);
        }
        if (active && !tower && this.game.towerIds.length > 3) {
            this.towerMenuTitle.string += ` · ${this.towerPage + 1}/${Math.ceil(this.game.towerIds.length / 3)} 点击翻页`;
        }
        this.towerOptions.forEach((label, i) => {
            label.string = '';
            if (!active) return;
            const y = this.towerRowY(i);
            if (tower) {
                const stats = csv.getTower(tower.id);
                if (i === 0) label.string = `伤害 ${stats.damage}  ·  射程 ${Math.round(game.towerRange(tower.id))}  ·  ${stats.interval} 秒`;
                if (i === 1) {
                    this.box(g, 998, y - 19, 244, 38, '#6c4934', 8);
                    label.string = `回收炮台 · 返还 ${game.refundFor(tower.id)} 金`;
                }
                return;
            }
            const id = this.game.towerIds[this.towerPage * 3 + i];
            if (!id) return;
            const stats = csv.getTower(id);
            const affordable = game.inventory(id) > 0;
            this.box(g, 998, y - 21, 244, 42, affordable ? '#2b4c3f' : '#273a32', 8);
            const canHit = affordable && this.canHitMarked(this.game.pads[this.selectedPad], game.towerRange(id));
            this.disc(g, 1013, y + 8, 4, canHit ? '#ffc461' : stats.color);
            label.string = `${stats.name} · 库存 ${game.inventory(id)}\n伤害 ${stats.damage}   射程 ${Math.round(game.towerRange(id))}   ${stats.interval} 秒/发`;
        });
    }

    private canHitMarked(from: Point, range: number) {
        return this.game.mountains.some(m => m.marked && inRange(from, m.target, range))
            || this.game.bridges.some(b => b.marked && bridgeTarget(from, b, range));
    }

    private mountainAt(x: number, y: number) {
        if (y < 481 || y > 607 || x < 30 || x > 954) return;
        // Keep the active river channel and both approaches clear of mountain taps.
        const [center, spread] = riverAt(y, 36 + 52 * this.game.flood);
        if (Math.abs(x - center) <= spread) return;
        return this.game.mountains.find(m => {
            const towardValley = (x - m.target[0]) * m.inward;
            return towardValley <= 110 && towardValley >= -225;
        });
    }

    private refresh() {
        if (this.choosingLevel) {
            this.drawLevelSelection();
            return;
        }
        if (!this.gameScreen.isOpen) return;
        const game = this.game;
        const mapKey = [game.weather, game.state].join('/');
        if (mapKey !== this.mapKey) {
            this.mapKey = mapKey;
            this.terrain.spriteFrame = this.terrainFrames[game.weather] ?? null;
            this.drawMap();
        }
        this.clearingOpacity.opacity = Math.round(game.clearingProgress * 255);
        const floodPercent = Math.floor(game.flood * 100);
        this.crossing.string = game.desert ? '中央峡口' : game.weather === 'ice' ? '结冰渡口'
            : game.flood === 1 ? '渡口已淹没'
            : game.weather === 'rain' ? `渡口水位 ${floodPercent}%` : '浅滩渡口';
        const nearFord = game.bridges.some(b => Math.abs(bridgePoint(b, 0.5)[0] - 528) < 130);
        this.crossing.node.setPosition((game.desert ? 475 : 528) - 640, (game.desert ? 385 : nearFord ? 298 : 391) - 360);
        if (game.desert) this.drawDesert();
        else this.drawRiver();
        this.drawMountain();
        this.drawEnemyBridges();
        this.drawRocks();
        this.drawWeather();
        this.drawActors();
        this.drawTowerMenu();
        this.drawControls();
        this.shopButton.node.active = csv.ready && this.game.state === 'ready';
        this.armory.render();
        this.hud.string = `第 ${this.level.id} 关 · ${(csv.getLevel(this.levelId)?.name ?? this.level.name)}   ${game.wave} / ${this.game.waveCount}\n金币  ${game.coins}    基地  ${game.base}`;
        this.weather.color = new Color(weatherColor[game.weather]);
        const waterStatus = game.flood >= closureLevel ? '渡口已封闭' : '渡口仍可通行';
        this.weather.string = game.weather === 'rain'
            ? `${game.currentWeather.name} · 水位 ${floodPercent}%\n${waterStatus}`
            : game.currentWeather.name;
        if (game.desert && game.currentWeather.storm) this.weather.string += game.roadblocks.length ? '\n西南沙沟已封闭' : '\n沙沟正在积沙';
        if (game.wind.name) this.weather.string += `\n风向 ${game.wind.name}`;
        if (game.clearingWeather) {
            this.weather.string = game.weather === 'rain'
                ? `雨势减弱 · 水位 ${floodPercent}%\n天气逐渐转晴` : '天气逐渐转晴';
        }
        this.drawBulletin();
        const preparation = game.preparationRemaining;
        this.action.string = !csv.ready ? '等待配置' : ({
            ready: preparation === undefined || this.shopOpen ? '波前整备' : `${Math.ceil(preparation)} 秒后开波`,
            running: '防守中', won: '返回选关', lost: '返回选关',
        })[game.state];
        this.drawWaveCountdown(preparation);
        const waiting = game.mountains.filter(m => m.marked &&
            !game.towers.some(t => inRange(this.game.pads[t.pad], m.target, game.towerRange(t.id))));
        const marked = game.bridges.filter(b => b.marked);
        const needsTower = marked.some(b => !game.towers.some(t => bridgeTarget(this.game.pads[t.pad], b, game.towerRange(t.id))));
        const building = game.bridges.find(b => b.build < 1);
        const impact = game.bridgeImpacts[0];
        this.message.string = game.state === 'won' ? `防守成功 · 基地守过了 ${this.game.waveCount} 波进攻`
            : this.paused ? '战斗已暂停 · 点击继续恢复'
            : game.state === 'lost' ? '基地失守 · 试着提前在改道路线上布塔'
            : impact ? (impact.lost ? `敌桥已摧毁 · 桥上 ${impact.lost} 辆敌车坠落` : '敌桥已摧毁')
            : needsTower ? '敌桥已标记 · 在金色塔位建造炮台即可拆桥'
            : marked.length ? '炮台正在优先攻击敌桥 · 再次点击可取消标记'
            : this.rockfall.active ? `落石滚动中 · 已击毁 ${game.crushedEnemies} 辆敌车和 ${game.crushedTowers} 座炮台`
            : game.floodImpacts.some(impact => !impact.gust) ? `洪峰抵达 · ${game.drowned} 辆敌车被洪水淘汰`
            : game.floodImpacts.some(impact => impact.gust) ? '阵风将敌车推入渡口洪水'
            : waiting.length ? '已标记' + waiting.map(m => m.name).join('和') + '，在金色塔位建炮台即可开火'
            : building ? `敌军架桥中  ${Math.floor(building.build * 100)}% · 完工后点击桥面标记`
            : game.bridges.length ? '点击敌桥或准星标记 · 炮台击毁桥梁时，桥上敌车会一起坠落'
            : game.roadblocks.length > 0 ? (game.desert ? '流沙堵住西南沙沟 · 敌车抵达后会就地架桥' : '碎石堵住山道 · 敌车抵达后会就地架桥')
            : this.status;
    }

    private drawWaveCountdown(remaining?: number) {
        const g = this.countdownBacking;
        g.clear();
        this.waveCountdown.node.active = !this.choosingLevel && !this.shopOpen
            && remaining !== undefined && remaining > 0 && remaining <= 3;
        if (!this.waveCountdown.node.active) return;
        const value = Math.ceil(remaining);
        this.waveCountdown.string = String(value);
        this.disc(g, 640, 360, 53, '#0d271fda');
        g.strokeColor = new Color('#e2c288');
        g.lineWidth = 2;
        g.circle(0, 0, 53);
        g.stroke();
    }

    private drawControls() {
        const g = this.controls;
        g.clear();
        this.legend.node.parent!.active = this.showLegend && !this.choosingLevel;
        this.legendBacking.clear();
        if (this.choosingLevel) return;
        this.box(g, 24, 637, 292, 56, '#0b221aeb', 11);
        this.box(g, 328, 622, 294, 80, '#0b221adb', 11);
        this.box(g, 24, 9, 792, 32, '#0b221adc', 8);
        this.box(g, 1060, 17, 180, 50, this.game.state === 'won' || this.game.state === 'lost' ? '#c4e9a8' : '#acc1a3', 10);
        if (csv.ready && !this.choosingLevel) this.box(g, 1097, 644, 104, 42, '#243e34', 9);
        if (csv.ready && this.game.state === 'ready') this.box(g, 904, 18, 136, 48, '#203f34ec', 9);
        const captions = [this.paused ? '继续' : '暂停', `战斗 ×${this.speed}`, this.showLegend ? '关闭图例' : '地图图例'];
        const active = [this.paused, this.speed === 2, this.showLegend];
        for (let i = 0; i < captions.length; i++) {
            const x = 742 + i * 118;
            const enabled = i !== 0 || this.game.state === 'running';
            this.box(g, x - 52, 644, 104, 42, active[i] ? '#3d6250' : '#243e34', 9);
            this.controlLabels[i].string = captions[i];
            this.controlLabels[i].color = new Color(enabled ? '#e2f1e3' : '#94aa9e');
        }
        this.legend.node.active = this.showLegend;
        this.legend.string = this.showLegend && this.game.desert ? '中央峡口 · 汇合后再次分流\n北侧岩脊 · 高位岩道\n西南沙沟 · 沙暴可能封路\n高温 · 松沙和重型车辆减速' : this.showLegend
            ? '高地石路 · 岩崩可能封路\n浅滩渡口 · 涨水或结冰\n林道便桥 · 暴雨泥泞\n金色塔位 · 可打标记目标' : '';
        if (this.showLegend) {
            this.box(this.legendBacking, 992, 139, 256, 170, '#142d25ee', 10);
        }
    }

    private drawMap() {
        const g = this.field;
        g.clear();
        this.box(g, 30, 86, 924, 521, this.game.desert ? '#a77e51' : '#344b39');

        this.drawRoads();
    }

    private drawRoads() {
        const g = this.routeLayer;
        g.clear();
        const rain = this.game.weather === 'rain';
        if (this.game.desert) {
            this.drawDesertRoads(g);
            return;
        }
        this.game.roads.forEach(({ trail, length }, index) => {
            if (!trail) return;
            const high = index >= 5 && index <= 7;
            const forest = index >= 2 && index <= 4;
            const shoulder: Point[] = trail.map(([x, y]) => [x, y - (high ? 8 : 4)]);
            this.trace(g, shoulder, high ? '#18231a69' : '#44332253', high ? 34 : 35);
            const tint = high ? '#88988abc' : rain && forest ? '#675545be' : '#c3ad80bd';
            this.trace(g, trail, tint, 27);
            this.trace(g, trail, high ? '#c7d3b34a' : '#ebd6a753', 18);
            for (let at = 10; at < length - 8; at += 13) {
                const i = index * 110 + Math.floor(at / 13);
                const [x, y] = this.game.position({ road: index, progress: at });
                const edge = (noise(i, 80) - .5) * 19;
                this.disc(g, x, y + edge, 1.1 + noise(i, 81) * 1.4, high ? '#d6ddca95' : '#71533470');
            }
        });
        this.disc(g, ...points[0], 15, '#2e3327');
        this.disc(g, ...points[0], 9, '#deac70');
    }

    private drawDesertRoads(g: Graphics) {
        const { roads, points } = this.game;
        g.lineCap = Graphics.LineCap.ROUND;
        g.lineJoin = Graphics.LineJoin.ROUND;
        for (const { trail } of roads) {
            if (trail) this.trace(g, trail, '#734c304e', 40);
        }
        roads.forEach(({ trail, length }, index) => {
            if (!trail) return;
            const ridge = index === 5 || index === 6;
            const sand = index >= 2 && index <= 4;
            this.trace(g, trail, ridge ? '#9b8262be' : sand ? '#d3ac76b8' : '#c3a585c5', 31);
            this.trace(g, trail, sand ? '#e0b77c48' : '#debd9458', 20);
            // Ruts follow the tangent through bends and fade in the loose sand.
            for (const side of [-5, 5]) {
                const rut: Point[] = trail.map(([x, y], j) => {
                    const a = trail[Math.max(0, j - 1)], b = trail[Math.min(trail.length - 1, j + 1)];
                    const theta = Math.atan2(b[1] - a[1], b[0] - a[0]);
                    return [x - Math.sin(theta) * side, y + Math.cos(theta) * side];
                });
                this.trace(g, rut, sand ? '#92633228' : '#75503545', 2.4);
            }
            for (let t = 11; t < length - 10; t += 8) {
                const i = index * 100 + Math.floor(t / 8);
                const side = (noise(i, 76) - .5) * 27;
                const [x, y] = this.game.position({ road: index, progress: t });
                const [nx, ny] = this.game.position({ road: index, progress: t + 2 });
                const tangent = Math.atan2(ny - y, nx - x);
                this.disc(g, x - Math.sin(tangent) * side, y + Math.cos(tangent) * side,
                    .8 + noise(i, 77) * 2, ridge ? '#e9cda29a' : '#875b3e6a');
            }
        });
        this.disc(g, ...points[0], 13, '#69482b');
        this.disc(g, ...points[0], 7, '#f4ce8b');
    }

    private drawDesert() {
        const g = this.riverLayer;
        g.clear();
        const drift = this.game.sandDrift;
        if (drift <= .01) return;
        const length = this.game.roads[3].length;
        const center = this.game.sandCenter;
        for (let i = 0; i < 48; i++) {
            const t = (noise(i, 71) - .5) * (.16 + drift * .22);
            const [x, y] = this.game.position({ road: 3, progress: (center + t) * length });
            const edge = 1 - Math.abs(t) / .2;
            const offset = (noise(i, 72) - .5) * (11 + 24 * drift);
            g.fillColor = new Color(226, 175, 108, Math.round((92 + noise(i, 73) * 111) * drift * edge));
            g.ellipse(x - 640, y - 360 + offset, 7 + noise(i, 74) * 18 * drift, 1 + noise(i, 75) * 7 * drift);
            g.fill();
            if (i % 4 === 0) {
                this.line(g, [x - 5, y + offset + 1], [x + 5, y + offset + 2],
                    this.fadeTint('#f9d3a292', drift * edge), 1.3);
            }
        }
    }

    private drawRiver() {
        const g = this.riverLayer;
        const weather = this.game.weather;
        const flood = this.game.flood;
        const ice = weather === 'ice';
        const [entry, exit] = riverBounds(flood);
        const halfWidth = (exit - entry) / 2;
        const bank = (side: number, scale: number): Point[] => riverAxis.map(([x, y], i) =>
            [x + side * shoreScale[i] * halfWidth * scale, y]);
        const band = (left: number, right: number, tint: string) =>
            this.polygon(g, [...bank(-1, left), ...bank(1, right).reverse()], tint);
        g.clear();
        this.drawValleyVegetation(g);

        band(1.18, 1.2, '#384438ab');
        band(1.07, 1.07, '#a18d65');
        this.polygon(g, [...bank(1, 1.15), ...bank(1, .94).reverse()], '#312e238f');
        this.polygon(g, [...bank(-1, 1.16), ...bank(-1, .96).reverse()], '#c7b08783');
        band(1, 1, flood >= closureLevel ? '#448d95' : '#5ba5a2');
        band(0.80, 0.85, flood >= closureLevel ? '#296d83' : '#337c86');
        band(0.47, 0.56, flood >= closureLevel ? '#205361' : '#2c6674');
        if (ice) {
            const frost = this.game.weatherStrength;
            band(1, 1, this.fadeTint('#7cb2baff', frost));
            band(0.80, 0.85, this.fadeTint('#a5ced0ff', frost));
            band(0.47, 0.56, this.fadeTint('#c1dbd6ff', frost));
        }
        this.trace(g, bank(-1, 1), ice ? '#d9ede1' : '#bde1ce', 1.6);
        this.trace(g, bank(1, 1), ice ? '#d9ede1' : '#a9dcca', 1.4);
        // Shoreline stones and reeds follow the current waterline.
        for (let i = 0; i < 52; i++) {
            const y = 92 + noise(i, 41) * 504;
            if ([180, crossingY, 455].some(roadY => Math.abs(roadY - y) < 22)) continue;
            const [center, span] = riverAt(y, halfWidth);
            const side = i % 2 ? 1 : -1;
            const x = center + side * span * (1.07 + noise(i, 42) * .15);
            const size = 1.5 + noise(i, 43) * 3;
            if (i % 3 === 0 && !ice) {
                for (const lean of [-2.5, 0, 2.5]) {
                    const wind = this.game.wind;
                    const gust = this.gustAt(x, y);
                    this.trace(g, [[x, y], [x + lean * .35, y + size * .62],
                        [x + lean + wind.x * gust * 7 + Math.sin(this.clock * 2 + i), y + size + 2 + wind.y * gust * 2]],
                    '#a4ad70ce', 1.4);
                }
            } else {
                this.disc(g, x + 1, y - 1, size, '#202f26a8');
                this.disc(g, x, y + 1, size * .72, ice ? '#a1b9ad' : '#a2a08a');
            }
        }

        const [fordStart] = this.game.position({ road: riverCrossing.road, progress: entry });
        const [fordEnd] = this.game.position({ road: riverCrossing.road, progress: exit });
        if (flood < 1) {
            const opacity = ('0' + Math.round((1 - flood) * 167).toString(16)).slice(-2);
            this.box(g, fordStart, crossingY - 11, fordEnd - fordStart, 22,
                ice ? '#e1f0e780' : `#bba67c${opacity}`);
            for (let i = 0; i < 36; i++) {
                const x = fordStart + 2 + noise(i, 21) * (fordEnd - fordStart - 4);
                const y = crossingY - 8 + noise(i, 22) * 16;
                this.disc(g, x, y, 0.8 + noise(i, 23) * 2, `#e4d8a9${opacity}`);
            }
        }
        if (ice) {
            for (let i = 0; i < 16; i++) {
                const y = 110 + 30 * i;
                const [x, span] = riverAt(y, halfWidth);
                this.trace(g, [[x - span * .65, y + 3], [x - 4, y], [x + 5, y + 7],
                    [x + span * .58, y + 10]], this.fadeTint('#eefcfaaf', this.game.weatherStrength), 1.2);
                this.trace(g, [[x - 4, y], [x - span * .22, y - 7], [x - span * .45, y - 12]],
                    this.fadeTint('#f6fff99a', this.game.weatherStrength), 1);
                this.trace(g, [[x + 5, y + 7], [x + span * .28, y + 16]],
                    this.fadeTint('#f6fff977', this.game.weatherStrength), 1);
            }
        }
        if (!ice || this.game.clearingWeather) {
            this.drawCurrent(g, halfWidth, flood, ice ? this.game.clearingProgress : 1);
        }

        const [upperBridgeX] = riverAt(this.game.points[4][1], halfWidth);
        this.drawBridge(g, this.game.points[4][1], upperBridgeX, 100, true);
        this.drawBridge(g, 180, 426, 96, false);
        if (flood >= closureLevel) {
            this.disc(g, fordStart - 8, crossingY, 10, '#253932');
            this.line(g, [fordStart - 12, crossingY - 4], [fordStart - 4, crossingY + 4], '#ffd68c', 2.5);
            this.line(g, [fordStart - 12, crossingY + 4], [fordStart - 4, crossingY - 4], '#ffd68c', 2.5);
        }
        for (const impact of this.game.floodImpacts) {
            const [x, y] = impact.at;
            const progress = 1 - impact.life / .85;
            g.strokeColor = new Color(193, 236, 223, Math.round(240 * (1 - progress)));
            g.lineWidth = 2;
            g.ellipse(x - 640, y - 360 - progress * 12, 5 + 18 * progress, 3 + 12 * progress);
            g.stroke();
        }
    }

    private gustAt(x: number, y: number) {
        const wind = this.game.wind;
        return .56 + .44 * Math.sin(this.clock * 2.7 - (x * wind.x + y * wind.y) * .023);
    }

    private drawCurrent(g: Graphics, halfWidth: number, flood: number, strength: number) {
        const wind = this.game.wind;
        for (let i = 0; i < 77 + Math.floor(flood * 36); i++) {
            const phase = (noise(i, 32) * 521 + this.riverTravel * (.63 + noise(i, 31) * .73)) % 521;
            const y = 607 - phase;
            const length = Math.min(14 + 32 * noise(i, 33) + flood * 19, y - 86);
            if (length < 3) continue;
            const offset = (noise(i, 34) - .5) * 1.73;
            const crosswind = wind.x * this.gustAt(473, y) * .11;
            const ripple = [0, .34, .7, 1].map((fraction): Point => {
                const sy = y - length * fraction;
                const [center, span] = riverAt(sy, halfWidth);
                return [center + (offset + crosswind * fraction + Math.sin(i + fraction * 3) * .035) * span, sy];
            });
            const foam = i % 6 === 0 || (flood >= closureLevel && Math.abs(offset) > .68);
            this.trace(g, ripple, this.fadeTint(foam ? '#e9fff2be' : '#91d9dd67', strength), foam ? 2 : 1.2);
            if (foam && length > 15) this.disc(g, ...ripple[3], 1.75, this.fadeTint('#dbfff2ab', strength));
        }
        for (const bridgeY of [455, 180]) {
            for (const side of [-1, 1]) {
                for (let i = 0; i < 4; i++) {
                    const t = (this.riverTravel / 46 + i / 4) % 1;
                    const y = bridgeY - 24 - t * 39;
                    const [center, span] = riverAt(y, halfWidth);
                    const x = center + side * span * (.42 + t * .29) + wind.x * t * 4;
                    const end: Point = [x + side * (4 + t * 6), y - 6 - t * 6];
                    g.strokeColor = new Color(218, 251, 235, Math.round(158 * (1 - t) * strength));
                    g.lineWidth = 1.7;
                    this.path(g, [[x, y], [x + side * 3, y - 5], end]);
                    g.stroke();
                }
            }
        }
    }

    private drawValleyVegetation(g: Graphics) {
        const wind = this.game.wind;
        const frozen = this.game.weather === 'ice';
        for (let i = 0; i < 34; i++) {
            const x = (i % 2 ? 45 : 605) + noise(i, 51) * 330;
            const y = i < 22 ? 94 + noise(i, 52) * 53 : 488 + noise(i, 52) * 101;
            const size = 4 + noise(i, 53) * 7;
            const gust = this.gustAt(x, y);
            const sway = Math.sin(this.clock * 1.7 + i) * 1.2 + wind.x * gust * 8;
            const lift = wind.y * gust * 4;
            for (const fan of [-1, 0, 1]) {
                const tip: Point = [x + fan * size * .65 + sway, y + size + lift];
                this.trace(g, [[x, y], [x + fan * 2 + sway * .25, y + size * .5], tip],
                    frozen ? '#bfd1b38c' : fan === 0 ? '#b9bd6bc4' : '#829655b8', 1.6);
            }
        }
    }

    private drawBridge(g: Graphics, y: number, center: number, halfSpan: number, stone: boolean) {
        const left = center - halfSpan;
        const width = halfSpan * 2;
        this.box(g, left + 3, y - 23, width, 46, '#182a2bae', 4);
        this.box(g, left, y - 17, width, 34, stone ? '#9a9b84' : '#8f7254', 3);
        const step = stone ? 16 : 10;
        for (let x = left + 5; x < left + width - 5; x += step) {
            this.box(g, x, y - 15, step - 2, 30, stone ? '#b2b19a' : '#b3946c', 1);
            this.line(g, [x + 1, y - 5], [x + step - 3, y - 5], '#d6c5a066', 1);
        }
        for (const offset of [-16, 16]) {
            this.line(g, [left, y + offset], [left + width, y + offset], stone ? '#536160' : '#544437', 4);
            this.line(g, [left, y + offset + 2], [left + width, y + offset + 2], '#dbceb596', 1);
        }
    }

    private drawEnemyBridges() {
        const g = this.bridgeLayer;
        g.clear();
        this.bridgeBadges.clear();
        for (const bridge of this.game.bridges) {
            this.bridgeBadges.set(bridge, this.bridgeBadge(bridge));
            const { approach, from, to, build, length, marked } = bridge;
            const deck = build * length;
            const at = (along: number, side: number) => bridgePoint(bridge, along / length, side);
            const w = bridgeHalfWidth;
            if (build < 1) {
                for (const side of [-w, w]) {
                    this.dash(g, at(deck, side), at(length, side), '#ffdd8ccf', 2, 6, 5);
                }
                this.disc(g, ...to, 6, '#332e23dd');
                this.disc(g, ...to, 3, '#ffe691');
            }
            if (approach[0] < from[0]) {
                this.line(g, approach, from, '#332f29', 25);
                this.line(g, approach, from, '#987450', 20);
                for (let x = approach[0]; x < from[0]; x += 6) {
                    this.line(g, [x, from[1] - 9], [x, from[1] + 9], '#cbac7a', 4);
                }
            }
            if (deck < 1) continue;
            const corners = [at(0, -w), at(deck, -w), at(deck, w), at(0, w)];
            this.polygon(g, corners.map(([x, y]): Point => [x + 5, y - 6]), '#0c171a99');
            this.polygon(g, corners, '#493a2e');
            for (let d = 0; d < deck; d += 8) {
                const end = Math.min(d + 7, deck);
                const color = d % 24 === 0 ? '#a97449' : '#c59360';
                this.polygon(g, [at(d, -w), at(end, -w), at(end, w), at(d, w)], color);
                this.line(g, at(d, -w), at(d, w), '#f4d59eaa', 1.4);
                const grain = noise(d, 4) * 14 - 7;
                this.line(g, at((d + end) / 2, grain - 5), at((d + end) / 2, grain + 5), '#59382459', 1);
            }
            for (const side of [-w, w]) {
                this.line(g, at(0, side), at(deck, side), marked ? '#8f2917' : '#252f2b', 6);
                this.line(g, at(0, side), at(deck, side), marked ? '#ff7450' : '#808575', 2);
                for (let d = 2; d < deck; d += 16) {
                    this.line(g, at(d, side), at(Math.min(deck, d + 6), side), '#ffcd6b', 4);
                    this.disc(g, ...at(d, side), 1.3, '#473729');
                }
            }
            if (build < 1) {
                this.line(g, at(deck, -w), at(deck, w), '#ffdc81', 4);
                for (let i = 0; i < 9; i++) {
                    const t = (this.clock * 3 + i / 9) % 1;
                    const spark = at(deck + 12 * t, (noise(i, 15) - 0.5) * (28 + 22 * t));
                    this.disc(g, ...spark, 2 * (1 - t), '#fff2b4');
                }
            }
        }
        for (const { at: [x, y], life } of this.game.bridgeImpacts) {
            const t = 1 - life;
            if (t < 0.23) this.disc(g, x, y, 12 + t * 70, '#ffd67cbb');
            for (let i = 0; i < 16; i++) {
                const px = x + (noise(i, 7) - 0.5) * 128 * t;
                const py = y + noise(i, 8) * 98 * t - 113 * t * t;
                this.line(g, [px, py], [px + 8 * Math.cos(i + t * 9), py + 8 * Math.sin(i + t * 9)],
                    i % 2 ? '#70452f' : '#e8b773', 4 * life);
            }
        }
    }

    private bridgeBadge(bridge: EnemyBridge): Point {
        const [x, y] = bridgePoint(bridge, 0.5);
        // Two convoys can be cut off at different places as the river widens.
        const occupied = Array.from(this.bridgeBadges.values());
        for (const dy of [0, 32, -32, 48, -48]) {
            for (const dx of [38, -38, 60, -60]) {
                const [bx, by] = [x + dx, y + dy];
                if (Math.abs(bx - 528) < 78 && Math.abs(by - 298) < 32) continue;
                if (this.game.pads.some(p => Math.hypot(p[0] - bx, p[1] - by) < 49)) continue;
                if (occupied.some(p => Math.hypot(p[0] - bx, p[1] - by) < 46)) continue;
                if (!this.game.bridgeAt([bx, by], 34)) return [bx, by];
            }
        }
        return [x, y];
    }

    private drawBridgeBadge(g: Graphics, bridge: EnemyBridge) {
        const [x, y] = this.bridgeBadges.get(bridge)!;
        const building = bridge.build < 1;
        const accent = building ? '#ffd574' : bridge.marked ? '#ff7854' : '#ffe5b4';
        const progress = building ? bridge.build : bridge.health / bridgeIntegrity;
        this.line(g, bridgePoint(bridge, 0.5), [x, y], '#19251fcf', 3);
        this.disc(g, x, y, 16, '#16241f');
        this.disc(g, x, y, 14, accent);
        this.disc(g, x, y, 12.5, bridge.marked ? '#662a21' : '#27312a');
        if (building) {
            this.line(g, [x - 6, y - 7], [x + 4, y + 4], accent, 3);
            this.line(g, [x - 1, y + 7], [x + 7, y], accent, 5);
        } else {
            this.disc(g, x, y, bridge.marked ? 4 : 2, accent);
            for (const side of [-1, 1]) {
                this.line(g, [x + 6 * side, y], [x + 12 * side, y], accent, 2);
                this.line(g, [x, y + 6 * side], [x, y + 12 * side], accent, 2);
            }
        }
        this.box(g, x - 20, y - 23, 40, 6, '#141e19', 2);
        if (progress > 0) this.box(g, x - 18, y - 21, 36 * progress, 2, accent);
    }

    private drawMountain() {
        const mountains = this.game.mountains;
        const key = mountains.map(m => [m.health, m.marked].join('/')).join('|');
        if (this.mountainKey === key) return;
        this.mountainKey = key;
        const g = this.mountainLayer;
        g.clear();
        mountains.forEach((mountain, i) => {
            const { name, target: [x, y], inward, marked, health } = mountain;
            const label = this.mountainLabels[i];
            if (!health) {
                this.drawRockScar(g, mountain);
                label.string = name + '坍塌';
                this.box(g, x - inward * 40 - 36, y - 12, 72, 24, '#17221cd9', 6);
                return;
            }
            const accent = marked ? '#ffba54' : '#f4eccf';
            const labelX = x - inward * 40;
            this.box(g, labelX - 22, y - 12, 44, 24, '#10231fe0', 6);
            label.string = name;
            label.color = new Color(accent);
            this.disc(g, x, y, 13, '#10231fce');
            g.strokeColor = new Color(accent);
            g.lineWidth = marked ? 2.2 : 1.5;
            g.circle(x - 640, y - 360, 9);
            g.stroke();
            this.disc(g, x, y, marked ? 4 : 2, accent);
            for (const direction of [-1, 1]) {
                this.line(g, [x + 6 * direction, y], [x + 13 * direction, y], accent, 2);
                this.line(g, [x, y + 6 * direction], [x, y + 13 * direction], accent, 2);
            }
            if (marked || health < mountainIntegrity) {
                this.box(g, x - 24, y - 23, 48, 5, '#192019e8', 2);
                this.box(g, x - 23, y - 22, 46 * health / mountainIntegrity, 3, accent, 1);
            }
        });
    }

    private drawRockScar(g: Graphics, { target: [x, y], inward }: Mountain) {
        // Broken slate and scree follow the slope down to the bend, leaving the road to the physics layer.
        for (let i = 0; i < 108; i++) {
            const drop = noise(i, 44);
            const spread = (noise(i, 45) - 0.5) * (28 + 54 * drop);
            const rockX = x + inward * (drop * 56 + spread);
            const rockY = y + 12 - drop * 65;
            const radius = 1 + noise(i, 46) * (5 - drop * 3);
            this.disc(g, rockX + 1, rockY - 1, radius + 1, '#151b176b');
            this.disc(g, rockX, rockY, radius, i % 3 ? '#736f60b2' : '#ac9e83a8');
        }
    }

    private drawRocks() {
        const g = this.rockLayer;
        g.clear();
        for (const block of this.game.roadblocks) {
            const [x, y] = this.game.position({ road: block.road, progress: (block.start + block.end) / 2 });
            this.disc(g, x, y, 9, '#42322e');
            this.line(g, [x - 4, y - 4], [x + 4, y + 4], '#ffc888', 2.2);
            this.line(g, [x + 4, y - 4], [x - 4, y + 4], '#ffc888', 2.2);
        }
        for (const rock of this.rockfall.rocks) {
            const [x, y] = rock.at;
            const r = rock.radius;
            const hop = rock.settled ? 0 : rock.age < .18 ? (1 - rock.age / .18) * 22
                : Math.abs(Math.sin((rock.age - .18) * 13)) * Math.max(0, 9 - rock.age * 7);
            g.fillColor = new Color('#18261999');
            g.ellipse(x - 639, y - 363, r * 1.13, r * .56);
            g.fill();

            const angle = rock.node.angle * Math.PI / 180;
            const point = (u: number, v: number): Point =>
                [x + r * (u * Math.cos(angle) - v * Math.sin(angle)),
                    y + hop + r * (u * Math.sin(angle) + v * Math.cos(angle))];
            const a = point(-.95, -.2);
            const b = point(-.43, .76);
            const c = point(.42, .91);
            const d = point(.98, .25);
            const e = point(.56, -.78);
            const f = point(-.29, -.9);
            const facet = point(.13, .19);
            this.polygon(g, [a, b, c, d, e, f], '#62644d');
            this.polygon(g, [a, b, c, facet], '#b4ae8b');
            this.polygon(g, [c, d, e, facet], '#89896d');
            this.polygon(g, [a, facet, e, f], '#454e3d');
            if (!rock.settled && rock.age < 1.1) {
                const dust = 1.5 + rock.age * 4;
                this.disc(g, x - 4, y + r * .45, dust, '#cbbb9080');
                this.disc(g, x + 6, y + r * .54, dust * .7, '#decea476');
            }
        }
    }

    private drawBulletin() {
        const g = this.radar;
        g.clear();
        const bulletin = this.game.bulletin;
        this.bulletinTitle.node.active = this.bulletinDetail.node.active = !!bulletin;
        if (!bulletin) return;
        const { elapsed, event } = bulletin;
        this.box(g, 0, 0, width, height, '#061b17c9');
        if (elapsed < radarSeconds) {
            const center: Point = [640, 380];
            for (const radius of [55, 110, 165, 220]) {
                g.strokeColor = new Color('#72e3b963');
                g.lineWidth = 1.5;
                g.circle(0, 20, radius);
                g.stroke();
            }
            this.line(g, [420, 380], [860, 380], '#72e3b94d', 1);
            this.line(g, [640, 160], [640, 600], '#72e3b94d', 1);
            const angle = elapsed / radarSeconds * Math.PI * 2 - Math.PI / 2;
            const tip = (a: number): Point => [640 + 220 * Math.cos(a), 380 + 220 * Math.sin(a)];
            for (let i = 10; i > 0; i--) {
                this.polygon(g, [center, tip(angle - i * .08), tip(angle)], '#6dffbc12');
            }
            this.line(g, center, tip(angle), '#a2ffd9', 3);
            this.bulletinTitle.node.active = false;
            this.bulletinDetail.node.setPosition(0, -232);
            this.bulletinDetail.string = '气象雷达扫描中';
            return;
        }
        const remaining = Math.max(0, 1 - (elapsed - radarSeconds) / bulletinSeconds);
        this.box(g, 387, 270, 506, 180, '#78d8b6', 14);
        this.box(g, 389, 272, 502, 176, '#102c28', 12);
        this.box(g, 415, 289, 450, 4, '#33534a', 2);
        if (remaining > 0) this.box(g, 415, 289, 450 * remaining, 4, '#93ebc4', 2);
        this.bulletinTitle.string = `即将到来 · ${event.name}`;
        this.bulletinDetail.node.setPosition(0, -32);
        const wind = windDirections[event.wind];
        this.bulletinDetail.string = wind
            ? `${event.effect}\n风${wind.name} · ${wind.x > 0 ? '顺风加速' : wind.x < 0 ? '逆风减速' : '影响坡道车速'}${event.weather === 'rain' && wind.y > 0 ? ' · 河岸有侧推风险' : ''}`
            : event.effect;
    }

    private drawWeather() {
        const g = this.effects;
        const weather = this.game.weather;
        g.clear();
        const atmosphere = this.game.currentWeather.atmosphere;
        const windy = atmosphere === 'wind' || !!this.game.currentWeather.storm;
        const wind = this.game.wind;
        const strength = this.game.weatherStrength;
        const wrap = (value: number, span: number) => ((value % span) + span) % span;
        if (weather === 'rain' || atmosphere === 'drizzle' || atmosphere === 'overcast') {
            this.drawCloudShadows(g, strength * (weather === 'rain' ? .55 + this.game.flood * .45 : .55));
        }
        if (this.game.clearingWeather) {
            const sunlight = this.game.clearingProgress;
            this.box(g, 30, 86, 924, 521, this.fadeTint('#fff2b24a', 4 * sunlight * (1 - sunlight)));
        }
        if (atmosphere === 'dust' || atmosphere === 'heat' || atmosphere === 'overcast') {
            const tint = this.game.currentWeather.heatDust ? '#ba773465' : atmosphere === 'dust' ? '#a57b3b60'
                : atmosphere === 'heat' ? '#ffb45e38' : '#283a5655';
            this.box(g, 30, 86, 924, 521, this.fadeTint(tint, strength));
            if (atmosphere !== 'overcast') {
                const dusty = atmosphere === 'dust';
                for (let i = 0; i < Math.round((this.game.currentWeather.storm ? 140 : dusty ? 70 : 32) * strength); i++) {
                    const storm = !!this.game.currentWeather.storm;
                    const x = 53 + wrap(noise(i, 24) * 846 + (storm ? this.sandTravelX : this.clock * (dusty ? 140 : 24)), 846);
                    const y = 105 + wrap(noise(i, 25) * 465 + (storm ? this.sandTravelY : 0), 465);
                    const drift = Math.sin(this.clock * 4 + i) * 5;
                    const dx = storm ? wind.x * 22 : 22, dy = storm ? wind.y * 22 : 2;
                    this.trace(g, [[x, y], [x + dx * .45, y + dy * .45 + drift], [x + dx, y + dy]],
                        this.fadeTint(dusty ? '#ffe0a277' : '#ffeeb958', strength), dusty ? 1.4 : 1);
                    if (storm && i % 3 === 0) {
                        this.disc(g, x, y, 1.5, this.fadeTint('#ffdf9b9f', strength));
                    }
                }
            }
        }
        if (atmosphere === 'hail') {
            for (let i = 0; i < Math.round(65 * this.game.hailIntensity); i++) {
                const phase = (this.clock * 2.8 + noise(i, 26)) % 1;
                const x = 48 + noise(i, 27) * 865;
                const ground = 101 + noise(i, 28) * 435;
                const lift = phase < .62 ? (1 - phase / .62) * 58 : Math.sin((phase - .62) / .38 * Math.PI) * 9;
                this.disc(g, x + phase * 11, ground + lift, 1.65 + noise(i, 29), '#e5f6deca');
            }
        }
        const fog = this.game.fogDensity;
        if (fog > 0) {
            this.box(g, 30, 86, 924, 521, `#b9cfc4${('0' + Math.round(67 * fog).toString(16)).slice(-2)}`);
            for (let i = 0; i < 24; i++) {
                const phase = wrap(noise(i, 19) + this.clock * (windy ? wind.x * .09 : .023 + i % 3 * .008), 1);
                const x = 165 + phase * 650;
                const y = 120 + noise(i, 18) * 445 + Math.sin(this.clock * .52 + i) * 10;
                const alpha = Math.round(20 * fog * Math.sin(Math.PI * phase));
                for (let layer = 0; layer < 3; layer++) {
                    g.fillColor = new Color(212, 229, 221, alpha);
                    g.ellipse(x - 640, y - 360, 130 - layer * 32, 23 - layer * 6);
                    g.fill();
                }
            }
        }
        if (windy) {
            for (let i = 0; i < Math.round(44 * strength); i++) {
                const speed = 155 + i % 7 * 15;
                const x = 108 + wrap(noise(i, 20) * 766 + this.clock * speed * wind.x, 766);
                const y = 155 + wrap(noise(i, 21) * 380 + this.clock * speed * wind.y, 380);
                const length = 19 + 43 * noise(i, 22);
                const dx = length * wind.x, dy = length * wind.y;
                this.trace(g, [[x, y], [x + dx * .63, y + dy * .63 + 3], [x + dx, y + dy]], '#e2eaca73', 1.3);
                if (i % 3 === 0) this.line(g, [x + dx, y + dy], [x + dx + 4 * wind.x, y + dy + 4 * wind.y], '#d8c995b0', 2.6);
            }
        }

        if (weather === 'ice') {
            for (let i = 0; i < Math.round(144 * strength); i++) {
                const near = i % 4 === 0;
                const y = 102 + (noise(i, 13) * 486 + (486 - this.clock * (near ? 35 : 18) % 486)) % 486;
                const x = 50 + wrap(noise(i, 12) * 850 + this.clock * (windy ? 66 * wind.x : 8)
                    + Math.sin(this.clock * .9 + i) * 13, 850);
                this.disc(g, x, y, near ? 2.4 : 1.15, near ? '#e9fff0cc' : '#d7f5ee85');
            }
            return;
        }

        const drizzle = atmosphere === 'drizzle';
        if (weather !== 'rain' && !drizzle) return;
        this.box(g, 30, 86, 924, 521, this.fadeTint(drizzle ? '#728d971c' : '#213b5326', strength));
        const slant = windy ? -.83 * wind.x : .32;

        const intensity = strength * (drizzle ? .22 : .4 + this.game.flood * .6);
        this.drawWetRoads(g, intensity);
        const dropCount = Math.round(rain.length * intensity);
        for (let i = 0; i < dropCount; i++) {
            const drop = rain[drizzle ? i * 2 : i];
            const phase = (this.clock / drop.period + drop.phase) % 1;
            if (phase < 0.59) {
                const remaining = 1 - phase / 0.59;
                const x = drop.x + remaining * (windy ? -53 * wind.x : 22);
                const y = drop.y + remaining * drop.fall;
                if (x < 32 || x > 952) continue;
                const edge = slant > 0 ? (952 - x) / slant : slant < 0 ? (32 - x) / slant : Infinity;
                const visible = Math.min(drizzle ? 10 : 10 + drop.fall * (.12 + intensity * .2), 601 - y, edge);
                if (visible > 0) {
                    this.line(g, [x, y], [x + visible * slant, y + visible],
                        drop.river ? '#b9eaffad' : '#a8dbed80', 1.5);
                }
            } else if (phase < 0.90) {
                const impact = (phase - 0.59) / 0.31;
                g.strokeColor = new Color(194, 239, 249, Math.round((1 - impact) * (drop.river ? 195 : 128)));
                g.lineWidth = drop.river ? 1.35 : 1;
                const radius = 2 + impact * (drop.river ? 12 : 6);
                g.ellipse(drop.x - 640, drop.y - 360, radius, radius * 0.38);
                g.stroke();
                if (impact < .48 && !drop.river) {
                    const scatter = 2 + impact * 14;
                    this.disc(g, drop.x - scatter, drop.y + scatter * .55, 1.1, '#dcf6fdb0');
                    this.disc(g, drop.x + scatter, drop.y + scatter * .33, 1.1, '#dcf6fdb0');
                }
            }
        }
    }

    private fadeTint(color: string, amount: number) {
        const alpha = Math.round(parseInt(color.slice(7, 9), 16) * amount);
        return color.slice(0, 7) + ('0' + alpha.toString(16)).slice(-2);
    }

    private drawCloudShadows(g: Graphics, strength: number) {
        const wind = this.game.wind;
        for (let i = 0; i < 7; i++) {
            const phase = ((noise(i, 57) + this.clock * (.012 + wind.x * .012)) % 1 + 1) % 1;
            const x = 155 + phase * 670;
            const y = 182 + noise(i, 58) * 325 + wind.y * 19 * Math.sin(this.clock * .25 + i);
            const opacity = Math.round(Math.sin(Math.PI * phase) * strength * 15);
            for (let layer = 0; layer < 4; layer++) {
                g.fillColor = new Color(20, 34, 44, opacity);
                g.ellipse(x - 640, y - 360, 123 - layer * 22, 71 - layer * 12);
                g.fill();
            }
        }
    }

    private drawWetRoads(g: Graphics, strength: number) {
        for (let i = 0; i < 21; i++) {
            const road = this.game.roads[2 + i % 3];
            const [ax, ay] = this.game.points[road.from], [bx, by] = this.game.points[road.to];
            const t = .12 + noise(i, 60) * .76;
            const x = ax + (bx - ax) * t;
            const y = ay + (by - ay) * t + (noise(i, 61) - .5) * 12;
            // The forest bridge deck is raised above the mud.
            if (i % 3 === 1 && Math.abs(x - 426) < 98) continue;
            const length = (6 + noise(i, 62) * 11) * (.58 + strength * .42);
            const phase = (this.clock * (1.3 + noise(i, 63)) + noise(i, 64)) % 1;
            g.fillColor = new Color(32, 47, 51, Math.round(105 * strength));
            g.ellipse(x - 640, y - 360, length, 3.5);
            g.fill();
            this.line(g, [x - length * .7, y + 1], [x + length * .35, y + 2], '#b3c6ca46', 1.2);
            g.strokeColor = new Color(208, 234, 237, Math.round(165 * strength * (1 - phase)));
            g.lineWidth = .9;
            g.ellipse(x - 640, y - 360, 1.3 + phase * length * .62, .65 + phase * 2.2);
            g.stroke();
        }
    }

    private polygon(g: Graphics, vertices: Point[], tint: string) {
        g.fillColor = new Color(tint);
        this.path(g, vertices);
        g.close();
        g.fill();
    }

    private trace(g: Graphics, vertices: Point[], tint: string, thickness: number) {
        g.strokeColor = new Color(tint);
        g.lineWidth = thickness;
        this.path(g, vertices);
        g.stroke();
    }

    private path(g: Graphics, vertices: Point[]) {
        const [[x, y], ...rest] = vertices;
        g.moveTo(x - 640, y - 360);
        for (const [nextX, nextY] of rest) g.lineTo(nextX - 640, nextY - 360);
    }


    private drawActors() {
        const g = this.actors;
        g.clear();
        this.drawUnitShadows();
        if (!this.baseSprite.spriteFrame) {
            const [x, y] = this.game.points[7];
            this.box(g, x - 23, y - 24, 46, 48, '#203b33', 8);
            this.box(g, x - 17, y - 18, 34, 36, '#92ceab', 6);
            this.box(g, x - 6, y - 11, 12, 21, '#355e53', 3);
        }
        this.syncUnitSprites();
        if (this.selectedPad >= 0 && this.game.state !== 'won' && this.game.state !== 'lost') {
            const [x, y] = this.game.pads[this.selectedPad];
            const selected = this.game.towers.find(t => t.pad === this.selectedPad);
            this.disc(g, x, y, 27, '#fce8a9');
            this.disc(g, x, y, 24, '#243b31');
            if (selected) {
                g.strokeColor = new Color('#ffe1a091');
                g.lineWidth = 1.5;
                g.circle(x - 640, y - 360, this.game.towerRange(selected.id));
                g.stroke();
            }
        }
        for (const [pad, [x, y]] of this.game.pads.entries()) {
            if (this.game.towers.some(tower => tower.pad === pad)) continue;
            this.disc(g, x, y, 23, '#223d31');
            const canFire = this.game.towerIds.some(id => this.game.inventory(id) > 0
                && this.canHitMarked(this.game.pads[pad], this.game.towerRange(id)));
            this.disc(g, x, y, 20, canFire ? '#ffc461' : '#698d68');
            this.disc(g, x, y, 17, '#2d503e');
            this.line(g, [x - 7, y], [x + 7, y], '#d3edaa', 2);
            this.line(g, [x, y - 7], [x, y + 7], '#d3edaa', 2);
        }
        for (const tower of this.game.towers) {
            if (this.towerSprites.has(tower)) continue;
            const [x, y] = this.game.pads[tower.pad];
            this.disc(g, x, y, 19, '#aed19b');
            this.disc(g, x, y, 14, '#587b66');
            this.box(g, x - 4, y - 4, 8, 24, '#dae9ba', 3);
            this.disc(g, x, y, 8, '#27463a');
        }
        for (const enemy of this.game.enemies) {
            const [x, y] = this.game.position(enemy);
            const profile = csv.getEnemy(enemy.id);
            const blocked = enemy.bridge && enemy.bridge.build < 1;
            if (!this.enemySprites.has(enemy)) {
                this.disc(g, x + 2, y - 4, 12, '#292822');
                this.disc(g, x, y, 11 * profile.scale, profile.color);
                this.disc(g, x + 4, y + 2, 3, '#442b29');
            }
            this.box(g, x - 12, y + 21, 24, 4, '#302e26');
            this.box(g, x - 12, y + 21, 24 * enemy.hp / enemy.maxHp, 4, profile.color);
            if (blocked) this.disc(g, x + 16, y + 23, 3, '#ffd18b');
        }
        for (const bridge of this.game.bridges) this.drawBridgeBadge(g, bridge);
        for (const shot of this.game.shots) {
            this.line(g, shot.from, shot.to, '#ffedb5', 3);
            this.disc(g, ...shot.to, 4, '#fff9dd');
        }
    }

    private drawUnitShadows() {
        const g = this.unitShadows;
        g.clear();
        const shadow = ([x, y]: Point, size: number) => {
            g.fillColor = new Color('#12201675');
            g.ellipse(x - 640 + size * .19, y - 360 - size * .27, size, size * .56);
            g.fill();
            g.fillColor = new Color('#131b167d');
            g.ellipse(x - 640 + size * .1, y - 360 - size * .14, size * .77, size * .43);
            g.fill();
        };
        shadow(this.game.points[7], 31);
        for (const tower of this.game.towers) shadow(this.game.pads[tower.pad], 23 * csv.getTower(tower.id).scale);
        for (const enemy of this.game.enemies) shadow(this.game.position(enemy), 14 * csv.getEnemy(enemy.id).scale);
    }

    private syncUnitSprites() {
        this.removeInactiveSprites(this.enemySprites, this.game.enemies);
        this.removeInactiveSprites(this.towerSprites, this.game.towers);
        for (const enemy of this.game.enemies) {
            const frame = this.enemyFrames[enemy.id];
            if (!frame) continue;
            const [x, y] = this.game.position(enemy);
            let sprite = this.enemySprites.get(enemy);
            if (!sprite) {
                const profile = csv.getEnemy(enemy.id);
                sprite = this.makeSprite(profile.name, x, y, 42, 42, this.unitLayer);
                sprite.spriteFrame = frame;
                sprite.node.setScale(profile.scale, profile.scale, 1);
                this.enemySprites.set(enemy, sprite);
            }
            const ahead = this.game.position({ road: enemy.road, progress: enemy.progress + 4 });
            const behind = this.game.position({ road: enemy.road, progress: enemy.progress - 4 });
            sprite.node.setPosition(x - 640, y - 360);
            sprite.node.angle = enemy.bridge && enemy.progress >= enemy.bridge.entry.progress
                ? this.angleBetween(enemy.bridge.from, enemy.bridge.to)
                : this.angleBetween(behind, ahead);
        }
        for (const tower of this.game.towers) {
            const frame = this.towerFrames.get(tower.id);
            if (!frame) continue;
            const pad = this.game.pads[tower.pad];
            let sprite = this.towerSprites.get(tower);
            if (!sprite) {
                const profile = csv.getTower(tower.id);
                sprite = this.makeSprite(profile.name, ...pad, 58, 58, this.unitLayer);
                sprite.spriteFrame = frame;
                sprite.trim = false;
                sprite.node.getComponent(UITransform)!.setAnchorPoint(profile.pivotX, .5);
                sprite.node.setScale(profile.scale, profile.scale, 1);
                this.towerSprites.set(tower, sprite);
            }
            const shot = this.game.shots.find(item => item.from === pad);
            if (shot) sprite.node.angle = this.angleBetween(pad, shot.to);
        }
    }

    private removeInactiveSprites<T>(sprites: Map<T, Sprite>, active: T[]) {
        for (const [unit, sprite] of sprites) {
            if (active.indexOf(unit) !== -1) continue;
            sprite.node.destroy();
            sprites.delete(unit);
        }
    }

    private angleBetween(from: Point, to: Point) {
        return Math.atan2(to[1] - from[1], to[0] - from[0]) * 180 / Math.PI;
    }

    private box(g: Graphics, x: number, y: number, w: number, h: number, tint: string, radius = 0) {
        g.fillColor = new Color(tint);
        if (radius) g.roundRect(x - 640, y - 360, w, h, radius);
        else g.rect(x - 640, y - 360, w, h);
        g.fill();
    }

    private disc(g: Graphics, x: number, y: number, radius: number, tint: string) {
        g.fillColor = new Color(tint);
        g.circle(x - 640, y - 360, radius);
        g.fill();
    }

    private line(g: Graphics, from: Point, to: Point, tint: string, thickness: number) {
        g.strokeColor = new Color(tint);
        g.lineWidth = thickness;
        g.lineCap = Graphics.LineCap.ROUND;
        g.moveTo(from[0] - 640, from[1] - 360);
        g.lineTo(to[0] - 640, to[1] - 360);
        g.stroke();
    }

    private dash(g: Graphics, from: Point, to: Point, tint: string, thickness: number, dash: number, gap: number) {
        const dx = to[0] - from[0];
        const dy = to[1] - from[1];
        const distance = Math.hypot(dx, dy);
        for (let offset = 6; offset < distance - 6; offset += dash + gap) {
            const end = Math.min(offset + dash, distance - 6);
            this.line(g, [from[0] + dx * offset / distance, from[1] + dy * offset / distance],
                [from[0] + dx * end / distance, from[1] + dy * end / distance], tint, thickness);
        }
    }
}
