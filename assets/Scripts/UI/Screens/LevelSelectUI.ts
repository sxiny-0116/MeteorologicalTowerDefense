import { loadSheet } from '../../Resources/CampaignArt';
import { campaign as levels } from '../../Config/Campaign';
import { LevelIntel } from './LevelIntel';
import { _decorator, Color, EventTouch, Graphics, instantiate, Label, Mask, Node, UIOpacity, Sprite, SpriteFrame, UITransform, Vec3 } from 'cc';
import { UIBase } from '../Core/UIBase';
import { uiPart } from '../Core/PrefabUI';
import { ResourceManager } from '../../Resources/ResourceManager';
import { GameAudio } from '../../Resources/GameAudio';
import { CsvManager } from '../../Config/CsvManager';

const { ccclass } = _decorator;
const cardPitch = 280;
const panelPitch = 656;
const arrowX = 301;
const arrowY = { previous: 433, next: 91 };
const arrowWidth = 158, arrowHeight = 54;
const tapSlop = 9, swipeThreshold = 24, flickThreshold = 14, flickMs = 220;
export const levelSelectId = 'level-select';
export const battleScreenId = 'battle-screen';

@ccclass('LevelSelectUI')
export class LevelSelectUI extends UIBase {
    private backdrop!: Graphics;
    private canEnter = false;
    private fronts: SpriteFrame[] = [];
    private front!: Sprite;
    private forestOpacity!: UIOpacity;
    private pages: { card: Node; panel: Node; labels: Label[]; intel: LevelIntel }[] = [];
    private get intel() { return this.pages[this.index].intel; }
    private get action() { return this.pages[this.index].labels[4]; }
    private motion?: { from: number; to: number; elapsed: number; duration: number };
    private index = 0;
    private offset = 0;
    private swipeStart?: { x: number; y: number; time: number; origin: number; target: number; dx: number; dy: number };
    private dragExtent = 0;
    private arrowFlash = 0;
    private arrowPressed = 0;

    initialize(onSelect: (level: number) => void, onHome: (id: number) => void, initialLevel = 1) {
        this.index = levels.findIndex(m => m.id === initialLevel);
        for (const terrain of ['terrain-clear', 'desert']) {
            const background = new Node('Level selection landscape');
            if (terrain === 'terrain-clear') this.forestOpacity = background.addComponent(UIOpacity);
            background.layer = this.node.layer;
            background.setParent(this.node);
            background.setSiblingIndex(0);
            background.addComponent(UITransform).setContentSize(1280, 720);
            const sprite = background.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            void ResourceManager.instance.loadBundleAsset('battlefield', 'terrain/' + terrain + '/spriteFrame', SpriteFrame)
                .then(frame => { if (sprite.isValid) sprite.spriteFrame = frame; })
                .catch(error => console.error(error));
        }
        const region = this.layer(this.node, 'Campaign terrain');
        region.setSiblingIndex(2);
        region.getComponent(UITransform)!.setContentSize(1280, 720);
        this.front = region.addComponent(Sprite);
        this.front.sizeMode = Sprite.SizeMode.CUSTOM;
        void loadSheet('fronts').then(frames => {
            if (!this.isValid) return;
            this.fronts = frames;
            if (this.isOpen) this.paint();
        }).catch(error => console.error(error));
        uiPart(this.node, 'Title', Label).string = '开盒之日';
        uiPart(this.node, 'Subtitle', Label).string = '‹  返回第一季';
        this.backdrop = uiPart(this.node, 'Backdrop', Graphics);
        const slot = this.viewport('Cards', 301, 262, 356, 276);
        const info = this.viewport('Intel', 880, 360, 724, 644);
        const templates = ['Level', 'Name', 'Description', 'Detail', 'Action'].map(name => uiPart(this.node, name, Label).node);
        this.pages = levels.map((level, i) => {
            const card = this.layer(slot, level.name);
            const panel = this.layer(info, level.name);
            const g = card.addComponent(Graphics);
            this.box(g, 128, 130, 346, 264, level.id === 2 ? '#bb9667' : '#718970', 15);
            this.box(g, 130, 132, 342, 260, level.id === 2 ? '#513925' : '#213d32', 13);
            this.box(g, 149, 138, 304, 40, level.id === 2 ? '#c9a77c' : '#c4deaa', 8);
            const labels = templates.map(template => {
                const node = i ? instantiate(template) : template;
                node.setParent(card);
                return node.getComponent(Label)!;
            });
            labels[0].string = `第 ${i + 1} 关`;
            labels[1].string = level.name;
            labels[2].string = level.title;
            return { card, panel, labels, intel: new LevelIntel(panel) };
        });
        this.node.on(Node.EventType.TOUCH_START, this.beginSwipe, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.moveSwipe, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.cancelSwipe, this);
        this.attach(levelSelectId, (x, y) => {
            if (!this.finishSwipe(x, y)) return;
            if (x >= 100 && x <= 505 && y >= 476) { GameAudio.ui('click', .28); onHome(levels[this.index].id); return; }
            if (x >= 520) { this.intel.tap(x, y); return; }
            if (Math.abs(x - arrowX) <= arrowWidth / 2 + 13) {
                if (Math.abs(y - arrowY.previous) <= arrowHeight / 2 + 9) { this.pressArrow(-1); return; }
                if (Math.abs(y - arrowY.next) <= arrowHeight / 2 + 9) { this.pressArrow(1); return; }
            }
            if (!this.canEnter || x < 128 || x > 474 || y < 130 || y > 394) return;
            GameAudio.ui('latch', .3);
            onSelect(levels[this.index].id);
        });
    }

