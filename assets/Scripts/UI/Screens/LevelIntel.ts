import { enemyArt } from '../../Resources/EnemyArt';
import { towerArt } from '../../Resources/TowerArt';
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { CsvManager } from '../../Config/CsvManager';
import { GameAudio } from '../../Resources/GameAudio';
import type { WeatherEvent } from '../../Gameplay/DefenseGame';
import { weatherGlyph } from './WeatherGlyph';

const csv = CsvManager.instance;
interface Entry {
    name: string;
    info: string[];
    enemy?: string;
    boss?: boolean;
    turret?: string;
    tint?: string;
    weather?: WeatherEvent;
}
interface Tile extends Entry { x: number; y: number; width: number; height: number }

function child(parent: Node, name: string, x = 640, y = 360) {
    const node = new Node(name);
    node.layer = parent.layer;
    node.setParent(parent);
    node.setPosition(x - 640, y - 360);
    node.addComponent(UITransform);
    return node;
}

function label(parent: Node, text: string, x: number, y: number, size: number, tint: string) {
    const node = child(parent, text, x, y);
    node.getComponent(UITransform)!.setAnchorPoint(0, .5);
    const l = node.addComponent(Label);
    l.fontSize = size;
    l.lineHeight = size + 6;
    l.color = new Color(tint);
    l.string = text;
}

function box(g: Graphics, x: number, y: number, w: number, h: number, color: string, radius = 10) {
    g.fillColor = new Color(color);
    g.roundRect(x-640, y-360, w, h, radius);
    g.fill();
}

function icon(parent: Node, g: Graphics, entry: Entry, x: number, y: number, size: number) {
    if (entry.weather) {
        weatherGlyph(g, entry.weather, x, y, size);
        return;
    }
    const sprite = child(parent, entry.name, x, y).addComponent(Sprite);
    if (entry.tint) sprite.color = new Color(entry.tint);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    void (entry.turret ? towerArt(entry.turret) : enemyArt(entry.enemy!)).then(frame => {
        if (!sprite.isValid) return;
        const { width, height } = frame.rect;
        const scale = size / Math.max(width, height);
        sprite.spriteFrame = frame;
        sprite.node.getComponent(UITransform)!.setContentSize(width * scale, height * scale);
    }).catch(error => console.error(error));
}

const terrainNames: Record<string, string> = {
    road: '公路', forest: '林道', mud: '泥地', ford: '浅滩', highland: '高地',
    ice: '冰面', water: '水面', sand: '沙地', gravel: '碎石路',
};

function enemyEntry(id: string, level: number): Entry {
    const e = csv.getEnemy(id);
    const terrain = level === 2 ? ['road','sand','gravel'] : ['road','forest','mud','ford','highland','ice','water'];
    const modifiers = terrain.filter(k => e.terrain[k] && e.terrain[k] !== 1)
        .map(k => terrainNames[k] + ' ×' + e.terrain[k]);
    const waves: number[] = [];
    for (let w = 1; w <= csv.getWaveCount(level); w++) {
        if (csv.getWaveGroups(w, level).some(group => group.enemy === id)) waves.push(w);
    }
    return {
        name: (e.boss ? 'BOSS · ' : '') + e.name, enemy: id, boss: e.boss,
        info: [
            `基础生命 ${e.hp}     速度 ${e.speed}     基地伤害 ${e.attack}` + (e.amphibious ? '     可涉水' : ''),
            e.brief || modifiers.join('   ') || '本关地形无额外速度修正',
            waves.length ? '出现波次    ' + waves.join(' / ') : '本关暂未编入波次',
        ],
    };
}

export class LevelIntel {
    private root?: Node;
    private details?: Node;
    private level = 0;
    private tiles: Tile[] = [];
    private accent = '';
    constructor(private readonly parent: Node) {}

