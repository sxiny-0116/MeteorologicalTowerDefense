// Run after compiling DefenseGame.ts to temp/combat-test (see README).
// All lanes share one distance field. No road draws over another at forks.
const { DefenseGame } = require('../temp/combat-test/Gameplay/DefenseGame');
const fs = require('node:fs');
const zlib = require('node:zlib');
const W = 1848, H = 1042, scale = 2;
const clamp = x => Math.max(0, Math.min(1, x));
function smooth(x) {
    x = clamp(x);
    return x * x * (3 - 2 * x);
}
function hash(x, y) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, s) {
    x /= s;
    y /= s;
    const i = Math.floor(x), j = Math.floor(y), u = smooth(x-i), v = smooth(y-j);
    return ((1-u)*hash(i,j) + u*hash(i+1,j))*(1-v) + ((1-u)*hash(i,j+1) + u*hash(i+1,j+1))*v - .5;
}

function distances(game) {
    // Include a 31-unit margin around each centerline segment for the eroded shoulder.
    const field = new Float32Array(W*H).fill(1000);
    const ridge = new Float32Array(W*H).fill(1000);
    const other = new Float32Array(W*H).fill(1000);
    game.roads.forEach((road, i) => {
        const local = i >= 5 && i <= (game.desert ? 6 : 7) ? ridge : other;
        for (const {a, b, length} of road.sections) {
            const dx = b[0]-a[0], dy = b[1]-a[1];
            const x0 = Math.max(0, Math.floor((Math.min(a[0],b[0])-61)*scale));
            const x1 = Math.min(W, Math.ceil((Math.max(a[0],b[0])+1)*scale));
            const y0 = Math.max(0, Math.floor((576-Math.max(a[1],b[1]))*scale));
            const y1 = Math.min(H, Math.ceil((638-Math.min(a[1],b[1]))*scale));
            for (let y=y0; y<y1; y++) for (let x=x0; x<x1; x++) {
                const u = 30+(x+.5)/scale-a[0], v = 607-(y+.5)/scale-a[1];
                const t = clamp((u*dx+v*dy)/(length*length));
                const d = (u-t*dx)**2 + (v-t*dy)**2, p = y*W+x;
                field[p] = Math.min(field[p],d);
                local[p] = Math.min(local[p],d);
            }
        }
    });
    return {field, ridge, other};
}

function bake(level) {
    const game = new DefenseGame(Math.random,level);
    const sand = game.desert;
    const { field, ridge, other } = distances(game);
    const pixels = new Uint8ClampedArray(W*H*4);
    const paved = [3,5,6,7].includes(level);
    const warm = paved ? [108,107,101] : level === 4 ? [165,174,181] : sand ? [201,158,109] : [166,139,103];
    const cold = paved ? [95,98,100] : level === 4 ? [140,155,168] : sand ? [172,128,88] : [143,133,111];
    for (let p=0; p<W*H; p++) {
        const d = Math.sqrt(field[p]);
        if (d>30) continue;
        const x=p%W, y=Math.floor(p/W);
        const rock = smooth(.38+(Math.sqrt(other[p])-Math.sqrt(ridge[p]))/38);
        const broad = noise(x,y,61), dirt = noise(x,y,15), grit = noise(x,y,4), grain = hash(x,y)-.5;
        const edge = d + broad*5 + dirt*4.6 + grit*3.4 + grain*2.5;
        const shoulder = smooth((edge-9)/11);
        const opacity = smooth((26-edge)/10);
        if (!opacity) continue;
        // Broken wheel depressions, rougher raised margins and mottled compacted earth.
        const rut = Math.abs(d-6.4+noise(x,y,33)*2.9+grit*.9);
        const wear = clamp(.54+noise(x+37,y,40)+dirt*.65);
        const tracks = wear*(smooth(1-rut/2.45)*-36 + smooth(1-Math.abs(rut-2.1)/1.3)*10);
        const luma = broad*29+dirt*29+grit*25+grain*31 + tracks
            + (grit+grain)*shoulder*20 - shoulder*(sand?30:44) + 7*smooth((14-d)/9);

        for (let c=0;c<3;c++) pixels[p*4+c]=warm[c]+(cold[c]-warm[c])*rock+luma;
        pixels[p*4+3]=255*opacity*(sand ? .88 : .95);
    }
    // Embedded angular gravel with a lit upper face and contact shadow.
    for (let i=0;i<48000;i++) {
        const x=Math.floor(hash(i,31)*W), y=Math.floor(hash(i,32)*H), p=y*W+x;
        const d=Math.sqrt(field[p]);
        if (d>25 || d<10 && hash(i,35)<.68) continue;
        const r=.55+hash(i,33)**3*(d<10?1.7:3.8);
        const ratio=.42+hash(i,34)*.52;
        const shade=(hash(i,37)-.54)*72;
        for(let j=-5;j<=6;j++) for(let k=-5;k<=6;k++) {
            const a=(k+j*.27)/r, b=j/(r*ratio);
            const q=((y+j)*W+x+k)*4;
            const face=a*a+b*b < .76+.5*hash(x+k,y+j);
            if (!face && (a-.31)**2+(b-.44)**2>1.1) continue;
            const light=face?shade-30*b-19*a:-44;
            for (let c=0;c<3;c++) pixels[q+c]+=light;
        }
    }
    return pixels;
}

function chunk(tag, data) {
    const block=Buffer.alloc(data.length+12);
    block.writeUInt32BE(data.length);
    block.write(tag,4);
    data.copy(block,8);
    block.writeUInt32BE(zlib.crc32(block.subarray(4,-4)),block.length-4);
    return block;
}
for (const level of process.argv.length > 2 ? process.argv.slice(2).map(Number) : [1,2,3,4,5,6,7]) {
    const rgba=bake(level);
    const header=Buffer.alloc(13);
    header.writeUInt32BE(W);
    header.writeUInt32BE(H,4);
    header[8]=8;
    header[9]=6;
    const rows=Buffer.alloc((4*W+1)*H);
    for(let y=0;y<H;y++) rows.set(rgba.subarray(y*W*4,(y+1)*W*4),y*(4*W+1)+1);
    const name=level===1?'forest':level===2?'desert':level;
    fs.writeFileSync('assets/bundles/battlefield/terrain/road-'+name+'.png',Buffer.concat([
        Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
        chunk('IDAT',zlib.deflateSync(rows)),chunk('IEND',Buffer.alloc(0)),
    ]));
}
