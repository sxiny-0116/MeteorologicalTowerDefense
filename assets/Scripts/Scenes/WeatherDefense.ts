import { enemyArt } from '../Resources/EnemyArt';
import { towerArt } from '../Resources/TowerArt';
import { campaign, chapter, mission } from '../Config/Campaign';
import { CampaignUI } from '../UI/Screens/CampaignUI';
import { loadSheet } from '../Resources/CampaignArt';
import {
    _decorator, Color, Component, director, EventMouse, EventTouch, Graphics, Label, Node, TextAsset,
    ResolutionPolicy, instantiate, Prefab, Sprite, SpriteFrame, UIOpacity, UITransform, Vec3, view,
} from 'cc';
import {
    bridgeHalfWidth, bridgeIntegrity, bridgePoint, bridgeTarget, closureLevel, DefenseGame, EnemyBridge,
    inRange, Mountain, mountainIntegrity, Point, Shot, points, roads,
    bulletinSeconds, radarSeconds, riverBounds, riverCrossing, Weather, windDirections,
} from '../Gameplay/DefenseGame';
import { Precipitation } from './Precipitation';
import { BaseEffects } from './BaseEffects';
import { BattleView } from './BattleView';
import { RockfallPhysics } from '../Gameplay/RockfallPhysics';
import { CsvManager, EnemyId, TowerId } from '../Config/CsvManager';
import { TowerPanelUI } from '../UI/Screens/TowerPanelUI';
import { ArmoryUI, armoryId } from '../UI/Screens/ArmoryUI';
import { LevelSelectUI, battleScreenId, levelSelectId } from '../UI/Screens/LevelSelectUI';
import { BattleResultUI, ResultAction } from '../UI/Screens/BattleResultUI';
import { BattleScreenUI } from '../UI/Screens/BattleScreenUI';
import { UIManager } from '../UI/Core/UIManager';
import { ResourceManager } from '../Resources/ResourceManager';
import { GameAudio } from '../Resources/GameAudio';
import { uiPart } from '../UI/Core/PrefabUI';

const csv = CsvManager.instance;
const chilledTint = new Color('#7cecff');

const { ccclass, property } = _decorator;
let launchLevel: number | undefined;
const width = 1280;
const height = 720;
const uiManager = UIManager.instance;
const assets = ResourceManager.instance;
const weatherColor: Record<Weather, string> = { clear: '#f4ce89', rain: '#79d9fb', ice: '#b8eefa' };
const crossingRoad = roads[riverCrossing.road];
const [, crossingY] = points[crossingRoad.from];
const buildHint = '点击带锤子标记的基座部署炮台 · 金色标记表示可攻击指定目标';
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

