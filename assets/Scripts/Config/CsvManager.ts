import type { WeatherEvent } from '../Gameplay/DefenseGame';

export type Terrain = 'road' | 'ford' | 'forest' | 'mud' | 'highland' | 'ice' | 'water' | 'sand' | 'gravel';
type EnemyWeather = 'clear' | 'rain' | 'ice' | 'fog' | 'wind' | 'storm' | 'heat';
export type EnemyId = string;
export type TowerId = string;
export type CsvTable = 'enemies' | 'towers' | 'waves' | 'shop' | 'economy' | 'levelConfig' | 'weather' | 'scores';
interface ScoreTier { readonly minHp: number; readonly score: number; readonly grade: string }
export const defaultShopLevel = 1;
export interface LevelConfig {
    readonly level: number;
    readonly name: string;
    readonly towers: readonly TowerId[];
    readonly enemies: readonly EnemyId[];
    readonly weather: readonly string[];
    readonly openingWeather: string;
    readonly weatherChance: number;
    readonly baseHp: number;
}
interface ShopItem { readonly level: number; readonly tower: TowerId; readonly price: number }
type Row = Record<string, string>;
interface WaveGroup {
    readonly wave: number;
    readonly enemy: EnemyId;
    readonly count: number;
    readonly interval: number;
    readonly delay: number;
    readonly healthMultiplier: number;
}
type WaveSpawn = Readonly<{ enemy: EnemyId; at: number; healthMultiplier: number }>;

function parseCsv(text: string): Row[] {
    const lines: string[][] = [];
    let fields: string[] = [], field = '', quoted = false, closed = false;
    const endField = () => { fields.push(field); field = ''; closed = false; };
    const endRow = () => {
        endField();
        if (fields.some(value => value.trim())) lines.push(fields);
        fields = [];
    };
    const content = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    for (let i = 0; i < content.length; i++) {
        const char = content[i];
        if (quoted) {
            if (char !== '"') field += char;
            else if (content[i + 1] === '"') { field += '"'; i++; }
            else { quoted = false; closed = true; }
        } else if (char === ',') endField();
        else if (char === '\n') endRow();
        else if (char === '"' && !field && !closed) quoted = true;
        else if (char === '"' || closed) throw new Error('CSV 引号格式有误');
        else field += char;
    }
    if (quoted) throw new Error('CSV 引号未闭合');
    endRow();
    const header = lines.shift()?.map(key => key.trim());
    if (!header || !lines.length || header.some(key => !key) || new Set(header).size !== header.length) {
        throw new Error('CSV 表头无效或没有数据');
    }
    return lines.map((values, i) => {
        if (values.length !== header.length) throw new Error(`第 ${i + 2} 行的列数与表头不符`);
        const row: Row = Object.create(null);
        header.forEach((key, column) => { row[key] = values[column].trim(); });
        return row;
    });
}

function required(row: Row, key: string) {
    if (!row[key]) throw new Error(`缺少 ${key}`);
    return row[key];
}

function number(row: Row, key: string, minimum = 0, integer = false) {
    const value = Number(required(row, key));
    if (!Number.isFinite(value) || value < minimum || (integer && !Number.isInteger(value))) {
        throw new Error(`${key} 的数值无效`);
    }
    return value;
}

