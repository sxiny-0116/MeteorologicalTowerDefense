import { Rect, SpriteFrame, Texture2D } from 'cc';
import { ResourceManager } from './ResourceManager';

const resources = ResourceManager.instance;
// Pixel bounds of the nine turntables on the transparent 1254px sheet.
const cells = [
    [0, 206, 414], [420, 208, 386], [842, 208, 348],
    [0, 623, 396], [417, 623, 417], [843, 623, 411],
    [0, 1027, 416], [418, 1027, 388], [828, 1025, 426],
];

export async function towerArt(sprite: string): Promise<SpriteFrame> {
    if (!sprite.startsWith('special:')) {
        return resources.loadAsset('art/towers/' + sprite + '/spriteFrame', SpriteFrame);
    }
    const texture = await resources.loadAsset('art/towers/special/texture', Texture2D);
    const [x, centerY, width] = cells[Number(sprite.slice(8))];
    const frame = new SpriteFrame();
    frame.texture = texture;
    frame.rect = new Rect(x, centerY - 177, width, 354);
    return frame;
}
