import { AudioClip, AudioSource, Color, EventTouch, Graphics, Label, Node, sys, UITransform } from 'cc';
import type { Attack } from '../Config/CsvManager';
import type { DefenseGame } from '../Gameplay/DefenseGame';
import { storyCues } from '../Config/StoryCues';
import { ResourceManager } from './ResourceManager';

const fire: Record<Attack, string> = {
    single: 'shot', rapid: 'burst', blast: 'thump', split: 'burst', pierce: 'rail',
    chain: 'arc', frost: 'ice', sniper: 'rail', flame: 'flame', scatter: 'thump',
    missile: 'boom', rail: 'rail', radar: 'blip', naval: 'blast', pulse: 'pulse',
};

type Screen = 'menu' | 'book' | 'levels' | 'shop' | 'battle' | 'paused' | 'result' | 'loss';
function enabled(key: string) {
    try { return sys.localStorage.getItem('river.' + key) !== 'off'; } catch { return true; }
}

// One scene owns all sources. Keep short feedback separate from the firing pool.
export class GameAudio {
    private static active?: GameAudio;
    /** Interface feedback. Silently ignored before the scene finishes loading. */
    static ui(name: string, volume = .3) { GameAudio.active?.effect(name, volume); }
    private sources: AudioSource[] = [];
    private clips = new Map<string, AudioClip>();
    private locked = true;
    private music = enabled('music');
    private effects = enabled('effects');
    private buttons: Node[] = [];
    private screen?: Screen;
    private art = -1;
    private lastCue = -1;
    private weather = '';
    private activeTrack = '';
    private activeWeather = '';
    private clock = 0;
    private lastShot = -1;
    private lastImpact = -1;
    private cursor = 0;
    private shots = new WeakSet<object>();
    private countdown = 0;
    private casualties = new Set<DefenseGame['enemies'][number]>();
    private game?: DefenseGame;
    private previousBase = 0;
    private previousWave = 0;
    private boss?: object;
    private warning?: object;
    private flood?: object;
    private bridge?: object;
    private rubble = 0;
    private overdrive = false;
    private lostAt = -1;
    private secondBlast = false;
    private midBlast = false;

