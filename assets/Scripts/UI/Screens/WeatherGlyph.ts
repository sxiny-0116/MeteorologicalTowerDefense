import { Color, Graphics } from 'cc';
import type { WeatherEvent } from '../../Gameplay/DefenseGame';

// Compose symbols from the same conditions used in battle.
export function weatherGlyph(g: Graphics, event: WeatherEvent, x: number, y: number, size: number) {
    const parts: string[] = [];
    if (event.weather !== 'clear') parts.push(event.weather);
    if (event.heatDust) parts.push('heat');
    if (event.atmosphere) parts.push(event.storm ? 'storm' : event.atmosphere);
    if (event.windFog || event.drizzleFog) parts.push('fog');
    if (!parts.length) parts.push('sun');
    const scale = size / (parts.length === 1 ? 46 : 42 * parts.length);
    parts.forEach((part, i) => {
        const cx = x - 640 + (i - (parts.length - 1) / 2) * 40 * scale;
        const cy = y - 360;
        const dot = (a: number, b: number, r: number, tint: string) => {
            g.fillColor = new Color(tint);
            g.circle(cx + a * scale, cy + b * scale, r * scale);
            g.fill();
        };
        const line = (tint: string, ...points: number[]) => {
            g.strokeColor = new Color(tint);
            g.lineWidth = Math.max(2, 3 * scale);
            g.moveTo(cx + points[0] * scale, cy + points[1] * scale);
            for (let p = 2; p < points.length; p += 2) g.lineTo(cx + points[p] * scale, cy + points[p+1] * scale);
            g.stroke();
        };
        const gold = '#ffcb65', ice = '#90e2ff', white = '#e1eef0';
        if (part === 'sun' || part === 'ice') {
            if (part === 'sun') dot(0, 0, 9, gold);
            for (let j = 0; j < (part === 'sun' ? 8 : 6); j++) {
                const angle = j * Math.PI / (part === 'sun' ? 4 : 3);
                const u = Math.cos(angle), v = Math.sin(angle);
                if (part === 'sun') line(gold, 14*u,14*v,18*u,18*v);
                else {
                    line(ice, 0,0,18*u,18*v);
                    line(ice, 14*u-5*v,14*v+5*u,9*u,9*v,14*u+5*v,14*v-5*u);
                }
            }
        } else if (part === 'heat') {
            dot(0, -11, 7, '#ff915c');
            line('#ff915c', -3,-9,-3,13,0,16,3,13,3,-9);
            for (const h of [-2,5,12]) line(gold, 8,h,13,h);
        } else if (part === 'wind' || part === 'storm') {
            const tint = part === 'storm' ? gold : '#80dfbc';
            line(tint, -15,7,1,7,5,10,4,14,0,15,-3,13);
            line(tint, -18,0,13,0,17,4,16,8,12,9);
            line(tint, -10,-7,6,-7,9,-11,6,-15,2,-14);
            if (part === 'storm') for (const a of [-15,-7,15]) dot(a,-12,2,gold);
        } else if (part === 'fog' || part === 'dust') {
            for (const h of [-10,0,10]) {
                const a = h === 0 ? -17 : -12;
                line(part === 'fog' ? white : gold, a,h,-a,h);
                if (part === 'dust') dot(h, h+5, 2, gold);
            }
        } else {
            const h = part === 'overcast' ? -4 : 3;
            dot(-10,h,7,white); dot(0,h+5,10,white); dot(10,h,7,white);
            line(white,-10,h-5,10,h-5);
            if (part !== 'overcast') for (const a of [-9,0,9]) {
                if (part === 'hail') dot(a,-11,3,ice);
                else line('#64c6ff',a+2,-7,a-1,part === 'rain' ? -17 : -11);
            }
        }
    });
}
