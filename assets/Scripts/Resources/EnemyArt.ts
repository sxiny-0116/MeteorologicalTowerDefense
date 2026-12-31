import { Rect, SpriteFrame, Texture2D } from 'cc';
import { CsvManager } from '../Config/CsvManager';
import { ResourceManager } from './ResourceManager';

export async function enemyArt(id: string): Promise<SpriteFrame> {
    const { tile } = CsvManager.instance.getEnemy(id);
    const assets = ResourceManager.instance;
    if (tile === undefined) return assets.loadAsset('art/enemies/enemy-' + id + '/spriteFrame', SpriteFrame);
    const texture = await assets.loadAsset('art/enemies/convoys/texture', Texture2D);
    const frame = new SpriteFrame();
    frame.texture = texture;
    const w = texture.width / 4, h = texture.height / 4;
    frame.rect = new Rect(tile % 4 * w + 2, Math.floor(tile / 4) * h + 2, w - 4, h - 4);
    return frame;
}
