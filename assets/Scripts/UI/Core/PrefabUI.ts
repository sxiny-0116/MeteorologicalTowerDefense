import { Component, Node } from 'cc';

export function uiPart<T extends Component>(root: Node, name: string, type: new (...args: any[]) => T): T {
    const part = root.getChildByName(name)?.getComponent(type);
    if (!part) throw new Error(`UI 预制体 ${root.name} 缺少组件：${name}`);
    return part;
}
