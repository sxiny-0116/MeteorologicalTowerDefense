// Run with the same temp/combat-test build as bake-roads.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { DefenseGame } = require('../temp/combat-test/Gameplay/DefenseGame');
const { CsvManager } = require('../temp/combat-test/Config/CsvManager');
const csv = CsvManager.instance;
const expected = {
    sniper: [0, 0, 78, 0, 0, 0],
    scatter: [52, 52, 26, 0, 26, 0],
    flame: [8, 8, 8, 0, 8, 0],
    radar: [9, 0, 0, 0, 0, 0],
    naval: [0, 68, 0, 0, 0, 0],
    rail: [42, 53, 63, 0, 74, 0],
    pulse: [22, 22, 22, 22, 22, 0],
    missile: [24, 24, 24, 0, 0, 0],
};

function exercise(level, id) {
    const game = new DefenseGame(() => .5, level);
    const [x, y] = game.pads[0];
    assert(game.purchase(new Map([[id, 1]])));
    assert(game.build(0, id));
    // Four vehicles on the firing line, one outside the cone, one beyond range.
    game.enemies = [[50,0], [65,0], [85,0], [0,65], [95,0], [235,0]].map(([u,v], i) => ({
        id: i === 1 ? 'amphibious' : 'tracked',
        hp: i === 2 ? 300 : 200, maxHp: i === 2 ? 300 : 200,
        chill: 0, road: 0, progress: 2, travel: 0, xy: [x + u, y + v],
    }));
    game.position = enemy => enemy.xy;
    game.fireTowers(.01);
    assert.equal(game.shots.length, 1);
    const damage = game.enemies.map(e => e.maxHp - e.hp);
    if (expected[id]) assert.deepEqual(damage, expected[id], id);
    const first = game.enemies[0];
    if (id === 'flame') {
        first.hp = 4;
        const coins = game.coins;
        assert(!game.moveEnemy(first, .4));
        assert.equal(game.coins - coins, csv.getEconomy().killCoins);
    }
    if (id === 'pulse') {
        game.moveEnemy(first, .5);
        assert.equal(first.progress, 2);
    }
    if (id === 'radar') {
        assert.equal(first.exposed, 3);
        game.attackVehicles({ id: 'cannon', pad: 0 }, first, 119);
        assert.equal(first.hp, 168);
        game.currentWeather = { storm: true };
        assert.equal(game.towerRange(id), 182);
    }
    assert.equal(game.recycle(0), csv.getTowerRefund(id, level));
}

csv.load(async key => fs.readFileSync('assets/resources/config/' + key + '.csv', 'utf8')).then(() => {
    const rosters = new Set(), seen = new Set();
    for (const level of [1, 3, 4, 2, 5, 6, 7, 8]) {
        const game = new DefenseGame(() => .5, level);
        const ids = game.towerIds;
        assert(ids.length <= 9);
        assert.deepEqual(game.shop.map(item => item.tower), ids);
        rosters.add([...ids].sort().join('/'));
        for (const id of ids) {
            exercise(level, id);
            seen.add(id);
        }
        for (const id of csv.towerIds.filter(t => !ids.includes(t))) {
            assert(!game.purchase(new Map([[id, 1]])));
        }
    }
    assert.equal(rosters.size, 8);
    assert.equal(seen.size, csv.towerIds.length);
    console.log(rosters.size, 'distinct rosters,', seen.size, 'tower profiles passed');
});
