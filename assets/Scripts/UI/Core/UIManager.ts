interface UIPanel {
    readonly isOpen: boolean;
    setVisible(visible: boolean): void;
}

export class UIManager {
    static readonly instance = new UIManager();
    private readonly panels = new Map<string, UIPanel>();
    private constructor() {}

    register(id: string, panel: UIPanel) {
        const existing = this.panels.get(id);
        if (existing && existing !== panel) throw new Error(`UI ID 已注册：${id}`);
        this.panels.set(id, panel);
    }

    unregister(id: string, panel: UIPanel) {
        if (this.panels.get(id) === panel) this.panels.delete(id);
    }

    open(id: string) { this.panels.get(id)?.setVisible(true); }
    close(id: string) { this.panels.get(id)?.setVisible(false); }
    isOpen(id: string) { return this.panels.get(id)?.isOpen ?? false; }
}
