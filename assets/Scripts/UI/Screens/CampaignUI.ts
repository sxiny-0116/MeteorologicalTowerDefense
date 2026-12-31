import { panelWords, panoramic } from '../../Config/StoryCues';
import { _decorator, Color, Graphics, Label, Rect, Sprite, SpriteFrame, sys, UITransform, UIOpacity } from 'cc';
import { campaign, chapter, mission, prologue, Shot } from '../../Config/Campaign';
import { loadSheet, loadPanorama } from '../../Resources/CampaignArt';
import { GameAudio } from '../../Resources/GameAudio';
import { cyan, EquipmentPanel, gold, muted, white } from './EquipmentPanel';

const { ccclass } = _decorator;
const saveKey = 'river-defense.season1';
const number = (i: number) => ('0' + i).slice(-2);
const progress = new Set<string>();
try {
    const data = JSON.parse(sys.localStorage.getItem(saveKey) || '[]');
    if (Array.isArray(data)) data.forEach(key => progress.add(key));
} catch { /* Storage may be disabled in a preview. */ }

function remember(key: string) {
    progress.add(key);
    try { sys.localStorage.setItem(saveKey, JSON.stringify(Array.from(progress))); }
    catch { /* Session progress still works. */ }
}

@ccclass('CampaignUI')
export class CampaignUI extends EquipmentPanel {
    private covers: SpriteFrame[] = [];
    private art: SpriteFrame[] = [];
    private activeSheet = -1;
    private loading = false;
    private assetError = false;
    private shots: Shot[] = [];
    private page = 0;
    get reading() { return this.shots.length > 0; }
    get currentArt() {
        return this.isOpen && this.reading && !this.loading && !this.assetError ? this.shots[this.page][0] : -1;
    }
    private heading = '';
    private done?: () => void;
    private elapsed = 0;
    private auto = false;
    private focus = 1;
    private select!: (id: number) => void;
    private ready = false;
    private error = '';

    initialize(select: (id: number) => void) {
        this.select = select;
        this.g = this.node.addComponent(Graphics);
        this.attach('campaign', (x, y) => this.tap(x, y));
        void loadSheet('chapters').then(frames => {
            if (!this.isValid) return;
            this.covers = frames;
            if (this.isOpen && !this.shots.length) this.paint();
        }).catch(error => console.error(error));
    }

    private async readSheet(sheet: number) {
        this.loading = true;
        this.assetError = false;
        this.activeSheet = sheet;
        try {
            const frames = sheet < 6 ? await loadSheet(`story-${sheet + 1}`) : await loadPanorama(sheet - 5);
            if (!this.isValid || this.activeSheet !== sheet) return;
            frames.forEach((frame, i) => this.art[(sheet < 6 ? sheet * 9 : 54 + (sheet - 6) * 4) + i] = frame);
        } catch (error) {
            if (!this.isValid || this.activeSheet !== sheet) return;
            console.error(error);
            this.assetError = true;
        }
        if (!this.isValid || this.activeSheet !== sheet) return;
        this.loading = false;
        if (this.isOpen && this.shots.length) this.paint();
    }

    loaded(error = '') {
        this.ready = !error;
        this.error = error;
        if (this.isOpen) this.paint();
    }

    home(id = campaign.find(m => !progress.has('won' + m.id))?.id ?? 1) {
        this.focus = id;
        this.shots = [];
        this.activeSheet = -1;
        this.loading = this.assetError = false;
        this.done = undefined;
        this.open();
        this.paint();
    }

    private play(title: string, shots: Shot[], done: () => void) {
        this.shots = shots;
        this.auto = false;
        this.page = 0;
        this.heading = title;
        this.done = done;
        this.open();
        this.paint();
    }

    before(id: number, enter: () => void) {
        if (progress.has('seen' + id)) { enter(); return; }
        const m = mission(id);
        this.play('行动 ' + number(chapter(id)) + '    /    ' + m.title, m.before, () => {
            remember('seen' + id);
            enter();
        });
    }

    after(id: number, report: () => void) {
        const m = mission(id);
        remember('won' + id);
        this.play('行动 ' + number(chapter(id)) + '    /    战后记录', m.after, report);
    }