    show(level: number) {
        const config = csv.getLevel(level);
        if (!config || this.level === level) return;
        this.level = level;
        this.root?.destroy();
        const root = this.root = child(this.parent, 'LevelIntel');
        this.tiles = [];
        const g = root.addComponent(Graphics);
        const sand = level === 2;
        this.accent = sand ? '#ffcc82' : '#a8e5b5';
        box(g, 520, 40, 720, 640, sand ? '#281f19ee' : '#0c211fee', 20);
        const groups: [string, Entry[]][] = [
            ['可用炮台', csv.getShop(level).map(item => {
                const t = csv.getTower(item.tower);
                return {
                    tint: t.attack === 'frost' ? t.color : undefined,
                    name: t.name, turret: t.sprite,
                    info: [
                        `购买 ${item.price} 金   回收 ${csv.getTowerRefund(t.id, level)} 金    ${t.description}`,
                        `伤害 ${t.damage}     射程 ${t.range}     攻击间隔 ${t.interval} 秒`,
                        `对桥伤害 ${t.bridgeDamage}` + (sand ? '' : `     对山体伤害 ${t.mountainDamage}`),
                    ],
                };
            })],
            ['敌方车辆', config.enemies.map(id => enemyEntry(id, level))],
            ['可能天气', csv.getWeatherPool(level).map(event => ({
                name: event.name, weather: event,
                info: [
                    event.effect,
                    `每波天气事件触发率 ${Math.round(config.weatherChance * 100)}%     池内等概率抽取`,
                    `开场天气    ${csv.getOpeningWeather(level)!.name}`,
                ],
            }))],
        ];
        label(root, '点击图标查看详情', 1060, 647, 16, '#ced2c5');
        groups.forEach(([title, entries], row) => {
            const y = 647 - row * 117;
            label(root, title, 552, y, 22, '#fff5dc');
            label(root, ('0' + entries.length).slice(-2), 655, y, 19, this.accent);
            const singleWeatherRow = row === 2 && entries.length <= 9;
            const columns = row !== 2 ? Math.max(6, entries.length)
                : singleWeatherRow ? Math.max(6, entries.length) : Math.max(9, Math.ceil(entries.length / 2));
            const step = 666 / columns;
            const height = row !== 2 ? 66 : singleWeatherRow ? 92 : 62;
            entries.forEach((entry, i) => {
                const x = 547 + (i % columns + .5) * step;
                const cy = y - (singleWeatherRow ? 91 : 62) - Math.floor(i / columns) * (height + 9);
                const width = step - 9;
                const tile = { ...entry, x, y: cy, width, height };
                this.tiles.push(tile);
                box(g, x-width/2, cy-height/2, width, height, entry.boss ? '#813b30' : sand ? '#554234' : '#2a4541');
                const size = row !== 2 ? 68 : singleWeatherRow ? 70 : 52;
                icon(root, g, tile, x, cy, Math.min(size, width - 8));
            });
        });
        this.select(this.tiles[0]);
    }

    tap(x: number, y: number) {
        const tile = this.tiles.find(t => Math.abs(t.x-x) <= t.width/2 && Math.abs(t.y-y) <= t.height/2);
        if (tile) { GameAudio.ui('click', .22); this.select(tile); }
    }

    private select(tile: Tile) {
        this.details?.destroy();
        const pane = this.details = child(this.root!, 'Selected');
        const g = pane.addComponent(Graphics);
        g.strokeColor = new Color(this.accent);
        g.lineWidth = 3;
        g.roundRect(tile.x-tile.width/2-640, tile.y-tile.height/2-360, tile.width, tile.height, 10);
        g.stroke();
        box(g, 548, 62, 664, 174, '#050d0f90', 14);
        icon(pane, g, tile, 623, 149, 112);
        label(pane, tile.name, 701, 201, 24, this.accent);
        tile.info.forEach((line, i) => label(pane, line, 701, 162-i*33, line.length > 29 ? 15 : 18, '#f0eee0'));
    }
}
