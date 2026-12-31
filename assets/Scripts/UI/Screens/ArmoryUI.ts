import { chapter } from '../../Config/Campaign';
import { _decorator, Color, SpriteFrame } from 'cc';
import { Attack, CsvManager, TowerId } from '../../Config/CsvManager';
import { DefenseGame, Point } from '../../Gameplay/DefenseGame';
import { GameAudio } from '../../Resources/GameAudio';
import { EquipmentPanel, cyan, white, muted, gold } from './EquipmentPanel';

const csv = CsvManager.instance;
const { ccclass } = _decorator;
export const armoryId = 'armory';
const notes: Record<Attack, string> = {
    sniper: '优先攻击范围内当前血量最高的车辆。',
    flame: '锥形喷火，每秒灼伤12点，重复命中刷新。',
    scatter: '覆盖宽扇面，70范围内伤害翻倍。',
    missile: '向最多三辆不同的敌车各发一枚火箭。',
    rail: '每贯穿一辆增伤25%，最高双倍。',
    radar: '无视雾霾与沙尘，标记3秒，全队增伤。',
    naval: '优先锁定两栖车，对其造成双倍伤害。',
    pulse: '震停周围敌车，适合在交汇处阻击。',
    single: '稳定点射单辆敌车，适合守住岔路口。',
    rapid: '近距离快速开火，擅长拦截轻型车。',
    blast: '炮弹在落点爆炸，适合清理密集车队。',
    split: '同时瞄准两辆车，适合覆盖交汇路段。',
    pierce: '沿射线贯穿车队，沿长直道部署更有效。',
    chain: '电弧跳向附近车辆，适合封锁拥堵路段。',
    frost: '向四周释放冰霜，延长车队受火时间。',
};
const card = (i: number, count: number): Point => {
    const row = Math.floor(i / 3);
    const columns = Math.min(3, count - row * 3);
    return [423 + (i % 3 - (columns - 1) / 2) * 218, count > 6 ? 515 - row * 115 : 484 - row * 174];
};
const mapScale = .196;
const project = ([x, y]: Point): Point => [233 + (x - 492) * mapScale, 159 + (y - 346.5) * mapScale];

@ccclass('ArmoryUI')
export class ArmoryUI extends EquipmentPanel {
    private cart = new Map<TowerId, number>();
    private selected = 0;
    private pad = 0;
    private getGame!: () => DefenseGame;
    private onPurchase!: () => void;
    private get game() { return this.getGame(); }
    private feedback = '';
    private lastRange = -1;

    initialize(getGame: () => DefenseGame, frames: ReadonlyMap<TowerId, SpriteFrame>, onPurchase: () => void) {
        this.getGame = getGame;
        this.setup(frames);
        this.onPurchase = onPurchase;
        this.attach(armoryId, (x, y) => this.tapShop(x, y));
    }

    protected onOpened() {
        this.cart.clear();
        this.selected = 0;
        this.feedback = '';
        this.pad = Math.max(0, this.game.pads.findIndex((_, i) => !this.game.towers.some(t => t.pad === i)));
        this.paint();
    }

    preview(id: TowerId, pad: number) {
        this.selected = Math.max(0, this.game.shop.findIndex(item => item.tower === id));
        this.pad = pad;
        this.paint();
    }

    protected onClosed() {
        this.cart.clear();
        this.game.prepareNextWave();
    }

    private tapShop(x: number, y: number) {
        const items = this.game.shop;
        const item = items[this.selected];
        const count = this.cart.get(item.tower) ?? 0;
        const total = this.cartTotal();
        this.feedback = '';
        if (x >= 1030 && x <= 1178 && Math.abs(y - 615) <= 23) {
            this.close();
            return;
        }
        const index = items.findIndex((_, i) => {
            const [cx, cy] = card(i, items.length);
            return Math.abs(cx - x) <= 103 && Math.abs(cy - y) <= (items.length > 6 ? 52 : 81);
        });
        if (index >= 0) {
            if (index !== this.selected) GameAudio.ui('click', .22);
            this.selected = index;
        } else if (x >= 103 && x <= 363 && y >= 80 && y <= 222) {
            let best = Infinity, nearest = this.pad;
            this.game.pads.forEach((point, i) => {
                const [px, py] = project(point);
                const d = Math.hypot(px - x, py - y);
                if (d < best) { best = d; nearest = i; }
            });
            if (nearest !== this.pad) GameAudio.ui('blip', .2);
            this.pad = nearest;
        } else if (Math.abs(y - 180) <= 23) {
            if (Math.abs(x - 1005) <= 26 && count) {
                if (count === 1) this.cart.delete(item.tower);
                else this.cart.set(item.tower, count - 1);
                GameAudio.ui('click', .22);
            } else if (Math.abs(x - 1130) <= 26) {
                if (total + item.price <= this.game.coins) {
                    this.cart.set(item.tower, count + 1);
                    GameAudio.ui('blip', .24);
                } else {
                    this.feedback = '金币不足';
                    GameAudio.ui('dark', .26);
                }
            }
        } else if (x >= 800 && x <= 1156 && Math.abs(y - 113) <= 27) {
            if (this.game.purchase(this.cart)) {
                this.cart.clear();
                this.feedback = '购买成功，已加入库存';
                GameAudio.ui('chime', .34);
                this.onPurchase();
            } else {
                this.feedback = total ? '购买失败，请检查金币' : '点击 ＋ 添加炮台';
                GameAudio.ui('dark', .26);
            }
        }
        this.paint();
    }

