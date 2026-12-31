import { campaign, chapter } from '../../Config/Campaign';
import { _decorator, Color, Graphics, UIOpacity } from 'cc';
import { CsvManager } from '../../Config/CsvManager';
import { DefenseGame, Point } from '../../Gameplay/DefenseGame';
import { GameAudio } from '../../Resources/GameAudio';
import { EquipmentPanel, cyan, gold, muted, white } from './EquipmentPanel';

const { ccclass } = _decorator;
const csv = CsvManager.instance;
export type ResultAction = 'levels' | 'retry' | 'next';
interface Button { action: ResultAction; text: string }

@ccclass('BattleResultUI')
export class BattleResultUI extends EquipmentPanel {
    private buttons: Button[] = [];
    private opacity!: UIOpacity;
    private elapsed = 0;

    initialize(onAction: (action: ResultAction) => void) {
        this.g = this.node.addComponent(Graphics);
        this.opacity = this.node.addComponent(UIOpacity);
        this.attach('battle-result', (x, y) => {
            if (this.elapsed < .25 || Math.abs(y - 184) > 27) return;
            const button = this.buttons.find((_, i) => Math.abs(x - this.buttonX(i)) <= 95);
            if (button) {
                GameAudio.ui('latch', .32);
                onAction(button.action);
            }
        });
    }

    update(dt: number) {
        if (this.elapsed >= .25) return;
        this.elapsed += dt;
        this.opacity.opacity = 255 * Math.min(1, this.elapsed / .2);
    }

    private buttonX(i: number) { return 640 + (i - (this.buttons.length - 1) / 2) * 208; }

    show(game: DefenseGame) {
        const won = game.state === 'won';
        const level = csv.getLevel(game.levelId)!;
        const next = won && campaign[chapter(game.levelId)];
        const tier = won ? csv.getScore(game.base) : undefined;
        const accent = won ? cyan : '#ff9276';
        this.elapsed = 0;
        this.opacity.opacity = 0;
        this.open();
        this.beginPanel();
        this.rect(0, 0, 1280, 720, '#020a14bc');
        this.rect(292, 106, 696, 496, '#020912cc', 26);
        this.rect(292, 114, 696, 496, won ? '#609caa' : '#a46960', 26);
        this.rect(294, 116, 692, 492, '#06121e', 24);
        this.rect(301, 123, 678, 478, '#0c1e2c', 19);
        this.rect(338, 533, 604, 1, '#355468');
        this.rect(338, 552, 5, 22, accent);
        this.text('作战结算', 356, 563, 20, white, true);
        this.text('第 ' + chapter(game.levelId) + ' 关  /  ' + level.name, 866, 563, 18, muted);
        this.rect(337, 332, 606, 178, won ? '#0c2a37' : '#30232b', 12);
        this.grid(341, 336, 598, 170, 24);
        this.badge(accent, tier?.grade ?? '×');
        this.text(won ? '防守成功' : '防守失败', 551, 467, 34, accent, true);
        this.text(won ? tier!.score + ' 分' : '基地失守', 551, 410, won ? 43 : 31, won ? gold : white, true);
        this.text(won ? next ? '已守住全部波次，下一关前往' + next.name : '第一季终 · 回执已接收'
            : '第 ' + game.wave + ' 波基地血量归零', 551, 360, 17, muted, true);

        this.text('基地剩余血量', 340, 292, 17, muted, true);
        this.text(game.base + ' / ' + level.baseHp, 594, 292, 21, white);
        this.rect(340, 255, 300, 12, '#030e19', 5);
        if (game.base) this.rect(340, 255, 300 * game.base / level.baseHp, 12, accent, 5);
        this.rect(678, 250, 1, 57, '#355468');
        this.text('已守住波次', 722, 292, 17, muted, true);
        this.text((won ? game.waveCount : Math.max(0, game.wave - 1)) + ' / ' + game.waveCount, 722, 258, 24, white, true);

        this.buttons = [{ action: 'levels', text: '返回选关' }, { action: 'retry', text: '重新开始' }];
        if (next) this.buttons.push({ action: 'next', text: '下一关  →' });
        this.buttons.forEach(({ text }, i) => {
            const primary = i === this.buttons.length - 1;
            const x = this.buttonX(i);
            this.rect(x - 95, 157, 190, 54, primary ? accent : '#213c50', 10);
            this.text(text, x, 184, 20, primary ? '#071827' : white);
        });
    }

    private badge(accent: string, grade: string) {
        const g = this.g;
        const shield: Point[] = [[0, 57], [50, 40], [46, -14], [32, -36], [0, -60], [-32, -36], [-46, -14], [-50, 40]];
        this.circle(442, 421, 77, accent + '13');
        this.circle(442, 421, 73, accent + '66', 1);
        for (const scale of [1, .92, .8]) {
            shield.forEach(([x, y], i) => {
                if (!i) g.moveTo(-198 + x * scale, 61 + y * scale);
                else g.lineTo(-198 + x * scale, 61 + y * scale);
            });
            g.close();
            g.fillColor = new Color(scale === 1 ? accent : scale === .92 ? '#0a1925' : accent + '23');
            g.fill();
        }
        this.text(grade, 442, 424, 50, accent);
    }
}
