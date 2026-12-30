import { _decorator, Color, Component, EventTouch, Graphics, Node, UITransform, Vec3 } from 'cc';
import { UIManager } from './UIManager';

const manager = UIManager.instance;
const { ccclass } = _decorator;

@ccclass('UIBase')
export class UIBase extends Component {
    private id?: string;
    private pointer?: (x: number, y: number) => void;
    get isOpen() { return this.node.activeInHierarchy; }

    attach(id: string, pointer?: (x: number, y: number) => void) {
        if (this.id) throw new Error(`UI 已挂载：${this.id}`);
        manager.register(id, this);
        this.id = id;
        this.pointer = pointer;
        if (pointer) this.node.on(Node.EventType.TOUCH_END, this.handleTouch, this);
        this.node.active = false;
    }

    open(id = this.id) { if (id) manager.open(id); }
    close(id = this.id) { if (id) manager.close(id); }

    setVisible(visible: boolean) {
        if (visible === this.node.active) return;
        this.node.active = visible;
        if (visible) {
            const parent = this.node.parent;
            if (parent) this.node.setSiblingIndex(parent.children.length - 1);
            this.onOpened();
        } else this.onClosed();
    }

    protected onOpened() {}
    protected onClosed() {}

    private handleTouch(event: EventTouch) {
        event.propagationStopped = true;
        const point = event.getUILocation();
        const transform = this.node.getComponent(UITransform)!;
        const local = transform.convertToNodeSpaceAR(new Vec3(point.x, point.y));
        this.pointer?.(local.x + transform.width / 2, local.y + transform.height / 2);
    }

    protected onDestroy() {
        this.node.off(Node.EventType.TOUCH_END, this.handleTouch, this);
        if (this.id) manager.unregister(this.id, this);
    }

    protected box(g: Graphics, x: number, y: number, w: number, h: number, tint: string, radius = 0) {
        g.fillColor = new Color(tint);
        if (radius) g.roundRect(x - 640, y - 360, w, h, radius);
        else g.rect(x - 640, y - 360, w, h);
        g.fill();
    }
}