    private cartTotal() {
        return this.game.shop.reduce((total, item) => total + item.price * (this.cart.get(item.tower) ?? 0), 0);
    }

    // Art may arrive after the first open. Keep the tablet cached between interactions.
    render() {
        if (!this.isOpen) return;
        const items = this.game.shop;
        if (this.lastRange !== Math.round(this.game.towerRange(items[this.selected].tower))
            || items.some(({tower}, i) => this.frames.has(tower) && !this.images[i]?.node.active)) this.paint();
    }

    private paint() {
        this.beginPanel();
        const game = this.game;
        const total = this.cartTotal();
        const item = game.shop[this.selected];
        this.lastRange = Math.round(game.towerRange(item.tower));
        this.rect(0, 0, 1280, 720, '#020914a6');
        this.rect(65, 31, 1150, 650, '#03080df4', 36);
        this.rect(65, 39, 1150, 646, '#688493', 34);
        this.rect(67, 41, 1146, 642, '#182733', 33);
        this.rect(75, 49, 1130, 626, '#040d16', 27);
        this.rect(85, 59, 1110, 606, '#0b1b29', 21);
        for (const x of [76, 1204]) for (const y of [148, 360, 572]) this.circle(x, y, 3, '#485c69');
        this.rect(105, 585, 1070, 1, '#315065');
        this.rect(105, 603, 5, 27, cyan);
        this.text('军械商店', 124, 616, 28, white, true);
        this.text('ARMORY   /   0' + chapter(game.levelId), 257, 614, 14, cyan, true);
        const notice = game.levelId === 8 ? '后三分钟 · 连锁电塔与冰霜塔停机'
            : game.disconnectedPad >= 0 ? '塔位 ' + (game.disconnectedPad + 1) + ' 本波断电' : '';
        const boss = game.wave + 1 === game.waveCount ? game.bossId : undefined;
        this.text(boss ? '末波 BOSS · ' + csv.getEnemy(boss).name : '第 ' + (game.wave + 1) + ' 波备战', 473, notice ? 626 : 615, 18, muted, true);
        if (notice) this.text(notice, 473, 602, 14, gold, true);
        this.text('可用金币', 806, 615, 17, muted);
        this.text(String(game.coins), 907, 615, 27, gold);
        this.rect(1030, 593, 148, 44, '#213d51', 9);
        this.text('返回布防  →', 1104, 615, 18);
        const compact = game.shop.length > 6;
        const h = compact ? 52 : 81;
        game.shop.forEach(({ tower, price }, i) => {
            const [x, y] = card(i, game.shop.length);
            const t = csv.getTower(tower);
            const active = i === this.selected;
            const count = this.cart.get(tower) ?? 0;
            if (active) this.rect(x - 106, y - h - 3, 212, 2*h + 6, '#5afff52a', 15);
            this.rect(x - 103, y - h, 206, 2*h, active ? cyan : '#2a465a', 12);
            this.rect(x - 101, y - h + 2, 202, 2*h - 4, active ? '#12454e' : '#102837', 10);
            this.grid(x - 99, y - h + 34, 198, 2*h - 40, 22);
            this.rect(x - 99, y - h + 34, 198, 1, active ? '#35747d' : '#284657');
            this.text(t.name, x - 88, y - h + 17, 17, active ? cyan : white, true);
            this.text(price + ' 金', x + 65, y - h + 17, 16, gold);
            this.text(game.offline(tower) ? '已停机' : '库存 ' + game.inventory(tower), x - 88, y + h - 17, 14, muted, true);
            this.text(count ? '＋' + count : '0' + (i + 1), x + 75, y + h - 17, 15, count || active ? cyan : '#628396');
            this.circle(x, y + 10, compact ? 30 : 45, t.color + (active ? '22' : '0c'));
            this.image(i, tower, x, y + 10, 149, compact ? 65 : 91);
        });
        this.drawMap(item.tower);
        this.rect(380, 85, 1, 129, '#305166');
        this.text('射程预览', 401, 198, 19, cyan, true);
        this.text('点击左侧地图切换塔位', 401, 166, 16, muted, true);
        this.text('合计  ' + total + ' 金', 401, 121, 21, white, true);
        this.text('结余  ' + (game.coins - total) + ' 金', 585, 121, 18, gold, true);
        this.text(this.feedback, 401, 89, 16, cyan, true);
        this.drawDetail(item.tower, item.price, total);
    }

