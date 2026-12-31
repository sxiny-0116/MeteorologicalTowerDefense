import { _decorator, Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { CsvManager, TowerId } from '../../Config/CsvManager';
import { UIBase } from '../Core/UIBase';
import { uiPart } from '../Core/PrefabUI';

const csv = CsvManager.instance;
const { ccclass } = _decorator;
export const cyan = '#65f4ed', white = '#edfaff', muted = '#98bacb', gold = '#ffd07b';

@ccclass('EquipmentPanel')
export class EquipmentPanel extends UIBase {
    protected g!: Graphics;
    private labels: Label[] = [];
    private textIndex = 0;
    protected images: Sprite[] = [];
    private emblems: Graphics[] = [];
    protected frames!: ReadonlyMap<TowerId, SpriteFrame>;

    protected setup(frames: ReadonlyMap<TowerId, SpriteFrame>) {
        this.frames = frames;
        this.g = uiPart(this.node, 'Backdrop', Graphics);
    }

    protected beginPanel() {
        this.g.clear();
        this.textIndex = 0;
        for (const label of this.labels) label.node.active = false;
        for (const image of this.images) image.node.active = false;
        for (const emblem of this.emblems) if (emblem) emblem.node.active = false;
    }

    protected makePanelNode(name: string) {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.setParent(this.node);
        node.addComponent(UITransform);
        return node;
    }

    protected text(value: string, x: number, y: number, size: number, color = white, left = false) {
        const i = this.textIndex++;
        const label = this.labels[i] ?? (this.labels[i] = this.makePanelNode('Readout').addComponent(Label));
        label.node.active = true;
        label.node.setPosition(x - 640, y - 360);
        label.node.getComponent(UITransform)!.setAnchorPoint(left ? 0 : .5, .5);
        label.fontSize = size;
        label.lineHeight = size + 5;
        label.enableWrapText = false;
        label.color = new Color(color);
        label.string = value;
    }

    protected image(index: number, id: TowerId, x: number, y: number, width: number, height: number) {
        const sprite = this.images[index] ?? (this.images[index] = this.makePanelNode('Equipment').addComponent(Sprite));
        const frame = this.frames.get(id);
        sprite.node.active = !!frame;
        if (!frame) return;
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        sprite.node.setPosition(x - 640, y - 360);
        const scale = Math.min(width / frame.rect.width, height / frame.rect.height);
        sprite.node.getComponent(UITransform)!.setContentSize(frame.rect.width * scale, frame.rect.height * scale);
        const t = csv.getTower(id);
        const special = t.attack === 'frost';
        sprite.color = special ? new Color(t.color) : Color.WHITE;
        const old = this.emblems[index];
        if (old) old.node.active = special;
        if (!special) return;
        const emblem = old ?? (this.emblems[index] = this.makePanelNode('Element').addComponent(Graphics));
        emblem.node.setPosition(x - 640 + (t.pivotX - .5) * frame.rect.width * scale, y - 360);
        const r = height * .17;
        emblem.clear();
        emblem.fillColor = new Color('#071628');
        emblem.circle(0, 0, r + 2);
        emblem.fill();
        emblem.fillColor = new Color(t.color);
        emblem.circle(0, 0, r);
        emblem.fill();
        emblem.lineWidth = r * .23;
        emblem.strokeColor = new Color('#101936');
        for (let i = 0; i < 3; i++) {
            const a = i * Math.PI / 3;
            const dx = Math.sin(a) * r * .73, dy = Math.cos(a) * r * .73;
            emblem.moveTo(-dx, -dy);
            emblem.lineTo(dx, dy);
        }
        emblem.stroke();
    }

    protected rect(x: number, y: number, w: number, h: number, tint: string, radius = 0) {
        this.box(this.g, x, y, w, h, tint, radius);
    }

    protected circle(x: number, y: number, radius: number, tint: string, line = 0) {
        const g = this.g;
        g.circle(x - 640, y - 360, radius);
        if (line) {
            g.lineWidth = line;
            g.strokeColor = new Color(tint);
            g.stroke();
        } else {
            g.fillColor = new Color(tint);
            g.fill();
        }
    }

    protected grid(x: number, y: number, w: number, h: number, pitch: number) {
        for (let i = pitch; i < w; i += pitch) this.rect(x + i, y, 1, h, '#75dfff12');
        for (let i = pitch; i < h; i += pitch) this.rect(x, y + i, w, 1, '#75dfff12');
    }
}
