import { _decorator, Graphics, Label } from 'cc';
import { CsvManager, TowerId } from '../../Config/CsvManager';
import { DefenseGame } from '../../Gameplay/DefenseGame';
import { UIBase } from '../Core/UIBase';
import { uiPart } from '../Core/PrefabUI';

const csv = CsvManager.instance;
const { ccclass } = _decorator;
export const armoryId = 'armory';

@ccclass('ArmoryUI')
export class ArmoryUI extends UIBase {
    private cart = new Map<TowerId, number>();
    private shopPage = 0;
    private shopLabels: Label[] = [];
    private shopGraphics!: Graphics;
    private getGame!: () => DefenseGame;
    private onPurchase!: () => void;
    private get game() { return this.getGame(); }

    initialize(getGame: () => DefenseGame, onPurchase: () => void) {
        this.getGame = getGame;
        this.onPurchase = onPurchase;
        this.shopGraphics = uiPart(this.node, 'Backdrop', Graphics);
        const groups = [0, 1, 2].reduce<string[]>((names, i) => names.concat(['Item', 'Minus', 'Count', 'Plus'].map(key => key + i)), []);
        this.shopLabels = ['Title', 'Detail', ...groups, 'Total', 'Buy', 'Back', 'Page']
            .map(name => uiPart(this.node, name, Label));
        this.attach(armoryId, (x, y) => this.tapShop(x, y));
    }

    protected onOpened() {
        this.cart.clear();
        this.shopPage = 0;
        this.render();
    }

    protected onClosed() {
        this.cart.clear();
        this.game.prepareNextWave();
    }

    private tapShop(x: number, y: number) {
        if (Math.abs(y - 184) <= 22) {
            if (Math.abs(x - 745) <= 90) {
                this.close();
            } else if (Math.abs(x - 535) <= 90 && this.game.purchase(this.cart)) {
                this.cart.clear();
                this.onPurchase();
            }
        } else if (Math.abs(y - 145) <= 14 && Math.abs(x - 640) < 170 && this.game.shop.length > 3) {
            this.shopPage = (this.shopPage + 1) % Math.ceil(this.game.shop.length / 3);
        } else {
            const index = [407, 349, 291].findIndex(row => Math.abs(y - row) <= 23);
            const item = index < 0 ? undefined : this.game.shop[this.shopPage * 3 + index];
            if (item) {
                const count = this.cart.get(item.tower) ?? 0;
                if (Math.abs(x - 683) <= 24 && count > 0) {
                    if (count === 1) this.cart.delete(item.tower);
                    else this.cart.set(item.tower, count - 1);
                } else if (Math.abs(x - 815) <= 24 && this.cartTotal() + item.price <= this.game.coins) {
                    this.cart.set(item.tower, count + 1);
                }
            }
        }
        this.render();
    }

    private cartTotal() {
        return this.game.shop.reduce((total, item) => total + item.price * (this.cart.get(item.tower) ?? 0), 0);
    }

    render() {
        if (!this.isOpen) return;
        const g = this.shopGraphics;
        g.clear();
        const items = this.game.shop;
        const total = this.cartTotal();
        this.box(g, 0, 0, 1280, 720, '#061915d9');
        this.box(g, 376, 119, 528, 428, '#b3c79b', 15);
        this.box(g, 378, 121, 524, 424, '#18332c', 13);
        this.shopLabels[0].string = '军械商店';
        this.shopLabels[1].string = `第 ${this.game.wave + 1} 波准备 · 可用金币 ${this.game.coins}`;
        [407, 349, 291].forEach((y, index) => {
            const item = items[this.shopPage * 3 + index];
            const labels = this.shopLabels.slice(2 + index * 4, 6 + index * 4);
            for (const label of labels) label.node.active = !!item;
            if (!item) return;
            const count = this.cart.get(item.tower) ?? 0;
            this.box(g, 404, y - 25, 472, 50, '#254439', 7);
            this.box(g, 659, y - 21, 48, 42, count > 0 ? '#3e5e49' : '#25382f', 7);
            this.box(g, 791, y - 21, 48, 42, total + item.price <= this.game.coins ? '#3e5e49' : '#25382f', 7);
            labels[0].string = `${csv.getTower(item.tower).name} · ${item.price} 金\n库存 ${this.game.inventory(item.tower)}`;
            labels[2].string = String(count);
        });
        this.shopLabels[14].string = `合计 ${total} 金 · 购买后剩余 ${this.game.coins - total} 金`;
        this.box(g, 445, 162, 180, 44, total > 0 ? '#466d4b' : '#293f36', 8);
        this.box(g, 655, 162, 180, 44, '#374844', 8);
        this.shopLabels[17].string = items.length > 3
            ? `${this.shopPage + 1}/${Math.ceil(items.length / 3)} · 点击翻页` : '金币与库存可留到后续波次';
    }
}