    private drawMap(id: TowerId) {
        const g = this.g;
        const tint = csv.getTower(id).color;
        this.rect(103, 80, 260, 142, '#051522', 10);
        this.grid(105, 82, 256, 138, 16);
        const [cx, cy] = project(this.game.pads[this.pad]);
        const radius = this.lastRange * mapScale;
        this.circle(cx, cy, radius + 2, tint + '15');
        this.circle(cx, cy, radius, tint + '36');
        this.circle(cx, cy, radius, tint + 'bc', 1.5);
        for (const road of this.game.roads) {
            if (!road.trail) continue;
            road.trail.forEach((p, index) => {
                const [x, y] = project(p);
                if (index) g.lineTo(x - 640, y - 360);
                else g.moveTo(x - 640, y - 360);
            });
            g.lineWidth = 3;
            g.strokeColor = new Color('#558ba0');
            g.stroke();
        }
        // Light the parts of each route that this gun can cover from the preview pad.
        this.game.roads.forEach(({ length }, road) => {
            let connected = false;
            let visible = false;
            for (let d = 0; d < length + 6; d += 6) {
                const [x, y] = project(this.game.position({ road, progress: Math.min(d, length) }));
                if (Math.hypot(x - cx, y - cy) > radius) { connected = false; continue; }
                if (connected) {
                    g.lineTo(x - 640, y - 360);
                    visible = true;
                } else g.moveTo(x - 640, y - 360);
                connected = true;
            }
            if (!visible) return;
            g.lineWidth = 3;
            g.strokeColor = new Color(tint);
            g.stroke();
        });
        this.game.pads.forEach((point, i) => {
            const [x, y] = project(point);
            const built = this.game.towers.some(t => t.pad === i);
            this.circle(x, y, i === this.pad ? 8 : 5, tint + '45');
            this.circle(x, y, i === this.pad ? 4 : 2.7, built ? gold : i === this.pad ? white : tint);
        });
    }

    private drawDetail(id: TowerId, price: number, total: number) {
        const t = csv.getTower(id);
        const count = this.cart.get(id) ?? 0;
        const canAdd = total + price <= this.game.coins;
        this.rect(768, 76, 410, 489, '#28485b', 15);
        this.rect(769, 77, 408, 487, '#0c2130', 14);
        this.text(t.name, 795, 531, 25, white, true);
        this.text(price + ' 金', 1108, 531, 24, gold);
        this.rect(790, 343, 366, 161, '#081b28', 8);
        this.grid(792, 345, 362, 157, 20);
        for (const r of [74, 55, 36]) {
            this.circle(973, 423, r, t.color + '0c');
            this.circle(973, 423, r, t.color + '48', 1);
        }
        for (const x of [801, 1145]) for (const y of [353, 494]) {
            this.rect(x < 973 ? x : x - 13, y, 15, 2, t.color);
            this.rect(x, y < 423 ? y : y - 11, 2, 13, t.color);
        }
        this.image(this.game.shop.length, id, 973, 423, 269, 150);
        this.text(t.description, 973, 321, 18, t.color);
        this.text(notes[t.attack], 973, 293, 16, muted);
        this.text('伤害  ' + t.damage, 844, 255, 17);
        this.text('射程  ' + Math.round(this.lastRange), 968, 255, 17);
        this.text('间隔  ' + t.interval + ' 秒', 1093, 255, 17);
        this.rect(792, 226, 362, 1, '#2c4c60');
        this.text('购买数量', 800, 180, 18, muted, true);
        this.rect(980, 158, 50, 44, count ? '#29516a' : '#192f3e', 8);
        this.rect(1105, 158, 50, 44, canAdd ? '#29516a' : '#192f3e', 8);
        this.text('−', 1005, 180, 26, count ? white : '#628195');
        this.text(String(count), 1068, 180, 22);
        this.text('＋', 1130, 180, 24, canAdd ? white : '#628195');
        this.rect(800, 87, 356, 52, total ? cyan : '#203e50', 10);
        this.text(total ? '确认购买   ·   ' + total + ' 金' : '点击 ＋ 添加炮台', 978, 113, 20, total ? '#052832' : muted);
    }
}