    private tap(x: number, y: number) {
        if (!this.ready) return;
        if (this.shots.length) {
            if (y > 626 && x > 1070) { GameAudio.ui('click', .3); this.finish(); return; }
            if (y > 626 && x >= 690 && x <= 860) {
                this.auto = !this.auto;
                GameAudio.ui('click', .26);
                this.paint();
                return;
            }
            if (y < 113 && x < 180) {
                this.auto = false;
                if (this.page) { GameAudio.ui('click', .24); this.page--; }
                this.paint();
                return;
            }
            if (this.loading) return;
            if (this.assetError) { GameAudio.ui('click', .24); this.activeSheet = -1; this.paint(); return; }
            if (this.elapsed < .18) return;
            if (this.shots[this.page][3] && (x < 1000 || y > 115)) return;
            if (++this.page === this.shots.length) { GameAudio.ui('click', .3); this.finish(); }
            else this.paint();
            return;
        }
        for (let i = 0; i < campaign.length; i++) {
            if (x < 724 || x > 1224 || Math.abs(y - (545 - i * 55)) > 24) continue;
            this.focus = campaign[i].id;
            GameAudio.ui('click', .24);
            this.paint();
            return;
        }
        if (x >= 396 && x <= 680 && y >= 573 && y <= 631) {
            GameAudio.ui('latch', .32);
            const book = prologue.slice();
            for (const m of campaign) {
                if (!progress.has('won' + m.id)) break;
                book.push(...m.before, ...m.after);
            }
            this.play('战役档案    /    连续阅读', book, () => {
                remember('prologue');
                this.home(this.focus);
            });
            return;
        }
        if (y < 47 || y > 111) return;
        const id = this.focus;
        const enter = () => { this.close(); this.select(id); };
        const intro = (next: () => void) => this.play('序章    /    点灯', prologue, () => {
            remember('prologue');
            next();
        });
        if (x >= 724 && x <= 1224) {
            GameAudio.ui('latch', .32);
            if (!progress.has('prologue')) intro(enter);
            else enter();
        } else if (x >= 56 && x <= 346) { GameAudio.ui('latch', .32); intro(() => this.home(id)); }
        else if (x >= 364 && x <= 684) {
            GameAudio.ui('latch', .32);
            const m = mission(id);
            this.play('战役档案    /    ' + m.title,
                progress.has('won' + id) ? m.before.concat(m.after) : m.before, () => this.home(id));
        }
    }

    private finish() {
        const done = this.done;
        this.done = undefined;
        this.shots = [];
        this.activeSheet = -1;
        this.loading = this.assetError = false;
        this.close();
        done?.();
    }

    private picture(slot: number, index: number, x: number, y: number, width: number, height: number) {
        const frame = this.shots.length ? this.art[index] : this.covers[index];
        this.rect(x - 2, y - 2, width + 4, height + 4, '#55717c');
        this.rect(x, y, width, height, '#122835');
        if (!frame) return;
        const sprite = this.images[slot];
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        sprite.node.getComponent(UITransform)!.setContentSize(width, height);
        sprite.node.setPosition(x + width / 2 - 640, y + height / 2 - 360);
        sprite.node.active = true;
        sprite.color = new Color(slot ? '#a1b0b7' : '#ffffff');
        sprite.node.getComponent(UIOpacity)!.opacity = 0;
    }

    update(dt: number) {
        const current = this.shots[this.page];
        if (this.loading || this.assetError) return;
        this.elapsed += dt;
        if (this.auto && current && !current[3] && this.elapsed >= 1.6 + current[2].length * .15) {
            this.tap(1100, 75);
            return;
        }
        if (this.word?.node.active) {
            const u = Math.min(1, Math.max(0, (this.elapsed - .08) / .25));
            const size = u + Math.sin(Math.PI * u) * .45;
            this.word.node.setScale(size, size, 1);
        }
        if (this.elapsed - dt >= .45) return;
        this.images.forEach((sprite, i) => {
            if (!sprite.node.active) return;
            const t = i ? 1 : Math.min(1, this.elapsed / .32);
            sprite.node.getComponent(UIOpacity)!.opacity = 255 * t;
            const s = 1 - .075 * (1 - t) ** 3;
            sprite.node.setScale(s, s, 1);
        });
    }

    private word?: Label;
    private makeSoundWord() {
        if (!this.word) {
            const label = this.word = this.makePanelNode('Lettering').addComponent(Label);
            label.fontSize = 32;
            label.lineHeight = 42;
            label.isBold = true;
            label.enableOutline = true;
            label.outlineWidth = 4;
            label.outlineColor = new Color('#110f13');
            label.color = new Color('#ffe3a5');
            label.node.angle = 9;
        }
        return this.word;
    }