    constructor(private root: Node) {
        GameAudio.active = this;
        for (let i = 0; i < 11; i++) {
            const node = new Node('Audio ' + i);
            root.addChild(node);
            const source = node.addComponent(AudioSource);
            source.playOnAwake = false;
            source.loop = i < 2;
            this.sources.push(source);
        }
        for (const key of ['music','effects']) {
            const node = new Node(key);
            node.layer = root.layer;
            root.addChild(node);
            node.addComponent(UITransform).setContentSize(89, 34);
            const g = node.addComponent(Graphics);
            g.fillColor = new Color('#102734ef');
            g.roundRect(-44, -17, 88, 34, 6);
            g.fill();
            const title = new Node('caption');
            title.layer = node.layer;
            node.addChild(title);
            const label = title.addComponent(Label);
            label.fontSize = 15;
            label.lineHeight = 20;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            node.on(Node.EventType.TOUCH_START, (event: EventTouch) => { event.propagationStopped = true; });
            node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
                event.propagationStopped = true;
                if (key === 'music') this.music = !this.music;
                else this.effects = !this.effects;
                const on = key === 'music' ? this.music : this.effects;
                try { sys.localStorage.setItem('river.' + key, on ? 'on' : 'off'); } catch {}
                if (!this.music) { this.sources[0].stop(); this.activeTrack = ''; }
                if (!this.effects) {
                    this.sources.slice(1).forEach(source => source.stop());
                    this.activeWeather = '';
                    this.lastCue = -1;
                }
                this.buttonText();
                if (on) this.effect('click');
            });
            this.buttons.push(node);
        }
        this.buttonText();
        root.on(Node.EventType.TOUCH_START, this.unlock, this, true);
        void ResourceManager.instance.loadFolder({ path: 'sfx' }, AudioClip).then(clips => {
            if (!root.isValid) return;
            for (const clip of clips) this.clips.set(clip.name.replace(/\.wav$/, ''), clip);
            this.loops();
        }).catch(error => console.error(error));
    }

    private buttonText() {
        this.buttons.forEach((node, i) => {
            const label = node.children[0].getComponent(Label)!;
            const on = i ? this.effects : this.music;
            label.string = (i ? '音效 ' : '音乐 ') + (on ? '开' : '关');
            label.color = new Color(on ? '#94efda' : '#a9b2bc');
        });
    }

    private unlock() {
        if (!this.locked) return;
        this.locked = false;
        this.loops();
    }

    private play(slot: number, name: string, volume: number) {
        const source = this.sources[slot], clip = this.clips.get(name);
        if (!clip || this.locked || !(slot ? this.effects : this.music)) return;
        source.stop();
        source.clip = clip;
        source.volume = volume;
        source.play();
    }

    effect(name: string, volume = .44) { this.play(3, name, volume); }

    dispose() {
        if (GameAudio.active === this) GameAudio.active = undefined;
        for (const source of this.sources) if (source.isValid) source.stop();
    }

    private loops() {
        if (this.locked || !this.clips.size) return;
        const combat = this.screen === 'battle' || this.screen === 'shop' || this.screen === 'paused'
            || this.screen === 'loss' || this.screen === 'result';
        const track = combat ? 'combat' : 'menu';
        const source = this.sources[0];
        if (this.music) {
            if (this.activeTrack !== track) { this.play(0, track, .16); this.activeTrack = track; }
            source.volume = this.screen === 'loss' ? 0 : this.screen === 'paused' ? .04 :
                this.screen === 'book' ? .085 : this.screen === 'shop' ? .12 :
                this.screen === 'result' ? .12 : this.screen === 'battle' ? .2 : .17;
        }
        const ambient = this.screen === 'battle' && this.effects ? this.weather : '';
        if (ambient !== this.activeWeather) {
            this.activeWeather = ambient;
            if (ambient) this.play(1, ambient, .115);
            else this.sources[1].stop();
        }
        if (this.art !== this.lastCue) {
            this.sources[2].stop();
            if (this.art >= 0 && this.effects) this.play(2, storyCues[this.art], .56);
            this.lastCue = this.effects ? this.art : -1;
        }
    }

    update(dt: number, screen: Screen, art: number, game: DefenseGame) {
        this.clock += dt;
        this.art = art;
        if (screen !== this.screen) {
            const previous = this.screen;
            if (previous === 'battle' || previous === 'paused') this.sources.slice(5).forEach(s => s.stop());
            this.screen = screen;
            if (screen === 'loss') {
                this.lostAt = this.clock;
                this.secondBlast = this.midBlast = false;
                this.play(4, game.desert ? 'pulse' : 'arc', .64);
            } else if (screen === 'result') this.effect(game.state === 'won' ? 'chime' : 'dark', .56);
            else if (screen === 'shop') this.effect(game.wave + 1 === game.waveCount ? 'alarm' : 'latch', .42);
            else if (screen === 'levels') this.effect('click', .3);
            else if (screen === 'battle' && previous === 'shop') this.effect('latch', .36);
        }
        const [x, y] = screen === 'book' ? [508, 665] : screen === 'levels' ? [248, 639] :
            screen === 'shop' ? [593, 701] : screen === 'battle' || screen === 'paused' || screen === 'loss' ?
            [1112, 100] : [1080, 665];
        this.buttons.forEach((node, i) => {
            node.setPosition(x + i * 96 - 640, y - 360);
            if (node.getSiblingIndex() !== this.root.children.length - 2 + i)
                node.setSiblingIndex(this.root.children.length - 1);
        });
        if (screen === 'loss') {
            const elapsed = this.clock - this.lostAt;
            if (!this.secondBlast && elapsed >= .34) {
                this.secondBlast = true;
                this.play(5, 'blast', .82);
            }
            if (!this.midBlast && elapsed >= (game.desert ? .96 : .81)) {
                this.midBlast = true;
                this.play(4, game.desert ? 'thump' : 'blast', .68);
            }
        }
        if (game !== this.game) {
            this.game = game;
            this.previousBase = game.base;
            this.previousWave = 0;
            this.countdown = 0;
            this.casualties.clear();
            this.boss = undefined;
            this.overdrive = false;
            this.rubble = 0;
        }
        if (screen === 'battle') this.field(game);
        this.loops();
    }

    private field(g: DefenseGame) {
        const w = g.currentWeather;
        this.weather = w.storm ? 'sand' : g.weather === 'rain' || w.atmosphere === 'drizzle' ? 'rain'
            : g.weather === 'ice' || g.wind.name ? 'wind' : g.desert ? 'sand' : 'water';
        if (g.bulletin && g.bulletin !== this.warning) {
            this.warning = g.bulletin;
            this.effect('radar', .28);
        }
        if (g.wave !== this.previousWave) {
            this.previousWave = g.wave;
            this.effect('signal', .3);
        }
        const remaining = g.preparationRemaining;
        const tick = g.state === 'ready' && !g.bulletin && remaining !== undefined && remaining > 0 && remaining <= 3
            ? Math.ceil(remaining) : 0;
        if (tick && tick !== this.countdown) this.play(4, 'blip', .38);
        this.countdown = tick;
        if (g.base < this.previousBase) this.play(4, 'thump', .68);
        this.previousBase = g.base;
        const boss = g.boss;
        if (boss && boss !== this.boss) {
            this.boss = boss;
            this.play(4, 'alarm', .62);
        } else if (boss?.enraged && !this.overdrive) {
            this.overdrive = true;
            this.play(4, 'pulse', .62);
        }
        for (const shot of g.shots) {
            if (this.shots.has(shot)) continue;
            this.shots.add(shot);
            if (this.clock - this.lastShot < .085) continue;
            this.lastShot = this.clock;
            this.play(6 + this.cursor++ % 5, fire[shot.attack], shot.attack === 'rapid' ? .15 : .29);
        }
        let hit = '';
        for (const e of this.casualties) {
            if (e.hp <= 0) hit = 'boom';
        }
        this.casualties.clear();
        for (const e of g.enemies) this.casualties.add(e);
        if (g.floodImpacts.length && this.flood !== g.floodImpacts[0]) {
            this.flood = g.floodImpacts[0]; hit = 'water';
        }
        if (g.bridgeImpacts.length && this.bridge !== g.bridgeImpacts[0]) {
            this.bridge = g.bridgeImpacts[0]; hit = 'blast';
        }
        if (this.rubble !== g.roadblocks.length) {
            if (!g.desert && g.roadblocks.length > this.rubble) hit = 'rock';
            this.rubble = g.roadblocks.length;
        }
        if (this.boss && !boss) {
            this.boss = undefined;
            this.play(5, 'blast', .7);
        } else if (hit && this.clock - this.lastImpact > .38) {
            this.lastImpact = this.clock;
            this.play(5, hit, .27);
        }
    }
}
