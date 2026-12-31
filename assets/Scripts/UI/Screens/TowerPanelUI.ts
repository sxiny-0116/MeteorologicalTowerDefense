import { _decorator, SpriteFrame } from 'cc';
import { CsvManager, TowerId } from '../../Config/CsvManager';
import { DefenseGame, Point } from '../../Gameplay/DefenseGame';
import { GameAudio } from '../../Resources/GameAudio';
import { EquipmentPanel, cyan, gold, muted, white } from './EquipmentPanel';

const { ccclass } = _decorator;
const csv = CsvManager.instance;
const card = (i: number, count: number): Point => {
    const row = Math.floor(i / 3);
    const columns = Math.min(3, count - row * 3);
    return [640 + (i % 3 - (columns - 1) / 2) * 110, count > 6 ? 475 - row * 65 : 460 - row * 99];
};
type Action = 'pass' | 'stay' | 'close' | 'build' | 'shop' | 'recycle';

@ccclass('TowerPanelUI')
export class TowerPanelUI extends EquipmentPanel {
    private choice?: TowerId;
    private confirming = false;
    private key = '';
    private offset = 0;

    initialize(frames: ReadonlyMap<TowerId, SpriteFrame>) {
        this.setup(frames);
        this.hide();
    }

    hide() {
        this.node.active = false;
        this.key = '';
        this.confirming = false;
    }

    select(game: DefenseGame) {
        this.choice = game.towerIds.find(id => game.inventory(id) > 0) ?? game.towerIds[0];
        this.confirming = false;
    }

    get preview() { return this.choice; }

    tap(x: number, y: number, game: DefenseGame, pad: number): Action {
        x -= this.offset;
        if (!this.node.active || Math.abs(x - 640) > 181 || Math.abs(y - 360) > 203) return 'pass';
        if (x >= 762 && y >= 512) return 'close';
        const placed = game.towers.some(t => t.pad === pad);
        if (!placed) {
            const i = game.towerIds.findIndex((_, index) => {
                const [cx, cy] = card(index, game.towerIds.length);
                return Math.abs(x - cx) <= 52 && Math.abs(y - cy) <= (game.towerIds.length > 6 ? 30 : 46);
            });
            if (i >= 0) {
                if (this.choice !== game.towerIds[i]) GameAudio.ui('blip', .24);
                this.choice = game.towerIds[i];
                return 'stay';
            }
        }
        if (Math.abs(y - 200) > 24 || Math.abs(x - 640) > 162) return 'stay';
        if (!placed) {
            if (this.choice && game.inventory(this.choice)) return 'build';
            return game.state === 'ready' ? 'shop' : 'stay';
        }
        if (this.confirming && x >= 600) return 'recycle';
        this.confirming = !this.confirming;
        GameAudio.ui('click', .24);
        return 'stay';
    }

    render(game: DefenseGame, pad: number, screenX: number, marked: boolean[]) {
        if (pad < 0 || game.state === 'won' || game.state === 'lost') {
            if (this.node.active) this.hide();
            return;
        }
        // Keep the panel opposite the pad, with a dead zone while panning.
        if (!this.node.active || Math.abs(screenX - 640) > 55) {
            this.offset = screenX < 640 ? 435 : -435;
            this.node.setPosition(this.offset, 0);
        }
        this.node.active = true;
        const placed = game.towers.find(t => t.pad === pad);
        if (!placed) this.confirming = false;
        const id = placed?.id ?? this.choice!;
        const t = csv.getTower(id);
        const range = Math.round(game.towerRange(id));
        const disabled = game.disconnectedPad === pad || game.offline(id);
        const key = [disabled, pad, placed?.id, id, range, this.confirming, game.state, this.frames.size,
            ...game.towerIds.map(type => game.inventory(type)), ...marked].join('/');
        if (key === this.key) return;
        this.key = key;
        this.beginPanel();
        this.rect(459, 153, 362, 406, '#02091291', 22);
        this.rect(459, 157, 362, 406, '#668696', 22);
        this.rect(461, 159, 358, 402, '#04111e', 20);
        this.rect(467, 165, 346, 390, '#0b1b29fa', 15);
        this.rect(481, 521, 4, 19, cyan);
        this.text(placed ? '炮台管理' : '部署炮台', 494, 531, 20, white, true);
        this.text(disabled ? '当前停机' : '塔位  ' + ('0' + (pad + 1)).slice(-2), 697, 530, 15, disabled ? gold : muted);
        this.rect(767, 514, 34, 32, '#213e50', 8);
        this.text('×', 784, 531, 24);
        if (placed) {
            this.rect(479, 317, 322, 187, '#102938', 10);
            this.grid(481, 319, 318, 183, 20);
            for (const r of [79, 61, 43]) {
                this.circle(640, 408, r, t.color + '0b');
                this.circle(640, 408, r, t.color + '40', 1);
            }
            this.image(0, id, 640, 409, 231, 139);
            this.circle(497, 486, 4, cyan);
            this.text('已部署', 512, 486, 14, cyan, true);
        } else {
            const compact = game.towerIds.length > 6;
            const h = compact ? 30 : 45;
            game.towerIds.forEach((type, i) => {
                const [x, y] = card(i, game.towerIds.length);
                const stock = game.inventory(type);
                const active = type === id;
                this.rect(x - 51, y - h, 102, 2*h, active ? cyan : '#304c60', 9);
                this.rect(x - 49, y - h + 2, 98, 2*h - 4, active ? '#144753' : stock ? '#163347' : '#0e202d', 7);
                this.image(i, type, x - 6, y + 9, 68, compact ? 34 : 45);
                this.text('×' + stock, x + 32, y + h - 13, 13, stock ? cyan : muted);
                if (marked[i]) this.circle(x - 38, y + h - 12, 4, gold);
                this.text(csv.getTower(type).name, x, y - h + (compact ? 13 : 17), 14, active ? cyan : stock ? white : muted);
            });
        }
        this.text(t.name, 481, 291, 19, white, true);
        this.text(t.description, 719, 291, 14, t.color);
        this.rect(481, 273, 318, 1, '#294b5d');
        this.text('伤害  ' + t.damage, 523, 251, 16);
        this.text('射程  ' + range, 627, 251, 16);
        this.text('间隔  ' + t.interval + ' 秒', 743, 251, 16);
        if (placed) {
            const refund = game.refundFor(id);
            if (this.confirming) {
                this.rect(479, 178, 111, 44, '#254055', 9);
                this.text('取消', 535, 200, 17);
                this.rect(600, 178, 201, 44, '#90442e', 9);
                this.text('确认回收  ＋' + refund + ' 金', 700, 200, 17);
            } else {
                this.rect(479, 178, 322, 44, '#51372c', 9);
                this.text('回收炮台   ·   返还 ' + refund + ' 金', 640, 200, 18, gold);
            }
        } else {
            const stock = game.inventory(id);
            this.rect(479, 178, 322, 44, stock ? cyan : '#203d52', 9);
            this.text(stock ? '确认部署   ·   库存 ' + stock
                : game.state === 'ready' ? '暂无库存   ·   前往军械商店' : '暂无库存   ·   波后可购买',
                640, 200, 17, stock ? '#042832' : muted);
        }
    }
}