    private paint() {
        if (this.word) this.word.node.active = false;
        this.elapsed = 0;
        this.beginPanel();
        while (this.images.length < 3) {
            const node = this.makePanelNode('Comic panel');
            node.active = false;
            node.addComponent(UIOpacity);
            this.images.push(node.addComponent(Sprite));
        }
        this.rect(0, 0, 1280, 720, '#07131c');
        this.grid(0, 0, 1280, 720, 48);
        this.rect(56, 653, 7, 23, gold);
        if (!this.shots.length) { this.cover(); return; }
        const [art, speaker, line, action] = this.shots[this.page];
        this.text(this.heading, 80, 665, 20, white, true);
        this.text(this.auto ? '暂停阅读' : '自动阅读', 775, 665, 18, cyan);
        this.text('跳过本段  »', 1155, 665, 19, muted);
        // A printed strip contains three frames. Earlier frames stay visible to
        // the left of the current one. Never reveal a frame beyond the cursor.
        const sheet = art < 54 ? Math.floor(art / 9) : 6 + Math.floor((art - 54) / 4);
        if (sheet !== this.activeSheet) {
            this.activeSheet = sheet;
            this.loading = this.assetError = false;
            if (!this.art[art]) void this.readSheet(sheet);
        }
        if (this.loading || this.assetError) {
            this.text(this.loading ? '正在展开画页…' : '画页未能加载  ·  点击重试', 640, 360, 23, muted);
            return;
        }
        const wide = art >= 54;
        const prior = wide || panoramic.includes(art) ? 0 :
            Math.min(this.page, art % 3, this.shots[this.page - 1]?.[0] === art - 1 ?
                (this.shots[this.page - 2]?.[0] === art - 2 ? 2 : 1) : 0);
        const side = Math.floor(art / 3) % 2 === 1 ? 855 : 56;
        if (prior) {
            this.picture(1, art - prior, side, prior === 1 ? 262 : 380, 354, 236);
            if (prior === 2) this.picture(2, art - 1, side, 130, 354, 236);
        }
        const flip = Math.floor(art / 3) % 2 === 1;
        const left = prior ? (flip ? 68 : 470) : 275;
        if (wide) {
            const f = this.art[art];
            const height = Math.min(490, 1190 * f.rect.height / f.rect.width);
            this.picture(0, art, 45, 372 - height / 2, 1190, height);
            this.rect(45, 364 - height / 2, 1190, 4, gold);
        } else if (panoramic.includes(art)) {
            const f = this.art[art];
            const crop = new SpriteFrame();
            crop.texture = f.texture;
            const r = f.rect;
            crop.rect = new Rect(r.x, r.y + (r.height - 247) / 2, r.width, 247);
            this.picture(0, art, 142, 129, 996, 490);
            this.images[0].spriteFrame = crop;
            this.rect(142, 121, 996, 4, gold);
        } else {
            this.picture(0, art, left, 130, 729, 486);
            this.rect(left, 122, 729, 4, gold);
        }
        const sound = panelWords[art];
        if (sound) {
            const effect = this.makeSoundWord();
            effect.string = sound;
            effect.node.active = true;
            effect.node.setPosition((wide ? 1060 : left + 610) - 640, -138);
            effect.node.setSiblingIndex(this.node.children.length - 1);
        }
        this.text(number(this.page + 1) + '   /   ' + number(this.shots.length), 940, 665, 18, muted);
        this.text(speaker, 202, 88, 17, gold, true);
        this.text(line, 202, 52, Math.min(19, Math.floor(785 / line.length)), white, true);
        this.text('‹   上一格', 125, 77, 19, this.page ? white : '#47616f');
        this.rect(1000, 47, 224, 60, gold, 5);
        this.text((action === '查看战报' && this.heading.startsWith('战役档案') ? '返回目录' : action) || (this.page + 1 < this.shots.length ? '下一格  ›' : '继续  ›'), 1112, 77, 22, '#13202b');
    }

    private cover() {
        const m = mission(this.focus);
        const done = campaign.filter(item => progress.has('won' + item.id)).length;
        this.text('河谷防线     /     战役档案                                      S  0 1', 80, 665, 20, white, true);
        this.text('第一季    开盒之日', 56, 593, 39, white, true);
        this.rect(423, 572, 257, 49, '#203948', 5);
        this.text('连续阅读  /  已通关章节', 551, 597, 17, cyan);
        this.picture(0, progress.has('prologue') || m.id !== 1 ? chapter(m.id) : 0, 56, 143, 624, 416);
        this.text('行动目录', 724, 613, 25, white, true);
        this.text('已完成   ' + number(done) + ' / 08', 1138, 613, 18, cyan);
        campaign.forEach((item, i) => {
            const y = 545 - i * 55, active = m === item;
            this.rect(724, y - 24, 500, 48, active ? '#284451' : '#102530', 4);
            if (active) this.rect(724, y - 24, 5, 48, gold);
            this.text(number(i + 1), 758, y, 17, active ? gold : muted);
            this.text(item.name, 800, y, 19, white, true);
            this.text(item.title, 931, y, 18, active ? gold : muted, true);
            if (progress.has('won' + item.id)) this.text('完成', 1181, y, 16, cyan);
        });
        this.rect(56, 47, 290, 60, '#203948', 5);
        this.rect(364, 47, 316, 60, '#203948', 5);
        this.rect(724, 47, 500, 60, gold, 5);
        this.text('序章   /   点灯', 201, 77, 19);
        this.text(progress.has('won' + m.id) ? '回看本关剧情' : '查看战前简报', 522, 77, 19);
        this.text(this.error ? '配置读取失败' : !this.ready ? '载入战役…' :
            '进入选关    /    ' + number(chapter(m.id)) + '  ' + m.name + '   ›', 974, 77, 21, '#102530');
        if (this.error) this.text(this.error.slice(0, 48), 640, 24, 15, gold);
    }
}
