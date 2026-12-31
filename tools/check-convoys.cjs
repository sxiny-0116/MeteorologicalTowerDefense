// Compile DefenseGame.ts to temp/combat-test first, as for check-towers.cjs.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { DefenseGame } = require('../temp/combat-test/Gameplay/DefenseGame');
const { CsvManager } = require('../temp/combat-test/Config/CsvManager');
const csv = CsvManager.instance;
const unit = (id, progress = 20) => ({
    id, hp: csv.getEnemy(id).hp, maxHp: csv.getEnemy(id).hp,
    road: 0, progress, travel: 0, chill: 0,
});

function checkSkills() {
    const g = new DefenseGame(() => .5);
    function damage(id, tower = 'cannon') {
        const target = unit(id);
        g.enemies = [target];
        g.attackVehicles({ id: tower, pad: 6 }, target, 2000);
        return target;
    }
    assert.equal(damage('bulwark').hp, 78 - 13);
    assert.equal(damage('jammer').hp, 48 - 10);
    assert.equal(damage('plow', 'frost').chill, 0);
    const evader = damage('spectre');
    for (let i = 0; i < 3; i++) g.attackVehicles({ id: 'cannon', pad: 0 }, evader, 2000);
    assert.equal(evader.hp, 60 - 3 * 17);
    const ally = unit('tracked');
    ally.hp = 20;
    g.enemies = [unit('medic'), ally, unit('jet'), unit('marshal')];
    g.updateConvoy(3.1);
    assert.equal(ally.hp, 30);
    assert(ally.armored && g.enemies[2].dashing);
    const test = (id, age, hp) => {
        const boss = unit(id, 75);
        boss.hp = hp ?? boss.hp;
        g.enemies = [boss];
        g.towers = [{ id: 'rapid', pad: 0, cooldown: 1 }];
        g.updateConvoy(age);
        return boss;
    };
    assert.equal(test('breach', .1, 300).shield, 180);
    test('glacier', .1);
    assert(g.towers[0].chilled);
    assert(test('scorpion', 4).dashing);
    assert.equal(test('forge', 1, 300).hp, 312);
    test('oracle', 4.1);
    assert(g.towers[0].jam > 0);
    assert(test('overmind', .1, 500).enraged);
    const ship = unit('leviathan');
    const { riverCrossing } = require('../temp/combat-test/Gameplay/DefenseGame');
    ship.road = riverCrossing.road;
    ship.progress = (riverCrossing.start + riverCrossing.end) / 2;
    g.enemies = [ship];
    g.attackVehicles({ id: 'naval', pad: 3 }, ship, 2000);
    assert.equal(ship.maxHp - ship.hp, Math.round(34 * 2 * .6));
    const timed = new DefenseGame(() => .5, 8);
    timed.wave = timed.waveCount;
    timed.state = 'running';
    timed.bossEntered = true;
    timed.spawned = csv.getWave(timed.wave, 8).length;
    timed.elapsed = 59.98;
    timed.enemies = [unit('overmind')];
    timed.step(.05);
    assert.equal(timed.state, 'running');
    timed.enemies = [];
    timed.step(.05);
    assert.equal(timed.state, 'won');
}

csv.load(async name => fs.readFileSync('assets/resources/config/' + name + '.csv', 'utf8')).then(() => {
    checkSkills();
    const tiles = new Set();
    for (const id of [1, 3, 4, 2, 5, 6, 7, 8]) {
        let seed = 5;
        const g = new DefenseGame(() => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296, id);
        const arrivals = new Set();
        assert(csv.getWave(1, id).some(unit => csv.getEnemy(unit.enemy).tile !== undefined));
        for (let wave = 1; wave <= g.waveCount; wave++) {
            const count = csv.getWave(wave, id).filter(s => csv.getEnemy(s.enemy).boss).length;
            assert.equal(count, wave === g.waveCount ? 1 : 0);
        }
        for (const enemy of csv.getLevel(id).enemies) {
            const tile = csv.getEnemy(enemy).tile;
            if (tile !== undefined) tiles.add(tile);
        }
        for (let i = 0; i < 22000 && g.state !== 'won' && g.state !== 'lost'; i++) {
            if (g.state === 'ready' && !g.preparationRemaining) {
                for (const pad of [3,6,0,9,1,2,5,8,7,4]) {
                    if (g.towers.some(t => t.pad === pad)) continue;
                    let tower = [3,6,1,2,7].includes(pad) ? 'heavy' : 'cannon';
                    if (id === 7 && [5,4,7,1].includes(pad)) tower = 'naval';
                    if (g.purchase(new Map([[tower, 1]]))) assert(g.build(pad, tower));
                }
                g.prepareNextWave();
            }
            g.step(.05);
            if (g.boss) {
                assert.equal(g.wave, g.waveCount);
                assert.equal(g.boss.id, g.bossId);
                arrivals.add(g.boss);
            }
        }
        assert.equal(arrivals.size, 1);
        assert.equal(g.state, 'won');
        console.log(csv.getLevel(id).name, csv.getEnemy(g.bossId).name, g.state, g.base);
    }
    assert.equal(tiles.size, 16);
});
