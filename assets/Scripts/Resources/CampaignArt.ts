import { Rect, SpriteFrame, Texture2D } from 'cc';
import { ResourceManager } from './ResourceManager';

// Keep the original sheets intact. Exclude the ink between panels from sampling.
export async function loadSheet(name: 'chapters' | 'fronts' | `story-${number}`) {
    const texture = await ResourceManager.instance.loadAsset('art/' + name + '/texture', Texture2D);
    const cols = name === 'fronts' ? 2 : 3;
    const w = texture.width / cols, h = texture.height / 3;
    return Array.from({ length: cols * 3 }, (_, i) => {
        const frame = new SpriteFrame();
        frame.texture = texture;
        frame.rect = new Rect(Math.round(i % cols * w) + 5, Math.round(Math.floor(i / cols) * h) + 5,
            Math.floor(w) - 10, Math.floor(h) - 10);
        return frame;
    });
}

export async function loadPanorama(sheet: number) {
    const texture = await ResourceManager.instance.loadAsset('art/panorama-' + sheet + '/texture', Texture2D);
    const cuts = sheet === 1 ? [0, 383, 814, 1185, 1536] : [0, 445, 830, 1174, 1536];
    return cuts.slice(0, 4).map((y, i) => {
        const frame = new SpriteFrame();
        frame.texture = texture;
        frame.rect = new Rect(4, y + 5, texture.width - 8, cuts[i + 1] - y - 10);
        return frame;
    });
}