    private layer(parent: Node, name: string) {
        const node = new Node(name);
        node.layer = parent.layer;
        node.setParent(parent);
        node.addComponent(UITransform);
        return node;
    }

    private viewport(name: string, x: number, y: number, width: number, height: number) {
        const node = this.layer(this.node, name);
        node.getComponent(UITransform)!.setContentSize(width, height);
        node.setPosition(x - 640, y - 360);
        node.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        return node;
    }

    focus(id: number) {
        this.index = levels.findIndex(m => m.id === id);
        this.offset = 0;
        this.motion = undefined;
        this.paint();
    }

    protected onOpened() {
        this.close(battleScreenId);
        this.swipeStart = undefined;
        this.motion = undefined;
        this.offset = 0;
        this.arrowFlash = 0;
        this.paint();
    }

    render(ready: boolean, canResume: boolean, detail: (id: number) => string, activeLevel: number) {
        if (!this.isOpen) return;
        this.canEnter = ready;
        this.pages.forEach(({ labels }, i) => {
            const level = levels[i];
            labels[1].string = CsvManager.instance.getLevel(level.id)?.name ?? level.name;
            labels[3].string = detail(level.id);
            labels[4].string = !ready ? '等待配置' : canResume && level.id === activeLevel ? '继续防守' : '进入关卡';
        });
        this.paint();
    }

    update(dt: number) {
        if (!this.motion && this.arrowFlash <= 0) return;
        this.arrowFlash = Math.max(0, this.arrowFlash - dt);
        const motion = this.motion;
        if (motion) {
            motion.elapsed += dt;
            const t = Math.min(1, motion.elapsed / motion.duration);
            const progress = 1 - Math.pow(1 - t, 3);
            this.offset = motion.from + (motion.to - motion.from) * progress - this.index * cardPitch;
            if (t >= 1) {
                this.index = Math.round(motion.to / cardPitch);
                this.motion = undefined;
                this.offset = 0;
            }
        }
        this.paint();
    }

    private localPoint(event: EventTouch) {
        const point = event.getUILocation();
        const transform = this.node.getComponent(UITransform)!;
        const local = transform.convertToNodeSpaceAR(new Vec3(point.x, point.y));
        return { x: local.x + transform.width / 2, y: local.y + transform.height / 2 };
    }

    private beginSwipe(event: EventTouch) {
        const origin = this.index * cardPitch + this.offset;
        const target = this.motion ? this.motion.to / cardPitch : this.index;
        this.motion = undefined;
        this.swipeStart = { ...this.localPoint(event), time: Date.now(), origin, target, dx: 0, dy: 0 };
        this.dragExtent = 0;
    }

    private moveSwipe(event: EventTouch) {
        if (this.swipeStart === undefined) return;
        const point = this.localPoint(event);
        const dx = Math.abs(point.x - this.swipeStart.x);
        const dy = point.y - this.swipeStart.y;
        this.swipeStart.dx = dx;
        this.swipeStart.dy = dy;
        this.dragExtent = Math.max(this.dragExtent, dx, Math.abs(dy));
        if (this.dragExtent <= tapSlop) return;
        const pos = this.swipeStart.origin + (Math.abs(dy) > dx ? dy : 0);
        const bounded = this.clampPosition(pos);
        this.offset = bounded - this.index * cardPitch + 34 * Math.tanh((pos - bounded) / 70);
        this.paint();
    }

    private clampPosition(value: number) {
        return Math.max(0, Math.min((levels.length - 1) * cardPitch, value));
    }