function appearance(row: Row) {
    const color = required(row, 'color');
    if (!/^#[\da-f]{6}$/i.test(color)) throw new Error('color 应为 #RRGGBB');
    return { id: required(row, 'id'), name: required(row, 'name'), color, scale: number(row, 'scale', .01) };
}

function enemyProfile(row: Row) {
    const amphibious = required(row, 'amphibious');
    if (amphibious !== 'true' && amphibious !== 'false') throw new Error('amphibious 应为 true 或 false');
    const terrain: Partial<Record<Terrain, number>> = {};
    const weather: Partial<Record<EnemyWeather, number>> = {};
    const terrains: Terrain[] = ['road', 'ford', 'forest', 'mud', 'highland', 'ice', 'water', 'sand', 'gravel'];
    const weathers: EnemyWeather[] = ['clear', 'rain', 'ice', 'fog', 'wind', 'storm', 'heat'];
    for (const key of terrains) if (row[key]) terrain[key] = number(row, key, .01);
    for (const key of weathers) {
        const column = key === 'ice' ? 'cold' : key;
        if (row[column]) weather[key] = number(row, column, .01);
    }
    const tile = row.tile ? number(row, 'tile', 0, true) : undefined;
    if (tile !== undefined && tile > 15) throw new Error('敌车图集越界 ' + row.id);
    return Object.freeze({ ...appearance(row), tile, ability: row.ability, boss: row.boss === 'true',
        brief: row.brief, hp: number(row, 'hp', 1, true),
        speed: number(row, 'speed', .01), attack: number(row, 'attack', 0, true),
        amphibious: amphibious === 'true', terrain: Object.freeze(terrain), weather: Object.freeze(weather) });
}

const attacks = {
    sniper: '优先狙击高血量车',
    flame: '扇形灼烧 · 持续2秒',
    scatter: '扇形散射 · 近距增伤',
    missile: '齐射 · 锁定3辆',
    rail: '直线贯穿 · 逐辆增伤',
    radar: '穿雾标记 · 增伤35%',
    naval: '两栖双伤 · 强拆桥',
    pulse: '环形震停 · 0.55秒',
    single: '单发点射',
    rapid: '高速连射',
    blast: '半径 55 溅射 50%',
    split: '双目标 · 副伤害60%',
    pierce: '贯穿 · 副伤害60%',
    chain: '最多4辆 · 每跳减25%',
    frost: '群体减速40% · 1.6秒',
};
export type Attack = keyof typeof attacks;

function towerProfile(row: Row) {
    const refundRate = number(row, 'refundRate');
    if (refundRate > 1) throw new Error('refundRate 应在 0～1 之间');
    const attack = required(row, 'attack') as Attack;
    if (!Object.prototype.hasOwnProperty.call(attacks, attack)) throw new Error('未知攻击类型 ' + attack);
    const pivotX = number(row, 'pivotX');
    if (pivotX > 1) throw new Error('pivotX 应在 0～1 之间');
    return Object.freeze({ ...appearance(row),
        attack, description: attacks[attack], damage: number(row, 'damage', 0, true), range: number(row, 'range', .01),
        interval: number(row, 'interval', .01), bridgeDamage: number(row, 'bridgeDamage', 0, true),
        mountainDamage: number(row, 'mountainDamage', 0, true), refundRate, sprite: required(row, 'sprite'), pivotX });
}

function indexById<T>(rows: Row[], convert: (row: Row) => T) {
    const result = new Map<string, T>();
    for (const row of rows) {
        const id = required(row, 'id');
        if (result.has(id)) throw new Error(`ID 重复：${id}`);
        try { result.set(id, convert(row)); }
        catch (error) { throw new Error(`${id}：${error.message}`); }
    }
    return result;
}

export class CsvManager {
    static readonly instance = new CsvManager();
    private pending?: Promise<void>;
    private loaded = false;
    private enemies = new Map<EnemyId, ReturnType<typeof enemyProfile>>();
    private towers = new Map<TowerId, ReturnType<typeof towerProfile>>();
    private waves = new Map<number, readonly (readonly WaveSpawn[])[]>();
    private waveGroups = new Map<number, readonly (readonly WaveGroup[])[]>();
    private shop = new Map<number, readonly ShopItem[]>();
    private scores: ScoreTier[] = [];
    private levels = new Map<number, LevelConfig>();
    private openingWeather = new Map<number, WeatherEvent>();
    private weather = new Map<number, readonly WeatherEvent[]>();
    private economy?: Readonly<{ startingCoins: number; hitCoins: number; killCoins: number; waveCoins: number }>;
    private constructor() {}

    get ready() { return this.loaded; }
    get enemyIds(): readonly EnemyId[] { return Array.from(this.enemies.keys()); }
    get towerIds(): readonly TowerId[] { return Array.from(this.towers.keys()); }
    get waveCount() { return this.getWaveCount(defaultShopLevel); }
    getWaveCount(level: number) { return this.waves.get(level)?.length ?? 0; }
    getEconomy() {
        if (!this.economy) throw new Error('经济配置尚未加载');
        return this.economy;
    }
    getShop(level = defaultShopLevel) { return this.shop.get(level) || []; }
    getLevel(level: number) { return this.levels.get(level); }
    getScore(hp: number): ScoreTier {
        const tier = this.scores.find(row => hp >= row.minHp);
        if (!tier) throw new Error('scores.csv 无匹配血量 ' + hp);
        return tier;
    }
    getOpeningWeather(level: number) { return this.openingWeather.get(level); }
    getWeatherPool(level: number) { return this.weather.get(level) || []; }
    getEnemy(id: EnemyId) {
        const enemy = this.enemies.get(id);
        if (!enemy) throw new Error(`找不到敌人配置：${id}`);
        return enemy;
    }
    getTower(id: TowerId) {
        const tower = this.towers.get(id);
        if (!tower) throw new Error(`找不到炮台配置：${id}`);
        return tower;
    }
    getWave(wave: number, level = defaultShopLevel) {
        const schedule = this.waves.get(level)?.[wave - 1];
        if (!schedule) throw new Error(`找不到波次配置：${level}/${wave}`);
        return schedule;
    }
    getWaveGroups(wave: number, level = defaultShopLevel) {
        const groups = this.waveGroups.get(level)?.[wave - 1];
        if (!groups) throw new Error(`找不到波次配置：${level}/${wave}`);
        return groups;
    }
    getTowerRefund(id: TowerId, level = defaultShopLevel) {
        const tower = this.getTower(id);
        const item = this.getShop(level).find(row => row.tower === id);
        return item ? Math.floor(item.price * tower.refundRate) : 0;
    }

    load(read: (table: CsvTable) => Promise<string>): Promise<void> {
        if (this.pending) return this.pending;
        this.pending = this.loadTables(read).catch(error => {
            this.pending = undefined;
            throw error;
        });
        return this.pending;
    }

    private async loadTables(read: (table: CsvTable) => Promise<string>) {
        const rows = async (table: CsvTable) => {
            try { return parseCsv(await read(table)); }
            catch (error) { throw new Error(`${table}.csv：${error.message}`); }
        };
        const [enemyRows, towerRows, waveRows, shopRows, economyRows, levelRows, weatherRows, scoreRows] = await Promise.all([
            rows('enemies'), rows('towers'), rows('waves'), rows('shop'), rows('economy'), rows('levelConfig'), rows('weather'), rows('scores'),
        ]);
        const scores = scoreRows.map(row => Object.freeze({
            minHp: number(row, 'minHp', 1, true),
            score: number(row, 'score', 0, true),
            grade: required(row, 'grade'),
        })).sort((a, b) => b.minHp - a.minHp);
        if (scores[scores.length - 1].minHp !== 1) throw new Error('scores.csv 缺少最低血量 1 的评分');
        if (scores.some((row, i) => row.minHp === scores[i - 1]?.minHp)) throw new Error('scores.csv 最低血量重复');
        const enemies = indexById(enemyRows, enemyProfile);
        const towers = indexById(towerRows, towerProfile);
        const definitions = indexById<WeatherEvent>(weatherRows, row => {
            const key = required(row, 'id');
            const base = required(row, 'weather');
            const atmosphere = row.atmosphere;
            const flags = (row.flags || '').split('|').filter(Boolean);
            if (['clear', 'rain', 'ice'].indexOf(base) < 0
                || (atmosphere && ['fog', 'wind', 'drizzle', 'dust', 'hail', 'heat', 'overcast'].indexOf(atmosphere) < 0)
                || flags.some(flag => ['windFog', 'storm', 'drizzleFog', 'heatDust'].indexOf(flag) < 0)) {
                throw new Error(`weather.csv 配置无效：${key}`);
            }
            return Object.freeze({
                id: required(row, 'id'), name: required(row, 'name'), effect: required(row, 'effect'), weather: base as WeatherEvent['weather'],
                atmosphere: (atmosphere || undefined) as WeatherEvent['atmosphere'],
                storm: flags.indexOf('storm') >= 0, windFog: flags.indexOf('windFog') >= 0,
                drizzleFog: flags.indexOf('drizzleFog') >= 0, heatDust: flags.indexOf('heatDust') >= 0,
            });
        });
        const levels = new Map<number, LevelConfig>();
        const weather = new Map<number, readonly WeatherEvent[]>();
        const openingWeather = new Map<number, WeatherEvent>();
        for (const row of levelRows) {
            const level = number(row, 'level', 1, true);
            const context = 'levelConfig.csv 第 ' + level + ' 关';
            if (levels.has(level)) throw new Error(context + ' 重复');
            const list = (key: string, catalog: ReadonlyMap<string, unknown>) => {
                const ids = required(row, key).split('|').map(value => value.trim());
                ids.forEach((id, i) => {
                    if (!catalog.has(id)) throw new Error(context + ' 未知 ' + key + ' ID：' + id);
                    if (ids.indexOf(id) !== i) throw new Error(context + ' 重复 ' + key + ' ID：' + id);
                });
                return Object.freeze(ids);
            };
            const opening = definitions.get(required(row, 'openingWeather'));
            if (!opening || opening.weather !== 'clear' || opening.atmosphere || opening.storm || opening.windFog || opening.drizzleFog || opening.heatDust) {
                throw new Error(context + ' openingWeather 必须为晴天');
            }
            const weatherChance = number(row, 'weatherChance');
            if (weatherChance > 1) throw new Error(context + ' weatherChance 应在 0～1 之间');
            const config = Object.freeze({
                level, name: required(row, 'name'), towers: list('towers', towers),
                enemies: list('enemies', enemies), weather: list('weather', definitions),
                openingWeather: row.openingWeather, weatherChance, baseHp: number(row, 'baseHp', 1, true),
            });
            levels.set(level, config);
            openingWeather.set(level, opening);
            weather.set(level, Object.freeze(config.weather.map(id => definitions.get(id)!)));
        }
        if (!levels.has(defaultShopLevel)) throw new Error('levelConfig.csv 缺少默认关卡');
        const prices = new Map<number, Map<TowerId, number>>();
        for (const row of shopRows) {
            const level = number(row, 'level', 1, true);
            if (!levels.has(level)) throw new Error(`shop.csv 引用未知关卡：${level}`);
            const tower = required(row, 'tower');
            if (!towers.has(tower)) throw new Error(`shop.csv 引用未知炮台：${tower}`);
            const items = prices.get(level) ?? new Map<TowerId, number>();
            if (items.has(tower)) throw new Error(`shop.csv 重复商品：${level}/${tower}`);
            items.set(tower, number(row, 'price', 1, true));
            prices.set(level, items);
        }
        const shop = new Map<number, readonly ShopItem[]>();
        for (const [level, config] of levels) {
            shop.set(level, Object.freeze(config.towers.map(tower => {
                const price = prices.get(level)?.get(tower);
                if (price === undefined) throw new Error(`shop.csv 第 ${level} 关缺少炮台价格：${tower}`);
                return Object.freeze({ level, tower, price });
            })));
        }
        if (economyRows.length !== 1) throw new Error('economy.csv 必须有一行配置');
        const row = economyRows[0];
        const economy = Object.freeze({
            startingCoins: number(row, 'startingCoins', 0, true), hitCoins: number(row, 'hitCoins', 0, true),
            killCoins: number(row, 'killCoins', 0, true), waveCoins: number(row, 'waveCoins', 0, true),
        });
        const byLevel = new Map<number, Map<number, WaveGroup[]>>();
        for (const row of waveRows) {
            const level = row.level ? number(row, 'level', 1, true) : defaultShopLevel;
            if (!shop.has(level)) throw new Error(`waves.csv 第 ${level} 关缺少商店配置`);
            const groups = byLevel.get(level) ?? new Map<number, WaveGroup[]>();
            byLevel.set(level, groups);
            const wave = number(row, 'wave', 1, true);
            const enemy = required(row, 'enemy');
            if (!levels.get(level)?.enemies.some(id => id === enemy)) {
                throw new Error(`waves.csv 第 ${level} 关第 ${wave} 波的敌人不在本关清单：${enemy}`);
            }
            if (!groups.has(wave)) groups.set(wave, []);
            groups.get(wave)!.push(Object.freeze({ wave, enemy, count: number(row, 'count', 1, true),
                interval: number(row, 'interval', .01), delay: row.delay ? number(row, 'delay') : 0,
                healthMultiplier: row.healthMultiplier ? number(row, 'healthMultiplier', .01) : 1 }));
        }
        const waveGroups = new Map(Array.from(byLevel, ([level, groups]) => [level, Array.from({ length: groups.size }, (_, i) => {
            const group = groups.get(i + 1);
            if (!group) throw new Error(`waves.csv 第 ${level} 关缺少第 ${i + 1} 波`);
            return Object.freeze(group);
        })] as const));
        const waves = new Map(Array.from(waveGroups, ([level, levelGroups]) => [level, levelGroups.map(group => {
            let at = 0;
            const spawns: WaveSpawn[] = [];
            for (const { enemy, count, interval, delay, healthMultiplier } of group) {
                at += delay;
                for (let index = 0; index < count; index++) {
                    spawns.push(Object.freeze({ enemy, at, healthMultiplier }));
                    at += interval;
                }
            }
            return Object.freeze(spawns);
        })] as const));
        const assigned = new Set<string>();
        for (const level of levels.keys()) {
            if (!waves.has(level)) throw new Error(`waves.csv 第 ${level} 关缺少波次`);
            const schedule = waves.get(level)!;
            const bosses = levels.get(level)!.enemies.filter(id => enemies.get(id)!.boss);
            if (bosses.length !== 1 || assigned.has(bosses[0])) throw new Error('关卡需要独立首领 ' + level);
            assigned.add(bosses[0]);
            schedule.forEach((wave, i) => {
                const count = wave.filter(unit => unit.enemy === bosses[0]).length;
                if (count !== (i === schedule.length - 1 ? 1 : 0)) throw new Error('仅末波可出场一位首领 ' + level);
            });
        }
        this.enemies = enemies;
        this.towers = towers;
        this.waves = waves;
        this.waveGroups = waveGroups;
        this.shop = shop;
        this.openingWeather = openingWeather;
        this.scores = scores;
        this.levels = levels;
        this.weather = weather;
        this.economy = economy;
        this.loaded = true;
    }
}