@ccclass('WeatherDefense')
export class WeatherDefense extends Component {
    @property levelId = 1;
    private story!: CampaignUI;
    private game = new DefenseGame(Math.random, this.levelId);
    private field!: Graphics;
    private terrain!: Sprite;
    private roadSurface!: Sprite;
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
    private baseEffects!: BaseEffects;
    private baseLabel!: Label;
    private foundations!: Graphics;
    private foundationKey = '';
    private unitShadows!: Graphics;
    private trailAge = 0;
    private previousCars = new Map<DefenseGame['enemies'][number], Point>();
    private wakes: { at: Point; age: number; water: boolean; drift: number }[] = [];
    private controls!: Graphics;
    private controlLabels: Label[] = [];
    private paused = false;
    private speed = 1;
    private showLegend = false;
    private legend!: Label;
    private legendBacking!: Graphics;
    private sceneReady = false;
    private audio?: GameAudio;
    private gameScreen!: BattleScreenUI;
    private result!: BattleResultUI;
    private groundWeather!: Graphics;
    private precipitation = new Precipitation(riverAt);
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
    private bossLabel!: Label;
    private enemyFrames: Partial<Record<EnemyId, SpriteFrame>> = {};
    private towerFrames = new Map<TowerId, SpriteFrame>();
    private selectedPad = -1;
    private towerPanel!: TowerPanelUI;
    private placementGhost!: Sprite;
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
    private cameraView!: BattleView;
    private viewLabels: Label[] = [];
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
        if (launchLevel !== undefined) this.levelId = launchLevel;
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
        this.cameraView = new BattleView(this.battlefield, this.node.getComponent(UITransform)!);
        this.field = this.child('Map').addComponent(Graphics);
        this.terrain = this.makeSprite('Terrain texture', 492, 346.5, 924, 521);
        this.clearingTerrain = this.makeSprite('Clearing sky terrain', 492, 346.5, 924, 521);
        this.clearingOpacity = this.clearingTerrain.node.addComponent(UIOpacity);
        this.roadSurface = this.makeSprite('Road surface', 492, 346.5, 924, 521);
        this.roadSurface.trim = false;
        this.routeLayer = this.child('Landscape details').addComponent(Graphics);
        this.riverLayer = this.child('River and crossings').addComponent(Graphics);
        this.mountainLayer = this.child('Mountain relief').addComponent(Graphics);
        this.bridgeLayer = this.child('Enemy field bridges').addComponent(Graphics);
        this.rockfall = new RockfallPhysics(this.child('Rockfall rigid bodies'));
        this.foundations = this.child('Tower foundations').addComponent(Graphics);
        this.unitShadows = this.child('Unit shadows').addComponent(Graphics);
        this.unitLayer = this.child('Unit Sprites');
        this.placementGhost = this.makeSprite('Placement preview', 0, 0, 58, 58, this.unitLayer);
        this.placementGhost.node.active = false;
        this.baseSprite = this.makeSprite('Concrete outpost', ...this.game.points[7], 68, 68, this.unitLayer);
        const roof = this.child('Base machinery', ...this.game.points[7]);
        roof.setParent(this.unitLayer);
        const blast = this.child('Base destruction', ...this.game.points[7]);
        this.baseEffects = new BaseEffects(roof.addComponent(Graphics), blast.addComponent(Graphics), this.game.desert);
        this.rockLayer = this.child('Rolling rocks').addComponent(Graphics);
        this.groundWeather = this.child('Surface weather').addComponent(Graphics);
        this.effects = this.child('Weather Effects').addComponent(Graphics);
        this.actors = this.child('Actors').addComponent(Graphics);
        const stoneBridge = this.label(this.game.desert ? '北侧岩脊' : '高地石桥', this.game.desert ? 680 : 550, this.game.desert ? 536 : 477, 15, '#e2e8d4');
        this.mountainLabels = this.game.mountains.map(({ target: [x, y], inward }) =>
            this.label('', x - inward * 40, y, 15, '#fff2cf'));
        this.crossing = this.label('', 528, 391, 16, '#e3faff');
        const woodBridge = this.label(this.game.desert ? '西南沙沟' : '林道便桥', this.game.desert ? 290 : 535, this.game.desert ? 132 : 150, 15, '#fff0cb');
        const entrance = this.label('入口', this.game.points[0][0], this.game.points[0][1] - 45, 15, '#ffdcad');
        this.baseLabel = this.label(mission(this.levelId).base, this.game.points[7][0], this.game.points[7][1] - 45, 15, '#d4fbef');
        for (const node of [this.field.node, this.terrain.node, this.clearingTerrain.node, this.roadSurface.node, this.routeLayer.node, this.riverLayer.node,
            this.mountainLayer.node, this.bridgeLayer.node, this.foundations.node, this.groundWeather.node, this.unitShadows.node, this.unitLayer,
            this.rockLayer.node, this.effects.node, this.actors.node, stoneBridge.node,
            ...this.mountainLabels.map(label => label.node), this.crossing.node, woodBridge.node, entrance.node, this.baseLabel.node, blast]) {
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
        this.bossLabel = this.label('', 640, 87, 17, '#ffdfaf');
        this.viewLabels = ['全景', '近景', '跟随'].map((text, i) => this.label(text, 65 + i * 82, 76, 17, '#fff3cd'));
        this.towerPanel = mount('tower-panel').addComponent(TowerPanelUI);
        this.towerPanel.initialize(this.towerFrames);
        const legend = mount('map-legend');
        this.legendBacking = uiPart(legend, 'Backdrop', Graphics);
        this.legend = uiPart(legend, 'Detail', Label);
        const countdown = mount('wave-countdown');
        this.countdownBacking = uiPart(countdown, 'Backdrop', Graphics);
        this.waveCountdown = uiPart(countdown, 'Count', Label);
        const input = this.child('Input');
        const canNavigate = () => csv.ready && !this.baseEffects.destroying && !this.result.isOpen && !this.shopOpen && !this.choosingLevel && !this.game.bulletin;
        input.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
            if (canNavigate()) this.cameraView.start(event);
        });
        input.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
            if (canNavigate()) this.cameraView.move(event);
        });
        input.on(Node.EventType.TOUCH_CANCEL, (event: EventTouch) => this.cameraView.end(event));
        input.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
            if (this.cameraView.end(event)) this.tap(event);
        });
        input.on(Node.EventType.MOUSE_WHEEL, (event: EventMouse) => {
            if (canNavigate()) this.cameraView.wheel(event);
        });
        const bulletin = mount('weather-bulletin');
        this.radar = uiPart(bulletin, 'Backdrop', Graphics);
        this.bulletinTitle = uiPart(bulletin, 'Title', Label);
        this.bulletinDetail = uiPart(bulletin, 'Detail', Label);
        this.armory = mount('armory').addComponent(ArmoryUI);
        this.armory.initialize(() => this.game, this.towerFrames, () => {
            this.status = '购买完成 · 点击带锤子标记的基座部署炮台';
        });
        this.result = this.child('Battle result').addComponent(BattleResultUI);
        this.result.initialize(action => this.handleResult(action));
        this.gameScreen.initialize();
        this.levelSelect = mount('level-select', this.node).addComponent(LevelSelectUI);
        const requestedLevel = launchLevel;
        launchLevel = undefined;
        const story = this.child('Season one');
        story.setParent(this.node);
        this.story = story.addComponent(CampaignUI);
        this.story.initialize(id => {
            this.levelSelect.focus(id);
            uiManager.open(levelSelectId);
            this.refresh();
        });
        this.levelSelect.initialize(id => this.enterMission(id), id => {
            this.levelSelect.close();
            this.story.home(id);
        }, requestedLevel ?? 1);
        if (requestedLevel === undefined) this.story.home();
        this.audio = new GameAudio(this.node);
        this.status = '正在读取 CSV 配置…';
        this.sceneReady = true;
        csv.load(async table => (await assets.loadAsset(`config/${table}`, TextAsset)).text).then(() => {
            if (!this.isValid) return;
            this.game = new DefenseGame(Math.random, this.levelId);
            this.loadArt();
            this.story.loaded();
            this.status = buildHint;
            if (requestedLevel === this.levelId) this.selectLevel(requestedLevel);
            this.refresh();
        }).catch(error => {
            if (!this.isValid) return;
            this.status = `配置加载失败 · ${error.message}`;
            this.story.loaded(this.status);
            this.story.home();
            this.refresh();
        });
        this.refresh();
    }

    private audioScreen(): 'menu' | 'book' | 'levels' | 'shop' | 'battle' | 'paused' | 'result' | 'loss' {
        if (!this.story) return 'menu';
        if (this.result?.isOpen) return 'result';
        if (this.story.isOpen) return this.story.reading ? 'book' : 'menu';
        if (this.choosingLevel) return 'levels';
        if (this.game.state === 'lost') return 'loss';
        if (!this.gameScreen?.isOpen) return 'menu';
        if (this.shopOpen) return 'shop';
        if (this.paused) return 'paused';
        return 'battle';
    }

    update(dt: number) {
        this.audio?.update(dt, this.audioScreen(), this.story?.currentArt ?? -1, this.game);
        if (!this.sceneReady || !this.gameScreen.isOpen || this.story.isOpen || this.result.isOpen) return;
        const step = Math.min(dt, 0.05);
        const leader = this.game.enemies[0];
        this.cameraView.update(step, leader && !this.paused && !this.game.bulletin && !this.shopOpen
            ? this.game.position(leader) : undefined);
        if (!this.paused && !this.shopOpen && !this.game.bulletin) this.updateWakes(step * this.speed);
        this.clock += step;
        if (this.game.desert && this.game.currentWeather.storm) {
            this.sandTravelX += this.game.wind.x * step * 165;
            this.sandTravelY += this.game.wind.y * step * 165;
        }
        if (this.game.weather !== 'ice' || this.game.clearingWeather) {
            const wind = this.game.wind;
            this.riverTravel += step * (69 + this.game.flood * 83 - wind.y * 17);
        }
        if (this.baseEffects.destroying) {
            // Let the final tracers and weather fade without advancing combat.
            this.game.step(step);
            this.precipitation.step(this.game, step);
            this.baseEffects.step(step, 0);
            this.refresh();
            if (this.baseEffects.finished) this.result.show(this.game);
            return;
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
        if (!this.paused && !this.game.bulletin) this.precipitation.step(this.game, step);
        if (!this.paused && !this.shopOpen && !this.game.bulletin) {
            this.baseEffects.step(step, this.game.base / (csv.getLevel(this.levelId)?.baseHp ?? 12));
        }
        if (previousState === 'running' && this.game.state === 'ready') this.openShop();
        if (previousState === 'running' && this.game.state !== 'running' && this.cameraView.following) {
            this.cameraView.select(0);
        }
        if (previousState === 'ready' && this.game.state === 'running') {
            this.selectedPad = -1;
            this.status = '敌车会在受阻处架桥 · 桥建成后可点击标记';
        }
        if (this.game.state === 'won' || this.game.state === 'lost') {
            this.selectedPad = -1;
            this.showLegend = false;
            this.rockfall.setPaused(true);
            if (this.game.state === 'lost') {
                this.cameraView.focusBase(this.game.points[7]);
                this.baseEffects.destroyBase();
                this.wakes.length = 0;
            }
            this.refresh();
            if (this.game.state === 'won') this.story.after(this.levelId, () => this.result.show(this.game));
            return;
        }
        this.refresh();
    }

    onDestroy() {
        this.audio?.dispose();
        this.audio = undefined;
    }

    private handleResult(action: ResultAction) {
        if (!this.result.isOpen || launchLevel !== undefined) return;
        if (action === 'next') {
            const next = campaign[chapter(this.levelId)];
            if (this.game.state === 'won' && next) {
                this.result.close();
                this.gameScreen.close();
                this.enterMission(next.id);
            }
            return;
        }
        this.result.close();
        if (action === 'levels') {
            uiManager.open(levelSelectId);
            this.refresh();
        } else {
            this.selectLevel(this.levelId);
        }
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
        const road = this.game.desert ? 'road-desert' : this.levelId >= 3 && this.levelId <= 7 ? 'road-' + this.levelId : 'road-forest';
        applyFrame(assets.loadBundleAsset('battlefield', 'terrain/' + road + '/spriteFrame', SpriteFrame),
            frame => { this.roadSurface.spriteFrame = frame; });
        const tile = mission(this.levelId).terrain;
        if (tile !== undefined) {
            applyFrame(loadSheet('fronts').then(frames => frames[tile]), frame => {
                this.terrainFrames = { clear: frame, rain: frame, ice: frame };
                this.terrain.spriteFrame = this.clearingTerrain.spriteFrame = frame;
            });
        }
        const weatherStates: Weather[] = this.game.desert ? ['clear'] : ['clear', 'rain', 'ice'];
        for (const weather of tile === undefined ? weatherStates : []) {
            applyFrame(assets.loadBundleAsset('battlefield', this.game.desert ? 'terrain/desert/spriteFrame' : `terrain/terrain-${weather}/spriteFrame`, SpriteFrame), frame => {
                this.terrainFrames[weather] = frame;
                if (weather === 'clear') this.clearingTerrain.spriteFrame = frame;
                if (this.game.weather === weather) {
                    this.terrain.spriteFrame = frame;
                }
            });
        }
        for (const id of csv.getLevel(this.levelId)!.enemies) {
            applyFrame(enemyArt(id), frame => { this.enemyFrames[id] = frame; });
        }
        for (const id of this.game.towerIds) {
            applyFrame(towerArt(csv.getTower(id).sprite), frame => { this.towerFrames.set(id, frame); });
        }
        if (!this.game.desert) {
            applyFrame(assets.loadAsset('art/structures/outpost/spriteFrame', SpriteFrame), frame => { this.baseSprite.spriteFrame = frame; });
        }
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
        if (!csv.ready || this.game.bulletin || this.result.isOpen || this.baseEffects.destroying) return;
        const ui = event.getUILocation();
        const local = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(ui.x, ui.y));
        const x = local.x + 640;
        const y = local.y + 360;
        if (this.choosingLevel || this.shopOpen) return;
        if (x >= 24 && x < 270 && Math.abs(y - 76) <= 22) {
            const mode = Math.floor((x - 24) / 82);
            const leader = this.game.enemies[0];
            const focus = mode === 1 && this.selectedPad >= 0 ? this.game.pads[this.selectedPad]
                : mode && leader ? this.game.position(leader) : undefined;
            this.cameraView.select(mode, focus);
            if (mode === 2) this.selectedPad = -1;
            GameAudio.ui('click', .24);
            this.refresh();
            return;
        }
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
            if (control === 0 && this.game.state === 'running') { this.paused = !this.paused; GameAudio.ui('click', .28); }
            if (control === 1) { this.speed = this.speed === 2 ? 1 : 2; GameAudio.ui('blip', .26); }
            if (control === 2) {
                this.showLegend = !this.showLegend;
                if (this.showLegend) this.selectedPad = -1;
                GameAudio.ui('click', .24);
            }
            if (control >= 0) { this.refresh(); return; }
        }
        if (y >= 622 && x >= 24 && x <= 622) return;
        this.cameraView.following = false;
        const map = this.battlefield.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(ui.x, ui.y));
        const mx = map.x + 640, my = map.y + 360;
        const pad = this.game.pads.findIndex(point => Math.hypot(mx - point[0], my - point[1]) < 28);
        if (this.game.state === 'won' || this.game.state === 'lost') return;
        if (this.selectedPad >= 0) {
            const action = this.towerPanel.tap(x, y, this.game, this.selectedPad);
            if (action !== 'pass') {
                const id = this.towerPanel.preview!;
                if (action === 'close') { this.selectedPad = -1; GameAudio.ui('click', .26); }
                if (action === 'shop') {
                    const pad = this.selectedPad;
                    this.openShop();
                    this.armory.preview(id, pad);
                }
                if (action === 'build' && this.game.build(this.selectedPad, id)) {
                    this.status = csv.getTower(id).name + ' 已部署';
                    GameAudio.ui('press', .42);
                    this.selectedPad = -1;
                }
                if (action === 'recycle') {
                    const tower = this.game.towers.find(t => t.pad === this.selectedPad);
                    if (tower) {
                        const refund = this.game.recycle(this.selectedPad);
                        this.status = `已回收 ${csv.getTower(tower.id).name} · 返还 ${refund} 金`;
                        GameAudio.ui('metal', .38);
                        this.selectedPad = -1;
                    }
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
                GameAudio.ui('blip', .26);
                this.refresh();
                return;
            }
            const mountain = this.mountainAt(mx, my);
            if (!mountain) { this.refresh(); return; }
            this.game.toggleMountain(mountain);
            GameAudio.ui('blip', .26);
            this.status = !mountain.health ? mountain.name + '已坍塌'
                : mountain.marked ? mountain.name + '已标记，附近炮台将优先攻击'
                : '已取消' + mountain.name + '标记';
            this.refresh();
            return;
        }
        this.selectedPad = this.selectedPad === pad ? -1 : pad;
        if (this.selectedPad >= 0) {
            GameAudio.ui('latch', .28);
            this.showLegend = false;
            this.towerPanel.select(this.game);
        } else GameAudio.ui('click', .22);
        this.refresh();
    }


    private enterMission(id: number) {
        if (launchLevel !== undefined || !csv.ready) return;
        this.story.before(id, () => this.selectLevel(id));
    }

    private selectLevel(level: number) {
        if (launchLevel !== undefined) return;
        if (level !== this.levelId) {
            launchLevel = level;
            if (!director.loadScene(level === 2 ? 'DesertDefense' : 'WeatherDefense')) {
                launchLevel = undefined;
                this.status = '关卡场景加载失败';
                uiManager.open(levelSelectId);
                this.refresh();
            }
            return;
        }
        this.levelSelect.close();
        this.levelSelect.open(battleScreenId);
        if (!this.enteredLevel || this.game.state === 'won' || this.game.state === 'lost') {
            this.cameraView.reset();
            this.baseEffects.reset();
            this.rockfall.setPaused(false);
            this.mapKey = '';
            this.mountainKey = '';
            this.precipitation.reset();
            this.wakes.length = 0;
            this.previousCars.clear();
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
        this.levelSelect.render(csv.ready, canResume, detail, this.levelId);
    }

    private openShop() {
        this.selectedPad = -1;
        uiManager.open(armoryId);
    }

    private drawTowerMenu() {
        const pad = this.selectedPad;
        if (pad < 0) {
            if (this.towerPanel.node.active) this.towerPanel.hide();
            return;
        }
        const point = this.game.pads[pad];
        const screenX = 640 + this.battlefield.position.x + (point[0] - 640) * this.battlefield.scale.x;
        const marked = this.game.towerIds.map(id => this.game.inventory(id) > 0
            && this.canHitMarked(point, this.game.towerRange(id)));
        this.towerPanel.render(this.game, pad, screenX, marked);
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
        if (mission(this.levelId).terrain !== undefined) {
            this.terrain.color = new Color(game.weather === 'rain' ? '#9eb8ca' : game.weather === 'ice' ? '#c8e4ff' : '#ffffff');
        }
        this.clearingOpacity.opacity = Math.round(game.clearingProgress * 255);
        const wet = game.weather === 'rain' ? game.weatherStrength : 0;
        const frost = game.weather === 'ice' ? game.weatherStrength : 0;
        this.roadSurface.color = new Color(255 - 67 * wet - 42 * frost, 255 - 58 * wet - 18 * frost,
            255 - 42 * wet, 255 - 87 * frost);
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
        this.drawFoundations();
        this.drawWeather();
        this.drawActors();
        this.drawTowerMenu();
        this.drawControls();
        this.shopButton.node.active = csv.ready && this.game.state === 'ready';
        this.armory.render();
        this.hud.string = `第 ${chapter(this.levelId)} 关 · ${(csv.getLevel(this.levelId)?.name ?? mission(this.levelId).name)}   ${game.wave} / ${this.game.waveCount}\n金币  ${game.coins}    基地  ${game.base}`;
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
            running: game.remainingDefense === 0 ? '阻击首领' : game.remainingDefense === undefined ? '防守中' :
                '坚守 ' + Math.floor(game.remainingDefense / 60) + ':' + ('0' + game.remainingDefense % 60).slice(-2), won: '防守成功', lost: '基地失守',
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
            : game.state === 'lost' ? (mission(this.levelId).base + '失守 · 防线被突破')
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
            : game.levelId === 8 ? (game.offline('arc') ? '全球停机 · 连锁电塔与冰霜塔已离线' : '坚守六分钟 · 最后三分钟连锁电塔与冰霜塔将离线')
            : game.disconnectedPad >= 0 ? '民用供电切换 · 红叉基座本波断电，下一波轮换'
            : game.levelId === 5 ? '装配厂支援 · 本关通用炮台对车射击间隔缩短 30%'
            : game.levelId === 4 ? '结冰时东侧下坡车速提高 45%'
            : game.levelId === 3 ? '暴雨积水 · 南侧低洼路段车速降低 40%'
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
        this.box(g, 24, 54, 246, 44, '#102520e8', 12);
        const boss = this.game.boss;
        const incoming = this.game.bossPending;
        this.bossLabel.node.active = !!boss || incoming;
        if (boss || incoming) {
            const profile = csv.getEnemy(boss?.id ?? this.game.bossId!);
            this.box(g, 379, 52, 522, 54, '#210e14ed', 9);
            this.box(g, 392, 60, 496, 9, '#593840', 4);
            if (boss) {
                this.box(g, 392, 60, 496 * boss.hp / boss.maxHp, 9, '#ff684b');
                if (boss.shield) this.box(g, 392, 56, 496 * boss.shield / 180, 4, '#6ff3ff');
                const status = boss.shield ? '护盾 +' + Math.ceil(boss.shield)
                    : boss.enraged ? '过载' : boss.dashing ? '冲刺中' : profile.brief.split(' · ')[0];
                this.bossLabel.string = 'BOSS  ' + profile.name + '    ' + Math.ceil(boss.hp) + ' / ' + boss.maxHp + '    ' + status;
            } else this.bossLabel.string = '首领即将抵达  ·  ' + profile.name + '    ' + profile.brief;
        }
        this.viewLabels.forEach((label, i) => {
            const selected = i === this.cameraView.mode;
            if (selected) this.box(g, 28 + i * 82, 58, 74, 36, '#c5d9ac', 9);
            label.color = new Color(selected ? '#19332b' : '#dce7d8');
        });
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

        const detail = this.routeLayer;
        detail.clear();
        this.drawRelief(detail);
        const entrance = this.game.points[0];
        this.disc(detail, ...entrance, this.game.desert ? 13 : 15, this.game.desert ? '#69482b' : '#2e3327');
        this.disc(detail, ...entrance, this.game.desert ? 7 : 9, this.game.desert ? '#f4ce8b' : '#deac70');
    }

    // The far rim catches haze, while the near slope falls into shade.
    // All landscape geometry is cached with the roads between weather changes.
    private drawRelief(g: Graphics) {
        const sand = this.game.desert;
        for (let i = 0; i < 14; i++) {
            this.box(g, 30, 607 - (i + 1) * 11, 924, (i + 1) * 11, sand ? '#fff0cf04' : '#c4e2ed04');
            this.box(g, 30, 86, 924, (i + 1) * 8, sand ? '#47213305' : '#041c2406');
        }
        if (!sand) return;
        // Broken dune crests and lee shadows in the open basins.
        const basins: Point[] = [[344, 531], [285, 305], [475, 158], [679, 286], [876, 393], [515, 490]];
        basins.forEach(([x, y], k) => {
            for (let i = 0; i < 7; i++) {
                const span = 25 + noise(i, k + 90) * 32;
                const crest: Point[] = [];
                for (let j = -8; j <= 8; j++) {
                    const u = j / 8;
                    crest.push([x + u * span + i * 3, y + 28 - i * 8 + u * 11 + Math.cos(u * 3 + k + i * .32) * 4]);
                }
                const shade: Point[] = crest.map(([px, py], j) => [px + 2, py - Math.sin(j * Math.PI / 16) * 6]);
                this.polygon(g, [...crest, ...shade.reverse()], '#92542c21');
                this.trace(g, crest, '#fff1b944', .9);
            }
        });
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
        // A meandering deep channel with a gradual transition to shallow water.
        for (let i = 0; i < 8; i++) {
            const edge = (side: number): Point[] => riverAxis.map(([x, y], j) => {
                const current = Math.sin(j * 1.18 + .28 * this.clock) * .018 * i;
                return [x + (side * (.94 - i * .083) + current) * shoreScale[j] * halfWidth, y];
            });
            this.polygon(g, [...edge(-1), ...edge(1).reverse()], flood >= closureLevel ? '#0c344a2a' : '#15445c29');
        }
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
        this.box(g, left + 7, y - 30, width, 44, '#0c1d2552', 6);
        this.box(g, left + 3, y - 23, width, 46, '#182a2bae', 4);
        this.box(g, left, y - 22, width, 10, stone ? '#454a40' : '#543d2e', 2);
        this.box(g, left, y - 17, width, 34, stone ? '#9a9b84' : '#8f7254', 3);
        const step = stone ? 16 : 10;
        for (let x = left + 5; x < left + width - 5; x += step) {
            this.box(g, x, y - 15, step - 2, 30, stone ? '#b2b19a' : '#b3946c', 1);
            this.line(g, [x + 1, y - 13], [x + 1, y + 13], '#ffe0b563', 1);
            for (const side of [-1, 1]) {
                this.disc(g, x + step / 2 - 1, y + side * 11, 1.1, '#483c32ae');
                this.line(g, [x, y + side * 6], [x + step - 1, y + side * 6], '#53443256', 2.5);
            }
        }
        for (const offset of [-16, 16]) {
            this.line(g, [left, y + offset], [left + width, y + offset], stone ? '#536160' : '#544437', 4);
            this.line(g, [left, y + offset + 2], [left + width, y + offset + 2], '#dbceb596', 1);
            for (let i = 0; i <= 4; i++) {
                const x = left + width * i / 4;
                this.box(g, x - 3, y + offset - 5, 8, 9, '#242623a3', 2);
                this.box(g, x - 4, y + offset - 2, 8, 8, stone ? '#cbcaba' : '#c19a6a', 1);
                this.box(g, x - 4, y + offset - 2, 8, 3, stone ? '#70756c' : '#73513b');
            }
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
        const ground = this.groundWeather;
        ground.clear();
        const weather = this.game.weather;
        g.clear();
        const atmosphere = this.game.currentWeather.atmosphere;
        const windy = atmosphere === 'wind' || !!this.game.currentWeather.storm;
        const wind = this.game.wind;
        const strength = this.game.weatherStrength;
        const wrap = (value: number, span: number) => ((value % span) + span) % span;
        if (weather === 'clear' && !windy && atmosphere !== 'overcast' && atmosphere !== 'drizzle' && atmosphere !== 'hail') {
            this.drawCloudShadows(g, this.game.desert ? .24 : .46);
            this.drawBirds(g);
        }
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
                    const layer = i % 3 === 0 ? g : ground;
                    this.trace(layer, [[x, y], [x + dx * .45, y + dy * .45 + drift], [x + dx, y + dy]],
                        this.fadeTint(dusty ? '#ffe0a277' : '#ffeeb958', strength), dusty ? 1.4 : 1);
                    if (storm && i % 3 === 0) {
                        this.disc(g, x, y, 1.5, this.fadeTint('#ffdf9b9f', strength));
                    }
                }
            }
        }
        if (atmosphere === 'hail') {
            const chill = Math.min(1, this.game.hailIntensity);
            this.box(g, 30, 86, 924, 521, this.fadeTint('#18375336', chill));
            if (weather !== 'rain') this.drawCloudShadows(g, chill * .92);
        }
        const fog = this.game.fogDensity;
        if (fog > 0) {
            this.box(g, 30, 86, 924, 521, `#b9cfc4${('0' + Math.round(67 * fog).toString(16)).slice(-2)}`);
            for (let i = 0; i < 24; i++) {
                const phase = wrap(noise(i, 19) + this.clock * (windy ? wind.x * .09 : .023 + i % 3 * .008), 1);
                const low = i % 3 !== 0;
                const layerG = low ? ground : g;
                const y = 120 + noise(i, 18) * 445 + Math.sin(this.clock * .52 + i) * 10;
                const x = low && i % 2 ? riverAt(y, 36)[0] + (phase - .5) * 260 : 85 + phase * 810;
                const alpha = Math.round(20 * fog * Math.sin(Math.PI * phase));
                for (let layer = 0; layer < 3; layer++) {
                    layerG.fillColor = new Color(212, 229, 221, alpha);
                    layerG.ellipse(x - 640, y - 360, 130 - layer * 32, 23 - layer * 6);
                    layerG.fill();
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
                const layer = i % 3 ? ground : g;
                this.trace(layer, [[x, y], [x + dx * .63, y + dy * .63 + 3], [x + dx, y + dy]], '#e2eaca62', 1.3);
                if (i % 3 === 0) this.line(g, [x + dx, y + dy], [x + dx + 4 * wind.x, y + dy + 4 * wind.y], '#d8c995b0', 2.6);
            }
        }

        const drizzle = atmosphere === 'drizzle';
        if (weather === 'rain' || drizzle) {
            this.box(g, 30, 86, 924, 521, this.fadeTint(drizzle ? '#728d971c' : '#213b5326', strength));
            this.drawWetRoads(ground, strength * (drizzle ? .22 : .4 + this.game.flood * .6));
        }
        this.precipitation.draw(ground, g);
    }

    private fadeTint(color: string, amount: number) {
        const alpha = Math.round(parseInt(color.slice(7, 9), 16) * amount);
        return color.slice(0, 7) + ('0' + alpha.toString(16)).slice(-2);
    }

    private drawBirds(g: Graphics) {
        const sand = this.game.desert;
        const t = (this.clock + 4) % 35;
        if (t > 21) return;
        for (let i = 0; i < (sand ? 2 : 4); i++) {
            const x = 14 + t * 51 - i * 21;
            const y = 435 + Math.sin(t * .37) * 50 + (i % 2 ? 1 : -1) * i * 9;
            const flap = Math.sin(t * 7 + i) * (sand ? 1 : 2.5);
            const wing = sand ? 10 : 6;
            for (const shadow of [true, false]) {
                const cx = x + (shadow ? 26 : 0), cy = y - (shadow ? 47 : 0);
                const tint = shadow ? '#18202344' : '#21292ddd';
                this.trace(g, [[cx - 3 + flap, cy + wing], [cx + 1, cy + wing * .46], [cx, cy],
                    [cx + 1, cy - wing * .46], [cx - 3 + flap, cy - wing]], tint, shadow ? 2.6 : 1.4);
                this.line(g, [cx - 3, cy], [cx + 2, cy], tint, 1.9);
            }
        }
    }

    private drawCloudShadows(g: Graphics, strength: number) {
        const wind = this.game.wind;
        for (let i = 0; i < 7; i++) {
            const phase = ((noise(i, 57) + this.clock * (.012 + wind.x * .012)) % 1 + 1) % 1;
            const x = -70 + phase * 1120;
            const y = 182 + noise(i, 58) * 325 + wind.y * 19 * Math.sin(this.clock * .25 + i);
            const opacity = Math.round(Math.sin(Math.PI * phase) * strength * 8);
            for (let layer = 0; layer < 8; layer++) {
                g.fillColor = new Color(20, 34, 44, opacity);
                g.ellipse(x - 640, y - 360, 151 - layer * 14, 86 - layer * 8);
                g.fill();
            }
        }
    }

    private drawWetRoads(g: Graphics, strength: number) {
        for (let i = 0; i < 21; i++) {
            const road = 2 + i % 3;
            const progress = this.game.roads[road].length * (.12 + noise(i, 60) * .76);
            const [x, centerY] = this.game.position({ road, progress });
            const y = centerY + (noise(i, 61) - .5) * 12;
            // The forest bridge deck is raised above the mud.
            if (i % 3 === 1 && Math.abs(x - 426) < 98) continue;
            const length = (6 + noise(i, 62) * 11) * (.58 + strength * .42);
            const phase = (this.clock * (1.3 + noise(i, 63)) + noise(i, 64)) % 1;
            g.fillColor = new Color(32, 47, 51, Math.round(105 * strength));
            g.ellipse(x - 640, y - 360, length, 3.5);
            g.fill();
            this.line(g, [x - length * .7, y + 1], [x + length * .35, y + 2], this.fadeTint('#b3c6ca46', strength), 1.2);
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


    private drawFoundations() {
        const game = this.game;
        const stocked = game.towerIds.filter(id => game.inventory(id) > 0);
        const marked = game.mountains.some(m => m.marked) || game.bridges.some(b => b.marked);
        const states = game.pads.map((point, i) => {
            if (game.towers.some(t => t.pad === i) || i === this.selectedPad) return 'occupied';
            if (marked && stocked.some(id => this.canHitMarked(point, game.towerRange(id)))) return 'target';
            return stocked.length ? 'ready' : 'empty';
        });
        const key = states.join('/');
        if (key === this.foundationKey) return;
        this.foundationKey = key;
        const g = this.foundations;
        g.clear();
        const sand = game.desert;
        game.pads.forEach(([x, y], i) => {
            const state = states[i];
            const plate = (r: number, dy: number, color: string) => {
                const k = r * .63;
                this.polygon(g, [[-k,r],[k,r],[r,k],[r,-k],[k,-r],[-k,-r],[-r,-k],[-r,k]]
                    .map(([u,v]): Point => [x + u, y + dy + v]), color);
            };
            // Chipped stone footing and inset steel mounting plate.
            this.disc(g, x + 2, y - 3, 23, '#19181142');
            for (let j = 0; j < 22; j++) {
                const a = j * 2.4, r = 19 + noise(i * 22 + j, 81) * 7;
                const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
                const size = .7 + noise(i * 22 + j, 82) * 1.9;
                this.disc(g, px + .7, py - 1, size, '#231b166e');
                this.disc(g, px, py, size * .86, sand ? '#cfa26dcb' : '#a7a68ec2');
            }
            plate(18, -3, sand ? '#604735' : '#383c33');
            plate(18, 0, sand ? '#e2be88' : '#b9baa5');
            plate(17, -.5, sand ? '#af8155' : '#818475');
            plate(14, 0, sand ? '#564433' : '#40483e');
            plate(12.5, -.5, sand ? '#726046' : '#536153');
            const light = state === 'target' ? '#ffcb54' : state === 'ready' ? '#aeffda' : '#acaa8b';
            for (const side of [-1, 1]) {
                for (const end of [-1, 1]) {
                    const px = x + side * 12, py = y + end * 12;
                    this.disc(g, px, py - .6, 1.55, '#302f28');
                    this.disc(g, px - .25, py + .25, 1.05, '#d8c8a4');
                }
                this.box(g, x - 6, y + side * 15 - 1.5, 12, 3, '#302f29', 1);
                if (state !== 'occupied') this.box(g, x - 4, y + side * 15 - 1, 8, 2, light, 1);
            }
            if (state === 'occupied') return;
            if (state === 'target') {
                g.strokeColor = new Color('#ffca58');
                g.lineWidth = 2;
                g.circle(x - 640, y - 360, 24);
                g.stroke();
            }
            // Painted hammer stencil, with a recessed shadow for contrast on sand.
            for (const dy of [-1, 0]) {
                const ink = dy ? '#242720' : state === 'target' ? light : state === 'ready' ? '#fff5d6' : '#d2ccb1';
                const at = (u: number, v: number): Point => [x + u, y + v + dy];
                this.line(g, at(-6,-6), at(3,3), ink, 3.4);
                this.polygon(g, [at(-5,5), at(-1,9), at(1,7), at(1,6), at(6,1), at(7,1), at(9,-1), at(5,-5), at(3,-3), at(3,-2), at(-2,3), at(-3,3)], ink);
            }
        });
    }

    private drawActors() {
        const g = this.actors;
        g.clear();
        this.drawUnitShadows();
        this.baseSprite.node.active = !this.game.desert && !this.baseEffects.collapsed;
        this.baseLabel.node.active = !this.baseEffects.destroying;
        this.baseEffects.draw();
        this.syncUnitSprites();
        const ghost = this.placementGhost;
        ghost.node.active = false;
        if (this.selectedPad >= 0 && this.game.state !== 'won' && this.game.state !== 'lost') {
            const [x, y] = this.game.pads[this.selectedPad];
            const placed = this.game.towers.find(t => t.pad === this.selectedPad);
            const id = placed?.id ?? this.towerPanel.preview!;
            const profile = csv.getTower(id);
            const radius = this.game.towerRange(id);
            const tint = this.canHitMarked([x, y], radius) ? '#ffcf67' : '#68f8f2';
            const layer = this.unitShadows;
            this.disc(layer, x, y, radius, tint + '15');
            layer.strokeColor = new Color(tint + 'c0');
            layer.lineWidth = 1.5;
            layer.circle(x - 640, y - 360, radius);
            layer.stroke();
            for (let i = 0; i < 12; i++) {
                const angle = i * Math.PI / 6;
                const at = (r: number): Point => [x + r * Math.cos(angle), y + r * Math.sin(angle)];
                this.line(layer, at(radius - 5), at(radius), tint, 1.6);
            }
            g.strokeColor = new Color(tint);
            g.lineWidth = 2.5;
            g.circle(x - 640, y - 360, 26);
            g.stroke();
            const frame = this.towerFrames.get(id);
            if (!placed && frame) {
                ghost.node.active = true;
                ghost.spriteFrame = frame;
                ghost.trim = profile.sprite.startsWith('special:');
                ghost.color = new Color(this.game.inventory(id) ? '#9cfff2cc' : '#b8c8d795');
                ghost.node.getComponent(UITransform)!.setAnchorPoint(profile.pivotX, .5);
                ghost.node.setPosition(x - 640, y - 360);
                ghost.node.setScale(profile.scale, profile.scale, 1);
            }
        }
        if (this.game.disconnectedPad >= 0) {
            const [x, y] = this.game.pads[this.game.disconnectedPad];
            this.disc(g, x, y, 17, '#381718dd');
            for (const side of [-1, 1]) this.line(g, [x - 8, y + 8 * side], [x + 8, y - 8 * side], '#ff8569', 4);
        }
        for (const tower of this.game.towers) {
            const [x, y] = this.game.pads[tower.pad];
            if (tower.jam || tower.chilled) {
                const color = tower.jam ? '#ff8877' : '#87e8ff';
                this.disc(g, x, y, 23, color + '44');
                this.line(g, [x - 13, y + 20], [x + 13, y + 20], color, 3);
                if (tower.jam) this.line(g, [x - 10, y - 10], [x + 10, y + 10], color, 4);
            }
            if (this.game.offline(tower.id) || tower.pad === this.game.disconnectedPad) continue;
            if (this.towerSprites.has(tower)) {
                const { attack, color } = csv.getTower(tower.id);
                if (attack === 'frost') {
                    this.disc(g, x, y, 10, '#122238');
                    this.disc(g, x, y, 8, color);

                    this.line(g, [x, y - 6], [x, y + 6], '#114867', 2);
                    this.line(g, [x - 5, y - 3], [x + 5, y + 3], '#114867', 2);
                    this.line(g, [x - 5, y + 3], [x + 5, y - 3], '#114867', 2);
                }
                continue;
            }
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
            const half = profile.boss ? 31 : 12, top = profile.boss ? 36 : 21;
            this.box(g, x - half, y + top, 2 * half, 4, '#302e26');
            this.box(g, x - half, y + top, 2 * half * enemy.hp / enemy.maxHp, 4, profile.color);
            if (enemy.repaired) {
                this.line(g, [x - 7, y], [x + 7, y], '#85ff98', 4);
                this.line(g, [x, y - 7], [x, y + 7], '#85ff98', 4);
            }
            if (enemy.shield || enemy.armored || profile.boss) {
                const aura = profile.ability === 'marshal' ? 105 : profile.ability === 'glacier' ? 120 : 0;
                if (aura) this.disc(g, x, y, aura, profile.color + '1f');
                g.strokeColor = new Color(enemy.shield || enemy.armored ? '#6ceeff' : profile.color);
                g.lineWidth = enemy.shield ? 3 : 1.5;
                g.circle(x - 640, y - 360, profile.boss ? 39 : 21);
                g.stroke();
            }
            if (enemy.dashing || enemy.dodged) {
                const color = enemy.dodged ? '#ff657b' : '#ffbd5f';
                for (const side of [-1, 1]) this.line(g, [x - half - 13, y + 7 * side], [x - half, y + 7 * side], color, 3);
            }
            if (enemy.chill > 0) {
                this.line(g, [x - 12, y + 18], [x - 12 + 24 * enemy.chill / 1.6, y + 18], '#8ff7ff', 2);
            }
            if (enemy.exposed) {
                for (const sign of [-1, 1]) {
                    this.line(g, [x + sign * 16, y - 6], [x + sign * 16, y + 6], '#8affe6', 2);
                    this.line(g, [x + sign * 16, y + 6], [x + sign * 11, y + 6], '#8affe6', 2);
                }
            }
            if (enemy.stun) this.line(g, [x - 9, y + 14], [x + 9, y + 14], '#ff6d67', 3);
            if (enemy.burn) {
                for (let i = 0; i < 3; i++) {
                    const u = (this.clock * 3 + i / 3) % 1;
                    this.disc(g, x + i * 5 - 5, y + 11 * u, 4 * (1 - u), i ? '#ff742dc4' : '#ffdf7fcc');
                }
            }
            if (blocked) this.disc(g, x + 16, y + 23, 3, '#ffd18b');
        }
        for (const bridge of this.game.bridges) this.drawBridgeBadge(g, bridge);
        for (const shot of this.game.shots) this.drawShot(g, shot);
    }

    private drawShot(g: Graphics, shot: Shot) {
        const { from, to, attack, hits, radius } = shot;
        const fade = shot.life / shot.duration;
        const t = 1 - fade;
        const tint = attack === 'flame' ? '#ff6a1a' : attack === 'scatter' ? '#ffc161'
            : attack === 'rail' ? '#4cabff' : attack === 'sniper' ? '#ff524b'
            : attack === 'missile' ? '#ffba43' : attack === 'naval' ? '#93caff'
            : attack === 'radar' ? '#49ffcf' : attack === 'pulse' ? '#ff665e'
            : attack === 'chain' ? '#bb90ff' : attack === 'frost' ? '#65ecff'
            : attack === 'pierce' ? '#ff6949' : attack === 'split' ? '#bafa74'
            : attack === 'rapid' ? '#69ffe2' : attack === 'blast' ? '#ff922e' : '#ffda77';
        const color = (hex: string, opacity: number) => hex + ('0' + Math.round(255 * fade * opacity).toString(16)).slice(-2);
        const glow = color(tint, .56), core = color('#fffce9', 1);
        const beam = (a: Point, b: Point, width: number) => {
            this.line(g, a, b, glow, width * 3);
            this.line(g, a, b, core, width);
        };
        if (radius) {
            const center = attack === 'frost' || attack === 'pulse' ? from : to;
            const r = radius * (1 - fade * fade * .9);
            this.disc(g, ...center, r, color(tint, .18));
            g.strokeColor = new Color(color(tint, .9));
            g.lineWidth = 1 + fade * 3;
            g.circle(center[0] - 640, center[1] - 360, r);
            g.stroke();
            for (let i = 0; i < 10; i++) {
                const a = i * Math.PI / 5;
                const at = (d: number): Point => [center[0] + Math.cos(a) * d, center[1] + Math.sin(a) * d];
                this.line(g, at(r * .72), at(r * (i % 2 ? .93 : 1.12)), core, 1.6);
            }
        }
        if (attack === 'flame' || attack === 'scatter') {
            const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
            const flame = attack === 'flame';
            const range = shot.range;
            for (let i = -4; i <= 4; i++) {
                const a = angle + i * (flame ? .105 : .16);
                const at = (r: number): Point => [from[0] + r * Math.cos(a), from[1] + r * Math.sin(a)];
                const reach = (range - Math.abs(i) * 2) * (.6 + .4 * t);
                if (flame) {
                    this.line(g, at(23), at(reach), color('#ff5418', .65), 10);
                    this.line(g, at(23), at(reach * .68), color('#ffce4b', .86), 5);
                    this.disc(g, ...at(reach), 7 * fade, glow);
                } else beam(at(reach * .67), at(reach), 1.3);
            }
        } else if (attack === 'missile') {
            hits.forEach(([x, y], i) => {
                const arc = (u: number): Point => [
                    from[0] + (x - from[0]) * u + (i - 1) * 18 * Math.sin(Math.PI * u),
                    from[1] + (y - from[1]) * u + 32 * Math.sin(Math.PI * u),
                ];
                const u = Math.min(1, t * 1.5);
                const head = arc(u);
                if (u < 1) {
                    beam(arc(Math.max(0, u - .15)), head, 2.4);
                    this.disc(g, ...head, 3.5, '#fff0a9');
                } else this.disc(g, x, y, 40 * fade, '#ff943bab');
            });
        } else if (attack === 'radar') {
            this.line(g, from, to, glow, 1.5);
            g.strokeColor = new Color(color(tint, 1));
            g.lineWidth = 2;
            g.circle(to[0] - 640, to[1] - 360, 11 + 23 * fade);
            g.stroke();
        } else if (attack === 'rail' || attack === 'sniper' || attack === 'naval') {
            const dx = to[0] - from[0], dy = to[1] - from[1];
            const d = Math.hypot(dx, dy) || 1;
            const at = (r: number, side: number): Point =>
                [from[0] + (r * dx - side * dy) / d, from[1] + (r * dy + side * dx) / d];
            if (attack === 'naval') {
                for (const side of [-5, 5]) beam(at(28, side), at(d, side), 2.3);
            } else beam(at(27, 0), to, attack === 'rail' ? 4.5 : 1.1);
        } else if (attack === 'chain') {
            let start = from;
            for (const end of hits) {
                const dx = end[0] - start[0], dy = end[1] - start[1];
                let prev = start;
                for (let i = 1; i <= 6; i++) {
                    const offset = i === 6 ? 0 : Math.sin(i * 8 + Math.floor(t * 5)) * .075;
                    const p: Point = [start[0] + dx * i / 6 - dy * offset, start[1] + dy * i / 6 + dx * offset];
                    beam(prev, p, 2);
                    prev = p;
                }
                start = end;
            }
        } else if ((attack !== 'frost' && attack !== 'pulse') || !radius) {
            for (const end of attack === 'split' ? hits : [to]) {
                const dx = end[0] - from[0], dy = end[1] - from[1];
                const muzzle = Math.min(.65, 31 / (Math.hypot(dx, dy) || 1));
                const start: Point = [from[0] + muzzle * dx, from[1] + muzzle * dy];
                this.disc(g, ...start, 8 * fade, glow);
                this.disc(g, ...start, 4 * fade, core);
                if (attack === 'pierce') beam(start, end, 4 * fade);
                else if (t < .65) {
                    const tail = Math.max(muzzle, t / .65);
                    beam([from[0] + dx * tail, from[1] + dy * tail], end, attack === 'blast' ? 3 : 1.6);
                }
            }
        }
        for (const point of hits) {
            this.disc(g, ...point, 10 * fade, glow);
            this.disc(g, ...point, 4 * fade, core);
        }
    }

    private updateWakes(dt: number) {
        this.wakes = this.wakes.filter(puff => (puff.age += dt) < .55);
        this.trailAge += dt;
        if (this.trailAge < .1) return;
        this.trailAge %= .1;
        const positions = new Map<DefenseGame['enemies'][number], Point>();
        const [entry, exit] = riverBounds(this.game.flood);
        for (const enemy of this.game.enemies) {
            const at = this.game.position(enemy);
            positions.set(enemy, at);
            const last = this.previousCars.get(enemy);
            if (!last || enemy.bridge || this.wakes.length >= 90) continue;
            const dx = at[0] - last[0], dy = at[1] - last[1];
            const d = Math.hypot(dx, dy);
            if (d < 2 || d > 30) continue;
            const water = !this.game.desert && enemy.road === riverCrossing.road
                && enemy.progress >= entry && enemy.progress <= exit && this.game.weather !== 'ice';
            if (!water && this.game.weather === 'rain') continue;
            this.wakes.push({
                at: [at[0] - dx * 12 / d, at[1] - dy * 12 / d], age: 0, water,
                drift: (noise(Math.floor(this.clock * 16), enemy.road) - .5) * 13,
            });
        }
        this.previousCars = positions;
    }

    private drawUnitShadows() {
        const g = this.unitShadows;
        g.clear();
        const windX = this.game.wind.x;
        for (const puff of this.wakes) {
            const t = puff.age / .55;
            const [x, y] = puff.at;
            if (puff.water) {
                g.strokeColor = new Color(this.fadeTint('#cefaffaa', 1 - t));
                g.lineWidth = 1.6;
                g.ellipse(x - 640, y - 360 - 8 * t, 3 + 8 * t, 3 + 12 * t);
                g.stroke();
            } else {
                const tint = this.game.desert ? '#ffe0a882' : this.game.weather === 'ice' ? '#e5faff78' : '#e5ca9954';
                const cx = x + t * windX * 25, cy = y + t * (puff.drift + 4);
                this.disc(g, cx, cy, 4 + 7 * t, this.fadeTint(tint, (1 - t) * .52));
                this.disc(g, cx - 3, cy + 1, 2 + 5 * t, this.fadeTint(tint, 1 - t));
            }
        }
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
                sprite = this.makeSprite(profile.name, x, y, 42, profile.tile === undefined ? 42 : 28, this.unitLayer);
                sprite.spriteFrame = frame;
                sprite.node.setScale(profile.scale, profile.scale, 1);
                this.enemySprites.set(enemy, sprite);
            }
            sprite.color = enemy.dodged ? new Color('#ffffff65') : enemy.chill > 0 ? chilledTint : Color.WHITE;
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
                sprite.trim = profile.sprite.startsWith('special:');
                if (profile.attack === 'frost') sprite.color = new Color(profile.color);
                sprite.node.getComponent(UITransform)!.setAnchorPoint(profile.pivotX, .5);
                sprite.node.setScale(profile.scale, profile.scale, 1);
                this.towerSprites.set(tower, sprite);
            }
            if (this.game.offline(tower.id) || tower.pad === this.game.disconnectedPad) sprite.color = new Color('#595961');
            else if (this.levelId === 7) {
                const profile = csv.getTower(tower.id);
                sprite.color = profile.attack === 'frost' ? new Color(profile.color) : Color.WHITE;
            }
            const shot = this.game.shots.find(item => item.from === pad);
            if (shot) sprite.node.angle = this.angleBetween(pad, shot.to);
            const kick = shot ? (shot.attack === 'blast' ? 5 : 2) * Math.pow(shot.life / shot.duration, 3) : 0;
            const angle = sprite.node.angle * Math.PI / 180;
            sprite.node.setPosition(pad[0] - 640 - kick * Math.cos(angle), pad[1] - 360 - kick * Math.sin(angle));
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