    // Cocos also sends TOUCH_CANCEL when the pointer is released outside the UI.
    // Only an in-bounds release can activate a button or enter a level.
    private cancelSwipe(event: EventTouch) {
        const { x, y } = this.localPoint(event);
        this.finishSwipe(x, y, true);
    }

    private finishSwipe(x: number, y: number, cancelled = false): boolean {
        const start = this.swipeStart;
        if (!start) return false;
        this.swipeStart = undefined;
        const useLastMove = cancelled && this.dragExtent > tapSlop && Math.abs(start.dy) > Math.abs(y - start.y);
        const dx = useLastMove ? start.dx : Math.abs(x - start.x);
        const dy = useLastMove ? start.dy : y - start.y;
        const distance = Math.abs(dy);
        const threshold = Date.now() - start.time <= flickMs ? flickThreshold : swipeThreshold;
        if (distance >= threshold && distance > dx) {
            // The visual origin can extend past the last card during edge rebound.
            this.settle(start.target + Math.sign(dy));
            return false;
        }
        if (cancelled || Math.max(this.dragExtent, dx, distance) > tapSlop
            || this.offset !== 0 || start.target !== this.index) {
            this.settle(start.target);
            return false;
        }
        return true;
    }

    private pressArrow(direction: -1 | 1) {
        this.arrowPressed = direction;
        this.arrowFlash = .18;
        this.settle(this.index + direction);
    }

    private settle(page: number) {
        const from = this.index * cardPitch + this.offset;
        const to = this.clampPosition(page * cardPitch);
        if (from !== to) GameAudio.ui('click', .26);
        if (from === to) {
            this.index = to / cardPitch;
            this.offset = 0;
            this.motion = undefined;
            this.paint();
            return;
        }
        const duration = .16 + .22 * Math.min(1, Math.abs(to - from) / cardPitch);
        this.motion = { from, to, elapsed: 0, duration };
        this.paint();
    }

    protected onDestroy() {
        this.node.off(Node.EventType.TOUCH_START, this.beginSwipe, this);
        this.node.off(Node.EventType.TOUCH_MOVE, this.moveSwipe, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.cancelSwipe, this);
        super.onDestroy();
    }

    private paint() {
        const g = this.backdrop;
        g.clear();
        const position = this.index * cardPitch + this.offset;
        const progress = this.clampPosition(position) / cardPitch;
        const tile = levels[Math.round(progress)].terrain;
        this.front.spriteFrame = tile === undefined ? null : this.fronts[tile] ?? null;
        const sand = Math.max(0, 1 - Math.abs(progress - levels.findIndex(m => m.id === 2)));
        const blend = sand * sand * (3 - 2 * sand);
        this.forestOpacity.opacity = Math.round(255 * (1 - blend));
        this.box(g, 0, 0, 1280, 720, Color.lerp(new Color(), new Color('#07171055'), new Color('#291a1055'), blend).toHEX('#rrggbbaa'));
        this.box(g, 92, 40, 418, 640, Color.lerp(new Color(), new Color('#0b2119d9'), new Color('#31251bd9'), blend).toHEX('#rrggbbaa'), 20);
        this.pages.forEach(({card, panel}, i) => {
            const dy = position - i * cardPitch;
            card.active = panel.active = Math.abs(progress - i) < 1.1;
            if (!card.active) return;
            if (this.canEnter) this.pages[i].intel.show(levels[i].id);
            card.setPosition(339, 98 + dy);
            panel.setPosition(-240, (progress - i) * panelPitch);
        });
        this.drawArrow(-1, arrowY.previous, progress);
        this.drawArrow(1, arrowY.next, progress);
    }

    private drawArrow(direction: -1 | 1, y: number, progress: number) {
        const g = this.backdrop;
        const pressed = this.arrowFlash > 0 && this.arrowPressed === direction;
        const strength = Math.min(1, direction < 0 ? progress : levels.length - 1 - progress);
        const tint = direction < 0 ? '#d5b282' : '#b6d6a4';
        this.box(g, arrowX - arrowWidth / 2, y - arrowHeight / 2, arrowWidth, arrowHeight,
            pressed ? '#ffe3a0' : Color.lerp(new Color(), new Color('#ffffff20'), new Color(tint), strength).toHEX('#rrggbbaa'), 16);
        g.strokeColor = Color.lerp(new Color(), new Color('#e0e1ce95'), new Color('#243128'), pressed ? 1 : strength);
        g.lineWidth = 5;
        g.moveTo(arrowX - 17 - 640, y + direction * 8 - 360);
        g.lineTo(arrowX - 640, y - direction * 8 - 360);
        g.lineTo(arrowX + 17 - 640, y + direction * 8 - 360);
        g.stroke();
    }
}
